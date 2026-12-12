import { PrismaClient } from '@prisma/client';
import { jourAParis } from '../../utils/jour-paris';
import {
  ApplicationLoisStats,
  DELAI_APPLICATION_MOIS,
  SOURCE_APPLICATION_LOIS,
  type MembreGroupe,
  type StatsApplication,
} from './application-lois-stats';

// =============================================================================
// Application des lois (G3, #126) : ce que l'API sert d'une loi, de ses
// mesures, des lois d'un gouvernement et de celles d'un membre du Gouvernement.
// Définitions : `application-lois-stats.ts`.
// =============================================================================

const jour = (d: Date): string => d.toISOString().slice(0, 10);
const jourOuNull = (d: Date | null): string | null => (d ? jour(d) : null);

/** La page Légifrance d'un texte publié au Journal officiel. */
export const urlLegifrance = (cid: string): string => `https://www.legifrance.gouv.fr/jorf/id/${cid}`;

/** Le jour, six mois après une date (AAAA-MM-JJ), comme l'`interval` de Postgres (31/08 → 28/02). */
export function plusMois(jourIso: string, mois: number): string {
  const [a, m, j] = jourIso.split('-').map(Number) as [number, number, number];
  const cible = new Date(Date.UTC(a, m - 1 + mois, 1));
  const dernier = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate();
  cible.setUTCDate(Math.min(j, dernier));
  return jour(cible);
}

/** Nature d'une loi, pour la page et l'API */
export function statutLoi(l: { applicationDirecte: boolean; sansEcheancier: boolean; mesuresAttendues: number }) {
  if (l.mesuresAttendues > 0) return 'mesures' as const;
  if (l.sansEcheancier) return 'sans_echeancier' as const;
  return 'application_directe' as const;
}

/**
 * État d'une mesure pour le lecteur (D5) : une mesure en attente d'une loi de
 * moins de six mois est « dans le délai », au-delà « en retard ».
 */
export function statutMesure(etat: string, limite: string, aujourdhui: string) {
  if (etat === 'appliquee') return 'appliquee' as const;
  if (etat === 'sans_objet') return 'sans_objet' as const;
  if (etat === 'en_attente') return limite < aujourdhui ? ('en_retard' as const) : ('dans_le_delai' as const);
  return 'inconnu' as const;
}

const SELECT_LOI = {
  id: true,
  jorftext: true,
  numero: true,
  titre: true,
  dateLoi: true,
  applicationDirecte: true,
  sansEcheancier: true,
  ratificationAccord: true,
  habilitation: true,
  ratificationOrdonnances: true,
  mesuresAttendues: true,
  mesuresAppliquees: true,
  dossierAn: { select: { uid: true } },
  dossierSenat: { select: { uid: true } },
  gouvernement: { select: { slug: true } },
} as const;

type LoiLue = {
  id: string;
  jorftext: string;
  numero: string | null;
  titre: string;
  dateLoi: Date;
  applicationDirecte: boolean;
  sansEcheancier: boolean;
  ratificationAccord: boolean;
  habilitation: boolean;
  ratificationOrdonnances: boolean;
  mesuresAttendues: number;
  mesuresAppliquees: number;
  dossierAn: { uid: string } | null;
  dossierSenat: { uid: string } | null;
  gouvernement: { slug: string } | null;
};

function loiPublique(l: LoiLue, stats: StatsApplication | undefined, aujourdhui: string) {
  const dateLoi = jour(l.dateLoi);
  const limite = plusMois(dateLoi, DELAI_APPLICATION_MOIS);
  return {
    jorftext: l.jorftext,
    numero: l.numero,
    titre: l.titre,
    dateLoi,
    urlLegifrance: urlLegifrance(l.jorftext),
    statut: statutLoi(l),
    nature: {
      ratificationAccord: l.ratificationAccord,
      habilitation: l.habilitation,
      ratificationOrdonnances: l.ratificationOrdonnances,
    },
    /** Six mois après la loi ; passé ce jour, une mesure en attente est en retard */
    dateLimite: limite,
    delaiEcoule: limite < aujourdhui,
    dossiers: { assemblee: l.dossierAn?.uid ?? null, senat: l.dossierSenat?.uid ?? null },
    gouvernement: l.gouvernement?.slug ?? null,
    mesuresAttendues: stats?.mesuresAttendues ?? l.mesuresAttendues,
    mesuresAppliquees: stats?.mesuresAppliquees ?? l.mesuresAppliquees,
    mesuresEnAttente: stats?.mesuresEnAttente ?? 0,
    /** En attente alors que les six mois sont passés */
    enAttenteHorsDelai: stats?.enAttenteHorsDelai ?? 0,
    sixMois: stats?.sixMois ?? null,
    delaiMedianJours: stats?.delaiMedianJours ?? null,
  };
}

export type LoiApplicationPublique = ReturnType<typeof loiPublique>;

export class ApplicationLoisService {
  private stats: ApplicationLoisStats;

  constructor(private prisma: PrismaClient) {
    this.stats = new ApplicationLoisStats(prisma);
  }

  /** Date du fichier lu par la dernière synchronisation (Last-Modified), null avant la première. */
  async dateSource(): Promise<string | null> {
    const s = await this.prisma.sourceState.findUnique({
      where: { source_dataType: { source: 'leximpact', dataType: 'application_lois' } },
      select: { lastModified: true, lastSyncAt: true },
    });
    const d = s?.lastModified ?? s?.lastSyncAt ?? null;
    return d ? jour(d) : null;
  }

  async source() {
    return { ...SOURCE_APPLICATION_LOIS, miseAJour: await this.dateSource() };
  }

  /** La loi issue d'un dossier (AN ou Sénat), null si aucune. */
  private async loiDuDossier(dossierId: string): Promise<LoiLue | null> {
    return this.loiDesDossiers([dossierId]);
  }

  /**
   * La loi issue de l'un des dossiers (ceux d'un sujet : AN et Sénat), null si
   * aucune. Jamais deux lois pour un dossier (contrôle `application_lois_conflits`),
   * ni pour les dossiers d'un même sujet en pratique ; l'ordre rend la réponse
   * stable quand même : la plus récente.
   */
  private async loiDesDossiers(dossierIds: readonly string[]): Promise<LoiLue | null> {
    if (dossierIds.length === 0) return null;
    const ids = [...dossierIds];
    return this.prisma.loiApplication.findFirst({
      where: { OR: [{ dossierAnId: { in: ids } }, { dossierSenatId: { in: ids } }] },
      orderBy: [{ dateLoi: 'desc' }, { jorftext: 'asc' }],
      select: SELECT_LOI,
    });
  }

  /** Le bloc `application` du détail d'un dossier : la loi et ses comptes, null sans loi suivie. */
  async duDossier(dossierId: string, aujourdhui: string = jourAParis(new Date())) {
    return this.desDossiers([dossierId], aujourdhui);
  }

  /** Le bloc `application` du détail d'un sujet : la loi issue de ses dossiers, null sans loi suivie. */
  async desDossiers(dossierIds: readonly string[], aujourdhui: string = jourAParis(new Date())) {
    const loi = await this.loiDesDossiers(dossierIds);
    if (!loi) return null;
    const stats = (await this.stats.desGroupes([{ loiId: loi.id, groupe: loi.id }], aujourdhui)).get(loi.id);
    return { ...loiPublique(loi, stats, aujourdhui), dateCalcul: aujourdhui, source: await this.source() };
  }

  /** Les mesures de la loi issue d'un dossier, dans l'ordre de l'échéancier ; null sans loi. */
  async mesuresDuDossier(dossierId: string, aujourdhui: string = jourAParis(new Date())) {
    const loi = await this.loiDuDossier(dossierId);
    if (!loi) return null;
    const mesures = await this.prisma.$queryRaw<Array<{
      ordre: number;
      articles: string | null;
      baseLegale: string | null;
      objet: string | null;
      observation: string | null;
      etat: string;
      datePrevue: Date | null;
      datePrevueSource: string | null;
      delaiJours: number | null;
      texteCid: string | null;
      texteTitre: string | null;
      texteNature: string | null;
      texteNum: string | null;
      texteDate: Date | null;
    }>>`
      SELECT m.ordre, m.articles, m.base_legale AS "baseLegale", m.objet, m.observation, m.etat,
             m.date_prevue AS "datePrevue", m.date_prevue_source AS "datePrevueSource",
             m.delai_jours AS "delaiJours", m.texte_cid AS "texteCid",
             t.titre AS "texteTitre", t.nature AS "texteNature", t.num AS "texteNum", t.date_texte AS "texteDate"
      FROM mesures_application m
      -- Le texte tel qu'il a été publié : sa version la plus ancienne dans l'index LEGI.
      LEFT JOIN LATERAL (
        SELECT titre, nature, num, date_texte FROM legi_textes
        WHERE cid = m.texte_cid
        ORDER BY date_debut ASC NULLS LAST, id
        LIMIT 1
      ) t ON true
      WHERE m.loi_id = ${loi.id}
      ORDER BY m.ordre
    `;
    const dateLoi = jour(loi.dateLoi);
    const limite = plusMois(dateLoi, DELAI_APPLICATION_MOIS);
    const parution = (delai: number | null) => {
      if (delai === null) return null;
      const d = new Date(`${dateLoi}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + delai);
      return jour(d);
    };
    return {
      loi: loiPublique(loi, undefined, aujourdhui),
      mesures: mesures.map((m) => ({
        ordre: m.ordre,
        articles: m.articles,
        baseLegale: m.baseLegale,
        objet: m.objet,
        observation: m.observation,
        etat: m.etat,
        statut: statutMesure(m.etat, limite, aujourdhui),
        datePrevue: jourOuNull(m.datePrevue),
        datePrevueSource: m.datePrevueSource,
        delaiJours: m.delaiJours,
        /** Parution au JO du texte d'application : date de la loi + délai */
        dateParution: parution(m.delaiJours),
        texte: m.texteCid
          ? {
              cid: m.texteCid,
              titre: m.texteTitre,
              nature: m.texteNature,
              numero: m.texteNum,
              date: jourOuNull(m.texteDate),
              url: urlLegifrance(m.texteCid),
            }
          : null,
      })),
      dateCalcul: aujourdhui,
      source: await this.source(),
    };
  }

  /**
   * Indicateurs de gouvernements (G5 : tous en une requête). Un gouvernement
   * terminé a aussi ses mesures appliquées à son départ.
   */
  async desGouvernements(
    gouvernements: ReadonlyArray<{ id: string; slug: string; dateFin: string | null }>,
    aujourdhui: string = jourAParis(new Date()),
  ): Promise<Map<string, StatsApplication>> {
    const lois = await this.prisma.loiApplication.findMany({
      where: { gouvernementId: { in: gouvernements.map((g) => g.id) } },
      select: { id: true, gouvernementId: true },
    });
    const parId = new Map(gouvernements.map((g) => [g.id, g]));
    const membres: MembreGroupe[] = lois.map((l) => {
      const g = parId.get(l.gouvernementId!)!;
      return { loiId: l.id, groupe: g.slug, fin: g.dateFin };
    });
    return this.stats.desGroupes(membres, aujourdhui);
  }

  /** Les lois d'un gouvernement, chacune avec ses comptes, celles qui ont le plus de mesures en retard en tête. */
  async loisDuGouvernement(gouvernementId: string, aujourdhui: string = jourAParis(new Date())) {
    const lois = await this.prisma.loiApplication.findMany({ where: { gouvernementId }, select: SELECT_LOI });
    return { lois: await this.loisAvecComptes(lois, aujourdhui), dateCalcul: aujourdhui, source: await this.source() };
  }

  /**
   * Les lois issues des projets d'un membre du Gouvernement (D3) : chef de file
   * d'abord, cosignataire ensuite. Une loi n'est comptée que dans un rôle, le
   * plus fort. Les propositions de loi ne sont à aucun ministre.
   */
  async duMembre(membreId: string, aujourdhui: string = jourAParis(new Date())) {
    const roles = await this.prisma.$queryRaw<Array<{ loiId: string; role: 'chef_de_file' | 'cosignataire' }>>`
      SELECT l.id AS "loiId",
             CASE WHEN bool_or(s.role = 'chef_de_file') THEN 'chef_de_file' ELSE 'cosignataire' END AS role
      FROM projets_loi_signataires s
      JOIN postes_ministeriels po ON po.id = s.poste_id
      JOIN projets_loi p ON p.id = s.projet_id
      JOIN lois_application l ON l.dossier_an_id = p.dossier_id OR l.dossier_senat_id = p.dossier_id
      WHERE po.membre_id = ${membreId} AND s.role IN ('chef_de_file', 'cosignataire')
      GROUP BY l.id
    `;
    const [stats, lois] = await Promise.all([
      this.stats.desGroupes(roles.map((r) => ({ loiId: r.loiId, groupe: r.role })), aujourdhui),
      this.prisma.loiApplication.findMany({ where: { id: { in: roles.map((r) => r.loiId) } }, select: SELECT_LOI }),
    ]);
    const roleParJorftext = new Map(lois.map((l) => [l.jorftext, roles.find((r) => r.loiId === l.id)!.role]));
    return {
      chefDeFile: stats.get('chef_de_file') ?? null,
      cosignataire: stats.get('cosignataire') ?? null,
      lois: (await this.loisAvecComptes(lois, aujourdhui)).map((l) => ({ ...l, role: roleParJorftext.get(l.jorftext)! })),
      dateCalcul: aujourdhui,
      source: await this.source(),
    };
  }

  /**
   * Les comptes de `duMembre` pour plusieurs membres, en une requête, sans la
   * liste des lois (le comparateur, G5). Même règle : un rôle par loi et par
   * membre, le plus fort.
   */
  async desMembres(membreIds: readonly string[], aujourdhui: string = jourAParis(new Date())) {
    const roles = membreIds.length
      ? await this.prisma.$queryRaw<Array<{ membreId: string; loiId: string; role: 'chef_de_file' | 'cosignataire' }>>`
          SELECT po.membre_id AS "membreId", l.id AS "loiId",
                 CASE WHEN bool_or(s.role = 'chef_de_file') THEN 'chef_de_file' ELSE 'cosignataire' END AS role
          FROM projets_loi_signataires s
          JOIN postes_ministeriels po ON po.id = s.poste_id
          JOIN projets_loi p ON p.id = s.projet_id
          JOIN lois_application l ON l.dossier_an_id = p.dossier_id OR l.dossier_senat_id = p.dossier_id
          WHERE po.membre_id = ANY(${[...membreIds]}::text[]) AND s.role IN ('chef_de_file', 'cosignataire')
          GROUP BY po.membre_id, l.id
        `
      : [];
    const stats = await this.stats.desGroupes(
      roles.map((r) => ({ loiId: r.loiId, groupe: `${r.membreId}|${r.role}` })),
      aujourdhui,
    );
    return new Map(
      membreIds.map((id) => [
        id,
        { chefDeFile: stats.get(`${id}|chef_de_file`) ?? null, cosignataire: stats.get(`${id}|cosignataire`) ?? null },
      ]),
    );
  }

  private async loisAvecComptes(lois: readonly LoiLue[], aujourdhui: string) {
    const stats = await this.stats.desGroupes(lois.map((l) => ({ loiId: l.id, groupe: l.id })), aujourdhui);
    return lois
      .map((l) => loiPublique(l, stats.get(l.id), aujourdhui))
      // Les lois qui ont le plus de mesures en retard d'abord, puis en attente.
      .sort((a, b) =>
        b.enAttenteHorsDelai - a.enAttenteHorsDelai
        || b.mesuresEnAttente - a.mesuresEnAttente
        || b.dateLoi.localeCompare(a.dateLoi)
        || a.jorftext.localeCompare(b.jorftext));
  }
}
