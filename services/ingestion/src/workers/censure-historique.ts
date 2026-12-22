// =============================================================================
// Worker — 49.3 et motions de censure historiques (1959-2017)
// =============================================================================
//
// Charge les deux fichiers du dépôt (`sources/censure-historique/`) dans
// `engagements_responsabilite` et `motions_censure`, une fois au déploiement
// puis seulement après correction d'un fichier. Jamais la nuit.
//
// Deux écrivains, deux périmètres disjoints (SPEC-HISTORIQUE-GOUVERNEMENTS.md,
// D19.3) :
// - la nuit (`sync-bilan-gouvernement`) n'écrit que les recours qui ont un
//   `dossierId` et les motions qui ont un `scrutinId` ;
// - ce chargeur n'écrit, ne lit pour comparaison et ne supprime QUE les lignes
//   qui portent une `cle` (`cle: { not: null }`), ne pose jamais `dossierId`, et
//   refuse toute ligne après `FIN_CENSURE_HISTORIQUE`. Il pose le `scrutinId`
//   d'une motion dont le scrutin est en base (14e législature, #188) : la nuit
//   ne lit que les motions sans `cle`.
// =============================================================================

import { PrismaClient, type Prisma } from '@prisma/client';
import { lireDossiersAN14 } from '../sources/assemblee-nationale/dossiers-an-historiques';
import { lireCensureHistorique } from '../sources/censure-historique/fichiers';
import {
  FIN_CENSURE_HISTORIQUE,
  validerCensureHistorique,
  type CensureHistorique,
} from '../sources/censure-historique/historique';
import { differencier } from '../utils/synchro-differentielle';
import { logger } from '../utils/logger';
import {
  PROCEDURE_ENGAGEMENT,
  actesDossier,
  chargerPostes,
  dossiersDesTextes,
  gouvernementALaDate,
  refTexte,
  type GouvernementRef,
} from './bilan-gouvernement';

const prisma = new PrismaClient();

// =============================================================================
// Calculs purs
// =============================================================================

export interface PosteRefCensure {
  id: string;
  gouvernementId: string;
  rangProtocolaire: number;
  nom: string;
  /** YYYY-MM-DD */
  dateDebut: string;
  dateFin: string | null;
}

const contient = (p: { dateDebut: string; dateFin: string | null }, jour: string): boolean =>
  p.dateDebut <= jour && (p.dateFin === null || jour <= p.dateFin);

const dateUtc = (iso: string): Date => new Date(`${iso}T00:00:00Z`);

/**
 * Le poste de Premier ministre du gouvernement en fonction ce jour-là : rang
 * protocolaire 1 du gouvernement du jour (`gouvernementALaDate` ; le jour d'une
 * passation, le nouveau).
 */
export function premierMinistreALaDate(
  postes: readonly PosteRefCensure[],
  gouvernements: readonly GouvernementRef[],
  jour: string,
): { gouvernementId: string; posteId: string; nom: string } | null {
  const g = gouvernementALaDate(gouvernements, jour);
  if (!g) return null;
  const rangUn = postes.filter((p) => p.gouvernementId === g.id && p.rangProtocolaire === 1);
  const poste =
    rangUn
      .filter((p) => contient(p, jour))
      .sort((a, b) => a.dateDebut.localeCompare(b.dateDebut) || a.id.localeCompare(b.id))[0] ??
    [...rangUn].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut) || a.id.localeCompare(b.id))[0];
  return poste ? { gouvernementId: g.id, posteId: poste.id, nom: poste.nom } : null;
}

function dernierMot(nom: string): string {
  const mots = nom
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, ' ')
    .replace(/[^a-z0-9-\s]/g, ' ')
    .split(/\s+/)
    .filter((m) => m.length > 0 && m !== 'de');
  return mots[mots.length - 1] ?? '';
}

/**
 * Le nom publié par la liste correspond-il au Premier ministre du jour ?
 * Comparaison du dernier mot normalisé (sans accents ni casse, apostrophes
 * et « de » ignorés).
 */
export function memePremierMinistre(publie: string, nomPoste: string): boolean {
  const a = dernierMot(publie);
  const b = dernierMot(nomPoste);
  return a.length > 0 && a === b;
}

export interface EngagementVouluHistorique {
  cle: string;
  posteId: string;
  date: Date;
  texteTitre: string;
  dossierTexteId: string | null;
}

export interface MotionVoulueHistorique {
  cle: string;
  gouvernementId: string;
  alinea: 2 | 3;
  engagementCle: string | null;
  premierSignataire: string | null;
  date: Date;
  dateDepot: Date | null;
  pour: number;
  majoriteRequise: number;
  adoptee: boolean;
  objet: string | null;
  nombreSignataires: number | null;
}

/** Scrutin de l'Assemblée sur une motion de censure, d'avant juin 2017. */
export interface ScrutinMotionHistorique {
  id: string;
  /** YYYY-MM-DD */
  jour: string;
  pour: number;
}

/**
 * Le scrutin de chaque motion historique dont le vote est en base (14e
 * législature) : même jour, mêmes voix pour. Un seul candidat de part et
 * d'autre, sinon aucun lien plutôt qu'un lien au hasard.
 */
export function scrutinsDesMotionsHistoriques(
  motions: ReadonlyArray<{ cle: string; date: Date; pour: number }>,
  scrutins: readonly ScrutinMotionHistorique[],
): Map<string, string> {
  const cleDe = (jour: string, pour: number) => `${jour}|${pour}`;
  const scrutinsParCle = new Map<string, string[]>();
  for (const s of scrutins) scrutinsParCle.set(cleDe(s.jour, s.pour), [...(scrutinsParCle.get(cleDe(s.jour, s.pour)) ?? []), s.id]);
  const motionsParCle = new Map<string, string[]>();
  for (const m of motions) {
    const k = cleDe(m.date.toISOString().slice(0, 10), m.pour);
    motionsParCle.set(k, [...(motionsParCle.get(k) ?? []), m.cle]);
  }
  const resultat = new Map<string, string>();
  for (const [k, cles] of motionsParCle) {
    const ids = scrutinsParCle.get(k) ?? [];
    if (cles.length === 1 && ids.length === 1) resultat.set(cles[0]!, ids[0]!);
  }
  return resultat;
}

export interface AnomaliesCensureHistorique {
  sansPremierMinistre: string[];
  nomDifferent: string[];
}

/** Calcule les lignes voulues ; anomalies au lieu d'exceptions. */
export function calculerCensureHistorique(
  h: CensureHistorique,
  postes: readonly PosteRefCensure[],
  gouvernements: readonly GouvernementRef[],
  textesValls: ReadonlyMap<string, string> = new Map(),
): {
  engagements: EngagementVouluHistorique[];
  motions: MotionVoulueHistorique[];
  anomalies: AnomaliesCensureHistorique;
} {
  const engagements: EngagementVouluHistorique[] = [];
  const motions: MotionVoulueHistorique[] = [];
  const anomalies: AnomaliesCensureHistorique = { sansPremierMinistre: [], nomDifferent: [] };

  for (const e of h.engagements) {
    const pm = premierMinistreALaDate(postes, gouvernements, e.date);
    if (!pm) {
      anomalies.sansPremierMinistre.push(e.cle);
      continue;
    }
    if (!memePremierMinistre(e.premierMinistre, pm.nom)) {
      anomalies.nomDifferent.push(e.cle);
      continue;
    }
    engagements.push({
      cle: e.cle,
      posteId: pm.posteId,
      date: dateUtc(e.date),
      texteTitre: e.texteTitre,
      dossierTexteId: textesValls.get(e.date) ?? null,
    });
    for (const m of e.motions) {
      const g = gouvernementALaDate(gouvernements, m.dateVote);
      if (!g) {
        anomalies.sansPremierMinistre.push(m.cle);
        continue;
      }
      motions.push({
        cle: m.cle,
        gouvernementId: g.id,
        alinea: 3,
        engagementCle: e.cle,
        premierSignataire: null,
        date: dateUtc(m.dateVote),
        dateDepot: m.dateDepot ? dateUtc(m.dateDepot) : null,
        pour: m.pour,
        majoriteRequise: m.majoriteRequise,
        adoptee: m.adoptee,
        objet: null,
        nombreSignataires: null,
      });
    }
  }

  for (const m of h.motionsSpontanees) {
    const pm = premierMinistreALaDate(postes, gouvernements, m.dateVote);
    if (!pm) {
      anomalies.sansPremierMinistre.push(m.cle);
      continue;
    }
    if (!memePremierMinistre(m.premierMinistre, pm.nom)) {
      anomalies.nomDifferent.push(m.cle);
      continue;
    }
    motions.push({
      cle: m.cle,
      gouvernementId: pm.gouvernementId,
      alinea: 2,
      engagementCle: null,
      premierSignataire: m.premierSignataire,
      date: dateUtc(m.dateVote),
      dateDepot: m.dateDepot ? dateUtc(m.dateDepot) : null,
      pour: m.pour,
      majoriteRequise: m.majoriteRequise,
      adoptee: m.adoptee,
      objet: m.objet,
      nombreSignataires: m.nombreSignataires,
    });
  }

  return { engagements, motions, anomalies };
}

// =============================================================================
// Textes des recours de la 14e législature (Valls)
// =============================================================================

/**
 * Associe la date de chaque recours au 49.3 de la 14e législature (Valls) au
 * dossier législatif du texte visé, depuis l'archive des dossiers de la 14e.
 */
export async function textesDesRecoursValls(zip: string): Promise<Map<string, string>> {
  const dossiers = await lireDossiersAN14({ zip });
  const refParDate = new Map<string, string>();
  for (const d of dossiers) {
    if (d.procedureParlementaire?.code !== PROCEDURE_ENGAGEMENT) continue;
    const dgvt = actesDossier(d).find((a) => /-DGVT$/.test(a.code) && a.date);
    const ref = dgvt?.textesAssocies[0];
    if (dgvt?.date && ref) refParDate.set(dgvt.date, ref);
  }
  if (refParDate.size === 0) return new Map();
  const dossiersTextes = await dossiersDesTextes([...new Set(refParDate.values())], 14);
  const resultat = new Map<string, string>();
  for (const [date, ref] of refParDate) {
    const dossierId = dossiersTextes.get(refTexte(ref));
    if (dossierId) resultat.set(date, dossierId);
  }
  return resultat;
}

// =============================================================================
// Lecture et écriture
// =============================================================================

export interface CompteursCensure {
  lus: number;
  crees: number;
  modifies: number;
  supprimes: number;
  inchanges: number;
}

export interface RapportCensureHistorique {
  engagements: CompteursCensure;
  motions: CompteursCensure;
  textesValls: number;
  /** Motions reliées à leur scrutin (celles de la 14e, une fois ses scrutins chargés). */
  motionsAvecScrutin: number;
  dryRun: boolean;
}

const compte = (
  lus: number,
  d: { aCreer: unknown[]; aModifier: unknown[]; aSupprimer: unknown[]; inchanges: number },
): CompteursCensure => ({
  lus,
  crees: d.aCreer.length,
  modifies: d.aModifier.length,
  supprimes: d.aSupprimer.length,
  inchanges: d.inchanges,
});

function avecCle<T extends { cle: string | null }>(ligne: T): ligne is T & { cle: string } {
  return ligne.cle !== null;
}

type ClientCensure = Pick<Prisma.TransactionClient, 'engagementResponsabilite' | 'motionCensure'>;

const CHAMPS_ENGAGEMENT = ['posteId', 'date', 'texteTitre', 'dossierTexteId'] as const;
const CHAMPS_MOTION = [
  'scrutinId',
  'gouvernementId',
  'alinea',
  'engagementId',
  'premierSignataire',
  'date',
  'dateDepot',
  'pour',
  'majoriteRequise',
  'adoptee',
  'objet',
  'nombreSignataires',
] as const;

async function ecrire(
  client: ClientCensure,
  engagements: readonly EngagementVouluHistorique[],
  motions: readonly MotionVoulueHistorique[],
  scrutinDeMotion: ReadonlyMap<string, string>,
  dryRun: boolean,
): Promise<{ engagements: CompteursCensure; motions: CompteursCensure }> {
  // --- Engagements -----------------------------------------------------------
  const engagementsExistants = (
    await client.engagementResponsabilite.findMany({
      where: { cle: { not: null } },
      select: { id: true, cle: true, posteId: true, date: true, texteTitre: true, dossierTexteId: true },
    })
  ).filter(avecCle);

  const de = differencier(
    engagementsExistants,
    engagements,
    { existant: (e) => e.cle, voulu: (e) => e.cle },
    CHAMPS_ENGAGEMENT,
  );

  if (!dryRun) {
    if (de.aSupprimer.length > 0) {
      await client.engagementResponsabilite.deleteMany({
        where: { id: { in: de.aSupprimer.map((e) => e.id) } },
      });
    }
    for (const { existant, voulu } of de.aModifier) {
      await client.engagementResponsabilite.update({
        where: { id: existant.id },
        data: {
          posteId: voulu.posteId,
          date: voulu.date,
          texteTitre: voulu.texteTitre,
          dossierTexteId: voulu.dossierTexteId,
        },
      });
    }
    if (de.aCreer.length > 0) {
      await client.engagementResponsabilite.createMany({
        data: de.aCreer.map((e) => ({
          cle: e.cle,
          posteId: e.posteId,
          date: e.date,
          texteTitre: e.texteTitre,
          dossierTexteId: e.dossierTexteId,
        })),
      });
    }
  }

  // --- Motions ---------------------------------------------------------------
  const idEngagement = dryRun
    ? new Map<string, string>([
        ...engagementsExistants.map((e): [string, string] => [e.cle, e.id]),
        ...de.aCreer.map((e): [string, string] => [e.cle, `a-creer:${e.cle}`]),
      ])
    : new Map<string, string>(
        (
          await client.engagementResponsabilite.findMany({
            where: { cle: { not: null } },
            select: { id: true, cle: true },
          })
        )
          .filter(avecCle)
          .map((e) => [e.cle, e.id]),
      );

  const motionsVoulues = motions.map((m) => ({
    cle: m.cle,
    scrutinId: scrutinDeMotion.get(m.cle) ?? null,
    gouvernementId: m.gouvernementId,
    alinea: m.alinea,
    engagementId: m.engagementCle ? idEngagement.get(m.engagementCle) ?? null : null,
    premierSignataire: m.premierSignataire,
    date: m.date,
    dateDepot: m.dateDepot,
    pour: m.pour,
    majoriteRequise: m.majoriteRequise,
    adoptee: m.adoptee,
    objet: m.objet,
    nombreSignataires: m.nombreSignataires,
  }));

  const motionsExistantes = (
    await client.motionCensure.findMany({
      where: { cle: { not: null } },
      select: {
        id: true,
        cle: true,
        scrutinId: true,
        gouvernementId: true,
        alinea: true,
        engagementId: true,
        premierSignataire: true,
        date: true,
        dateDepot: true,
        pour: true,
        majoriteRequise: true,
        adoptee: true,
        objet: true,
        nombreSignataires: true,
      },
    })
  ).filter(avecCle);

  const dm = differencier(
    motionsExistantes,
    motionsVoulues,
    { existant: (m) => m.cle, voulu: (m) => m.cle },
    CHAMPS_MOTION,
  );

  if (!dryRun) {
    if (dm.aSupprimer.length > 0) {
      await client.motionCensure.deleteMany({
        where: { id: { in: dm.aSupprimer.map((m) => m.id) } },
      });
    }
    for (const { existant, voulu } of dm.aModifier) {
      await client.motionCensure.update({
        where: { id: existant.id },
        data: {
          scrutinId: voulu.scrutinId,
          gouvernementId: voulu.gouvernementId,
          alinea: voulu.alinea,
          engagementId: voulu.engagementId,
          premierSignataire: voulu.premierSignataire,
          date: voulu.date,
          dateDepot: voulu.dateDepot,
          pour: voulu.pour,
          majoriteRequise: voulu.majoriteRequise,
          adoptee: voulu.adoptee,
          objet: voulu.objet,
          nombreSignataires: voulu.nombreSignataires,
        },
      });
    }
    if (dm.aCreer.length > 0) {
      await client.motionCensure.createMany({ data: dm.aCreer });
    }
  }

  return {
    engagements: compte(engagements.length, de),
    motions: compte(motions.length, dm),
  };
}

export async function syncCensureHistorique(
  options: { dryRun?: boolean; archiveAN14?: string } = {},
): Promise<RapportCensureHistorique> {
  const dryRun = options.dryRun ?? false;

  const donnees = lireCensureHistorique();
  const defauts = validerCensureHistorique(donnees);
  if (defauts.length > 0) {
    throw new Error(`Censure historique refusée (${defauts.length} défauts) : ${defauts.join(' ; ')}`);
  }

  const { postes, gouvernements } = await chargerPostes();
  const textesValls = options.archiveAN14 ? await textesDesRecoursValls(options.archiveAN14) : new Map<string, string>();
  const { engagements, motions, anomalies } = calculerCensureHistorique(donnees, postes, gouvernements, textesValls);

  const erreurs: string[] = [];
  if (anomalies.sansPremierMinistre.length > 0) {
    erreurs.push(`sans Premier ministre (${anomalies.sansPremierMinistre.length}) : ${anomalies.sansPremierMinistre.join(', ')}`);
  }
  if (anomalies.nomDifferent.length > 0) {
    erreurs.push(`Premier ministre différent (${anomalies.nomDifferent.length}) : ${anomalies.nomDifferent.join(', ')}`);
  }
  if (erreurs.length > 0) {
    throw new Error(`Censure historique refusée : ${erreurs.join(' ; ')}`);
  }

  const limite = dateUtc(FIN_CENSURE_HISTORIQUE);
  const horsPeriode = [
    ...engagements.filter((e) => e.date > limite).map((e) => e.cle),
    ...motions.filter((m) => m.date > limite || (m.dateDepot !== null && m.dateDepot > limite)).map((m) => m.cle),
  ];
  if (horsPeriode.length > 0) {
    throw new Error(
      `Censure historique : ${horsPeriode.length} lignes après ${FIN_CENSURE_HISTORIQUE} (${horsPeriode.join(', ')}) : rien n'est écrit`,
    );
  }

  // Les scrutins des motions, quand ils sont en base (14e législature).
  const scrutinsMotions = await prisma.$queryRaw<ScrutinMotionHistorique[]>`
    SELECT id, to_char(date, 'YYYY-MM-DD') AS jour, nombre_pour AS pour
    FROM scrutins
    WHERE chambre = 'assemblee' AND titre ~* 'motion de censure' AND date <= ${limite}`;
  const scrutinDeMotion = scrutinsDesMotionsHistoriques(motions, scrutinsMotions);
  if (scrutinDeMotion.size < scrutinsMotions.length) {
    throw new Error(
      `Censure historique : ${scrutinsMotions.length - scrutinDeMotion.size} scrutins de motion de censure d'avant ${FIN_CENSURE_HISTORIQUE} sans motion du même jour aux mêmes voix : rien n'est écrit`,
    );
  }

  const compteurs = dryRun
    ? await ecrire(prisma, engagements, motions, scrutinDeMotion, true)
    : await prisma.$transaction((tx) => ecrire(tx, engagements, motions, scrutinDeMotion, false), {
        timeout: 120_000,
        maxWait: 30_000,
      });

  const rapport: RapportCensureHistorique = {
    ...compteurs,
    textesValls: engagements.filter((e) => e.dossierTexteId !== null).length,
    motionsAvecScrutin: scrutinDeMotion.size,
    dryRun,
  };
  logger.info(rapport, dryRun ? 'Censure historique (essai à blanc)' : 'Censure historique synchronisée');
  return rapport;
}
