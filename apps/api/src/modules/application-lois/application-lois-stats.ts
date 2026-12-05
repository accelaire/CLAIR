import { Prisma, PrismaClient } from '@prisma/client';
import { jourAParis } from '../../utils/jour-paris';

// =============================================================================
// Application des lois (G3, #126) : indicateurs d'une loi, d'un gouvernement,
// d'un membre du Gouvernement (SPEC-APPLICATION-LOIS.md, D2 à D5).
//
// Source : le baromètre de l'application des lois (LexImpact, Assemblée
// nationale), qui reprend les échéanciers de Légifrance. Une mesure est une
// disposition de la loi qui attend un texte réglementaire (décret, arrêté).
//
// - Mesure attendue : toute mesure, sauf « sans objet » (devenue inutile).
// - Délai : de la date de la loi à la parution au Journal officiel du texte
//   d'application, en jours (`delai_jours`, publié par la source).
// - Six mois : le délai que le Gouvernement s'est fixé pour prendre les textes
//   d'application d'une loi. Une mesure en attente d'une loi de moins de six
//   mois est « dans le délai », pas « en retard » (D5).
// - Indicateur principal (D2) : la part des mesures appliquées dans les six
//   mois, calculée sur les seules lois promulguées depuis plus de six mois.
//   Le taux actuel (appliquées / attendues) favorise les gouvernements anciens,
//   dont les décrets ont eu des années pour paraître : il vient à côté.
// - Pas de taux sous 5 mesures attendues (D4) : on donne les nombres.
// - Gouvernement : celui en fonction à la date de la loi (la source dit le
//   même). « Au départ » : les mesures appliquées au plus tard le dernier jour
//   d'un gouvernement terminé.
// =============================================================================

export const SOURCE_APPLICATION_LOIS = {
  nom: 'Baromètre de l’application des lois (LexImpact, Assemblée nationale), d’après les échéanciers de Légifrance',
  url: 'https://www.data.gouv.fr/datasets/6825af1382d4b7afed51de59',
  licence: 'Licence Ouverte 2.0',
} as const;

/** Les définitions, telles que les routes les donnent dans leur description OpenAPI. */
export const DEFINITIONS_APPLICATION =
  'Source : le baromètre de l’application des lois (LexImpact, Assemblée nationale), d’après les échéanciers de ' +
  'Légifrance. Une loi compte pour le gouvernement en fonction à sa date. Une mesure est une disposition qui attend ' +
  'un texte réglementaire ; les mesures « sans objet » sont hors des comptes. `taux` = appliquées / attendues, en %. ' +
  '`sixMois` (indicateur principal) : les mesures des lois promulguées depuis plus de six mois, et celles appliquées ' +
  'au plus tard six mois après la loi, le délai que le Gouvernement s’est fixé. `enAttenteHorsDelai` : en attente ' +
  'alors que les six mois sont passés ; avant, une mesure est dans le délai. Pas de taux sous 5 mesures attendues ' +
  '(null) : les nombres seuls. Une loi d’application directe (aucune mesure) ou sans échéancier publié n’a pas de ' +
  'taux. `delaiMedianJours` : médiane des jours entre la loi et la parution du texte d’application. `auDepart` ' +
  '(gouvernement terminé) : mesures appliquées au plus tard son dernier jour. `dateCalcul` : le jour qui fait passer ' +
  'une mesure hors délai.';

/** Délai que le Gouvernement s'est fixé pour appliquer une loi. */
export const DELAI_APPLICATION_MOIS = 6;
/** En dessous, pas de taux : les nombres seuls (D4). */
export const SEUIL_TAUX = 5;

/** Une ligne de l'agrégat SQL : un groupe de lois (une loi, un gouvernement, un rôle). */
export interface LigneStatsApplication {
  groupe: string;
  lois: number;
  loisAvecMesures: number;
  loisApplicationDirecte: number;
  loisSansEcheancier: number;
  attendues: number;
  appliquees: number;
  enAttente: number;
  enAttenteHorsDelai: number;
  sixMoisAttendues: number;
  sixMoisAppliquees: number;
  delaiMedian: number | null;
  /** Mesures appliquées au plus tard le dernier jour du groupe (`fin`), null sans fin */
  appliqueesAuDepart: number | null;
}

/** Une part en pourcentage, à une décimale, null sous le seuil (D4). */
function taux(n: number, sur: number): number | null {
  return sur >= SEUIL_TAUX ? Math.round((n / sur) * 1000) / 10 : null;
}

export function statsApplication(l: LigneStatsApplication | undefined) {
  const n = (k: keyof LigneStatsApplication): number => Number(l?.[k] ?? 0);
  const attendues = n('attendues');
  const appliquees = n('appliquees');
  return {
    lois: n('lois'),
    /** Lois qui attendent au moins une mesure */
    loisAvecMesures: n('loisAvecMesures'),
    /** Lois sans mesure attendue : elles s'appliquent sans texte réglementaire. Pas de taux. */
    loisApplicationDirecte: n('loisApplicationDirecte'),
    /** Lois dont Légifrance n'a pas publié d'échéancier : on n'en sait rien. Pas de taux. */
    loisSansEcheancier: n('loisSansEcheancier'),
    mesuresAttendues: attendues,
    mesuresAppliquees: appliquees,
    mesuresEnAttente: n('enAttente'),
    /** Dont en attente d'une loi promulguée depuis plus de six mois */
    enAttenteHorsDelai: n('enAttenteHorsDelai'),
    /** Appliquées / attendues, en % ; null sous 5 mesures attendues */
    taux: taux(appliquees, attendues),
    /** Indicateur principal : mesures des lois de plus de six mois, appliquées dans les six mois */
    sixMois: {
      mesures: n('sixMoisAttendues'),
      appliquees: n('sixMoisAppliquees'),
      part: taux(n('sixMoisAppliquees'), n('sixMoisAttendues')),
    },
    /** Médiane, en jours, des délais des mesures appliquées */
    delaiMedianJours: l?.delaiMedian == null ? null : Math.round(Number(l.delaiMedian)),
    /** Gouvernement terminé : mesures appliquées à son départ ; null sinon */
    auDepart:
      l?.appliqueesAuDepart == null
        ? null
        : { appliquees: Number(l.appliqueesAuDepart), taux: taux(Number(l.appliqueesAuDepart), attendues) },
  };
}

export type StatsApplication = ReturnType<typeof statsApplication>;

export interface MembreGroupe {
  loiId: string;
  groupe: string;
  /** Dernier jour du groupe (fin d'un gouvernement), AAAA-MM-JJ, null s'il n'en a pas */
  fin?: string | null;
}

export class ApplicationLoisStats {
  constructor(private prisma: PrismaClient) {}

  /**
   * Indicateurs de chaque groupe de lois, en une requête. Une loi peut être
   * dans plusieurs groupes. `aujourdhui` décide du passage « hors délai ».
   */
  async desGroupes(
    membres: readonly MembreGroupe[],
    aujourdhui: string = jourAParis(new Date()),
  ): Promise<Map<string, StatsApplication>> {
    const r = new Map<string, StatsApplication>();
    if (membres.length === 0) return r;
    const delai = Prisma.raw(`interval '${DELAI_APPLICATION_MOIS} months'`);
    const lignes = await this.prisma.$queryRaw<LigneStatsApplication[]>`
      WITH g AS (
        -- Les dates passent en texte : Prisma envoie un tableau de chaînes, que
        -- Postgres refuse de lire en date[] (22P03). Jamais de null dans le
        -- tableau : un tableau tout à null n'est pas encodé comme un tableau de
        -- chaînes, et la requête préparée sur la connexion fait alors échouer
        -- l'appel suivant qui porte des dates (22P03 encore). '' = pas de fin.
        SELECT loi_id, groupe, NULLIF(fin, '')::date AS fin FROM unnest(
          ${membres.map((m) => m.loiId)}::text[],
          ${membres.map((m) => m.groupe)}::text[],
          ${membres.map((m) => m.fin ?? '')}::text[]
        ) AS g(loi_id, groupe, fin)
      ),
      m AS (
        SELECT g.groupe, g.fin, l.id AS loi_id, l.date_loi, l.application_directe, l.sans_echeancier,
               l.mesures_attendues, ms.etat, ms.delai_jours,
               (l.date_loi + ${delai})::date AS limite,
               l.date_loi + ms.delai_jours AS parution
        FROM g
        JOIN lois_application l ON l.id = g.loi_id
        LEFT JOIN mesures_application ms ON ms.loi_id = l.id AND ms.etat <> 'sans_objet'
      )
      SELECT groupe,
        COUNT(DISTINCT loi_id)::int AS lois,
        COUNT(DISTINCT loi_id) FILTER (WHERE mesures_attendues > 0)::int AS "loisAvecMesures",
        COUNT(DISTINCT loi_id) FILTER (WHERE application_directe)::int AS "loisApplicationDirecte",
        COUNT(DISTINCT loi_id) FILTER (WHERE sans_echeancier)::int AS "loisSansEcheancier",
        COUNT(etat)::int AS attendues,
        COUNT(*) FILTER (WHERE etat = 'appliquee')::int AS appliquees,
        COUNT(*) FILTER (WHERE etat = 'en_attente')::int AS "enAttente",
        COUNT(*) FILTER (WHERE etat = 'en_attente' AND limite < ${aujourdhui}::date)::int AS "enAttenteHorsDelai",
        COUNT(etat) FILTER (WHERE limite < ${aujourdhui}::date)::int AS "sixMoisAttendues",
        COUNT(*) FILTER (WHERE etat = 'appliquee' AND limite < ${aujourdhui}::date AND parution <= limite)::int AS "sixMoisAppliquees",
        percentile_cont(0.5) WITHIN GROUP (ORDER BY delai_jours) FILTER (WHERE etat = 'appliquee') AS "delaiMedian",
        CASE WHEN max(fin) IS NULL THEN NULL
             ELSE COUNT(*) FILTER (WHERE etat = 'appliquee' AND parution <= fin)::int END AS "appliqueesAuDepart"
      FROM m
      GROUP BY groupe
    `;
    for (const l of lignes) r.set(l.groupe, statsApplication(l));
    return r;
  }
}
