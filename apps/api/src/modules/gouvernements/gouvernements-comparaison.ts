import { Prisma, PrismaClient } from '@prisma/client';
import { compterProjets } from './gouvernements-bilan';
import type { StatsNatureQuestions, StatsQuestions } from '../questions/questions-stats';

// =============================================================================
// Comparer les gouvernements (G5, #157 ; SPEC-COMPARER-GOUVERNEMENTS.md).
//
// Aucune définition nouvelle : les chiffres sont ceux des pages d'un
// gouvernement et d'un membre. Le comparateur ajoute seulement
// - les rapports au mois d'exercice (D3), jamais sous 90 jours ;
// - le seuil des pourcentages (D5) : pas de taux sur moins de 20 éléments ;
// - les questions héritées (D4) : reçues par un gouvernement ou un poste,
//   mais déposées avant sa nomination (une caduque compte pour le poste en
//   fonction à sa clôture, cf. questions-stats.ts).
// =============================================================================

/** En dessous, pas de rapport au mois : le nombre seul (D3). */
export const JOURS_MIN_PAR_MOIS = 90;
/** En dessous, pas de pourcentage : les nombres seuls (D5). */
export const SEUIL_POURCENTAGE = 20;
/** Un mois moyen, en jours (365,25 / 12). */
const JOURS_PAR_MOIS = 30.4375;

/** `n` rapporté au mois d'exercice, à une décimale ; null sous 90 jours (D3). */
export function parMois(n: number, jours: number): number | null {
  if (jours < JOURS_MIN_PAR_MOIS) return null;
  return Math.round((n / (jours / JOURS_PAR_MOIS)) * 10) / 10;
}

/** Une part en %, à une décimale ; null sous 20 éléments (D5). */
export function part(n: number, sur: number): number | null {
  return sur >= SEUIL_POURCENTAGE ? Math.round((n / sur) * 1000) / 10 : null;
}

/** Les taux d'une nature de questions, recalculés sous le seuil de D5 (null sur moins de 20 questions). */
export function seuillerNature(s: StatsNatureQuestions): StatsNatureQuestions {
  const echues = s.enAttenteHorsDelai;
  return {
    ...s,
    tauxReponse: part(s.repondues, s.repondues + echues),
    tauxReponseCaduquesComprises: part(s.repondues, s.repondues + echues + s.caduques),
    partDansLesDelais: part(s.reponduesDansLesDelais, s.repondues),
  };
}

export interface Heritees {
  /** Questions reçues, mais déposées avant la nomination */
  recues: number;
  /** Dont closes sans réponse (caduques) */
  caduques: number;
}

const AUCUNE_HERITEE: Heritees = { recues: 0, caduques: 0 };

/** Les questions d'un groupe pour le comparateur : seuil de D5, et la part héritée de D4. */
export function questionsComparees(
  s: StatsQuestions,
  heritees: { ecrite?: Heritees; orale?: Heritees },
  jours: number,
) {
  const ecrites = heritees.ecrite ?? AUCUNE_HERITEE;
  const orales = heritees.orale ?? AUCUNE_HERITEE;
  const deposeesPendant = s.ecrites.recues - ecrites.recues + (s.orales.recues - orales.recues);
  return {
    ecrites: { ...seuillerNature(s.ecrites), heritees: ecrites },
    orales: { ...seuillerNature(s.orales), heritees: orales },
    gouvernement: { ...s.gouvernement, parMois: parMois(s.gouvernement.recues, jours) },
    /** Écrites et orales déposées pendant l'exercice, par mois (sans les héritées) */
    deposeesPendantParMois: parMois(deposeesPendant, jours),
    /** Questions au ministre déduit du thème (Sénat avant 2017) : comptées, ou à part pour une personne */
    deduites: s.deduites,
  };
}

// -----------------------------------------------------------------------------
// Changements de composition. Même règle que la page d'un gouvernement
// (apps/web/lib/gouvernements.ts, `changements`) : les deux vont ensemble.
// -----------------------------------------------------------------------------

interface PosteDate {
  dateDebut: string;
  dateFin: string | null;
}

interface Changement {
  date: string;
  entrees: number;
  sorties: number;
}

function lendemain(jour: string): string {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Le nombre de changements de composition en cours de gouvernement : un poste
 * qui commence après la nomination, ou qui finit avant la fin (pas au jour de
 * la fin : affaires courantes). Une journée de sorties seules suivie d'entrées
 * le lendemain est un seul remaniement. La nomination des membres, quand le
 * Premier ministre est seul au premier jour, n'en est pas un.
 */
export function nombreDeChangements(g: { dateDebut: string; dateFin: string | null }, postes: readonly PosteDate[]): number {
  const parDate = new Map<string, Changement>();
  const a = (date: string) => {
    let c = parDate.get(date);
    if (!c) parDate.set(date, (c = { date, entrees: 0, sorties: 0 }));
    return c;
  };
  for (const p of postes) {
    if (p.dateDebut > g.dateDebut) a(p.dateDebut).entrees++;
    if (p.dateFin && (g.dateFin === null || p.dateFin < g.dateFin)) a(p.dateFin).sorties++;
  }
  const liste = [...parDate.values()].sort((x, y) => x.date.localeCompare(y.date));
  const tous: Changement[] = [];
  for (let i = 0; i < liste.length; i++) {
    const c = liste[i]!;
    const suivant = liste[i + 1];
    if (c.entrees === 0 && suivant && suivant.entrees > 0 && suivant.date === lendemain(c.date)) {
      liste[i + 1] = { date: suivant.date, entrees: suivant.entrees, sorties: c.sorties + suivant.sorties };
      continue;
    }
    tous.push(c);
  }
  const premierMinistreSeul = postes.filter((p) => p.dateDebut === g.dateDebut).length <= 1;
  const premier = tous[0];
  const nomination = premierMinistreSeul && premier !== undefined && premier.entrees > 0 && premier.sorties === 0;
  return nomination ? tous.length - 1 : tous.length;
}

// -----------------------------------------------------------------------------
// Requêtes : une par famille de chiffres, pour tous les groupes demandés.
// -----------------------------------------------------------------------------

export interface MembreHeritage {
  posteId: string;
  groupe: string;
  /** Date de référence (nomination du gouvernement, ou début du poste), AAAA-MM-JJ */
  debut: string;
}

export class ComparaisonRequetes {
  constructor(private prisma: PrismaClient) {}

  /** Projets de loi de chaque gouvernement, comptés comme sur sa page (`compterProjets`). */
  async textesDesGouvernements(gouvernementIds: readonly string[]) {
    const lignes = await this.prisma.$queryRaw<Array<{ gouvernementId: string; nature: string; stade: string }>>`
      SELECT gouvernement_id AS "gouvernementId", nature, stade
      FROM projets_loi
      WHERE gouvernement_id = ANY(${[...gouvernementIds]}::text[])`;
    return new Map(gouvernementIds.map((id) => [id, compterProjets(lignes.filter((l) => l.gouvernementId === id))]));
  }

  /**
   * Projets signés par chaque membre, sur tous ses postes : chef de file, sinon
   * cosignataire. Un projet ne compte que dans un rôle, le plus fort, comme
   * l'application des lois d'un membre.
   */
  async textesDesMembres(membreIds: readonly string[]) {
    const lignes = await this.prisma.$queryRaw<Array<{ membreId: string; nature: string; stade: string; chef: boolean }>>`
      SELECT po.membre_id AS "membreId", pl.nature, pl.stade, bool_or(s.role = 'chef_de_file') AS chef
      FROM projets_loi_signataires s
      JOIN postes_ministeriels po ON po.id = s.poste_id
      JOIN projets_loi pl ON pl.id = s.projet_id
      WHERE po.membre_id = ANY(${[...membreIds]}::text[]) AND s.role IN ('chef_de_file', 'cosignataire')
      GROUP BY po.membre_id, pl.id, pl.nature, pl.stade`;
    return new Map(
      membreIds.map((id) => {
        const siennes = lignes.filter((l) => l.membreId === id);
        return [id, { chefDeFile: compterProjets(siennes.filter((l) => l.chef)), cosignataire: siennes.filter((l) => !l.chef).length }];
      }),
    );
  }

  /** Recours au 49.3 et motions de censure de chaque gouvernement. */
  async censureDesGouvernements(gouvernementIds: readonly string[]) {
    const ids = [...gouvernementIds];
    const lignes = await this.prisma.$queryRaw<Array<{ gouvernementId: string; engagements: number; motions: number; motionsAdoptees: number }>>`
      SELECT g.id AS "gouvernementId",
        (SELECT COUNT(*)::int FROM engagements_responsabilite e JOIN postes_ministeriels p ON p.id = e.poste_id
          WHERE p.gouvernement_id = g.id) AS engagements,
        (SELECT COUNT(*)::int FROM motions_censure m WHERE m.gouvernement_id = g.id) AS motions,
        (SELECT COUNT(*)::int FROM motions_censure m JOIN scrutins s ON s.id = m.scrutin_id
          WHERE m.gouvernement_id = g.id AND s.sort = 'adopte') AS "motionsAdoptees"
      FROM gouvernements g
      WHERE g.id = ANY(${ids}::text[])`;
    return new Map(lignes.map(({ gouvernementId, ...l }) => [gouvernementId, l]));
  }

  /**
   * Réponses en séance de groupes de postes (`groupe` : un gouvernement, un
   * membre). Le total seul : la chambre est dans `interventions`, et la lire
   * coûte une lecture du disque par réponse (13 462 pour trois gouvernements,
   * 10 s en prod le 12/12/2026). Le détail par chambre est sur la page d'un membre.
   */
  async reponsesEnSeance(membres: ReadonlyArray<{ posteId: string; groupe: string }>) {
    const resultat = new Map<string, number>();
    if (membres.length === 0) return resultat;
    const lignes = await this.prisma.$queryRaw<Array<{ groupe: string; n: number }>>`
      SELECT g.groupe, COUNT(*)::int AS n
      FROM reponses_gouvernement r
      JOIN unnest(${membres.map((m) => m.posteId)}::text[], ${membres.map((m) => m.groupe)}::text[]) AS g(poste_id, groupe)
        ON g.poste_id = r.poste_id
      GROUP BY g.groupe`;
    for (const groupe of new Set(membres.map((m) => m.groupe))) {
      resultat.set(groupe, lignes.find((l) => l.groupe === groupe)?.n ?? 0);
    }
    return resultat;
  }

  /**
   * Questions écrites et orales reçues par des groupes de postes mais déposées
   * avant leur date de référence (D4), par nature. Les dates passent en texte,
   * jamais nulles (piège 22P03 des tableaux de dates, cf. application-lois-stats).
   */
  async questionsHeritees(membres: readonly MembreHeritage[], options: { sansDeduites?: boolean } = {}) {
    const resultat = new Map<string, { ecrite?: Heritees; orale?: Heritees }>();
    if (membres.length === 0) return resultat;
    const lignes = await this.prisma.$queryRaw<Array<{ groupe: string; nature: 'ecrite' | 'orale'; recues: number; caduques: number }>>`
      SELECT g.groupe, q.nature,
        COUNT(*)::int AS recues,
        COUNT(*) FILTER (WHERE q.statut = 'caduque')::int AS caduques
      FROM questions q
      JOIN unnest(
        ${membres.map((m) => m.posteId)}::text[],
        ${membres.map((m) => m.groupe)}::text[],
        ${membres.map((m) => m.debut)}::text[]
      ) AS g(poste_id, groupe, debut) ON g.poste_id = q.poste_id
      WHERE q.nature IN ('ecrite', 'orale') AND q.date_depot < g.debut::date
        ${options.sansDeduites ? Prisma.sql`AND q.liaison IS DISTINCT FROM 'theme_date'` : Prisma.empty}
      GROUP BY g.groupe, q.nature`;
    for (const l of lignes) {
      const r = resultat.get(l.groupe) ?? {};
      r[l.nature] = { recues: l.recues, caduques: l.caduques };
      resultat.set(l.groupe, r);
    }
    return resultat;
  }
}
