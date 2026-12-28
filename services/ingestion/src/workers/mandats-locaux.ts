// =============================================================================
// Mandats locaux des parlementaires (#198)
// =============================================================================
//
// Deux sources, et la seconde corrige la première :
//  1. le Répertoire national des élus (ministère de l'Intérieur), trimestriel,
//     pour toutes les fiches, en exercice et anciennes ;
//  2. `ODSEN_MANDAT_LOCAL` (Sénat), pour les seuls sénateurs en exercice.
//
// Un mandat présumé fini (`reservesDesParlementaires`) est gardé en base avec le
// motif, et n'est pas publié.
//
// Les 80 Mo du répertoire ne sont relus que si l'un de ses fichiers change, ou
// si nos fiches changent (un suppléant qui arrive, un sortant). Le fichier du
// Sénat (550 Ko) est relu à chaque passage.
//
// Un mandat absent d'une nouvelle version du répertoire est clos (`disparu_le`),
// pas effacé. La date est celle du fichier : le répertoire ne dit pas quand le
// mandat a pris fin.
// =============================================================================

import fs from 'fs';
import os from 'os';
import path from 'path';
import { Prisma, PrismaClient } from '@prisma/client';

import { logger } from '../utils/logger';
import { downloadWithRetry } from '../utils/download';
import { empreinte } from '../utils/empreinte';
import { differencier, tranches } from '../utils/synchro-differentielle';
import { lireFichierRne, lireParlementairesRne, resoudreRessourcesRne } from '../sources/repertoire-elus/rne-client';
import {
  cleMandat,
  estFonctionExecutive,
  FICHIERS_RNE_PARLEMENTAIRES,
  regrouperPersonnes,
  trouverParlementaire,
  type FamilleMandat,
  type FichierRne,
  type IdentiteRne,
  type LigneRne,
  type RoleMandat,
} from '../sources/repertoire-elus/rne';
import { clefDate, normaliserIdentite } from '../sources/senatoriales/rattachement';
import { chargerMandatsLocauxSenat, ecartAvecSenat, type EcartSenat, type MandatLocalSenat } from '../sources/senat/mandats-locaux-senat';

// Créé au premier usage : `sync.ts` importe ce module, et les tests qui
// importent `sync.ts` n'ont pas à démarrer un moteur Prisma de plus.
let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

/** À changer quand la lecture change : fait relire le répertoire même inchangé. */
const VERSION_LECTURE = 1;

/** Les fichiers des députés et des sénateurs : le nom que le répertoire leur donne. */
const FICHIERS_PARLEMENT = ['dep', 'sen'] as const;
const TOUS_LES_FICHIERS = [...FICHIERS_RNE_PARLEMENTAIRES, ...FICHIERS_PARLEMENT];
type Fichier = (typeof TOUS_LES_FICHIERS)[number];

/**
 * Part des mandats en cours qui peut disparaître d'une version à l'autre. Un
 * renouvellement général en emporte beaucoup ; plus de la moitié d'un coup
 * vient plutôt d'un fichier tronqué ou d'une colonne renommée.
 */
const DISPARITIONS_MAX = 0.5;

const TAILLE_LOT = 500;

export interface PersonneSuivie {
  id: string;
  slug: string;
  nom: string;
  prenom: string;
  dateNaissance: Date | null;
  chambre: string;
  actif: boolean;
  sourceId: string | null;
  /** Début du mandat parlementaire en cours, `null` pour un ancien. */
  debutSiege: Date | null;
}

export type Reserve = EcartSenat | 'anterieur_au_siege';

export interface MandatVoulu {
  parlementaireId: string;
  cle: string;
  famille: string;
  role: string;
  libelle: string;
  lieu: string | null;
  codeCollectivite: string | null;
  dateDebut: Date | null;
  sourceDate: Date;
  confiance: string;
  disparuLe: Date | null;
  reserve: string | null;
}

const CHAMPS = [
  'famille', 'role', 'libelle', 'lieu', 'codeCollectivite', 'dateDebut', 'sourceDate', 'confiance', 'disparuLe', 'reserve',
] as const;

export interface RapportMandatsLocauxParlementaires {
  /** Empreinte des fichiers et des fiches lus : la même au passage suivant dispense de relire le répertoire. */
  version: string;
  /** Faux si ni le répertoire ni nos fiches n'ont changé : seul le Sénat a été relu. */
  repertoireRelu: boolean;
  /** Date de chaque fichier du répertoire */
  dates: Record<string, string>;
  fiches: { total: number; niveauA: number; niveauB: number; sansMandat: number };
  /** Rapprochements par un nom ou un prénom écrit autrement, à relire */
  aRelire: string[];
  /** Même nom et même date de naissance qu'un élu local, mais écartés : rien n'est affiché */
  ecartes: string[];
  mandatsEnCours: number;
  /** Mandats du répertoire présumés finis : gardés en base avec leur motif, pas publiés */
  reserves: string[];
  /** Parlementaires en exercice publiés avec une fonction interdite de cumul, à relire */
  cumuls: string[];
  ecritures: { crees: number; modifies: number; clos: number; inchanges: number };
  simulation: boolean;
}

const enDate = (j: string): Date => new Date(`${j}T00:00:00Z`);

/** Les mandats que le répertoire donne à nos fiches. Pur : ni réseau, ni base. */
export function mandatsVoulus(
  personnes: readonly PersonneSuivie[],
  lignes: readonly (LigneRne & { sourceDate: string })[],
  parlementairesRne: readonly IdentiteRne[],
): { voulus: MandatVoulu[]; fiches: RapportMandatsLocauxParlementaires['fiches']; aRelire: string[]; ecartes: string[] } {
  const index = regrouperPersonnes([...lignes]);
  const dates = new Map<LigneRne, string>(lignes.map((l) => [l, l.sourceDate]));
  const fiches = { total: personnes.length, niveauA: 0, niveauB: 0, sansMandat: 0 };
  const voulus: MandatVoulu[] = [];
  const aRelire: string[] = [];
  const ecartes: string[] = [];

  // Deux fiches pour une même personne du répertoire : l'une des deux est un
  // homonyme né le même jour, ou un doublon chez nous. On ne tranche pas.
  const trouvees = personnes.map((p) => ({ p, r: trouverParlementaire(p, index, parlementairesRne) }));
  const parPersonneRne = new Map<object, number>();
  for (const { r } of trouvees) if (r) parPersonneRne.set(r.personne, (parPersonneRne.get(r.personne) ?? 0) + 1);

  for (const { p, r } of trouvees) {
    if (!r || parPersonneRne.get(r.personne)! > 1) {
      fiches.sansMandat++;
      const homonymes = r ? [r.personne] : index.get(`${normaliserIdentite(p.nom)}|${clefDate(p.dateNaissance)}`);
      if (homonymes) ecartes.push(`${p.slug} : ${homonymes.map((h) => `${h.prenom} ${h.nom}, ${h.mandats[0]!.libelle}`).join(' ; ')}`);
      continue;
    }
    if (r.confiance === 'A') fiches.niveauA++;
    else {
      fiches.niveauB++;
      aRelire.push(`${p.slug} : ${r.personne.prenom} ${r.personne.nom}, ${r.personne.mandats[0]!.libelle}`);
    }
    const vus = new Set<string>();
    for (const l of r.personne.lignes) {
      const cle = cleMandat(l.exercice);
      if (vus.has(cle)) continue;
      vus.add(cle);
      voulus.push({
        parlementaireId: p.id,
        cle,
        famille: l.exercice.famille,
        role: l.exercice.role,
        libelle: l.mandat.libelle,
        lieu: l.exercice.lieu,
        codeCollectivite: l.exercice.code,
        dateDebut: l.mandat.depuis ? enDate(l.mandat.depuis) : null,
        sourceDate: enDate(dates.get(l)!),
        confiance: r.confiance,
        disparuLe: null,
        reserve: null,
      });
    }
  }
  return { voulus, fiches, aRelire, ecartes };
}

/**
 * Pourquoi un mandat du répertoire ne se publie pas, pour un parlementaire en
 * exercice. Recalculé à chaque passage : posé, corrigé ou levé.
 *
 * Le répertoire a des mois de retard sur les démissions, et la loi impose à un
 * élu qui devient parlementaire de quitter ses fonctions exécutives locales sous
 * trente jours (code électoral, art. LO 141-1 et LO 151). Donc :
 *  - sénateur : le Sénat tient la liste à jour, il tranche ;
 *  - député : aucune seconde source. Une fonction plus ancienne que le siège est
 *    présumée quittée. Une fonction prise PENDANT le mandat est le cumul que la
 *    loi permet tant que l'élection locale est contestée : elle se publie.
 */
export function reservesDesParlementaires<
  M extends Pick<MandatVoulu, 'parlementaireId' | 'famille' | 'role' | 'lieu' | 'disparuLe' | 'dateDebut'>,
>(
  mandats: readonly M[],
  personnes: ReadonlyMap<string, PersonneSuivie>,
  duSenat: ReadonlyMap<string, MandatLocalSenat[]>,
): (M & { reserve: Reserve | null })[] {
  return mandats.map((m) => {
    const p = personnes.get(m.parlementaireId);
    if (!p?.actif || m.disparuLe) return { ...m, reserve: null };
    const exercice = { famille: m.famille as FamilleMandat, role: m.role as RoleMandat, lieu: m.lieu };
    if (p.chambre === 'senat') {
      return { ...m, reserve: ecartAvecSenat(exercice, (p.sourceId && duSenat.get(p.sourceId)) || []) };
    }
    const pendantLeSiege = m.dateDebut && p.debutSiege && m.dateDebut >= p.debutSiege;
    return { ...m, reserve: estFonctionExecutive(exercice) && !pendantLeSiege ? 'anterieur_au_siege' : null };
  });
}

/** Lit les fichiers du répertoire, du disque ou de data.gouv. */
async function lireRepertoire(
  ressources: readonly { fichier: Fichier; url: string; modifieeLe: string }[],
  dossier: string | undefined,
  dates: Set<string>,
): Promise<{ lignes: (LigneRne & { sourceDate: string })[]; parlementaires: IdentiteRne[] }> {
  const temporaire = dossier ? null : await fs.promises.mkdtemp(path.join(os.tmpdir(), 'rne-parlementaires-'));
  const racine = dossier ?? temporaire!;
  try {
    const lignes: (LigneRne & { sourceDate: string })[] = [];
    const parlementaires: IdentiteRne[] = [];
    for (const { fichier, url, modifieeLe } of ressources) {
      const chemin = path.join(racine, `${fichier}.csv`);
      if (temporaire) await downloadWithRetry(url, chemin);
      if (fichier === 'dep' || fichier === 'sen') {
        parlementaires.push(...(await lireParlementairesRne(chemin, dates)));
      } else {
        const lues = await lireFichierRne(chemin, fichier as FichierRne, dates);
        for (const l of lues) lignes.push({ ...l, sourceDate: modifieeLe });
      }
    }
    return { lignes, parlementaires };
  } finally {
    if (temporaire) await fs.promises.rm(temporaire, { recursive: true, force: true });
  }
}

/**
 * Met à jour les mandats locaux de toutes les fiches.
 *
 * `versionPrecedente` : la `version` rendue par le passage précédent ; la même
 * dispense de relire le répertoire. `dossier` : fichiers `<fichier>.csv` déjà
 * téléchargés. `simulation` : tout est calculé et compté, rien n'est écrit.
 */
export async function syncMandatsLocaux(
  options: { versionPrecedente?: string | null; dossier?: string; simulation?: boolean; autoriserDisparitions?: boolean } = {},
): Promise<RapportMandatsLocauxParlementaires> {
  const [ressources, duSenat, fiches] = await Promise.all([
    resoudreRessourcesRne<Fichier>(TOUS_LES_FICHIERS),
    chargerMandatsLocauxSenat(),
    db().parlementaire.findMany({
      select: {
        id: true, slug: true, nom: true, prenom: true, dateNaissance: true, chambre: true, actif: true, sourceId: true,
        mandatsParlementaires: { where: { dateFin: null }, select: { chambre: true, dateDebut: true }, orderBy: { dateDebut: 'asc' } },
      },
      orderBy: { id: 'asc' },
    }),
  ]);
  const personnes: PersonneSuivie[] = fiches.map(({ mandatsParlementaires, ...p }) => ({
    ...p,
    debutSiege: p.actif ? mandatsParlementaires.find((m) => m.chambre === p.chambre)?.dateDebut ?? null : null,
  }));
  const datees = ressources.map((r) => {
    if (!r.modifieeLe) throw new Error(`Répertoire des élus : fichier « ${r.fichier} » sans date`);
    return { ...r, modifieeLe: r.modifieeLe };
  });
  const parId = new Map<string, PersonneSuivie>(personnes.map((p) => [p.id, p]));
  const slug = (id: string) => parId.get(id)?.slug ?? id;
  const version = empreinte({
    lecture: VERSION_LECTURE,
    fichiers: datees.map((r) => r.url),
    fiches: personnes.map((p) => [p.id, p.nom, p.prenom, clefDate(p.dateNaissance)]),
  });
  const repertoireRelu = !!options.dossier || version !== options.versionPrecedente;

  const existants = await db().mandatLocal.findMany();
  const cle = (m: { parlementaireId: string; cle: string }) => `${m.parlementaireId}|${m.cle}`;

  let mandats: MandatVoulu[];
  let lus: Pick<RapportMandatsLocauxParlementaires, 'fiches' | 'aRelire' | 'ecartes'>;
  if (repertoireRelu) {
    const jours = new Set(personnes.map((p) => clefDate(p.dateNaissance)).filter((d): d is string => d !== null));
    const { lignes, parlementaires } = await lireRepertoire(datees, options.dossier, jours);
    const { voulus, ...reste } = mandatsVoulus(personnes, lignes, parlementaires);
    lus = reste;

    // Absents du répertoire : clos à la date de ses fichiers, ou déjà clos.
    const presents = new Set(voulus.map(cle));
    const dateRepertoire = enDate(datees.find((r) => r.fichier === 'mai')!.modifieeLe);
    const disparus = existants.filter((e) => !presents.has(cle(e)));
    const nouveaux = disparus.filter((e) => !e.disparuLe).length;
    const enCours = existants.filter((e) => !e.disparuLe).length;
    if (nouveaux > Math.max(50, enCours * DISPARITIONS_MAX) && !options.autoriserDisparitions) {
      throw new Error(
        `Répertoire des élus : ${nouveaux} mandats sur ${enCours} ont disparu, rien n'est écrit. ` +
          'Fichier tronqué ? Après un renouvellement général : --autoriser-disparitions',
      );
    }
    mandats = [...voulus, ...disparus.map((e) => ({ ...e, disparuLe: e.disparuLe ?? dateRepertoire }))];
  } else {
    mandats = existants;
    const parConfiance = (c: string) => new Set(existants.filter((e) => !e.disparuLe && e.confiance === c).map((e) => e.parlementaireId)).size;
    const [niveauA, niveauB] = [parConfiance('A'), parConfiance('B')];
    lus = { fiches: { total: personnes.length, niveauA, niveauB, sansMandat: personnes.length - niveauA - niveauB }, aRelire: [], ecartes: [] };
  }

  const finals = reservesDesParlementaires(mandats, parId, duSenat);
  const d = differencier(existants, finals, { existant: cle, voulu: cle }, CHAMPS);
  const enCours = finals.filter((m) => !m.disparuLe);
  const rapport: RapportMandatsLocauxParlementaires = {
    version,
    repertoireRelu,
    dates: Object.fromEntries(datees.map((r) => [r.fichier, r.modifieeLe])),
    ...lus,
    mandatsEnCours: enCours.length,
    reserves: enCours.filter((m) => m.reserve).map((m) => `${slug(m.parlementaireId)} : ${m.libelle} (${m.reserve})`).sort(),
    cumuls: enCours
      .filter((m) => !m.reserve && parId.get(m.parlementaireId)?.actif)
      .filter((m) => estFonctionExecutive({ famille: m.famille as FamilleMandat, role: m.role as RoleMandat }))
      .map((m) => `${slug(m.parlementaireId)} : ${m.libelle}`)
      .sort(),
    ecritures: {
      crees: d.aCreer.length,
      modifies: d.aModifier.filter(({ existant, voulu }) => !(voulu.disparuLe && !existant.disparuLe)).length,
      clos: d.aModifier.filter(({ existant, voulu }) => voulu.disparuLe && !existant.disparuLe).length,
      inchanges: d.inchanges,
    },
    simulation: !!options.simulation,
  };

  if (!options.simulation) {
    const donnees = (m: MandatVoulu): Omit<Prisma.MandatLocalCreateManyInput, 'parlementaireId' | 'cle'> => ({
      famille: m.famille, role: m.role, libelle: m.libelle, lieu: m.lieu, codeCollectivite: m.codeCollectivite,
      dateDebut: m.dateDebut, sourceDate: m.sourceDate, confiance: m.confiance, disparuLe: m.disparuLe, reserve: m.reserve,
    });
    await db().$transaction(async (tx) => {
      for (const lot of tranches(d.aCreer, TAILLE_LOT)) {
        await tx.mandatLocal.createMany({ data: lot.map((m) => ({ parlementaireId: m.parlementaireId, cle: m.cle, ...donnees(m) })) });
      }
      for (const { existant, voulu } of d.aModifier) {
        await tx.mandatLocal.update({ where: { id: existant.id }, data: donnees(voulu) });
      }
    }, { maxWait: 30_000, timeout: 5 * 60_000 });
  }

  logger.info(
    { ...rapport, aRelire: rapport.aRelire.length, ecartes: rapport.ecartes.length, reserves: rapport.reserves.length, cumuls: rapport.cumuls.length },
    rapport.simulation ? 'Mandats locaux des parlementaires : simulation' : 'Mandats locaux des parlementaires à jour',
  );
  return rapport;
}

/**
 * Fonction locale à mettre en avant : maire d'une commune, présidence d'un
 * département, d'une région ou d'une collectivité à statut particulier. Même
 * règle que `fonctionsLocalesEnVue` du site (`apps/web/lib/mandats-locaux.ts`).
 */
export function estFonctionLocaleEnVue(m: { famille: string; role: string }): boolean {
  return (m.role === 'maire' && m.famille === 'commune')
    || (m.role === 'president' && ['departement', 'region', 'collectivite'].includes(m.famille));
}

export interface MandatLocalEnCours {
  famille: string;
  role: string;
  libelle: string;
  /** Début du mandat en cours. */
  dateDebut: Date | null;
  reserve: string | null;
}

/**
 * Tous les mandats locaux que le répertoire donne en cours, par fiche, pour
 * vérifier un « conseiller municipal depuis 2014 ». Ceux qu'une réserve retient
 * y sont, sauf ceux que le Sénat dit finis : dans le doute, le texte passe.
 */
export async function chargerMandatsLocauxEnCours(
  prisma: Pick<PrismaClient, 'mandatLocal'>,
): Promise<Map<string, MandatLocalEnCours[]>> {
  const lignes = await prisma.mandatLocal.findMany({
    where: { disparuLe: null, OR: [{ reserve: null }, { reserve: { not: 'termine_senat' } }] },
    select: { parlementaireId: true, famille: true, role: true, libelle: true, dateDebut: true, reserve: true },
    orderBy: [{ parlementaireId: 'asc' }, { cle: 'asc' }],
  });
  const parFiche = new Map<string, MandatLocalEnCours[]>();
  for (const { parlementaireId, ...m } of lignes) {
    parFiche.set(parlementaireId, [...(parFiche.get(parlementaireId) ?? []), m]);
  }
  return parFiche;
}

/**
 * Les fonctions locales publiées et en vue, par fiche : dans le prompt de la
 * fiche IA et dans son empreinte. Les autres mandats n'entrent pas dans
 * l'empreinte : le prompt les demande au présent sans date, que `defautsDatesMandats`
 * relève une fois le mandat fini, ou en faits datés (« élu en 2026 »), qui restent vrais.
 */
export async function chargerFonctionsLocalesEnVue(
  prisma: Pick<PrismaClient, 'mandatLocal'>,
): Promise<Map<string, { cle: string; libelle: string }[]>> {
  const lignes = await prisma.mandatLocal.findMany({
    where: { disparuLe: null, reserve: null, role: { in: ['maire', 'president'] } },
    select: { parlementaireId: true, cle: true, famille: true, role: true, libelle: true },
    orderBy: [{ parlementaireId: 'asc' }, { cle: 'asc' }],
  });
  const parFiche = new Map<string, { cle: string; libelle: string }[]>();
  for (const { parlementaireId, cle, libelle, ...m } of lignes) {
    if (!estFonctionLocaleEnVue(m)) continue;
    parFiche.set(parlementaireId, [...(parFiche.get(parlementaireId) ?? []), { cle, libelle }]);
  }
  return parFiche;
}
