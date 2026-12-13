import { Prisma, PrismaClient } from '@prisma/client';
import { jourAParis } from '../../utils/jour-paris';

// =============================================================================
// Statistiques des questions au Gouvernement reçues par un poste ministériel,
// un membre ou un gouvernement (SPEC-QUESTIONS-GOUVERNEMENT.md, §5 et D3).
//
// Une question compte pour le poste qui y a répondu ; en attente, pour celui
// de son dernier attributaire à ce jour ; close sans réponse, pour celui de sa
// date de clôture (rattachement fait par l'ingestion, `questions.poste_id`).
//
// - Délai de réponse : date de JO de la réponse − date de JO de la question,
//   en jours. Jamais estimé, jamais lu dans la source.
// - Délai réglementaire : un mois, renouvelable une fois (règlements de
//   l'Assemblée et du Sénat) : « dans les délais » = réponse publiée au plus
//   tard deux mois après la question.
// - Taux de réponse = répondues / (répondues + en attente depuis plus de deux
//   mois). Hors du taux : retirées, transformées, fin de mandat de l'auteur,
//   séances annulées, caduques. Les caduques ne sont jamais retirées sans le
//   dire (D3) : leur nombre accompagne toujours le taux.
// - Taux caduques comprises = répondues / (répondues + en attente hors délai
//   + caduques). Pour un gouvernement fini, le taux précédent vaut presque
//   toujours 100 % par construction : ce qui n'a pas eu de réponse est devenu
//   caduc ou a suivi le ministère au gouvernement suivant. Mesure locale du
//   28/11/2026 (questions écrites) : Borne 100 % contre 49,5 % caduques
//   comprises, Attal 100 % contre 36,4 %, Barnier 100 % contre 15,5 %. Une
//   caduque compte pour le poste en fonction à sa clôture (Borne hérite des
//   questions laissées sans réponse à la fin de la 15e, un mois après sa
//   nomination) : les deux taux vont ensemble.
// - Questions DÉDUITES (Sénat avant le 21/06/2017, surtout avant le 17/06/2002,
//   `liaison = 'theme_date'`,
//   G6 D16.5) : le Sénat ne nomme pas le ministre, CLAIR le déduit du thème de
//   la réponse et de la date (bon ministre 91 fois sur 100, bon domaine 93 fois
//   sur 100 quand on peut le vérifier). Elles comptent pour un gouvernement et
//   un domaine (`deduites.comptees`) ; pour une personne, à part, hors de ses
//   chiffres (`a_part`).
// =============================================================================

export const SOURCE_QUESTIONS = {
  nom:
    'open data de l’Assemblée nationale (questions écrites, orales sans débat et au Gouvernement, ' +
    '15e législature et suivantes) et du Sénat (base des questions, depuis 1978)',
  url: 'https://data.assemblee-nationale.fr/travaux-parlementaires/questions',
} as const;

export const NATURES_QUESTION = ['ecrite', 'orale', 'gouvernement'] as const;
export type NatureQuestion = (typeof NATURES_QUESTION)[number];

export const STATUTS_QUESTION = [
  'en_attente', 'repondue', 'retiree', 'caduque', 'fin_mandat', 'transformee', 'annulee',
] as const;
export type StatutQuestion = (typeof STATUTS_QUESTION)[number];

/** Délai réglementaire de réponse : un mois, renouvelable une fois. */
export const DELAI_REGLEMENTAIRE_MOIS = 2;
/** Après un signalement (Assemblée), le ministre doit répondre dans les dix jours. */
export const DELAI_SIGNALEMENT_JOURS = 10;

/** Une ligne de l'agrégat SQL : un poste, un groupe de postes ou tous, et une nature. */
export interface LigneStatsQuestions {
  posteId: string | null;
  groupe: string | null;
  nature: string;
  /** 1 : la ligne ne porte pas sur un poste (`GROUPING(q.poste_id)`). */
  horsPoste: number;
  /** 1 : la ligne ne porte pas sur un groupe (`GROUPING(g.groupe)`). */
  horsGroupe: number;
  recues: number;
  assemblee: number;
  senat: number;
  repondues: number;
  enAttente: number;
  enAttenteEchues: number;
  caduques: number;
  retirees: number;
  transformees: number;
  finMandat: number;
  annulees: number;
  dansLesDelais: number;
  delaiMedian: number | null;
  signalees: number;
  signaleesRepondues: number;
  signaleesDansLesDixJours: number;
  delaiMedianSignalement: number | null;
  /** Dont rattachées par déduction (`theme_date`) */
  deduites: number;
}

/** Comment traiter les questions au ministre déduit (cf. en-tête). */
export type ModeDeduites = 'comptees' | 'a_part';

/** Une part en pourcentage, à une décimale : 99,6 % ne s'arrondit pas en 100 %. */
function pourcentage(n: number, sur: number): number | null {
  return sur > 0 ? Math.round((n / sur) * 1000) / 10 : null;
}

const jours = (v: number | null): number | null => (v === null ? null : Math.round(Number(v)));

/** Statistiques des questions écrites ou orales d'un groupe. */
export function statsNature(l: LigneStatsQuestions | undefined) {
  const n = (k: keyof LigneStatsQuestions): number => Number(l?.[k] ?? 0);
  const repondues = n('repondues');
  const echues = n('enAttenteEchues');
  return {
    recues: n('recues'),
    parChambre: { assemblee: n('assemblee'), senat: n('senat') },
    repondues,
    /** Répondues / (répondues + en attente depuis plus de deux mois), en % ; null sans question comptée. */
    tauxReponse: pourcentage(repondues, repondues + echues),
    /** Répondues / (répondues + en attente hors délai + caduques), en % : le taux qui compte pour un poste terminé. */
    tauxReponseCaduquesComprises: pourcentage(repondues, repondues + echues + n('caduques')),
    /** Closes sans réponse par la fin de la législature ou un changement de gouvernement : hors du taux, jamais tues (D3). */
    caduques: n('caduques'),
    enAttente: n('enAttente'),
    /** Dont en attente depuis plus de deux mois (délai réglementaire dépassé). */
    enAttenteHorsDelai: echues,
    closesSansReponse: {
      retirees: n('retirees'),
      transformees: n('transformees'),
      finMandat: n('finMandat'),
      annulees: n('annulees'),
    },
    /** Médiane, en jours, des délais des questions répondues. */
    delaiMedianJours: jours(l?.delaiMedian ?? null),
    /** Répondues au plus tard deux mois après la question. */
    reponduesDansLesDelais: n('dansLesDelais'),
    partDansLesDelais: pourcentage(n('dansLesDelais'), repondues),
    /** Assemblée : questions signalées par un président de groupe, réponse attendue sous dix jours. */
    signalement: {
      signalees: n('signalees'),
      repondues: n('signaleesRepondues'),
      reponduesDansLesDixJours: n('signaleesDansLesDixJours'),
      delaiMedianJours: jours(l?.delaiMedianSignalement ?? null),
    },
  };
}

export type StatsNatureQuestions = ReturnType<typeof statsNature>;

/**
 * Les statistiques d'un groupe, par nature, à partir de ses lignes (une par
 * nature au plus). `aPart` : questions déduites tenues hors des lignes.
 */
export function statsQuestions(lignes: readonly LigneStatsQuestions[], aPart: number | null = null) {
  const parNature = (nature: NatureQuestion) => lignes.find((l) => l.nature === nature);
  const qg = parNature('gouvernement');
  return {
    /**
     * Questions au ministre déduit du thème (Sénat avant 2017) : comptées
     * dans les chiffres (`comptees`), ou à part, hors des chiffres.
     */
    deduites:
      aPart === null
        ? { nombre: lignes.reduce((n, l) => n + Number(l.deduites ?? 0), 0), comptees: true }
        : { nombre: aPart, comptees: false },
    ecrites: statsNature(parNature('ecrite')),
    orales: statsNature(parNature('orale')),
    // Posée et répondue en séance le même jour : ni taux ni délai.
    gouvernement: {
      recues: Number(qg?.recues ?? 0),
      parChambre: { assemblee: Number(qg?.assemblee ?? 0), senat: Number(qg?.senat ?? 0) },
    },
  };
}

export type StatsQuestions = ReturnType<typeof statsQuestions>;

export class QuestionsStats {
  constructor(private prisma: PrismaClient) {}

  /**
   * Statistiques de chaque poste demandé, et de tous ensemble (`total` : les
   * médianes portent sur l'ensemble des questions, elles ne s'additionnent
   * pas). Index `questions (poste_id, statut)`.
   */
  async desPostes(posteIds: readonly string[], aujourdhui: string = jourAParis(new Date()), options: { deduites?: ModeDeduites } = {}) {
    const { parGroupe, total } = await this.desGroupes(
      posteIds.map((posteId) => ({ posteId, groupe: posteId })),
      aujourdhui,
      options,
    );
    return { parPoste: parGroupe, total };
  }

  /**
   * Statistiques de groupes de postes (les portefeuilles d'un gouvernement
   * rangés par domaine), de tous ensemble (`total`) et, avec `parPoste`, de
   * chaque poste : une seule requête, chaque médiane calculée sur les questions
   * de son niveau. Un poste n'appartient qu'à un groupe.
   */
  async desGroupes(
    membres: ReadonlyArray<{ posteId: string; groupe: string }>,
    aujourdhui: string = jourAParis(new Date()),
    options: { parPoste?: boolean; deduites?: ModeDeduites } = {},
  ) {
    const aPart = options.deduites === 'a_part';
    const vide = {
      parGroupe: new Map<string, StatsQuestions>(),
      parPoste: new Map<string, StatsQuestions>(),
      total: statsQuestions([], aPart ? 0 : null),
    };
    if (membres.length === 0) return vide;
    const postes = membres.map((m) => m.posteId);
    const groupes = membres.map((m) => m.groupe);
    const repondue = Prisma.sql`q.statut = 'repondue' AND q.date_reponse IS NOT NULL`;
    const signaleeRepondue = Prisma.sql`q.date_signalement IS NOT NULL AND ${repondue}`;
    const delai = Prisma.raw(`interval '${DELAI_REGLEMENTAIRE_MOIS} months'`);
    const ensembles = Prisma.raw(
      options.parPoste
        ? 'GROUPING SETS ((q.poste_id, q.nature), (g.groupe, q.nature), (q.nature))'
        : 'GROUPING SETS ((g.groupe, q.nature), (q.nature))',
    );
    // Sans détail par poste, `q.poste_id` n'est dans aucun ensemble de
    // regroupement : Postgres refuse alors de le lire, et `GROUPING(q.poste_id)`
    // (erreur 42803). Ces deux colonnes ne sont demandées qu'avec `parPoste`.
    const colonnesPoste = options.parPoste
      ? Prisma.sql`q.poste_id AS "posteId", GROUPING(q.poste_id)::int AS "horsPoste",`
      : Prisma.sql`NULL::text AS "posteId", 1 AS "horsPoste",`;
    const lignes = await this.prisma.$queryRaw<LigneStatsQuestions[]>`
      SELECT ${colonnesPoste} g.groupe, q.nature,
        GROUPING(g.groupe)::int AS "horsGroupe",
        COUNT(*)::int AS recues,
        COUNT(*) FILTER (WHERE q.chambre = 'assemblee')::int AS assemblee,
        COUNT(*) FILTER (WHERE q.chambre = 'senat')::int AS senat,
        COUNT(*) FILTER (WHERE ${repondue})::int AS repondues,
        COUNT(*) FILTER (WHERE q.statut = 'en_attente')::int AS "enAttente",
        COUNT(*) FILTER (
          WHERE q.statut = 'en_attente'
            AND q.date_depot + ${delai} < ${aujourdhui}::date
        )::int AS "enAttenteEchues",
        COUNT(*) FILTER (WHERE q.statut = 'caduque')::int AS caduques,
        COUNT(*) FILTER (WHERE q.statut = 'retiree')::int AS retirees,
        COUNT(*) FILTER (WHERE q.statut = 'transformee')::int AS transformees,
        COUNT(*) FILTER (WHERE q.statut = 'fin_mandat')::int AS "finMandat",
        COUNT(*) FILTER (WHERE q.statut = 'annulee')::int AS annulees,
        COUNT(*) FILTER (
          WHERE ${repondue} AND q.date_reponse <= q.date_depot + ${delai}
        )::int AS "dansLesDelais",
        percentile_cont(0.5) WITHIN GROUP (ORDER BY q.date_reponse - q.date_depot)
          FILTER (WHERE ${repondue}) AS "delaiMedian",
        COUNT(*) FILTER (WHERE q.date_signalement IS NOT NULL)::int AS signalees,
        COUNT(*) FILTER (WHERE ${signaleeRepondue})::int AS "signaleesRepondues",
        COUNT(*) FILTER (
          WHERE ${signaleeRepondue} AND q.date_reponse - q.date_signalement <= ${DELAI_SIGNALEMENT_JOURS}
        )::int AS "signaleesDansLesDixJours",
        percentile_cont(0.5) WITHIN GROUP (ORDER BY q.date_reponse - q.date_signalement)
          FILTER (WHERE ${signaleeRepondue}) AS "delaiMedianSignalement",
        COUNT(*) FILTER (WHERE q.liaison = 'theme_date')::int AS deduites
      FROM questions q
      JOIN unnest(${postes}::text[], ${groupes}::text[]) AS g(poste_id, groupe) ON g.poste_id = q.poste_id
      ${aPart ? Prisma.sql`WHERE q.liaison IS DISTINCT FROM 'theme_date'` : Prisma.empty}
      GROUP BY ${ensembles}`;

    // À part : les déduites de chaque poste, hors des lignes ci-dessus.
    const deduitesParPoste = new Map<string, number>();
    if (aPart) {
      const comptes = await this.prisma.$queryRaw<Array<{ posteId: string; n: number }>>`
        SELECT q.poste_id AS "posteId", COUNT(*)::int AS n FROM questions q
        WHERE q.poste_id = ANY(${postes}::text[]) AND q.liaison = 'theme_date'
        GROUP BY q.poste_id`;
      for (const c of comptes) deduitesParPoste.set(c.posteId, Number(c.n));
    }
    const somme = (ids: readonly string[]): number | null =>
      aPart ? [...new Set(ids)].reduce((n, id) => n + (deduitesParPoste.get(id) ?? 0), 0) : null;

    const parGroupe = new Map<string, StatsQuestions>();
    for (const groupe of new Set(groupes)) {
      parGroupe.set(
        groupe,
        statsQuestions(
          lignes.filter((l) => l.horsGroupe === 0 && l.groupe === groupe),
          somme(membres.filter((m) => m.groupe === groupe).map((m) => m.posteId)),
        ),
      );
    }
    const parPoste = new Map<string, StatsQuestions>();
    if (options.parPoste) {
      for (const id of postes) parPoste.set(id, statsQuestions(lignes.filter((l) => l.horsPoste === 0 && l.posteId === id), somme([id])));
    }
    const total = statsQuestions(lignes.filter((l) => l.horsPoste === 1 && l.horsGroupe === 1), somme(postes));
    return { parGroupe, parPoste, total };
  }
}
