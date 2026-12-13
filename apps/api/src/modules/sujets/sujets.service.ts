// =============================================================================
// Module Sujets V2 - Service (Business Logic)
// Les scrutins sont atteints via les dossiers (pas de table pivot ScrutinSujet)
// =============================================================================

import { PrismaClient } from '@prisma/client';
import { chronologieDesDossiers } from '../dossiers/chronologie';
import { parseActesLegislatifs } from '../../utils/parse-actes-legislatifs';
import { buildJournalOfficielUrl } from '../../utils/journal-officiel';
import { GROUPE_DE_L_AMENDEMENT } from '../../utils/groupe-epoque';
import { fetchGoogleNews } from '../../utils/google-news';
import { renvoisDesResumes } from '../../utils/renvois-legi';
import type {
  SujetsListQuery,
  SujetScrutinsQuery,
  SujetDossiersQuery,
} from './sujets.schema';

// =============================================================================
// SERVICE CLASS
// =============================================================================

export class SujetsService {
  constructor(private prisma: PrismaClient) {}

  /**
   * Liste des sujets avec pagination et filtres
   */
  async list(query: SujetsListQuery) {
    const { page, limit, category, search, featured } = query;
    const skip = (page - 1) * limit;

    const where = {
      actif: true,
      ...(category && { category }),
      ...(featured !== undefined && { featured }),
      ...(search && {
        OR: [
          { label: { contains: search, mode: 'insensitive' as const } },
          { description: { contains: search, mode: 'insensitive' as const } },
        ],
      }),
    };

    const [sujets, total] = await Promise.all([
      this.prisma.sujet.findMany({
        where,
        orderBy: [
          { featured: 'desc' },
          { featuredOrder: 'asc' },
          { scrutinCount: 'desc' },
        ],
        skip,
        take: limit,
        select: {
          id: true,
          slug: true,
          label: true,
          description: true,
          category: true,
          dossierCount: true,
          scrutinCount: true,
          matchMethod: true,
          status: true,
          dateDebut: true,
          dateFin: true,
          dateDernierVote: true,
          featured: true,
          featuredOrder: true,
          createdAt: true,
        },
      }),
      this.prisma.sujet.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      data: sujets,
      meta: {
        total,
        page,
        limit,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    };
  }

  /**
   * Détail d'un sujet par slug
   */
  async getBySlug(slug: string) {
    const sujet = await this.prisma.sujet.findFirst({
      where: { slug, actif: true },
      select: {
        id: true,
        slug: true,
        label: true,
        description: true,
        category: true,
        dossierCount: true,
        scrutinCount: true,
        matchMethod: true,
        status: true,
        dateDebut: true,
        dateFin: true,
        dateDernierVote: true,
        resume: true,
        enjeux: true,
        featured: true,
        featuredOrder: true,
        actif: true,
        createdAt: true,
        updatedAt: true,
        liens: {
          select: {
            id: true,
            famille: true,
            titre: true,
            url: true,
            source: true,
            sourceLabel: true,
            datePublication: true,
            ordre: true,
          },
          orderBy: [{ famille: 'asc' }, { ordre: 'asc' }, { titre: 'asc' }],
        },
      },
    });

    if (!sujet) return null;

    // Regroupe les liens sortants par famille (construction / contexte).
    // La famille "presse" n'est pas servie ici (live + cache, cf. plan).
    const { liens, ...rest } = sujet;
    // Articles et textes de loi cités par le résumé et les enjeux que les
    // dossiers du sujet citent aussi (#149), liens Légifrance à la date du résumé.
    const renvois = await renvoisDesResumes(this.prisma, 'sujet', sujet.id, { resume: sujet.resume, enjeux: sujet.enjeux });
    return {
      ...rest,
      renvoisResume: renvois.resume,
      renvoisEnjeux: renvois.enjeux,
      liens: {
        construction: liens.filter(l => l.famille === 'construction'),
        contexte: liens.filter(l => l.famille === 'contexte'),
      },
    };
  }

  /**
   * Sujets featured pour la homepage
   */
  async getFeatured(limit: number = 6) {
    const sujets = await this.prisma.sujet.findMany({
      where: { featured: true, actif: true },
      orderBy: { featuredOrder: 'asc' },
      take: limit,
      select: {
        id: true,
        slug: true,
        label: true,
        description: true,
        category: true,
        dossierCount: true,
        scrutinCount: true,
        status: true,
        dateDebut: true,
        dateFin: true,
      },
    });

    return { data: sujets };
  }

  /**
   * Dossiers d'un sujet avec pagination
   */
  /**
   * Le parcours d'un sujet : les étapes de TOUS ses textes, entrelacées.
   *
   * Un sujet rassemble la version de l'Assemblée et celle du Sénat, parfois
   * plusieurs lectures. Les montrer dossier par dossier casserait la navette,
   * qui est justement ce qu'on veut lire : chaque étape nomme donc son texte et
   * la chronologie est unique.
   */
  async getChronologie(slug: string) {
    const sujet = await this.prisma.sujet.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (!sujet) return null;

    const dossiers = await this.prisma.dossierLegislatif.findMany({
      where: { sujetId: sujet.id },
      select: { id: true, uid: true, titre: true },
    });

    return { data: await chronologieDesDossiers(this.prisma, dossiers) };
  }

  async getDossiers(slug: string, query: SujetDossiersQuery) {
    const { page, limit } = query;
    const skip = (page - 1) * limit;

    const sujet = await this.prisma.sujet.findUnique({
      where: { slug },
      select: { id: true },
    });

    if (!sujet) return null;

    const where = { sujetId: sujet.id };

    const [dossiers, total] = await Promise.all([
      this.prisma.dossierLegislatif.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          uid: true,
          titre: true,
          titreCourt: true,
          procedureCode: true,
          procedureLibelle: true,
          urlAN: true,
          urlSenat: true,
          etat: true,
          dateDepot: true,
          dateAdoption: true,
          loiNumero: true,
          loiTitre: true,
          loiDateJO: true,
          urlLegifrance: true,
          sourceData: true,
          _count: { select: { scrutins: true } },
        },
      }),
      this.prisma.dossierLegislatif.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      data: dossiers.map(d => ({
        ...d,
        chambre: d.uid.startsWith('SENAT') ? 'senat' : 'assemblee',
        scrutinCount: d._count.scrutins,
        legislativeSteps: parseActesLegislatifs(d.sourceData, { etat: d.etat, loiDateJO: d.loiDateJO }),
        urlJournalOfficiel: buildJournalOfficielUrl(d.sourceData),
        _count: undefined,
        sourceData: undefined,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    };
  }

  /**
   * Résout le sort d'un slug de sujet désactivé.
   *
   * 137 sujets ont été désactivés le 2026-07-29 : ils n'existaient que parce que
   * leurs dossiers avaient capté les scrutins d'autres législatures. Leurs URLs
   * restent appelées, et le front servait un « introuvable » en HTTP 200 — un
   * soft 404 que Google continue d'indexer.
   *
   * Renvoie le dossier de destination : la page dossier reste le contenu le plus
   * proche de ce que l'URL promettait.
   *
   * Le cas à plusieurs dossiers renvoyait `null`, donc un 404 — 26 URLs, toutes
   * celles dont le slug est resté un identifiant technique. Ce sont des sujets
   * inter-chambres : un dossier AN et son homologue Sénat portant le même texte.
   * Le dossier AN de ces 26 n'a pas de titre (`titre_court` = son propre uid,
   * ce qui est précisément la raison pour laquelle le label, puis le slug, sont
   * retombés sur l'uid). Le seul des deux qui porte un intitulé lisible est donc
   * la seule cible défendable, et l'ordre ci-dessous la désigne sans arbitraire.
   *
   * Le tri est total — il départage jusqu'à l'uid — pour que la cible d'une URL
   * ne dépende jamais de l'ordre de lecture de Postgres.
   */
  async resolveArchivedSlug(slug: string) {
    const sujet = await this.prisma.sujet.findUnique({
      where: { slug },
      select: { id: true, actif: true },
    });

    if (!sujet || sujet.actif) return null;

    // Agrégat écrit à la main plutôt qu'un `_count` Prisma : sur une relation,
    // `_count` déclenche un comptage non borné de toute la table liée à chaque
    // appel (cf. le spill temporaire en prod).
    const cibles = await this.prisma.$queryRaw<{ uid: string }[]>`
      SELECT d.uid
      FROM dossiers_legislatifs d
      WHERE d.sujet_id = ${sujet.id}
      ORDER BY
        (SELECT COUNT(*) FROM scrutins sc WHERE sc.dossier_id = d.id) DESC,
        (d.titre_court IS NOT NULL AND d.titre_court <> d.uid) DESC,
        d.date_depot DESC NULLS LAST,
        d.uid ASC
      LIMIT 1
    `;

    return { dossierUid: cibles[0]?.uid ?? null };
  }

  /**
   * Documents parlementaires liés à un sujet mais dépourvus de vote.
   *
   * La liste des dossiers ne montre que ceux ayant au moins un scrutin
   * (`dossiers.controller.ts`), ce qui écarte 19 135 dossiers sur 21 055 :
   * rapports d'information, missions d'application, textes non votés. Utile en
   * général, mais ça rend introuvable le rapport d'application d'une loi dont on
   * consulte justement le sujet.
   *
   * Le rattachement se déduit du titre : ces documents citent le numéro de la loi
   * (« Rapport d'information sur l'application de la loi n° 2023-580 »), alors que
   * leur colonne `loi_numero` est vide — ils ne sont pas eux-mêmes une loi.
   */
  async getDocumentsLies(slug: string) {
    const sujet = await this.prisma.sujet.findFirst({
      where: { slug, actif: true },
      select: { id: true },
    });

    if (!sujet) return null;

    const documents = await this.prisma.$queryRaw<
      {
        uid: string;
        titre: string;
        procedureLibelle: string | null;
        urlAN: string | null;
        urlSenat: string | null;
        dateDepot: Date | null;
        loiRef: string;
      }[]
    >`
      SELECT DISTINCT ON (doc.uid)
        doc.uid,
        doc.titre,
        doc.procedure_libelle AS "procedureLibelle",
        doc.url_an AS "urlAN",
        doc.url_senat AS "urlSenat",
        doc.date_depot AS "dateDepot",
        loi.loi_numero AS "loiRef"
      FROM dossiers_legislatifs loi
      JOIN dossiers_legislatifs doc
        ON substring(doc.titre from 'n°\\s*([0-9]{4}-[0-9]+)') = loi.loi_numero
      WHERE loi.sujet_id = ${sujet.id}
        AND loi.loi_numero IS NOT NULL
        -- Un document du sujet lui-même n'est pas un document « lié ».
        AND (doc.sujet_id IS NULL OR doc.sujet_id <> ${sujet.id})
        -- Seuls les dossiers sans vote : les autres sont déjà dans la liste.
        AND NOT EXISTS (SELECT 1 FROM scrutins s WHERE s.dossier_id = doc.id)
      ORDER BY doc.uid, doc.date_depot DESC NULLS LAST
    `;

    return documents.map(d => ({
      ...d,
      chambre: d.uid.startsWith('SENAT') ? 'senat' : 'assemblee',
    }));
  }

  /**
   * Scrutins d'un sujet avec pagination (via les dossiers)
   */
  async getScrutins(slug: string, query: SujetScrutinsQuery) {
    const { page, limit, chambre, nature } = query;
    const skip = (page - 1) * limit;

    const sujet = await this.prisma.sujet.findUnique({
      where: { slug },
      select: { id: true },
    });

    if (!sujet) return null;

    const where = {
      dossier: { sujetId: sujet.id },
      ...(chambre && { chambre }),
      ...(nature && { natureVote: nature }),
    };

    const [scrutins, total] = await Promise.all([
      this.prisma.scrutin.findMany({
        where,
        orderBy: { date: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          numero: true,
          chambre: true,
          session: true,
          date: true,
          titre: true,
          typeVote: true,
          natureVote: true,
          sort: true,
          nombrePour: true,
          nombreContre: true,
          nombreAbstention: true,
          tags: true,
          importance: true,
        },
      }),
      this.prisma.scrutin.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      data: scrutins,
      meta: {
        total,
        page,
        limit,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    };
  }

  /**
   * Famille « Presse » — articles de presse récupérés en live via Google
   * Actualités (non stockés). La requête est construite depuis le label du
   * sujet (nom courant), au plus près de la façon dont la presse en parle.
   * Le cache Redis (TTL ~3h, géré au niveau du controller) garde le flux frais.
   */
  async getPresse(slug: string) {
    const sujet = await this.prisma.sujet.findFirst({
      where: { slug, actif: true },
      select: { id: true, label: true },
    });

    if (!sujet) return null;

    const query = sujet.label.trim();
    const articles = await fetchGoogleNews(query, { limit: 12 });

    return {
      data: articles,
      meta: {
        query,
        source: 'google-news',
        fetchedAt: new Date().toISOString(),
      },
    };
  }

  /**
   * Stats de votes par groupe pour un sujet
   * Agrège les votes de tous les scrutins des dossiers du sujet
   */
  async getVoteStats(slug: string) {
    const sujet = await this.prisma.sujet.findUnique({
      where: { slug },
      select: { id: true, groupeAmendementDescriptions: true },
    });

    if (!sujet) return null;

    const stats = await this.prisma.$queryRaw<Array<{
      groupe_nom: string;
      groupe_slug: string;
      groupe_couleur: string;
      groupe_chambre: string;
      position: string;
      count: bigint;
    }>>`
      SELECT
        COALESCE(gp.nom_court, gp.nom) as groupe_nom,
        gp.slug as groupe_slug,
        gp.couleur as groupe_couleur,
        gp.chambre as groupe_chambre,
        v.position,
        COUNT(*) as count
      FROM dossiers_legislatifs dl
      JOIN scrutins s ON s.dossier_id = dl.id
      JOIN votes v ON v.scrutin_id = s.id
      JOIN parlementaires p ON v.parlementaire_id = p.id
      LEFT JOIN groupes_politiques gp ON p.groupe_id = gp.id
      WHERE dl.sujet_id = ${sujet.id}
      GROUP BY gp.nom_court, gp.nom, gp.slug, gp.couleur, gp.chambre, v.position
    `;

    // Amendements par groupe (parallel query)
    const amendementStats = await this.prisma.$queryRaw<Array<{
      groupe_slug: string;
      groupe_chambre: string;
      amendement_count: bigint;
    }>>`
      SELECT
        gp.slug as groupe_slug,
        gp.chambre as groupe_chambre,
        COUNT(*) as amendement_count
      FROM amendements a
      JOIN dossiers_legislatifs dl ON a.dossier_id = dl.id
      JOIN parlementaires p ON a.parlementaire_id = p.id
      ${GROUPE_DE_L_AMENDEMENT}
      WHERE dl.sujet_id = ${sujet.id}
      GROUP BY gp.slug, gp.chambre
    `;

    // Index amendement counts by groupe key
    const amendementsByGroupe = new Map<string, number>();
    for (const row of amendementStats) {
      const key = `${row.groupe_slug}-${row.groupe_chambre}`;
      amendementsByGroupe.set(key, Number(row.amendement_count));
    }

    // Transformer en structure par groupe
    const byGroupe: Record<string, {
      nom: string;
      slug: string;
      couleur: string;
      chambre: string;
      votes: { pour: number; contre: number; abstention: number; absent: number };
      amendements: number;
    }> = {};

    for (const row of stats) {
      const groupeKey = row.groupe_slug
        ? `${row.groupe_slug}-${row.groupe_chambre}`
        : 'non-inscrit';

      if (!byGroupe[groupeKey]) {
        byGroupe[groupeKey] = {
          nom: row.groupe_nom || 'Non inscrit',
          slug: row.groupe_slug || 'non-inscrit',
          couleur: row.groupe_couleur || '#808080',
          chambre: row.groupe_chambre || 'assemblee',
          votes: { pour: 0, contre: 0, abstention: 0, absent: 0 },
          amendements: amendementsByGroupe.get(groupeKey) ?? 0,
        };
      }

      byGroupe[groupeKey].votes[row.position as keyof typeof byGroupe[string]['votes']] = Number(row.count);
    }

    return {
      data: Object.values(byGroupe),
      groupeAmendementDescriptions: (sujet.groupeAmendementDescriptions as Record<string, string> | null) ?? {},
    };
  }
}

export default SujetsService;
