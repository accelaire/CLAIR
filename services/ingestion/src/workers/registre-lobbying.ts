// =============================================================================
// Répertoire des représentants d'intérêts (HATVP) : ingestion
// =============================================================================
//
// Miroir du répertoire du jour pour les organisations inscrites : exercices,
// fiches d'activité et clients absents du fichier sont supprimés. Une
// organisation absente du fichier est gardée en base, datée, sans toucher à ce
// qu'on sait d'elle (sa date de désinscription, que la HATVP ne publie plus).
//
// Rien n'est écrit si le fichier change de forme, s'il porte une tranche de
// dépenses inconnue, ou s'il perd plus de 5 % des organisations ou des
// activités : la base garde alors l'état de la veille.
//
// Tout est écrit par différence : un second passage ne modifie aucune ligne.
// =============================================================================

import { randomUUID } from 'crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import pLimit from 'p-limit';

import { typeDeCategorie } from '../sources/hatvp/categories';
import { telechargerRepertoire } from '../sources/hatvp/client';
import { defautSurDernierExerciceClos, dernierExerciceDeclare, type ExerciceHatvp } from '../sources/hatvp/exercices';
import { mouvementsDuRegistre, refusDuRegistre } from '../sources/hatvp/registre';
import { lireRepertoire, type ActiviteHatvp, type OrganisationHatvp, type Repertoire } from '../sources/hatvp/repertoire';
import { empreinte } from '../utils/empreinte';
import { identifiantSecteur, libelleComplet, libelleRetenu } from '../utils/libelle-secteur';
import { logger } from '../utils/logger';
import { differencier, tranches, type Difference } from '../utils/synchro-differentielle';

// Créé au premier usage : `sync.ts` importe ce module, et les tests qui
// importent `sync.ts` n'ont pas à démarrer un moteur Prisma de plus.
let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

const TAILLE_LOT = 1000;
const ecritures = pLimit(8);

export interface OptionsRegistre {
  /** Les N premières organisations du fichier : ni sortie ni retour n'est alors constaté. */
  limit?: number;
  includeActivites?: boolean;
}

export interface RapportRegistre {
  lobbyistes: { created: number; updated: number };
  activites: { created: number; updated: number; deleted: number };
}

export async function syncLobbyistes(options: OptionsRegistre = {}): Promise<RapportRegistre> {
  return enregistrerRepertoire(lireRepertoire(await telechargerRepertoire()), options);
}

export async function enregistrerRepertoire(
  { organisations: toutes, ecarts }: Repertoire,
  options: OptionsRegistre = {},
): Promise<RapportRegistre> {
  const organisations = options.limit ? toutes.slice(0, options.limit) : toutes;
  const nbActivites = organisations.reduce((n, o) => n + o.activites.length, 0);
  logger.info({ organisations: organisations.length, activites: nbActivites, ecarts }, 'Répertoire HATVP lu');
  if (ecarts.responsablesInconnus.length > 0) {
    logger.error({ responsables: ecarts.responsablesInconnus }, 'Responsables publics HATVP inconnus, rangés en « autre » : compléter sources/hatvp/cibles.ts');
  }

  const enBase = await db().lobbyiste.findMany();
  // Une lecture partielle ne dit rien des absentes : elle les ferait passer
  // presque toutes pour sorties. Le refus précède toute écriture.
  const mouvements = options.limit
    ? null
    : mouvementsDuRegistre(enBase, new Set(organisations.map((o) => o.identifiantNational)));
  if (mouvements) {
    const refus = refusDuRegistre({
      inscrites: mouvements.inscrites,
      sorties: mouvements.sorties.length,
      activitesEnBase: await db().activiteLobby.count({ where: { lobbyiste: { sortiDuRegistreLe: null } } }),
      activitesDuFichier: nbActivites,
      activitesIllisibles: ecarts.activitesIllisibles,
    });
    if (refus) throw new Error(`Répertoire HATVP refusé, rien n'est écrit : ${refus}`);
  }

  await ecrireSecteurs(organisations);

  // --- Organisations -------------------------------------------------------
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const categoriesInconnues = new Set<string>();
  const voulues = organisations.map((o) => {
    const type = o.categorie ? typeDeCategorie(o.categorie) : null;
    if (!type) categoriesInconnues.add(o.categorie ?? '(vide)');
    return ligneLobbyiste(o, type ?? 'autre', aujourdhui);
  });
  if (categoriesInconnues.size > 0) {
    logger.error({ categories: [...categoriesInconnues] }, 'Catégories HATVP inconnues, rangées en « autre » : compléter sources/hatvp/categories.ts');
  }
  const champs = Object.keys(voulues[0] ?? {}) as (keyof (typeof voulues)[number])[];
  const orgs = differencier(
    enBase,
    voulues,
    { existant: (l) => l.identifiantNational ?? `sans:${l.id}`, voulu: (v) => v.identifiantNational },
    champs,
  );
  const crees = orgs.aCreer.map((data) => ({ id: randomUUID(), ...data }));
  for (const lot of tranches(crees, TAILLE_LOT)) await db().lobbyiste.createMany({ data: lot });
  await modifier(orgs.aModifier, (e, data) => db().lobbyiste.update({ where: { id: e.id }, data }));

  if (mouvements) {
    await db().lobbyiste.updateMany({ where: { id: { in: mouvements.sorties } }, data: { sortiDuRegistreLe: jour(aujourdhui) } });
    await db().lobbyiste.updateMany({ where: { id: { in: mouvements.retours } }, data: { sortiDuRegistreLe: null } });
  }

  const idParIdentifiant = new Map<string, string>();
  for (const l of [...enBase, ...crees]) if (l.identifiantNational) idParIdentifiant.set(l.identifiantNational, l.id);
  const lues = organisations.map((o) => ({ o, lobbyisteId: idParIdentifiant.get(o.identifiantNational)! }));
  const duFichier = new Set(lues.map((l) => l.lobbyisteId));

  // --- Secteurs, exercices, clients ------------------------------------------
  const secteurs = differencier(
    (await db().lobbyisteSecteur.findMany({ select: { id: true, lobbyisteId: true, secteurId: true } })).filter((p) => duFichier.has(p.lobbyisteId)),
    lues.flatMap(({ o, lobbyisteId }) => [...new Set(o.secteurs.map(identifiantSecteur))].map((secteurId) => ({ lobbyisteId, secteurId }))),
    { existant: (p) => `${p.lobbyisteId}:${p.secteurId}`, voulu: (p) => `${p.lobbyisteId}:${p.secteurId}` },
    [],
  );
  for (const lot of tranches(secteurs.aSupprimer, TAILLE_LOT)) await db().lobbyisteSecteur.deleteMany({ where: { id: { in: lot.map((p) => p.id) } } });
  for (const lot of tranches(secteurs.aCreer, TAILLE_LOT)) await db().lobbyisteSecteur.createMany({ data: lot });

  const exercices = differencier(
    (await db().exerciceLobby.findMany()).filter((e) => duFichier.has(e.lobbyisteId)),
    lues.flatMap(({ o, lobbyisteId }) => o.exercices.map((e) => ligneExercice(e, lobbyisteId))),
    { existant: (e) => String(e.id), voulu: (e) => String(e.id) },
    ['lobbyisteId', 'dateDebut', 'dateFin', 'montantLibelle', 'montantMin', 'montantMax', 'effectif', 'sansActivite', 'defautDeclaration', 'datePublication'],
  );
  for (const lot of tranches(exercices.aCreer, TAILLE_LOT)) await db().exerciceLobby.createMany({ data: lot });
  await modifier(exercices.aModifier, (e, data) => db().exerciceLobby.update({ where: { id: e.id }, data }));

  const clients = differencier(
    (await db().clientLobby.findMany()).filter((c) => duFichier.has(c.cabinetId)),
    lues.flatMap(({ o, lobbyisteId }) =>
      o.clients.map((c) => ({
        cabinetId: lobbyisteId,
        nom: c.nom,
        identifiantNational: c.identifiantNational,
        lobbyisteId: idParIdentifiant.get(c.identifiantNational) ?? null,
        ancien: c.ancien,
        dateAjout: jour(c.dateAjout),
        dateCessation: jour(c.dateCessation),
      })),
    ),
    { existant: (c) => `${c.cabinetId}:${c.identifiantNational}`, voulu: (c) => `${c.cabinetId}:${c.identifiantNational}` },
    ['nom', 'lobbyisteId', 'ancien', 'dateAjout', 'dateCessation'],
  );
  for (const lot of tranches(clients.aSupprimer, TAILLE_LOT)) await db().clientLobby.deleteMany({ where: { id: { in: lot.map((c) => c.id) } } });
  for (const lot of tranches(clients.aCreer, TAILLE_LOT)) await db().clientLobby.createMany({ data: lot });
  await modifier(clients.aModifier, (c, data) => db().clientLobby.update({ where: { id: c.id }, data }));

  // --- Activités ---------------------------------------------------------------
  const activites = { created: 0, updated: 0, deleted: 0 };
  if (options.includeActivites ?? true) {
    const d = differencier(
      (await db().activiteLobby.findMany({ select: { id: true, lobbyisteId: true, empreinte: true } })).filter((a) => duFichier.has(a.lobbyisteId)),
      lues.flatMap(({ o, lobbyisteId }) => o.activites.map((a) => ligneActivite(a, lobbyisteId))),
      { existant: (a) => a.id, voulu: (a) => a.id },
      ['empreinte'],
    );
    for (const lot of tranches(d.aCreer, TAILLE_LOT)) await db().activiteLobby.createMany({ data: lot });
    await modifier(d.aModifier, (a, data) => db().activiteLobby.update({ where: { id: a.id }, data }));
    for (const lot of tranches(d.aSupprimer, TAILLE_LOT)) await db().activiteLobby.deleteMany({ where: { id: { in: lot.map((a) => a.id) } } });
    Object.assign(activites, { created: d.aCreer.length, updated: d.aModifier.length, deleted: d.aSupprimer.length });

    // Après les activités : supprimer un exercice supprime les siennes, et
    // une fiche peut avoir changé d'exercice.
    for (const lot of tranches(exercices.aSupprimer, TAILLE_LOT)) await db().exerciceLobby.deleteMany({ where: { id: { in: lot.map((e) => e.id) } } });
  }

  const rapport: RapportRegistre = { lobbyistes: { created: crees.length, updated: orgs.aModifier.length }, activites };
  logger.info(
    {
      ...rapport,
      sorties: mouvements?.sorties.length ?? null,
      retours: mouvements?.retours.length ?? null,
      secteurs: bilan(secteurs),
      exercices: bilan(exercices),
      clients: bilan(clients),
    },
    'Répertoire HATVP enregistré',
  );
  return rapport;
}

/** Un libellé par identifiant : deux graphies d'un même secteur réécrivaient tour à tour la même ligne. */
async function ecrireSecteurs(organisations: readonly OrganisationHatvp[]): Promise<void> {
  const libelles = new Map<string, Set<string>>();
  for (const o of organisations) {
    for (const l of [o.secteurs, ...o.activites.map((a) => a.domaines)].flat()) {
      const id = identifiantSecteur(l);
      const graphies = libelles.get(id) ?? new Set<string>();
      graphies.add(libelleComplet(l));
      libelles.set(id, graphies);
    }
  }
  const d = differencier(
    await db().secteur.findMany(),
    [...libelles].map(([id, graphies]) => ({ id, label: libelleRetenu(graphies) })),
    { existant: (s) => s.id, voulu: (s) => s.id },
    ['label'],
  );
  await db().secteur.createMany({ data: d.aCreer });
  await modifier(d.aModifier, (s, { label }) => db().secteur.update({ where: { id: s.id }, data: { label } }));
}

function ligneLobbyiste(o: OrganisationHatvp, type: string, aujourdhui: string) {
  const exercice = dernierExerciceDeclare(o.exercices);
  return {
    identifiantNational: o.identifiantNational,
    siren: o.siren,
    nom: o.nom,
    nomUsage: o.nomUsage,
    sigle: o.sigle,
    type,
    categorieLibelle: o.categorie,
    secteur: o.secteurs.slice(0, 3).join(', ').substring(0, 500) || null,
    adresse: o.adresse,
    codePostal: o.codePostal,
    ville: o.ville,
    budgetAnnuel: exercice?.montantMin ?? null,
    budgetLibelle: exercice?.montantLibelle ?? null,
    exerciceDebut: jour(exercice?.dateDebut),
    exerciceFin: jour(exercice?.dateFin),
    effectifDeclare: exercice?.effectif ?? null,
    defautDeclaration: defautSurDernierExerciceClos(o.exercices, aujourdhui),
    nbLobbyistes: o.nbPersonnes || null,
    siteWeb: o.siteWeb,
    dateCessation: jour(o.dateCessation),
    motifCessation: o.motifCessation,
  };
}

function ligneExercice(e: ExerciceHatvp, lobbyisteId: string) {
  return {
    ...e,
    lobbyisteId,
    dateDebut: new Date(`${e.dateDebut}T00:00:00Z`),
    dateFin: new Date(`${e.dateFin}T00:00:00Z`),
    datePublication: jour(e.datePublication),
  };
}

function ligneActivite(a: ActiviteHatvp, lobbyisteId: string) {
  const ligne = {
    ...a,
    lobbyisteId,
    datePublication: new Date(`${a.datePublication}T00:00:00Z`),
    secteurs: [...new Set(a.domaines.map(identifiantSecteur))],
    cibles: a.cibles as unknown as Prisma.InputJsonArray,
    ciblesTypes: [...new Set(a.cibles.map((c) => c.type))],
  };
  return { ...ligne, empreinte: empreinte(ligne) };
}

/** Date UTC d'un « AAAA-MM-JJ », pour une colonne `date`. */
function jour(texte: string | null | undefined): Date | null {
  return texte ? new Date(`${texte}T00:00:00Z`) : null;
}

async function modifier<E, V>(lignes: { existant: E; voulu: V }[], ecrire: (existant: E, voulu: V) => PromiseLike<unknown>): Promise<void> {
  await Promise.all(lignes.map(({ existant, voulu }) => ecritures(() => ecrire(existant, voulu))));
}

const bilan = (d: Difference<object, object>) => ({ crees: d.aCreer.length, modifies: d.aModifier.length, supprimes: d.aSupprimer.length });
