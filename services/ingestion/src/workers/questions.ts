// =============================================================================
// Worker — Questions au Gouvernement (ticket #125, SPEC-QUESTIONS-GOUVERNEMENT.md)
// =============================================================================
//
// Deux temps, chacun écrit par différence :
//
// 1. CONTENU (`syncQuestionsAN`, `syncQuestionsSenat`) : ce que publie la
//    source, question et attributions. Une question dont l'empreinte n'a pas
//    bougé n'est pas réécrite. Une question absente de la source n'est jamais
//    effacée : elle est comptée (`disparues`) et le contrôle qualité le dit.
//    Une source qui perd des questions ou des réponses par rapport à la base
//    (archive tronquée, dump partiel) n'est pas écrite du tout : elle
//    remplacerait des réponses par des questions « en attente ».
//
// 2. RATTACHEMENTS (`lierQuestions`), recalculés en entier à chaque passage
//    (jamais une passe « IS NULL » qui comblerait sans corriger), périmètre par
//    périmètre :
//    - la fiche de l'auteur (identifiant source, puis identifiant conservé
//      d'un changement de chambre) ;
//    - l'échange en séance d'une QG (Assemblée par les types et l'ordre des
//      prises, Sénat par le texte publié) ;
//    - le poste ministériel de la question et de chacune de ses attributions.
//
// Deux périmètres disjoints (G6, SPEC-HISTORIQUE-GOUVERNEMENTS.md §12) :
// - la NUIT : l'Assemblée, et le Sénat depuis le 21/06/2017 ;
// - l'HISTORIQUE, figé, chargé et relié par `sync-questions-historique`,
//   jamais relu la nuit : le Sénat de 1978 au 20/06/2017 (`--senat`), et
//   l'Assemblée de la 14e législature, 2012-2017 (`--an`, §14). La nuit ne le
//   compte pas dans ses garde-fous : sinon, 233 000 questions « absentes » du
//   fichier filtré bloqueraient chaque écriture.
// =============================================================================

import { randomUUID } from 'crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import {
  archivesQuestionsAN,
  lireArchiveQuestionsAN,
  PREMIERE_LEGISLATURE_QUESTIONS_AN,
  type ArchiveQuestionsAN,
} from '../sources/assemblee-nationale/questions-client';
import { LEGISLATURE_AN_COURANTE } from './mandats';
import { DEBUT_QUESTIONS_SENAT, lireQuestionsSenat } from '../sources/senat/questions-client';
import type { QuestionSource } from '../sources/questions-source';
import { empreinte } from '../utils/empreinte';
import { logger } from '../utils/logger';
import { differencier, tranches } from '../utils/synchro-differentielle';
import {
  candidatsQG,
  echangesDesSeances,
  echangesParAuteurJour,
  IndexPostes,
  relierQGSenat,
  veille,
  rattacherAttribution,
  rattacherQuestion,
  relierQG,
  texteCorrespond,
  type AttributionPourLiaison,
  type InterventionSeance,
  type Liaison,
  type LiaisonsQG,
  type PostePourQuestion,
  type PriseSenat,
  type QGSenatPourLiaison,
} from './questions-liaison';
import { QUALITE_GOUVERNEMENT_SQL } from '../utils/interventions';

const prisma = new PrismaClient();

/** Législature de l'AN synchronisée chaque nuit ; les précédentes sont figées. */
export const LEGISLATURE_QUESTIONS_COURANTE = LEGISLATURE_AN_COURANTE;

/**
 * Part des questions (et des réponses) déjà en base qu'une source doit encore
 * publier pour être écrite. Mesuré : aucune question ne disparaît d'une nuit à
 * l'autre ; une baisse est une archive ou un dump incomplet.
 */
const PART_MINIMALE_QUESTIONS = 0.95;
const PART_MINIMALE_REPONSES = 0.98;

/** Une écriture de 500 questions (textes compris) ou de 2 000 attributions par requête. */
const TRANCHE_QUESTIONS = 500;
const TRANCHE_ATTRIBUTIONS = 2_000;
const DELAI_TRANSACTION = 300_000;

/**
 * Le chargement historique du Sénat doit lire au moins autant de questions :
 * 233 313 déposées avant le 21/06/2017 dans le dump du 19/11/2026, dont
 * environ 250 illisibles ou écartées (deux réponses, sort inconnu).
 */
export const MINIMUM_QUESTIONS_SENAT_HISTORIQUE = 225_000;

/**
 * Le chargement de la 14e législature de l'Assemblée doit lire au moins autant
 * de questions : 110 542 dans les archives figées d'avril 2018 (104 143
 * écrites, 4 717 au Gouvernement, 1 682 orales sans débat).
 */
export const MINIMUM_QUESTIONS_AN_HISTORIQUE = 105_000;

/** Les législatures de l'Assemblée chargées une fois, avant la première lue la nuit. */
export const LEGISLATURES_QUESTIONS_AN_HISTORIQUES: readonly number[] = [14];

/** Les deux périmètres des questions. */
export type PerimetreQuestions = 'nuit' | 'historique';

const jour = (s: string): Date => new Date(`${s}T00:00:00Z`);

/** Les questions du Sénat d'avant le 21/06/2017 et de l'Assemblée d'avant la 15e (alias `q`). */
const SQL_HISTORIQUE = Prisma.sql`((q.chambre = 'senat' AND q.date_depot < ${DEBUT_QUESTIONS_SENAT}::date)
  OR (q.chambre = 'assemblee' AND q.legislature < ${PREMIERE_LEGISLATURE_QUESTIONS_AN}))`;

/** Le filtre SQL d'un périmètre, sur `questions q`. */
export function filtrePerimetre(perimetre: PerimetreQuestions): Prisma.Sql {
  return perimetre === 'historique' ? SQL_HISTORIQUE : Prisma.sql`NOT ${SQL_HISTORIQUE}`;
}

/** Le même filtre pour Prisma, sur le Sénat. */
const SENAT_NUIT: Prisma.QuestionWhereInput = { chambre: 'senat', dateDepot: { gte: jour(DEBUT_QUESTIONS_SENAT) } };
const SENAT_HISTORIQUE: Prisma.QuestionWhereInput = { chambre: 'senat', dateDepot: { lt: jour(DEBUT_QUESTIONS_SENAT) } };
const AN_HISTORIQUE: Prisma.QuestionWhereInput = { chambre: 'assemblee', legislature: { lt: PREMIERE_LEGISLATURE_QUESTIONS_AN } };
const jourOuNull = (s: string | null): Date | null => (s ? jour(s) : null);

/** La date du jour à Paris, AAAA-MM-JJ : celle des dates de JO. */
export function aujourdhuiParis(maintenant: Date = new Date()): string {
  return new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(maintenant);
}

/**
 * Empreinte de tout ce que la source publie pour une question. La version
 * change quand on change la façon de lire la source : toutes les questions
 * sont alors réécrites une fois, `updated_at` ne bouge que si le contenu
 * change (trigger).
 */
export function empreinteQuestion(q: QuestionSource): string {
  return empreinte({ version: 1, question: q });
}

function donneesQuestion(q: QuestionSource, h: string) {
  return {
    uid: q.uid,
    chambre: q.chambre,
    nature: q.nature,
    legislature: q.legislature,
    numero: q.numero,
    auteurRef: q.auteurRef,
    groupeSource: q.groupeSource,
    titre: q.titre,
    rubrique: q.rubrique,
    texte: q.texte,
    dateDepot: jour(q.dateDepot),
    statut: q.statut,
    codeCloture: q.codeCloture,
    dateCloture: jourOuNull(q.dateCloture),
    reponseTexte: q.reponseTexte,
    dateReponse: jourOuNull(q.dateReponse),
    ministereReponse: q.ministereReponse,
    dateSignalement: jourOuNull(q.dateSignalement),
    renouvellements: q.renouvellements.map(jour),
    questionRappeleeUid: q.questionRappeleeUid,
    transformeeEnUid: q.transformeeEnUid,
    urlSource: q.urlSource,
    empreinte: h,
  };
}

const CHAMPS_ATTRIBUTION = ['ministereRef', 'libelle', 'libelleCourt', 'nomMinistre', 'dateJo'] as const;

const donneesAttribution = (a: QuestionSource['attributions'][number]) => ({
  rang: a.rang,
  ministereRef: a.ministereRef,
  libelle: a.libelle,
  libelleCourt: a.libelleCourt,
  nomMinistre: a.nomMinistre,
  dateJo: jourOuNull(a.dateJo),
});

// =============================================================================
// 1. Contenu
// =============================================================================

export interface RapportContenu {
  /** Questions lues et lisibles */
  lues: number;
  creees: number;
  modifiees: number;
  inchangees: number;
  illisibles: Array<{ uid: string; raison: string }>;
  /** En base, absentes de la source (jamais effacées) */
  disparues: string[];
}

export interface PerimetreContenu {
  where: Prisma.QuestionWhereInput;
  nom: string;
}

/**
 * Écrit les questions d'un périmètre (une archive AN, le dump du Sénat) par
 * différence avec la base. Refuse d'écrire une source qui a perdu des questions
 * ou des réponses.
 */
export async function ecrireQuestions(
  perimetre: PerimetreContenu,
  questions: readonly QuestionSource[],
  options: { dryRun?: boolean } = {},
): Promise<Omit<RapportContenu, 'illisibles'>> {
  const existants = await prisma.question.findMany({
    where: perimetre.where,
    select: { id: true, uid: true, empreinte: true, statut: true },
  });
  const repondues = existants.filter((e) => e.statut === 'repondue').length;
  const repondueslues = questions.filter((q) => q.statut === 'repondue').length;
  if (existants.length > 0 && questions.length < existants.length * PART_MINIMALE_QUESTIONS) {
    throw new Error(`${perimetre.nom} : ${questions.length} questions lues pour ${existants.length} en base, source incomplète, rien n'est écrit`);
  }
  if (repondues > 0 && repondueslues < repondues * PART_MINIMALE_REPONSES) {
    throw new Error(`${perimetre.nom} : ${repondueslues} réponses lues pour ${repondues} en base, source incomplète, rien n'est écrit`);
  }

  const parUid = new Map(existants.map((e) => [e.uid, e]));
  const vus = new Set<string>();
  const aCreer: Array<{ id: string; q: QuestionSource; h: string }> = [];
  const aModifier: Array<{ id: string; q: QuestionSource; h: string }> = [];
  let inchangees = 0;
  for (const q of questions) {
    if (vus.has(q.uid)) throw new Error(`${perimetre.nom} : question ${q.uid} publiée deux fois`);
    vus.add(q.uid);
    const h = empreinteQuestion(q);
    const e = parUid.get(q.uid);
    if (!e) aCreer.push({ id: randomUUID(), q, h });
    else if (e.empreinte !== h) aModifier.push({ id: e.id, q, h });
    else inchangees++;
  }
  const disparues = existants.filter((e) => !vus.has(e.uid)).map((e) => e.uid).sort();
  const rapport = { lues: questions.length, creees: aCreer.length, modifiees: aModifier.length, inchangees, disparues };
  if (options.dryRun) return rapport;
  await ecrireContenu(aCreer, aModifier);
  // Après un remplissage, des statistiques à jour avant les rattachements.
  if (aCreer.length >= 1_000) await prisma.$executeRawUnsafe('ANALYZE questions, questions_attributions');
  return rapport;
}

async function ecrireContenu(
  aCreer: ReadonlyArray<{ id: string; q: QuestionSource; h: string }>,
  aModifier: ReadonlyArray<{ id: string; q: QuestionSource; h: string }>,
): Promise<void> {

  // Par lots : une transaction par lot de 500 questions créées ou modifiées.
  for (const lot of tranches(aCreer, TRANCHE_QUESTIONS)) {
    await prisma.$transaction(
      async (tx) => {
        await tx.question.createMany({ data: lot.map(({ id, q, h }) => ({ id, ...donneesQuestion(q, h) })) });
        const attributions = lot.flatMap(({ id, q }) => q.attributions.map((a) => ({ questionId: id, ...donneesAttribution(a) })));
        for (const t of tranches(attributions, TRANCHE_ATTRIBUTIONS)) await tx.questionAttribution.createMany({ data: t });
      },
      { timeout: DELAI_TRANSACTION, maxWait: 30_000 },
    );
  }
  for (const lot of tranches(aModifier, TRANCHE_QUESTIONS)) {
    await prisma.$transaction(
      async (tx) => {
        const existantes = await tx.questionAttribution.findMany({
          where: { questionId: { in: lot.map((m) => m.id) } },
          select: { id: true, questionId: true, rang: true, ministereRef: true, libelle: true, libelleCourt: true, nomMinistre: true, dateJo: true },
        });
        for (const { id, q, h } of lot) {
          await tx.question.update({ where: { id }, data: donneesQuestion(q, h) });
          const voulues = q.attributions.map((a) => ({ questionId: id, ...donneesAttribution(a) }));
          const d = differencier(
            existantes.filter((e) => e.questionId === id),
            voulues,
            { existant: (e) => String(e.rang), voulu: (v) => String(v.rang) },
            CHAMPS_ATTRIBUTION,
          );
          if (d.aSupprimer.length > 0) await tx.questionAttribution.deleteMany({ where: { id: { in: d.aSupprimer.map((e) => e.id) } } });
          for (const { existant, voulu } of d.aModifier) {
            const { questionId: _q, rang: _r, ...data } = voulu;
            await tx.questionAttribution.update({ where: { id: existant.id }, data });
          }
          if (d.aCreer.length > 0) await tx.questionAttribution.createMany({ data: d.aCreer });
        }
      },
      { timeout: DELAI_TRANSACTION, maxWait: 30_000 },
    );
  }
}

export interface RapportArchiveAN extends RapportContenu {
  legislature: number;
  nature: string;
  /** Fichiers de l'archive, pour le contrôle de volume */
  fichiers: number;
}

/**
 * Les questions de l'Assemblée, archive par archive. Par défaut la législature
 * en cours ; la 15e et la 16e, figées, se chargent une fois à la main.
 * `zips` : archives déjà téléchargées, par URL.
 */
export async function syncQuestionsAN(
  options: { legislatures?: readonly number[]; zips?: ReadonlyMap<string, string>; dryRun?: boolean } = {},
): Promise<RapportArchiveAN[]> {
  const legislatures = options.legislatures ?? [LEGISLATURE_QUESTIONS_COURANTE];
  for (const l of legislatures) {
    if (!Number.isInteger(l) || l < PREMIERE_LEGISLATURE_QUESTIONS_AN || l > LEGISLATURE_QUESTIONS_COURANTE) {
      throw new Error(`Législature ${l} hors périmètre (${PREMIERE_LEGISLATURE_QUESTIONS_AN} à ${LEGISLATURE_QUESTIONS_COURANTE})`);
    }
  }
  const rapports: RapportArchiveAN[] = [];
  for (const legislature of legislatures) {
    for (const archive of archivesQuestionsAN(legislature)) {
      rapports.push(await syncArchiveAN(archive, options));
    }
  }
  return rapports;
}

async function syncArchiveAN(
  archive: ArchiveQuestionsAN,
  options: { zips?: ReadonlyMap<string, string>; dryRun?: boolean },
): Promise<RapportArchiveAN> {
  // Toute l'archive est gardée avant d'écrire : les garde-fous de l'écriture
  // (source tronquée, questions disparues) comparent l'archive entière à la
  // base. La nuit ne lit que la législature en cours (~22 000 questions) ; la
  // 15e (45 665 écrites), à la main.
  const questions: QuestionSource[] = [];
  const lecture = await lireArchiveQuestionsAN(archive, async (lot) => {
    questions.push(...lot);
  }, { zip: options.zips?.get(archive.url) });
  const nom = `AN ${archive.legislature}e ${archive.nature}`;
  const ecriture = await ecrireQuestions(
    { nom, where: { chambre: 'assemblee', legislature: archive.legislature, nature: archive.nature } },
    questions,
    { dryRun: options.dryRun },
  );
  const rapport: RapportArchiveAN = {
    legislature: archive.legislature,
    nature: archive.nature,
    fichiers: lecture.fichiers,
    ...ecriture,
    illisibles: lecture.illisibles.map((i) => ({ uid: i.fichier, raison: i.raison })),
  };
  journaliser(nom, rapport);
  return rapport;
}

/** Les questions du Sénat depuis le 21/06/2017. `archive` : questions.zip déjà téléchargé. */
export async function syncQuestionsSenat(options: { archive?: string; dryRun?: boolean } = {}): Promise<RapportContenu> {
  const lecture = await lireQuestionsSenat({ archive: options.archive });
  const ecriture = await ecrireQuestions({ nom: 'Sénat', where: SENAT_NUIT }, lecture.questions, { dryRun: options.dryRun });
  const rapport: RapportContenu = { ...ecriture, illisibles: lecture.illisibles };
  journaliser('Sénat', rapport);
  return rapport;
}

/**
 * Les questions du Sénat de 1978 au 20/06/2017, sans texte (G6, D16) : chargées
 * une fois, à la main, puis reliées (fiches, postes) dans leur seul périmètre.
 * Une lecture trop courte (dump tronqué, fichier vide) n'écrit rien.
 */
export async function syncQuestionsSenatHistorique(
  options: { archive?: string; dryRun?: boolean; aujourdhui?: string } = {},
): Promise<{ contenu: RapportContenu; liaison: RapportLiaison | null }> {
  const lecture = await lireQuestionsSenat({ archive: options.archive, periode: 'historique' });
  if (lecture.questions.length < MINIMUM_QUESTIONS_SENAT_HISTORIQUE) {
    throw new Error(
      `Sénat avant le ${DEBUT_QUESTIONS_SENAT} : ${lecture.questions.length} questions lisibles, ` +
        `${MINIMUM_QUESTIONS_SENAT_HISTORIQUE} attendues au moins, rien n'est écrit`,
    );
  }
  const ecriture = await ecrireQuestions({ nom: 'Sénat historique', where: SENAT_HISTORIQUE }, lecture.questions, { dryRun: options.dryRun });
  const contenu: RapportContenu = { ...ecriture, illisibles: lecture.illisibles };
  journaliser('Sénat historique', contenu);
  // En essai à blanc, rien n'est écrit : les rattachements porteraient sur une
  // base qui n'a pas les questions.
  const liaison = options.dryRun ? null : await lierQuestions({ perimetre: 'historique', aujourdhui: options.aujourdhui });
  return { contenu, liaison };
}

/** Ce qu'une archive historique de l'Assemblée a donné. */
export interface LectureHistoriqueAN {
  legislature: number;
  nature: string;
  /** Éléments de l'archive */
  elements: number;
  /** Questions lisibles */
  lues: number;
  illisibles: number;
}

/**
 * Les questions de l'Assemblée de la 14e législature (2012-2017), sans texte de
 * question ni de réponse (G6, D18) : chargées une fois, à la main, puis reliées
 * (fiches, postes par libellé) avec le reste de l'historique. Les trois
 * archives sont lues avant d'écrire : une lecture trop courte n'écrit rien.
 * `zips` : archives déjà téléchargées, par URL.
 */
export async function syncQuestionsANHistorique(
  options: { zips?: ReadonlyMap<string, string>; dryRun?: boolean; aujourdhui?: string } = {},
): Promise<{ archives: LectureHistoriqueAN[]; contenu: RapportContenu; liaison: RapportLiaison | null }> {
  const questions: QuestionSource[] = [];
  const lectures: Array<{ archive: ArchiveQuestionsAN; lues: number; lecture: Awaited<ReturnType<typeof lireArchiveQuestionsAN>> }> = [];
  for (const legislature of LEGISLATURES_QUESTIONS_AN_HISTORIQUES) {
    for (const archive of archivesQuestionsAN(legislature)) {
      const avant = questions.length;
      const lecture = await lireArchiveQuestionsAN(archive, async (lot) => {
        // Sans texte, comme le Sénat d'avant 2017 : le titre, la rubrique et le
        // lien vers l'Assemblée suffisent, et la base ne prend que ~50 Mo.
        for (const q of lot) questions.push({ ...q, texte: null, reponseTexte: null });
      }, { zip: options.zips?.get(archive.url) });
      lectures.push({ archive, lues: questions.length - avant, lecture });
    }
  }
  if (questions.length < MINIMUM_QUESTIONS_AN_HISTORIQUE) {
    throw new Error(
      `Assemblée avant la ${PREMIERE_LEGISLATURE_QUESTIONS_AN}e : ${questions.length} questions lisibles, ` +
        `${MINIMUM_QUESTIONS_AN_HISTORIQUE} attendues au moins, rien n'est écrit`,
    );
  }
  const nom = 'AN historique';
  const ecriture = await ecrireQuestions({ nom, where: AN_HISTORIQUE }, questions, { dryRun: options.dryRun });
  const illisibles = lectures.flatMap((l) => l.lecture.illisibles.map((i) => ({ uid: i.fichier, raison: i.raison })));
  const contenu: RapportContenu = { ...ecriture, illisibles };
  journaliser(nom, contenu);
  const archives = lectures.map(({ archive, lues, lecture }) => ({
    legislature: archive.legislature,
    nature: archive.nature,
    elements: lecture.fichiers,
    lues,
    illisibles: lecture.illisibles.length,
  }));
  const liaison = options.dryRun ? null : await lierQuestions({ perimetre: 'historique', aujourdhui: options.aujourdhui });
  return { archives, contenu, liaison };
}

function journaliser(nom: string, r: RapportContenu) {
  const { disparues, illisibles, ...compte } = r;
  logger.info({ perimetre: nom, ...compte, disparues: disparues.length, illisibles: illisibles.length }, 'Questions synchronisées');
  if (illisibles.length > 0) logger.warn({ perimetre: nom, illisibles: illisibles.slice(0, 20) }, 'Questions illisibles, non écrites');
  if (disparues.length > 0) logger.warn({ perimetre: nom, disparues: disparues.slice(0, 20) }, 'Questions en base absentes de la source (conservées)');
}

// =============================================================================
// 2. Rattachements
// =============================================================================

export interface RapportLiaison {
  aujourdhui: string;
  fiches: { modifiees: number; sansFiche: number };
  /** QG de l'Assemblée ; `senat` pour celles du Sénat ; les liens comptent les deux chambres. */
  qg: {
    reliees: number;
    sansEchange: number;
    ambigues: number;
    senat: { reliees: number; sansEchange: number; ambigues: number };
    liensCrees: number;
    liensSupprimes: number;
    liensModifies: number;
  };
  postes: { modifiees: number; sansPoste: Record<string, number>; parLiaison: Record<string, number> };
  attributions: { modifiees: number; sansPoste: number };
}

/**
 * Fiche de l'auteur : `parlementaires.source_id`, puis l'identifiant conservé
 * dans `parlementaires_identifiants` (député devenu sénateur). Deux fiches
 * candidates : aucune.
 *
 * Les CTE sont matérialisées, et appelées en `WITH v AS MATERIALIZED` : juste
 * après l'insertion de 61 000 questions, des statistiques périmées ont fait
 * choisir une boucle imbriquée qui recalculait l'agrégat par ligne (> 10 min
 * au lieu de 0,6 s, mesuré le 22/11/2026).
 */
const fichesVoulues = (filtre: Prisma.Sql) => Prisma.sql`
    WITH candidats AS MATERIALIZED (
      SELECT q.id AS qid, p.id AS fiche FROM questions q JOIN parlementaires p ON p.source_id = q.auteur_ref
      WHERE ${filtre}
      UNION
      SELECT q.id, i.personne_id FROM questions q
      JOIN parlementaires_identifiants i ON i.chambre = q.chambre AND i.source_id = q.auteur_ref
      WHERE ${filtre}
    ), uniques AS MATERIALIZED (
      SELECT qid, min(fiche) AS fiche FROM candidats GROUP BY qid HAVING count(DISTINCT fiche) = 1
    )
    SELECT q.id, u.fiche FROM questions q LEFT JOIN uniques u ON u.qid = q.id WHERE ${filtre}`;

/** Les fiches voulues des questions de la nuit. */
const FICHES_VOULUES = fichesVoulues(filtrePerimetre('nuit'));

async function lierFiches(dryRun: boolean, perimetre: PerimetreQuestions): Promise<RapportLiaison['fiches']> {
  const voulues = fichesVoulues(filtrePerimetre(perimetre));
  const [compte] = await prisma.$queryRaw<Array<{ modifiees: number; sans: number }>>`
    WITH v AS MATERIALIZED (${voulues})
    SELECT count(*) FILTER (WHERE q.parlementaire_id IS DISTINCT FROM v.fiche)::int AS modifiees,
           count(*) FILTER (WHERE v.fiche IS NULL)::int AS sans
    FROM questions q JOIN v ON v.id = q.id`;
  const { modifiees, sans } = compte!;
  if (!dryRun && modifiees > 0) {
    await prisma.$executeRaw`
      WITH v AS MATERIALIZED (${voulues})
      UPDATE questions q SET parlementaire_id = v.fiche
      FROM v WHERE v.id = q.id AND q.parlementaire_id IS DISTINCT FROM v.fiche`;
  }
  return { modifiees, sansFiche: sans };
}

async function chargerPostes(): Promise<PostePourQuestion[]> {
  return prisma.$queryRaw<PostePourQuestion[]>`
    SELECT p.id, p.organe_uid AS "organeUid", p.intitule, p.intitule_court AS "intituleCourt",
           p.qualite, p.membre_id AS "membreId",
           m.prenom, m.nom, p.rang_protocolaire AS "rangProtocolaire",
           to_char(p.date_debut, 'YYYY-MM-DD') AS "dateDebut", to_char(p.date_fin, 'YYYY-MM-DD') AS "dateFin"
    FROM postes_ministeriels p JOIN membres_gouvernement m ON m.id = p.membre_id`;
}

/** Les échanges des séances de questions de l'Assemblée déjà ingérées. */
async function chargerInterventionsQG(): Promise<InterventionSeance[]> {
  return prisma.$queryRaw<InterventionSeance[]>`
    SELECT i.id, i.seance_uid AS "seanceUid", to_char(i.date, 'YYYY-MM-DD') AS jour, i.ordre_absolu AS ordre,
           i.type, i.parlementaire_id AS "parlementaireId", coalesce(i.est_presidence, false) AS "estPresidence",
           r.poste_id AS "posteId"
    FROM interventions i LEFT JOIN reponses_gouvernement r ON r.intervention_id = i.id
    WHERE i.chambre = 'assemblee' AND i.type IN ('question', 'reponse_gouvernement')
      AND i.seance_uid IS NOT NULL AND i.ordre_absolu IS NOT NULL AND i.date IS NOT NULL`;
}

/** Les QG du Sénat, avec leur texte publié (question et réponse : tout l'échange). */
async function chargerQGSenat(): Promise<QGSenatPourLiaison[]> {
  return prisma.$queryRaw<QGSenatPourLiaison[]>`
    WITH v AS MATERIALIZED (${FICHES_VOULUES})
    SELECT q.id, v.fiche AS "parlementaireId", to_char(q.date_depot, 'YYYY-MM-DD') AS "dateDepot",
           concat_ws(' ', q.texte, q.reponse_texte) AS texte
    FROM questions q JOIN v ON v.id = q.id
    WHERE q.chambre = 'senat' AND q.nature = 'gouvernement'`;
}

/**
 * Les prises de parole du Sénat qui peuvent appartenir à l'échange d'une QG :
 * celles de son auteur et celles du Gouvernement, la veille de son JO. Le
 * début du texte suffit (`relierQGSenat` en compare 60 lettres).
 */
async function chargerPrisesSenat(qgs: readonly QGSenatPourLiaison[]): Promise<Map<string, PriseSenat[]>> {
  const auteurs = qgs.filter((q) => q.parlementaireId);
  const jours = [...new Set(qgs.map((q) => veille(q.dateDepot)))];
  const prises = await prisma.$queryRaw<PriseSenat[]>`
    WITH auteurs AS MATERIALIZED (
      SELECT DISTINCT a.jour::date AS jour, a.fiche
      FROM unnest(${auteurs.map((q) => veille(q.dateDepot))}::text[], ${auteurs.map((q) => q.parlementaireId!)}::text[]) AS a(jour, fiche)
    )
    SELECT i.id, to_char(i.date, 'YYYY-MM-DD') AS jour, i.ordre, i.parlementaire_id AS "parlementaireId",
           coalesce(i.orateur_qualite, '') ~* ${QUALITE_GOUVERNEMENT_SQL} AS gouvernement,
           r.poste_id AS "posteId", left(i.contenu, 300) AS contenu
    FROM interventions i LEFT JOIN reponses_gouvernement r ON r.intervention_id = i.id
    WHERE i.chambre = 'senat' AND i.ordre IS NOT NULL
      AND i.date::date = ANY(${jours}::date[])
      AND (EXISTS (SELECT 1 FROM auteurs a WHERE a.jour = i.date::date AND a.fiche = i.parlementaire_id)
           OR coalesce(i.orateur_qualite, '') ~* ${QUALITE_GOUVERNEMENT_SQL})
    ORDER BY i.date, i.ordre`;
  const parJour = new Map<string, PriseSenat[]>();
  for (const p of prises) {
    const l = parJour.get(p.jour);
    if (l) l.push(p);
    else parJour.set(p.jour, [p]);
  }
  return parJour;
}

/**
 * L'échange en séance de chaque QG des deux chambres, sans rien écrire. Les
 * fiches des auteurs sont celles que `lierFiches` veut, pas celles en base :
 * en essai à blanc, elles ne sont pas écrites.
 */
export async function liaisonsDesQG(): Promise<{ an: LiaisonsQG; senat: LiaisonsQG }> {
  // Assemblée : par les types et l'ordre des prises.
  const qgs = await prisma.$queryRaw<Array<{ id: string; parlementaireId: string | null; dateDepot: string }>>`
    WITH v AS MATERIALIZED (${FICHES_VOULUES})
    SELECT q.id, v.fiche AS "parlementaireId", to_char(q.date_depot, 'YYYY-MM-DD') AS "dateDepot"
    FROM questions q JOIN v ON v.id = q.id
    WHERE q.chambre = 'assemblee' AND q.nature = 'gouvernement'`;
  const echanges = echangesDesSeances(await chargerInterventionsQG());
  let liaisonsQG = relierQG(qgs, echanges);
  if (liaisonsQG.ambigues.length > 0) {
    // Plusieurs échanges possibles : le texte de la QG (tout l'échange) départage.
    const parAuteurJour = echangesParAuteurJour(echanges);
    const ambigues = new Set(liaisonsQG.ambigues);
    const premieres = [...new Set(qgs.filter((q) => ambigues.has(q.id)).flatMap((q) => {
      const c = candidatsQG(q, parAuteurJour);
      return [...c.echanges, ...c.voisins].map((e) => e.interventions[0]!.id);
    }))];
    const textesQG = new Map(
      (await prisma.question.findMany({ where: { id: { in: [...ambigues] } }, select: { id: true, reponseTexte: true } }))
        .map((q) => [q.id, q.reponseTexte ?? '']),
    );
    const contenus = new Map<string, string>();
    for (const lot of tranches(premieres, 1_000)) {
      for (const i of await prisma.intervention.findMany({ where: { id: { in: lot } }, select: { id: true, contenu: true } })) {
        contenus.set(i.id, i.contenu ?? '');
      }
    }
    liaisonsQG = relierQG(qgs, echanges, (qgId, e) => texteCorrespond(textesQG.get(qgId) ?? '', contenus.get(e.interventions[0]!.id) ?? ''));
  }

  // Sénat : par le texte publié.
  const qgsSenat = await chargerQGSenat();
  const liaisonsSenat = relierQGSenat(qgsSenat, await chargerPrisesSenat(qgsSenat));

  return { an: liaisonsQG, senat: liaisonsSenat };
}

/**
 * Recalcule fiches, échanges de séance et postes des questions d'un périmètre
 * (la nuit par défaut). L'historique n'a pas d'échange de séance : ses QG
 * n'ont pas de texte, et les séances du Sénat en base commencent après.
 */
export async function lierQuestions(
  options: { aujourdhui?: string; dryRun?: boolean; perimetre?: PerimetreQuestions } = {},
): Promise<RapportLiaison> {
  const aujourdhui = options.aujourdhui ?? aujourdhuiParis();
  const dryRun = options.dryRun ?? false;
  const perimetre = options.perimetre ?? 'nuit';
  const filtre = filtrePerimetre(perimetre);

  // --- Fiches -----------------------------------------------------------------
  const fiches = await lierFiches(dryRun, perimetre);

  // --- QG ↔ séance ------------------------------------------------------------
  const vide: LiaisonsQG = { echanges: new Map(), sansEchange: [], ambigues: [] };
  const { an: liaisonsQG, senat: liaisonsSenat } = perimetre === 'nuit' ? await liaisonsDesQG() : { an: vide, senat: vide };

  // Les deux chambres ensemble : la différence porte sur toute la table.
  const echangesVoulus = new Map([...liaisonsQG.echanges, ...liaisonsSenat.echanges]);
  const liensVoulus = [...echangesVoulus].flatMap(([questionId, e]) =>
    e.interventions.map((i) => ({ questionId, interventionId: i.id, role: i.role })),
  );
  // L'historique ne touche à aucun lien : il n'en a pas, et la différence porte
  // sur toute la table.
  const liensExistants =
    perimetre === 'nuit' ? await prisma.questionIntervention.findMany({ select: { questionId: true, interventionId: true, role: true } }) : [];
  const cleLien = (l: { questionId: string; interventionId: string }) => `${l.questionId}|${l.interventionId}`;
  const dl = differencier(liensExistants, liensVoulus, { existant: cleLien, voulu: cleLien }, ['role'] as const);
  if (!dryRun && perimetre === 'nuit') {
    await prisma.$transaction(
      async (tx) => {
        for (const lot of tranches(dl.aSupprimer, 1_000)) {
          await tx.$executeRaw`
            DELETE FROM questions_interventions qi
            USING unnest(${lot.map((l) => l.questionId)}::text[], ${lot.map((l) => l.interventionId)}::text[]) AS s(q, i)
            WHERE qi.question_id = s.q AND qi.intervention_id = s.i`;
        }
        for (const { voulu } of dl.aModifier) {
          await tx.questionIntervention.update({
            where: { questionId_interventionId: { questionId: voulu.questionId, interventionId: voulu.interventionId } },
            data: { role: voulu.role },
          });
        }
        for (const lot of tranches(dl.aCreer, TRANCHE_ATTRIBUTIONS)) await tx.questionIntervention.createMany({ data: lot });
      },
      { timeout: DELAI_TRANSACTION, maxWait: 30_000 },
    );
  }

  // --- Postes -------------------------------------------------------------------
  const index = new IndexPostes(await chargerPostes());
  const questions = await prisma.$queryRaw<Array<{
    id: string; chambre: 'assemblee' | 'senat'; statut: string; dateDepot: string; dateReponse: string | null;
    dateCloture: string | null; posteId: string | null; liaison: string | null;
  }>>`
    SELECT q.id, q.chambre, q.statut, to_char(q.date_depot, 'YYYY-MM-DD') AS "dateDepot",
           to_char(q.date_reponse, 'YYYY-MM-DD') AS "dateReponse", to_char(q.date_cloture, 'YYYY-MM-DD') AS "dateCloture",
           q.poste_id AS "posteId", q.liaison
    FROM questions q WHERE ${filtre}`;
  const attributions = await prisma.$queryRaw<Array<AttributionPourLiaison & { id: string; questionId: string; posteId: string | null }>>`
    SELECT a.id, a.question_id AS "questionId", a.rang, a.ministere_ref AS "ministereRef", a.libelle, a.libelle_court AS "libelleCourt",
           a.nom_ministre AS "nomMinistre", to_char(a.date_jo, 'YYYY-MM-DD') AS "dateJo", a.poste_id AS "posteId"
    FROM questions_attributions a JOIN questions q ON q.id = a.question_id
    WHERE ${filtre} ORDER BY a.question_id, a.rang`;
  const attributionsParQuestion = new Map<string, typeof attributions>();
  for (const a of attributions) {
    const l = attributionsParQuestion.get(a.questionId);
    if (l) l.push(a);
    else attributionsParQuestion.set(a.questionId, [a]);
  }

  const questionsAModifier: Array<{ id: string; posteId: string | null; liaison: Liaison | null }> = [];
  const attributionsAModifier: Array<{ id: string; posteId: string | null }> = [];
  const sansPoste: Record<string, number> = {};
  const parLiaison: Record<string, number> = {};
  let attributionsSansPoste = 0;
  for (const q of questions) {
    const atts = attributionsParQuestion.get(q.id) ?? [];
    // Le poste de la réponse en séance, à l'Assemblée seulement : le Sénat
    // publie déjà le ministre qui a répondu (`tam_reponses.minreplib`).
    const r = rattacherQuestion({ ...q, attributions: atts }, index, aujourdhui, liaisonsQG.echanges.get(q.id)?.posteId ?? null);
    if (r) parLiaison[r.liaison] = (parLiaison[r.liaison] ?? 0) + 1;
    else sansPoste[`${q.chambre} ${q.statut}`] = (sansPoste[`${q.chambre} ${q.statut}`] ?? 0) + 1;
    if ((r?.posteId ?? null) !== q.posteId || (r?.liaison ?? null) !== q.liaison) {
      questionsAModifier.push({ id: q.id, posteId: r?.posteId ?? null, liaison: r?.liaison ?? null });
    }
    atts.forEach((a, i) => {
      let posteId = rattacherAttribution(q.chambre, a, index, q.dateDepot);
      // AN 15e : attributions sans date ; la dernière est celle de la question
      // (le poste qui a répondu, en séance pour une QG reliée).
      if (posteId === null && !a.dateJo && i === atts.length - 1 && r) posteId = r.posteId;
      if (posteId === null) attributionsSansPoste++;
      if (posteId !== a.posteId) attributionsAModifier.push({ id: a.id, posteId });
    });
  }

  if (!dryRun) {
    for (const lot of tranches(questionsAModifier, 5_000)) {
      await prisma.$executeRaw`
        UPDATE questions q SET poste_id = v.poste_id, liaison = v.liaison
        FROM unnest(${lot.map((m) => m.id)}::text[], ${lot.map((m) => m.posteId)}::text[], ${lot.map((m) => m.liaison)}::text[])
          AS v(id, poste_id, liaison)
        WHERE q.id = v.id`;
    }
    for (const lot of tranches(attributionsAModifier, 5_000)) {
      await prisma.$executeRaw`
        UPDATE questions_attributions a SET poste_id = v.poste_id
        FROM unnest(${lot.map((m) => m.id)}::text[], ${lot.map((m) => m.posteId)}::text[]) AS v(id, poste_id)
        WHERE a.id = v.id`;
    }
  }

  const rapport: RapportLiaison = {
    aujourdhui,
    fiches,
    qg: {
      reliees: liaisonsQG.echanges.size,
      sansEchange: liaisonsQG.sansEchange.length,
      ambigues: liaisonsQG.ambigues.length,
      senat: {
        reliees: liaisonsSenat.echanges.size,
        sansEchange: liaisonsSenat.sansEchange.length,
        ambigues: liaisonsSenat.ambigues.length,
      },
      liensCrees: dl.aCreer.length,
      liensSupprimes: dl.aSupprimer.length,
      liensModifies: dl.aModifier.length,
    },
    postes: { modifiees: questionsAModifier.length, sansPoste, parLiaison },
    attributions: { modifiees: attributionsAModifier.length, sansPoste: attributionsSansPoste },
  };
  logger.info({ ...rapport, perimetre, dryRun }, 'Questions rattachées');
  return rapport;
}
