// =============================================================================
// Répertoire des représentants d'intérêts (HATVP) : ingestion
// =============================================================================
//
// Rien n'est jamais effacé. Ce que la HATVP retire du répertoire (organisation,
// exercice, fiche d'activité, client) est daté du jour où CLAIR constate son
// absence, et sort des compteurs. Elle retire les organisations désinscrites au
// bout d'environ cinq ans, et des fiches d'organisations toujours inscrites
// (227 entre août et décembre 2026), sans dire pourquoi.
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
  activites: { created: number; updated: number; retirees: number };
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
      activitesEnBase: await db().activiteLobby.count({ where: { retireeLe: null, lobbyiste: { sortiDuRegistreLe: null } } }),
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
  const constat = jour(aujourdhui);
  const sorties = new Set(mouvements?.sorties);
  /** Ce qui vient de disparaître du répertoire, y compris avec son organisation. Le reste est déjà daté. */
  const aRetirer = <E extends { id: unknown }>(existants: readonly E[], absents: readonly E[], organisation: (e: E) => string, retire: (e: E) => Date | null) => {
    const disparus = new Set(absents.map((e) => e.id));
    return existants.filter((e) => retire(e) === null && (disparus.has(e.id) || sorties.has(organisation(e))));
  };

  // --- Secteurs, exercices, clients ------------------------------------------
  const secteurs = differencier(
    (await db().lobbyisteSecteur.findMany({ select: { id: true, lobbyisteId: true, secteurId: true } })).filter((p) => duFichier.has(p.lobbyisteId)),
    lues.flatMap(({ o, lobbyisteId }) => [...new Set(o.secteurs.map(identifiantSecteur))].map((secteurId) => ({ lobbyisteId, secteurId }))),
    { existant: (p) => `${p.lobbyisteId}:${p.secteurId}`, voulu: (p) => `${p.lobbyisteId}:${p.secteurId}` },
    [],
  );
  for (const lot of tranches(secteurs.aSupprimer, TAILLE_LOT)) await db().lobbyisteSecteur.deleteMany({ where: { id: { in: lot.map((p) => p.id) } } });
  for (const lot of tranches(secteurs.aCreer, TAILLE_LOT)) await db().lobbyisteSecteur.createMany({ data: lot });

  const exercicesEnBase = await db().exerciceLobby.findMany();
  const exercices = differencier(
    exercicesEnBase.filter((e) => duFichier.has(e.lobbyisteId)),
    lues.flatMap(({ o, lobbyisteId }) => o.exercices.map((e) => ligneExercice(e, lobbyisteId))),
    { existant: (e) => String(e.id), voulu: (e) => String(e.id) },
    ['lobbyisteId', 'dateDebut', 'dateFin', 'montantLibelle', 'montantMin', 'montantMax', 'effectif', 'sansActivite', 'defautDeclaration', 'datePublication', 'retireLe'],
  );
  for (const lot of tranches(exercices.aCreer, TAILLE_LOT)) await db().exerciceLobby.createMany({ data: lot });
  await modifier(exercices.aModifier, (e, data) => db().exerciceLobby.update({ where: { id: e.id }, data }));
  const exercicesRetires = aRetirer(exercicesEnBase, exercices.aSupprimer, (e) => e.lobbyisteId, (e) => e.retireLe);
  for (const lot of tranches(exercicesRetires, TAILLE_LOT)) await db().exerciceLobby.updateMany({ where: { id: { in: lot.map((e) => e.id) } }, data: { retireLe: constat } });

  const clientsEnBase = await db().clientLobby.findMany();
  const clients = differencier(
    clientsEnBase.filter((c) => duFichier.has(c.cabinetId)),
    lues.flatMap(({ o, lobbyisteId }) =>
      o.clients.map((c) => ({
        cabinetId: lobbyisteId,
        nom: c.nom,
        identifiantNational: c.identifiantNational,
        lobbyisteId: idParIdentifiant.get(c.identifiantNational) ?? null,
        ancien: c.ancien,
        dateAjout: jour(c.dateAjout),
        dateCessation: jour(c.dateCessation),
        retireLe: null,
      })),
    ),
    { existant: (c) => `${c.cabinetId}:${c.identifiantNational}`, voulu: (c) => `${c.cabinetId}:${c.identifiantNational}` },
    ['nom', 'lobbyisteId', 'ancien', 'dateAjout', 'dateCessation', 'retireLe'],
  );
  for (const lot of tranches(clients.aCreer, TAILLE_LOT)) await db().clientLobby.createMany({ data: lot });
  await modifier(clients.aModifier, (c, data) => db().clientLobby.update({ where: { id: c.id }, data }));
  const clientsRetires = aRetirer(clientsEnBase, clients.aSupprimer, (c) => c.cabinetId, (c) => c.retireLe);
  for (const lot of tranches(clientsRetires, TAILLE_LOT)) await db().clientLobby.updateMany({ where: { id: { in: lot.map((c) => c.id) } }, data: { retireLe: constat } });

  // --- Activités ---------------------------------------------------------------
  const activites = { created: 0, updated: 0, retirees: 0 };
  if (options.includeActivites ?? true) {
    const activitesEnBase = await db().activiteLobby.findMany({ select: { id: true, lobbyisteId: true, empreinte: true, retireeLe: true } });
    const d = differencier(
      activitesEnBase.filter((a) => duFichier.has(a.lobbyisteId)),
      lues.flatMap(({ o, lobbyisteId }) => o.activites.map((a) => ({ ...ligneActivite(a, lobbyisteId), retireeLe: null, dernierePresenceLe: null }))),
      { existant: (a) => a.id, voulu: (a) => a.id },
      ['empreinte', 'retireeLe'],
    );
    for (const lot of tranches(d.aCreer, TAILLE_LOT)) await db().activiteLobby.createMany({ data: lot });
    await modifier(d.aModifier, (a, data) => db().activiteLobby.update({ where: { id: a.id }, data }));
    const retirees = aRetirer(activitesEnBase, d.aSupprimer, (a) => a.lobbyisteId, (a) => a.retireeLe);
    for (const lot of tranches(retirees, TAILLE_LOT)) await db().activiteLobby.updateMany({ where: { id: { in: lot.map((a) => a.id) } }, data: { retireeLe: constat } });
    Object.assign(activites, { created: d.aCreer.length, updated: d.aModifier.length, retirees: retirees.length });
    await recalculerActivites();
  }

  const rapport: RapportRegistre = { lobbyistes: { created: crees.length, updated: orgs.aModifier.length }, activites };
  logger.info(
    {
      ...rapport,
      sorties: mouvements?.sorties.length ?? null,
      retours: mouvements?.retours.length ?? null,
      secteurs: { ...bilan(secteurs), supprimes: secteurs.aSupprimer.length },
      exercices: { ...bilan(exercices), retires: exercicesRetires.length },
      clients: { ...bilan(clients), retires: clientsRetires.length },
    },
    'Répertoire HATVP enregistré',
  );
  return rapport;
}

/**
 * Compteur de chaque organisation, et fiches retirées à ne pas montrer : celles
 * dont le même objet est encore publié pour le même exercice (une saisie en
 * double que l'organisation a corrigée). Une fiche masquée à la main le reste.
 */
async function recalculerActivites(): Promise<void> {
  // Republiée depuis : elle n'est plus le double de personne.
  await db().$executeRaw`UPDATE activites_lobby SET masquee = NULL WHERE retiree_le IS NULL AND masquee = 'doublon'`;
  // Une recherche par fiche retirée, par l'index sur l'organisation : une
  // jointure des deux côtés durait plus d'une minute après un chargement.
  await db().$executeRaw`
    WITH retirees AS MATERIALIZED (
      SELECT a.id, a.masquee, a.lobbyiste_id, LOWER(a.objet) AS objet, e.date_debut, e.date_fin
      FROM activites_lobby a JOIN exercices_lobby e ON e.id = a.exercice_id
      WHERE a.retiree_le IS NOT NULL AND a.masquee IS DISTINCT FROM 'demande'
    ), voulu AS (
      SELECT r.id, r.masquee, CASE WHEN d.id IS NOT NULL THEN 'doublon' END AS valeur
      FROM retirees r
      LEFT JOIN LATERAL (
        SELECT a.id
        FROM activites_lobby a JOIN exercices_lobby e ON e.id = a.exercice_id
        WHERE a.lobbyiste_id = r.lobbyiste_id AND a.retiree_le IS NULL AND LOWER(a.objet) = r.objet
          AND e.date_debut = r.date_debut AND e.date_fin = r.date_fin
        LIMIT 1
      ) d ON true
    )
    UPDATE activites_lobby a SET masquee = v.valeur
    FROM voulu v
    WHERE v.id = a.id AND v.masquee IS DISTINCT FROM v.valeur`;
  await db().$executeRaw`
    UPDATE lobbyistes l
    SET nb_activites = c.nombre
    FROM (
      SELECT o.id, COUNT(a.id)::int AS nombre
      FROM lobbyistes o LEFT JOIN activites_lobby a ON a.lobbyiste_id = o.id AND a.retiree_le IS NULL
      GROUP BY o.id
    ) c
    WHERE c.id = l.id AND l.nb_activites <> c.nombre`;
}

export interface RapportImport {
  activites: number;
  exercices: number;
  clients: number;
  /** Au fichier, mais dont l'organisation n'est pas en base. */
  sansOrganisation: number;
}

/**
 * Reprend d'un ancien fichier du répertoire ce que la HATVP a retiré depuis :
 * ce qui manque en base est ajouté, daté comme retiré. Rien d'existant n'est
 * modifié. À lancer après une synchronisation, qui dit ce qui est encore publié.
 */
export async function reprendreRepertoireAncien(
  { organisations }: Repertoire,
  { jourDuFichier, constat }: { jourDuFichier: string; constat: string },
): Promise<RapportImport> {
  if (!(jourDuFichier < constat)) throw new Error(`Le fichier (${jourDuFichier}) doit précéder le constat (${constat})`);
  const enBase = await db().lobbyiste.findMany({ select: { id: true, identifiantNational: true } });
  const ids = new Map(enBase.map((l) => [l.identifiantNational, l.id]));
  const connus = async (lignes: Promise<{ id: unknown }[]>) => new Set((await lignes).map((l) => l.id));
  const activitesConnues = await connus(db().activiteLobby.findMany({ select: { id: true } }));
  const exercicesConnus = await connus(db().exerciceLobby.findMany({ select: { id: true } }));
  const clientsConnus = new Set(
    (await db().clientLobby.findMany({ select: { cabinetId: true, identifiantNational: true } })).map((c) => `${c.cabinetId}:${c.identifiantNational}`),
  );

  const retireLe = jour(constat);
  const lues = organisations.flatMap((o) => {
    const lobbyisteId = ids.get(o.identifiantNational);
    return lobbyisteId ? [{ o, lobbyisteId }] : [];
  });
  const exercices = lues.flatMap(({ o, lobbyisteId }) =>
    o.exercices.filter((e) => !exercicesConnus.has(e.id)).map((e) => ({ ...ligneExercice(e, lobbyisteId), retireLe })),
  );
  const activites = lues.flatMap(({ o, lobbyisteId }) =>
    o.activites.filter((a) => !activitesConnues.has(a.id)).map((a) => ({ ...ligneActivite(a, lobbyisteId), retireeLe: retireLe, dernierePresenceLe: jour(jourDuFichier) })),
  );
  const clients = lues.flatMap(({ o, lobbyisteId }) =>
    o.clients.filter((c) => !clientsConnus.has(`${lobbyisteId}:${c.identifiantNational}`)).map((c) => ({
      cabinetId: lobbyisteId,
      nom: c.nom,
      identifiantNational: c.identifiantNational,
      lobbyisteId: ids.get(c.identifiantNational) ?? null,
      ancien: c.ancien,
      dateAjout: jour(c.dateAjout),
      dateCessation: jour(c.dateCessation),
      retireLe,
    })),
  );

  const libelles = new Map(lues.flatMap(({ o }) => o.activites.flatMap((a) => a.domaines)).map((l) => [identifiantSecteur(l), libelleComplet(l)]));
  await db().$transaction([
    db().secteur.createMany({ data: [...libelles].map(([id, label]) => ({ id, label })), skipDuplicates: true }),
    db().exerciceLobby.createMany({ data: exercices }),
    db().activiteLobby.createMany({ data: activites }),
    db().clientLobby.createMany({ data: clients }),
  ]);
  await recalculerActivites();

  const rapport: RapportImport = {
    activites: activites.length,
    exercices: exercices.length,
    clients: clients.length,
    sansOrganisation: organisations.length - lues.length,
  };
  logger.info({ ...rapport, jourDuFichier, constat }, 'Déclarations retirées du répertoire reprises');
  return rapport;
}

/**
 * Masque, ou montre de nouveau, une fiche retirée du répertoire, sur demande de
 * rectification. Une fiche que la HATVP publie encore ne se masque pas ici.
 */
export async function masquerActivite(fiche: string, masquer: boolean): Promise<void> {
  const { count } = await db().activiteLobby.updateMany({
    where: { id: fiche, retireeLe: { not: null } },
    data: { masquee: masquer ? 'demande' : null },
  });
  if (count === 0) throw new Error(`Fiche ${fiche} inconnue, ou encore publiée par la HATVP`);
  await recalculerActivites();
  logger.info({ fiche, masquer }, 'Fiche retirée du répertoire mise à jour');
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
    retireLe: null as Date | null,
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

const bilan = (d: Difference<object, object>) => ({ crees: d.aCreer.length, modifies: d.aModifier.length });
