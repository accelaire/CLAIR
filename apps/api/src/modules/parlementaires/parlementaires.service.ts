// =============================================================================
// Module Parlementaires - Service métier
// Supporte les députés (chambre='assemblee') et sénateurs (chambre='senat')
// =============================================================================

import { PrismaClient, Prisma } from '@prisma/client';
import { Redis } from 'ioredis';
import {
  ParlementairesListQuery,
  ParlementaireVotesQuery,
  ParlementaireVotesParDossierQuery,
  ParlementaireStats,
  PaginationMeta,
  Chambre,
} from './parlementaires.schema';
import { buildParlementaireSearchCondition } from '../../utils/search';
import {
  CTE_GROUP_MAJORITY_EPOQUE,
  joinMandatEpoque,
  scrutinsDesMandats,
} from '../../utils/groupe-epoque';
import { personnesParGroupe } from '../../utils/effectifs-groupes';
import { fuzzySearchCandidates, FuzzyCandidate } from '../../utils/fuzzy-search';
import { INTERVENTIONS_DE_FOND } from '../../utils/interventions';
import { priseDeParoleAuGouvernement, voteAbsentEmpeche } from '../../utils/empechements';
import { METADONNEES_AMENDEMENT_SELECT, avecNombreDeSousAmendements } from '../../utils/amendements';
import { FAMILLES_SORT, familleSort, type FamilleSort } from '../../utils/amendements-sort';
import { RENVOIS_SELECT, avecRenvois } from '../../utils/renvois-legi';
import { perimetreAmendements, type RoleAmendement } from '../../utils/amendements-role';
import { GouvernementsService } from '../gouvernements/gouvernements.service';
import { QuestionsService } from '../questions/questions.service';
import { DeclarationsHatvpService } from '../declarations-hatvp/declarations-hatvp.service';
import { parcoursDuParlementaire, textesDeposesDuParlementaire } from './fiche';
import { mandatsLocauxDuParlementaire } from './mandats-locaux';

// =============================================================================
// SESSIONS SÉNAT — l'axe temporel de la chambre haute
//
// Le Sénat n'a pas de législature : il ne se renouvelle jamais entièrement (deux
// cohortes de mandature y coexistent en permanence). Une « mandature » est une
// étiquette de cohorte — elle ne décrira jamais la chambre à un instant donné.
// Seule la SESSION ordinaire (1er oct. → 30 sept.) est une fenêtre de temps, donc
// le seul axe capable de répondre à « qui siégeait alors ? ».
//
// L'appartenance d'un sénateur à une session se DÉRIVE du chevauchement entre son
// mandat et la fenêtre : rien n'est stocké sur la personne.
// =============================================================================

/** En deçà de cette couverture, on refuse d'exposer la session : la servir
 *  reviendrait à présenter une demi-chambre comme si c'était le Sénat de l'époque. */
const SENAT_COUVERTURE_MIN = 330;

interface SessionWindow {
  label: string;
  debut: Date;
  fin: Date;
}

/** Fenêtre d'une session ordinaire ouverte en octobre `anneeDebut`. */
function sessionWindow(anneeDebut: number): SessionWindow {
  return {
    label: `${anneeDebut}-${anneeDebut + 1}`,
    debut: new Date(Date.UTC(anneeDebut, 9, 1)), // 1er octobre
    fin: new Date(Date.UTC(anneeDebut + 1, 8, 30)), // 30 septembre
  };
}

function parseSessionWindow(session: string): SessionWindow | null {
  const anneeDebut = Number(session.split('-')[0]);
  return Number.isFinite(anneeDebut) ? sessionWindow(anneeDebut) : null;
}

/**
 * Chambre d'une liste ou d'un rang. Un classement de présence toutes chambres
 * confondues ne compare que les députés : au Sénat, le taux tous scrutins ne
 * mesure pas la présence (les bulletins sont déposés par le groupe, présents ou
 * non) et la présence aux votes solennels ne se compare pas à celle de
 * l'Assemblée (ticket #108). Les sénateurs ont leur classement, sur la chambre
 * Sénat.
 */
export function chambreDuClassement(sort: string, chambre?: Chambre): Chambre | undefined {
  if (chambre) return chambre;
  return sort === 'presence' ? 'assemblee' : undefined;
}

/**
 * Filtre `MandatParlementaire` correspondant à la période demandée, quel que soit
 * l'axe : `legislature` (AN) ou `session` (Sénat, par chevauchement d'intervalle).
 * Renvoie `null` si aucune période n'est demandée.
 */
function buildPeriodMandatWhere(
  legislature?: number,
  session?: string,
): Prisma.MandatParlementaireWhereInput | null {
  if (legislature !== undefined) return { legislature };

  if (session) {
    const w = parseSessionWindow(session);
    if (!w) return null;
    // Le mandat chevauche la session : il a commencé avant sa fin, et n'était pas
    // déjà clos à son début.
    return {
      chambre: 'senat',
      dateDebut: { lte: w.fin },
      OR: [{ dateFin: null }, { dateFin: { gte: w.debut } }],
    };
  }

  return null;
}

/** Champs d'un amendement renvoyés par la liste d'un parlementaire. */
const AMENDEMENT_SELECT = {
  ...METADONNEES_AMENDEMENT_SELECT,
  id: true,
  uid: true,
  numero: true,
  legislature: true,
  chambre: true,
  texteRef: true,
  articleVise: true,
  ...RENVOIS_SELECT,
  exposeSommaire: true,
  auteurLibelle: true,
  sort: true,
  dateDepot: true,
  dateSort: true,
  scrutins: {
    select: {
      id: true,
      numero: true,
      chambre: true,
      session: true,
      titre: true,
      date: true,
      sort: true,
    },
    take: 1,
  },
  dossier: {
    select: {
      uid: true,
      titre: true,
      titreCourt: true,
    },
  },
} satisfies Prisma.AmendementSelect;

// =============================================================================
// PROJECTION DE LA LISTE DES PARLEMENTAIRES
//
// `select` explicite plutôt qu'`include`, pour deux raisons.
//
// 1. sourceData est le blob brut de l'API source (65 % du poids d'une fiche).
//    L'écarter en JS au shaping ne suffisait pas : Postgres lisait quand même la
//    colonne sur disque à chaque page. Elle reste servie sur le détail.
// 2. `_count` sur les relations a été retiré — voir countRelationsForPage().
//
// La liste reprend TOUS les scalaires du modèle sauf sourceData : le payload
// renvoyé est donc strictement identique à celui de la version `include`.
// =============================================================================
const PARLEMENTAIRE_LIST_SELECT = {
  id: true,
  slug: true,
  chambre: true,
  nom: true,
  prenom: true,
  sexe: true,
  dateNaissance: true,
  lieuNaissance: true,
  profession: true,
  photoUrl: true,
  twitter: true,
  facebook: true,
  email: true,
  siteWeb: true,
  actif: true,
  groupeId: true,
  circonscriptionId: true,
  serie: true,
  commissionPermanente: true,
  statsPresence: true,
  statsPresenceSolennel: true,
  statsLoyaute: true,
  statsParticipation: true,
  statsInterventions: true,
  statsAmendements: true,
  statsAmendementsAdoptes: true,
  statsQuestions: true,
  statsCalculatedAt: true,
  statsCarrierePresence: true,
  statsCarriereLoyaute: true,
  statsCarriereParticipation: true,
  statsCarriereInterventions: true,
  statsCarriereAmendements: true,
  statsCarrierePresenceSolennel: true,
  statsCarriereScrutins: true,
  statsCarriereClassable: true,
  statsScrutins: true,
  statsClassable: true,
  sourceId: true,
  createdAt: true,
  updatedAt: true,
  groupe: {
    select: {
      id: true,
      slug: true,
      chambre: true,
      nom: true,
      nomComplet: true,
      couleur: true,
      position: true,
    },
  },
  circonscription: {
    select: {
      id: true,
      departement: true,
      numero: true,
      nom: true,
      type: true,
    },
  },
} satisfies Prisma.ParlementaireSelect;

type ParlementaireListRow = Prisma.ParlementaireGetPayload<{
  select: typeof PARLEMENTAIRE_LIST_SELECT;
}>;

export class ParlementairesService {
  private readonly CACHE_TTL = 3600; // 1 hour (data synced daily)
  private readonly CACHE_TTL_LONG = 43200; // 12 hours

  constructor(
    private prisma: PrismaClient,
    private redis: Redis
  ) {}

  // ===========================================================================
  // TRI PARTAGÉ (liste + rang) — garantit un ordre identique entre les deux
  // ===========================================================================

  /**
   * Tri des listes et classements.
   *
   * `periode` choisit le jeu de colonnes de stats :
   *  - `mandat` (défaut) : le mandat EN COURS. C'est le seul tri qui compare des
   *    élus entre eux à dénominateur égal.
   *  - `carriere` : tous les mandats cumulés. Répond à une autre question — « qui
   *    a le plus siégé, tout compris » — et avantage mécaniquement les réélus.
   *
   * Les compteurs bruts (interventions, amendements) sont des totaux de carrière
   * dans les deux cas : ils ne dépendent d'aucun dénominateur de scrutins.
   */
  private buildParlementaireOrderBy(
    sort: string,
    order: 'asc' | 'desc',
    periode: 'mandat' | 'carriere' = 'mandat',
    chambre?: Chambre,
  ): Prisma.ParlementaireOrderByWithRelationInput[] {
    const carriere = periode === 'carriere';
    const primaryMap: Record<string, Prisma.ParlementaireOrderByWithRelationInput> = {
      nom: { nom: order },
      prenom: { prenom: order },
      // Au Sénat, la présence se mesure sur les votes personnels (scrutins
      // solennels) : le taux tous scrutins compte des bulletins déposés par le
      // groupe, présents ou non (ticket #108).
      // Un taux null (aucun scrutin à évaluer) n'est ni le meilleur ni le pire :
      // il va en fin de classement dans les deux sens. Postgres le mettrait en
      // tête d'un tri décroissant.
      presence:
        chambre === 'senat'
          ? carriere
            ? { statsCarrierePresenceSolennel: { sort: order, nulls: 'last' } }
            : { statsPresenceSolennel: { sort: order, nulls: 'last' } }
          : carriere
            ? { statsCarrierePresence: { sort: order, nulls: 'last' } }
            : { statsPresence: { sort: order, nulls: 'last' } },
      loyaute: carriere
        ? { statsCarriereLoyaute: { sort: order, nulls: 'last' } }
        : { statsLoyaute: { sort: order, nulls: 'last' } },
      activite: { statsInterventions: order },
      amendements: { statsAmendements: order },
      interventions: { statsInterventions: order },
    };
    const primary = primaryMap[sort] || { nom: order };
    // Un taux calculé sur trop peu de scrutins (SEUIL_SCRUTINS_CLASSEMENT,
    // côté ingestion) ne se compare pas aux autres : ses titulaires passent
    // après les classables, dans les deux sens de tri. Sans cela, 179 sénateurs
    // élus en septembre 2026, notés sur 28 scrutins, tenaient la tête à 100 %.
    // Le seuil compte tous les scrutins : il ne vaut pas pour la présence des
    // sénateurs, mesurée sur les seuls scrutins solennels, peu nombreux.
    const taux = sort === 'loyaute' || (sort === 'presence' && chambre !== 'senat');
    const classable: Prisma.ParlementaireOrderByWithRelationInput[] = taux
      ? [carriere ? { statsCarriereClassable: 'desc' } : { statsClassable: 'desc' }]
      : [];
    // Tiebreakers déterministes : indispensables pour que la liste paginée et le
    // calcul du rang ordonnent les ex æquo (ex. 0 amendement / 0 intervention,
    // ou stats null) de façon strictement identique. Sans cela, page =
    // ceil(rank / size) peut tomber sur la mauvaise page dans les gros paquets
    // d'égalités. `id` (unique) garantit un ordre total stable.
    return [...classable, primary, { nom: 'asc' }, { id: 'asc' }];
  }

  // ===========================================================================
  // RANG D'UN PARLEMENTAIRE DANS LE CLASSEMENT
  // ===========================================================================

  /**
   * Position 1-based d'un parlementaire dans le classement trié, avec le total.
   * Réutilise EXACTEMENT le where + orderBy de getParlementaires pour que
   * page = ceil(rank / pageSize) tombe sur la bonne page de la liste paginée.
   * Renvoie rank=null si le slug n'appartient pas à l'ensemble filtré.
   */
  async getParlementaireRank(
    slug: string,
    opts: {
      sort: string;
      order: 'asc' | 'desc';
      chambre?: Chambre;
      groupe?: string;
      periode?: 'mandat' | 'carriere';
    }
  ): Promise<{ rank: number | null; total: number }> {
    const { sort, order, chambre, groupe, periode } = opts;
    const cacheKey = `parlementaires:rank:${JSON.stringify({ slug, sort, order, chambre, groupe, periode })}`;

    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    const chambreClassement = chambreDuClassement(sort, chambre);
    const where: Prisma.ParlementaireWhereInput = {
      actif: true,
      ...(chambreClassement && { chambre: chambreClassement }),
      ...(groupe && { groupe: { slug: groupe } }),
    };

    const rows = await this.prisma.parlementaire.findMany({
      where,
      orderBy: this.buildParlementaireOrderBy(sort, order, periode, chambreClassement),
      select: { slug: true },
    });

    const index = rows.findIndex((r) => r.slug === slug);
    const result = { rank: index >= 0 ? index + 1 : null, total: rows.length };

    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  // ===========================================================================
  // LISTE DES PARLEMENTAIRES
  // ===========================================================================

  /**
   * Compteurs votes / interventions / amendements, bornés aux parlementaires de
   * la page courante.
   *
   * Remplace `_count: { select: { votes, interventions, amendements } }`, qui
   * faisait générer à Prisma trois LEFT JOIN sur des GROUP BY de la TOTALITÉ de
   * ces tables (`WHERE $8=$9`, soit aucun filtre) à chaque appel, pour n'en
   * conserver que les ~20 lignes affichées. Mesuré en prod le 2026-08-02 :
   * 2,9 Go de tables balayées et 162 Mo lus sur disque PAR APPEL, 574 ms de
   * moyenne — première source de lectures disque de toute la base, et ce qui
   * maintenait le page cache sous pression toute la journée.
   *
   * Les trois comptages partent en parallèle et tiennent chacun dans un Index
   * Only Scan sur `(parlementaire_id)` : ~17 ms de temps mur pour les trois.
   */
  private async countRelationsForPage(pageIds: string[]) {
    const empty = new Map<string, number>();
    if (pageIds.length === 0) {
      return { votes: empty, interventions: empty, amendements: empty };
    }

    const where = { parlementaireId: { in: pageIds } };
    const [votes, interventions, amendements] = await Promise.all([
      this.prisma.vote.groupBy({ by: ['parlementaireId'], where, _count: { _all: true } }),
      this.prisma.intervention.groupBy({
        by: ['parlementaireId'],
        where: { ...where, ...INTERVENTIONS_DE_FOND },
        _count: { _all: true },
      }),
      this.prisma.amendement.groupBy({ by: ['parlementaireId'], where, _count: { _all: true } }),
    ]);

    // parlementaireId est nullable sur Intervention et Amendement ; le `where`
    // exclut déjà les null, le filtre ne sert qu'à satisfaire le typage.
    const toMap = (
      rows: { parlementaireId: string | null; _count: { _all: number } }[],
    ): Map<string, number> =>
      new Map(
        rows
          .filter((r): r is typeof r & { parlementaireId: string } => r.parlementaireId !== null)
          .map((r) => [r.parlementaireId, r._count._all]),
      );

    return { votes: toMap(votes), interventions: toMap(interventions), amendements: toMap(amendements) };
  }

  async getParlementaires(query: ParlementairesListQuery, forcedChambre?: Chambre) {
    const chambre = forcedChambre || query.chambre;
    const cacheKey = `parlementaires:list:${JSON.stringify({ ...query, chambre })}`;

    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    const { page, limit, groupe, departement, search, actif, sort, order, legislature, session, periode } = query;
    const skip = (page - 1) * limit;

    // Filtre de PÉRIODE, deux axes selon la chambre :
    //  - AN    : `legislature` (15/16/17) — la cohorte EST la période.
    //  - Sénat : `session` (1er oct. → 30 sept.) — le Sénat ne se renouvelant jamais
    //            entièrement, seule une fenêtre de temps décrit la chambre à un
    //            instant donné. L'appartenance se dérive du CHEVAUCHEMENT avec
    //            l'intervalle du mandat : aucune session n'est stockée sur la personne.
    // Dans les deux cas, le groupe/circonscription de la période sont réinjectés au
    // shaping. Sans filtre de période : comportement courant (parlementaires actifs).
    const periodMandatWhere = buildPeriodMandatWhere(legislature, session);
    const chambreClassement = chambreDuClassement(sort, chambre);

    const where: Prisma.ParlementaireWhereInput = {
      ...(periodMandatWhere
        ? {
            mandatsParlementaires: {
              some: {
                ...periodMandatWhere,
                ...(groupe && { groupe: { slug: groupe } }),
                ...(departement && { circonscription: { departement } }),
              },
            },
          }
        : {
            actif,
            ...(groupe && { groupe: { slug: groupe } }),
            ...(departement && { circonscription: { departement } }),
          }),
      ...(chambreClassement && { chambre: chambreClassement }),
      ...(search && buildParlementaireSearchCondition(search)),
    };

    const orderBy = this.buildParlementaireOrderBy(sort, order, periode, chambreClassement);

    let [parlementaires, total]: [ParlementaireListRow[], number] = await Promise.all([
      this.prisma.parlementaire.findMany({
        where,
        select: PARLEMENTAIRE_LIST_SELECT,
        orderBy,
        skip,
        take: limit,
      }),
      this.prisma.parlementaire.count({ where }),
    ]);

    // Fuzzy search fallback: if exact search returned no results and there's a search term
    if (total === 0 && search) {
      const fuzzyResult = await this.fuzzySearchParlementaires(search, {
        chambre,
        groupe,
        departement,
        actif,
        limit,
        skip,
      });
      parlementaires = fuzzyResult.parlementaires;
      total = fuzzyResult.total;
    }

    // Compteurs bornés à la page — après le fallback fuzzy, qui peut remplacer
    // entièrement le jeu de résultats.
    const { votes: votesCount, interventions: interventionsCount, amendements: amendementsCount } =
      await this.countRelationsForPage(parlementaires.map((p) => p.id));

    const totalPages = Math.ceil(total / limit);
    const meta: PaginationMeta = {
      total,
      page,
      limit,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    };

    // Groupe/circonscription de la période filtrée, réinjectés au shaping (sinon la
    // liste afficherait le groupe COURANT pour une période passée). Une seule requête
    // pour toute la page : pas de N+1.
    const periodByPerson = new Map<string, { groupe: unknown; circonscription: unknown }>();
    if (periodMandatWhere && parlementaires.length > 0) {
      const periodMandats = await this.prisma.mandatParlementaire.findMany({
        where: { personneId: { in: parlementaires.map((p) => p.id) }, ...periodMandatWhere },
        // Plusieurs périodes dans la législature (député revenu) : la plus récente,
        // écrite en dernier dans la Map, donne le groupe et la circonscription.
        orderBy: [{ dateDebut: 'asc' }, { id: 'asc' }],
        select: {
          personneId: true,
          groupe: { select: { id: true, slug: true, chambre: true, nom: true, nomComplet: true, couleur: true, position: true } },
          circonscription: { select: { id: true, departement: true, numero: true, nom: true, type: true } },
        },
      });
      for (const m of periodMandats) {
        periodByPerson.set(m.personneId, { groupe: m.groupe, circonscription: m.circonscription });
      }
    }

    const result = {
      data: parlementaires.map((p) => {
        const period = periodByPerson.get(p.id);
        return {
        ...p,
        ...(period && { groupe: period.groupe, circonscription: period.circonscription }),
        legislature,
        session,
        // `_count` et sourceData ne sont plus ramenés par la requête : le `select`
        // explicite les exclut à la source, plus besoin de les neutraliser ici.
        votesCount: votesCount.get(p.id) ?? 0,
        interventionsCount: interventionsCount.get(p.id) ?? 0,
        amendementsCount: amendementsCount.get(p.id) ?? 0,
        // Les taux de la période demandée : en `periode=carriere`, la liste
        // était triée sur la carrière mais affichait le mandat en cours, et ne
        // montrait donc pas les chiffres de la fiche (#108).
        stats: p.statsCalculatedAt
          ? periode === 'carriere'
            ? {
                presence: p.statsCarrierePresence ?? null,
                presenceSolennel: p.statsCarrierePresenceSolennel ?? null,
                loyaute: p.statsCarriereLoyaute ?? null,
                participation: p.statsCarriereParticipation ?? 0,
                interventions: p.statsInterventions ?? 0,
                amendements: p.statsAmendements ?? 0,
                scrutins: p.statsCarriereScrutins,
                classable: p.statsCarriereClassable,
              }
            : {
                presence: p.statsPresence ?? null,
                presenceSolennel: p.statsPresenceSolennel ?? null,
                loyaute: p.statsLoyaute ?? null,
                participation: p.statsParticipation ?? 0,
                interventions: p.statsInterventions ?? 0,
                amendements: p.statsAmendements ?? 0,
                // Scrutins du mandat en cours sur lesquels porte la présence, et
                // s'ils suffisent à figurer dans les classements (50 au moins).
                // Le seuil ne vaut pas pour la présence des sénateurs, mesurée
                // sur les scrutins solennels (presenceSolennel).
                scrutins: p.statsScrutins,
                classable: p.statsClassable,
              }
          : null,
        // Retirer les champs stats bruts
        statsScrutins: undefined,
        statsClassable: undefined,
        statsPresence: undefined,
        statsPresenceSolennel: undefined,
        statsLoyaute: undefined,
        statsParticipation: undefined,
        statsInterventions: undefined,
        statsAmendements: undefined,
        statsAmendementsAdoptes: undefined,
        statsQuestions: undefined,
        statsCalculatedAt: undefined,
        };
      }),
      meta,
    };

    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));

    return result;
  }

  // ===========================================================================
  // DÉTAIL D'UN PARLEMENTAIRE
  // ===========================================================================

  async getParlementaireBySlug(slug: string, include?: string[]) {
    const cacheKey = `parlementaire:${slug}:${include?.sort().join(',') || 'base'}`;

    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    const parlementaire = await this.prisma.parlementaire.findUnique({
      where: { slug },
      include: {
        groupe: true,
        circonscription: true,
        // Timeline multi-législatures : un mandat par période (AN: législature,
        // Sénat: mandature), avec le groupe/circonscription de CETTE période.
        mandatsParlementaires: {
          orderBy: [{ legislature: 'desc' }, { mandature: 'desc' }, { dateDebut: 'desc' }],
          include: {
            groupe: { select: { slug: true, nom: true, couleur: true, legislature: true } },
            circonscription: { select: { nom: true, departement: true, numero: true } },
          },
        },
        mandats: {
          where: {
            AND: [
              // Exclut les orphelins (actifs sans organe_ref = stale PM sans fermeture)
              { OR: [{ dateFin: { not: null } }, { organeRef: { not: null } }] },
              // Les fonctions gouvernementales et présidentielles viennent de
              // `fonctionsGouvernementales` : celles que l'enrichissement écrivait
              // ici sont fausses (appartenances jamais closes, présidence ouverte
              // sur l'organe d'un prédécesseur). Les missions restent des mandats.
              {
                NOT: {
                  OR: [
                    { typeOrgane: { in: ['GOUVERNEMENT', 'PRESREP'] } },
                    { typeOrgane: 'MINISTERE', OR: [{ qualite: null }, { NOT: { qualite: 'en mission' } }] },
                  ],
                },
              },
            ],
          },
          orderBy: { dateDebut: 'desc' },
          // Les fonctions datées du Sénat (ticket #118) remontent à 1986 : jusqu'à
          // 70 lignes pour un sénateur, que 50 coupaient.
          take: 150,
          include: {
            commission: {
              select: { slug: true, nom: true, chambre: true },
            },
          },
        },
        ...(include?.includes('votes') && {
          votes: {
            include: {
              scrutin: {
                select: {
                  id: true,
                  numero: true,
                  chambre: true,
                  // Le numéro ne suffit pas à identifier un scrutin (réinitialisé
                  // à chaque session au Sénat, à chaque législature à l'AN) : sans
                  // la période, les liens résolvent vers un homonyme.
                  session: true,
                  legislature: true,
                  date: true,
                  titre: true,
                  sort: true,
                  typeVote: true,
                  tags: true,
                  importance: true,
                },
              },
            },
            orderBy: [{ scrutin: { date: 'desc' } }, { scrutin: { numero: 'desc' } }],
            take: 50,
          },
        }),
        ...(include?.includes('interventions') && {
          interventions: {
            where: INTERVENTIONS_DE_FOND,
            orderBy: { date: 'desc' },
            take: 20,
          },
        }),
        ...(include?.includes('amendements') && {
          amendements: {
            orderBy: { dateDepot: 'desc' },
            take: 20,
          },
        }),
      },
    });

    if (!parlementaire) return null;

    let stats: ParlementaireStats | undefined;
    if (include?.includes('stats')) {
      stats = await this.getParlementaireStats(parlementaire.id, parlementaire.chambre as Chambre);
    }

    const [fonctionsGouvernementales, presidencesAssemblee, listes, declarations, mandatsLocaux, textesDeposes] = await Promise.all([
      new GouvernementsService(this.prisma, this.redis).getFonctionsGouvernementales(parlementaire.id),
      this.prisma.presidenceChambre.findMany({
        where: { parlementaireId: parlementaire.id, chambre: 'assemblee' },
        orderBy: { dateDebut: 'desc' },
      }),
      this.taillesDesListes(parlementaire.id),
      // Déclarations HATVP (G4) : la liste, sans le contenu (`/:slug/declarations`)
      new DeclarationsHatvpService(this.prisma).resumeDuParlementaire(parlementaire.id),
      mandatsLocauxDuParlementaire(this.prisma, parlementaire.id),
      textesDeposesDuParlementaire(this.prisma, parlementaire.id),
    ]);
    const parcours = await parcoursDuParlementaire(this.prisma, parlementaire.id, mandatsLocaux.mandats);

    // Une présidence de l'Assemblée est une fonction exercée PENDANT le mandat :
    // elle se range sous lui, avec les commissions. Elle vient de
    // `presidences_chambre` (AMO30), complète et datée ; l'enrichissement
    // (AMO10) n'écrit que celle de la législature en cours : sa ligne est
    // remplacée, pas doublée. Celle du Sénat est déjà un mandat du bureau daté
    // (senat-fonctions), de même uid que sa ligne de `presidences_chambre`.
    const presidences = presidencesAssemblee.map((p) => ({
      id: `presidence-assemblee-${p.uid}`,
      parlementaireId: parlementaire.id,
      typeOrgane: 'BUREAU',
      institution: 'Bureau de l’Assemblée nationale',
      qualite: `${parlementaire.sexe === 'F' ? 'Présidente' : 'Président'} de l’Assemblée nationale`,
      dateDebut: p.dateDebut,
      dateFin: p.dateFin,
      commissionId: null,
      commission: null,
      // `PM…` range la fonction sous un mandat de l'Assemblée
      // (lib/fonctions-par-mandat côté web).
      sourceUid: p.uid,
      organeRef: null,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));
    const mandats =
      presidences.length === 0
        ? parlementaire.mandats
        : [
            ...presidences,
            ...parlementaire.mandats.filter(
              (m) => !(m.typeOrgane === 'BUREAU' && /^Présidente? de l['’]Assemblée nationale$/.test(m.qualite ?? '')),
            ),
          ].sort((a, b) => b.dateDebut.getTime() - a.dateDebut.getTime());

    const result = { ...parlementaire, mandats, stats, fonctionsGouvernementales, listes, declarations, mandatsLocaux, parcours, textesDeposes };

    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));

    return result;
  }

  async getParlementaireById(id: string) {
    return this.prisma.parlementaire.findUnique({
      where: { id },
      include: {
        groupe: true,
        circonscription: true,
      },
    });
  }

  // ===========================================================================
  // STATISTIQUES (utilise les stats pré-calculées lors de l'ingestion)
  // ===========================================================================

  async getParlementaireStats(parlementaireId: string, chambre: Chambre): Promise<ParlementaireStats> {
    const cacheKey = `parlementaire:stats:${parlementaireId}`;

    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    // Récupérer les stats pré-calculées depuis la table parlementaire
    const parlementaire = await this.prisma.parlementaire.findUnique({
      where: { id: parlementaireId },
      select: {
        statsPresence: true,
        statsPresenceSolennel: true,
        statsLoyaute: true,
        statsParticipation: true,
        statsCarrierePresence: true,
        statsCarrierePresenceSolennel: true,
        statsCarriereLoyaute: true,
        statsCarriereParticipation: true,
        statsInterventions: true,
        statsAmendements: true,
        statsAmendementsAdoptes: true,
        statsQuestions: true,
        statsCarriereScrutins: true,
        statsScrutins: true,
        statsCalculatedAt: true,
      },
    });

    // La FICHE présente la CARRIÈRE : tous les mandats de la personne, cumulés.
    // C'est le portrait d'un élu, pas une comparaison — contrairement aux listes
    // et classements, qui trient sur le mandat en cours pour que tous les élus
    // partagent le même dénominateur de scrutins (cf. buildParlementaireOrderBy).
    // Repli sur les colonnes du mandat courant tant que le batch de stats n'a pas
    // encore rempli les colonnes de carrière (déploiement, base fraîche).
    if (parlementaire?.statsCalculatedAt) {
      const stats = {
        // null = aucun scrutin où il pouvait voter (président de l'assemblée,
        // mandat passé au Gouvernement), pas 0 % (cf. stats-calculator).
        presence: parlementaire.statsCarrierePresence ?? parlementaire.statsPresence ?? null,
        // Carrière elle aussi : le dernier mandat seul donnait 0 % à Gérard
        // Collomb, sur un scrutin pendant un mois au Sénat en 2018 (#108).
        presenceSolennel: parlementaire.statsCarrierePresenceSolennel ?? parlementaire.statsPresenceSolennel ?? null,
        loyaute: parlementaire.statsCarriereLoyaute ?? parlementaire.statsLoyaute ?? null,
        participation:
          parlementaire.statsCarriereParticipation ?? parlementaire.statsParticipation ?? 0,
        interventions: parlementaire.statsInterventions ?? 0,
        interventionsGouvernement: await this.compterInterventionsGouvernement(parlementaireId),
        amendements: {
          proposes: parlementaire.statsAmendements ?? 0,
          adoptes: parlementaire.statsAmendementsAdoptes ?? 0,
        },
        // Comptées à la demande (index par auteur), comme la liste de l'onglet :
        // la carte et l'onglet donnent le même nombre, même entre deux batchs.
        ...(await this.questionsDeposees(parlementaireId)),
        // Scrutins sur lesquels porte la présence de carrière.
        scrutins: parlementaire.statsCarriereScrutins ?? parlementaire.statsScrutins ?? null,
      };

      // Cache court
      await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(stats));

      return stats;
    }

    // Fallback: calcul à la volée si les stats n'ont pas encore été calculées
    return this.calculateStatsOnTheFly(parlementaireId, chambre);
  }

  /**
   * Questions au Gouvernement déposées (définition D4 de G2, #125) : toutes
   * natures et tous sorts, et leur détail par nature. Même définition que
   * `stats_questions` (stats-calculator), qui sert aux listes et aux groupes.
   */
  private async questionsDeposees(parlementaireId: string) {
    const questionsParNature = await new QuestionsService(this.prisma, this.redis).compterParNature(parlementaireId);
    return {
      questions: questionsParNature.ecrite + questionsParNature.orale + questionsParNature.gouvernement,
      questionsParNature,
    };
  }

  /**
   * Prises de parole de fond au banc du Gouvernement (réponses, et tout ce qui
   * est dit pendant un poste ministériel) : la part des interventions que
   * `stats_interventions` n'a pas comptée (PRISE_DE_PAROLE_PARLEMENTAIRE,
   * stats-calculator). Comptée à la demande : seuls une centaine de fiches en
   * ont, et la requête est indexée par personne.
   */
  private async compterInterventionsGouvernement(parlementaireId: string): Promise<number> {
    const [ligne] = await this.prisma.$queryRawUnsafe<{ n: number }[]>(
      `SELECT COUNT(*)::int AS n
       FROM interventions i
       WHERE i.parlementaire_id = $1
         AND i.est_presidence = false
         AND i.type <> 'interruption'
         AND i.reunion_id IS NULL
         AND ${priseDeParoleAuGouvernement('i')}`,
      parlementaireId,
    );
    return ligne?.n ?? 0;
  }

  /**
   * Taille des listes de la fiche, avec les filtres par défaut de chacune : la
   * fiche n'ouvre pas d'onglet sur une liste vide (ticket #129). Les votes
   * d'un ministre ou d'un président d'assemblée sont souvent tous des
   * scrutins où il ne pouvait pas voter : sans eux, il ne reste rien.
   */
  private async taillesDesListes(parlementaireId: string) {
    const [votes, interventions, amendements, amendementsDeposes, questions] = await Promise.all([
      // Tous ses votes, moins ceux que `WHERE NOT voteAbsentEmpeche` écarte de
      // la liste : même nombre qu'un COUNT sur la jointure filtrée (chaque vote
      // a son scrutin), mais le scrutin n'est lu que pour les absences ; le
      // reste se compte dans l'index (parlementaire_id, scrutin_id), sans
      // toucher aux tables. `IS NOT FALSE` et non `= true` : un WHERE écarte
      // aussi la ligne quand la condition vaut NULL (absence sans
      // `statut_votant`), le retrait doit donc la compter.
      this.prisma.$queryRawUnsafe<{ n: number }[]>(
        `SELECT (
           (SELECT COUNT(*) FROM votes WHERE parlementaire_id = $1)
           - (SELECT COUNT(*)
              FROM votes v
              JOIN scrutins s ON s.id = v.scrutin_id
              WHERE v.parlementaire_id = $1
                AND v.position = 'absent'
                AND ${voteAbsentEmpeche('v', 's')} IS NOT FALSE)
         )::int AS n`,
        parlementaireId,
      ),
      // Même filtre que GET /:slug/interventions.
      this.prisma.intervention.count({
        where: { parlementaireId, seanceId: { not: null }, ...INTERVENTIONS_DE_FOND },
      }),
      // Déposés ou cosignés : l'onglet existe dès qu'il y a l'un ou l'autre.
      this.prisma.$queryRawUnsafe<{ n: number }[]>(
        `SELECT COUNT(*)::int AS n FROM (
           SELECT id FROM amendements WHERE parlementaire_id = $1
           UNION
           SELECT "A" FROM "_AmendementCosignataires" WHERE "B" = $1
         ) c`,
        parlementaireId,
      ),
      // Déposés seulement : l'onglet s'ouvre sur eux, sauf pour qui n'a fait
      // que cosigner.
      this.prisma.amendement.count({ where: { parlementaireId } }),
      // Questions au Gouvernement déposées, toutes natures (G2, #125).
      this.prisma.question.count({ where: { parlementaireId } }),
    ]);
    return {
      votes: votes[0]?.n ?? 0,
      interventions,
      amendements: amendements[0]?.n ?? 0,
      amendementsDeposes,
      questions,
    };
  }

  /**
   * Calcul à la volée des stats (fallback si pas de stats pré-calculées)
   */
  private async calculateStatsOnTheFly(parlementaireId: string, chambre: Chambre): Promise<ParlementaireStats> {
    const cacheKey = `parlementaire:stats:${parlementaireId}`;
    const since = await this.getOldestScrutinDate(chambre);

    const [presence, loyaute, votesCount, interventionsCount, amendementsStats, questions, interventionsGouvernement] =
      await Promise.all([
        this.calculatePresence(parlementaireId, chambre, since),
        this.calculateLoyaute(parlementaireId, chambre, since),
        this.prisma.vote.count({
          where: {
            parlementaireId,
            position: { not: 'absent' },
          },
        }),
        this.prisma.intervention.count({
          where: { parlementaireId, ...INTERVENTIONS_DE_FOND },
        }),
        this.getAmendementsStats(parlementaireId),
        this.questionsDeposees(parlementaireId),
        this.compterInterventionsGouvernement(parlementaireId),
      ]);

    const stats = {
      presence,
      presenceSolennel: null, // Calculé lors du batch d'ingestion
      loyaute,
      participation: votesCount,
      // Même partage que le batch : la part au banc du Gouvernement à côté.
      interventions: interventionsCount - interventionsGouvernement,
      interventionsGouvernement,
      amendements: amendementsStats,
      ...questions,
    };

    await this.redis.setex(cacheKey, this.CACHE_TTL_LONG, JSON.stringify(stats));

    return stats;
  }

  private async getOldestScrutinDate(chambre: Chambre): Promise<Date> {
    const cacheKey = `scrutin:oldest:date:${chambre}`;

    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return new Date(cached);
    }

    const oldestScrutin = await this.prisma.scrutin.findFirst({
      where: { chambre },
      orderBy: { date: 'asc' },
      select: { date: true },
    });

    const since = oldestScrutin?.date || new Date();

    // Cache pour 24h - cette date ne change quasi jamais
    await this.redis.setex(cacheKey, 86400, since.toISOString());

    return since;
  }

  /**
   * Scrutins sur lesquels le parlementaire pouvait voter : ceux des périodes de
   * ses mandats. Repli sur `date >= since` (toute la chambre) s'il n'a aucun
   * mandat connu.
   */
  private async getScrutinsPerimetre(
    parlementaireId: string,
    chambre: Chambre,
    since: Date
  ): Promise<Prisma.ScrutinWhereInput> {
    const mandats = await this.prisma.mandatParlementaire.findMany({
      where: { personneId: parlementaireId, chambre },
      select: { legislature: true, dateDebut: true, dateFin: true },
    });

    // Votes incomplets (14e, dissidents seuls) : hors dénominateur, comme au calcul en lot.
    return { ...(scrutinsDesMandats(chambre, mandats) ?? { chambre, date: { gte: since } }), votesComplets: true };
  }

  private async calculatePresence(parlementaireId: string, chambre: Chambre, since: Date): Promise<number> {
    const perimetre = await this.getScrutinsPerimetre(parlementaireId, chambre, since);

    const [totalScrutins, participations] = await Promise.all([
      this.prisma.scrutin.count({ where: perimetre }),
      this.prisma.vote.count({
        where: {
          parlementaireId,
          position: { not: 'absent' },
          scrutin: perimetre,
        },
      }),
    ]);

    return totalScrutins > 0 ? Math.round((participations / totalScrutins) * 100) : 0;
  }

  private async calculateLoyaute(parlementaireId: string, chambre: Chambre, since: Date): Promise<number> {
    try {
      // La loyauté se mesure contre le groupe où le parlementaire siégeait AU
      // MOMENT de chaque scrutin, et contre la majorité de CE groupe à ce
      // moment-là. Prendre son groupe actuel comme référence unique comparait
      // ses votes de la 16e à la position d'un groupe de la 17e.
      //
      // Raw SQL (et non un chargement en mémoire) : évite les OOM sur Railway
      // quand plusieurs fiches sont ouvertes en même temps.
      const result = await this.prisma.$queryRawUnsafe<{ loyal_count: bigint; total_count: bigint }[]>(
        `
        WITH parlementaire_votes AS (
          SELECT v.scrutin_id, v.position,
                 COALESCE(m.groupe_id, p.groupe_id) AS groupe_id
          FROM votes v
          JOIN scrutins s ON s.id = v.scrutin_id
          JOIN parlementaires p ON p.id = v.parlementaire_id
          ${joinMandatEpoque('v', 's', 'm')}
          WHERE v.parlementaire_id = $1
            AND v.position != 'absent'
            AND s.chambre = $2
            AND s.date >= $3
        ),
        group_tallies AS (
          SELECT
            gv.scrutin_id,
            gv.position,
            COUNT(*) as nb,
            MAX(COUNT(*)) OVER (PARTITION BY gv.scrutin_id) as nb_max
          FROM votes gv
          JOIN scrutins gs ON gs.id = gv.scrutin_id
          JOIN parlementaires gp ON gp.id = gv.parlementaire_id
          ${joinMandatEpoque('gv', 'gs', 'gm')}
          JOIN parlementaire_votes pv
            ON pv.scrutin_id = gv.scrutin_id
           AND pv.groupe_id = COALESCE(gm.groupe_id, gp.groupe_id)
          WHERE gv.position != 'absent'
          GROUP BY gv.scrutin_id, gv.position
        ),
        group_majority AS (
          -- Une seule position en tête : c'est la majorité. Ex æquo : aucune,
          -- et le scrutin sort du dénominateur (même règle que le batch et
          -- que CTE_GROUP_MAJORITY_EPOQUE).
          SELECT scrutin_id, MIN(position) as position
          FROM group_tallies
          WHERE nb = nb_max
          GROUP BY scrutin_id
          HAVING COUNT(*) = 1
        )
        SELECT
          COUNT(CASE WHEN pv.position = gm2.position THEN 1 END)::bigint as loyal_count,
          COUNT(gm2.position)::bigint as total_count
        FROM parlementaire_votes pv
        LEFT JOIN group_majority gm2 ON pv.scrutin_id = gm2.scrutin_id
        `,
        parlementaireId,
        chambre,
        since,
      );

      const { loyal_count, total_count } = result[0] || { loyal_count: 0n, total_count: 0n };

      if (total_count === 0n) return 0;

      return Math.round((Number(loyal_count) / Number(total_count)) * 100);
    } catch (error) {
      console.error('Error calculating loyaute:', error);
      return 0; // Fallback to 0 instead of crashing
    }
  }

  private async getAmendementsStats(parlementaireId: string) {
    const [proposes, adoptes] = await Promise.all([
      this.prisma.amendement.count({
        where: { parlementaireId },
      }),
      // Match both 'Adopté' (AN format) and 'adopte' (Sénat format)
      this.prisma.amendement.count({
        where: {
          parlementaireId,
          OR: [
            { sort: 'Adopté' },
            { sort: 'adopte' },
            { sort: 'adopte_modifie' },
          ],
        },
      }),
    ]);

    return { proposes, adoptes };
  }

  // ===========================================================================
  // VOTES D'UN PARLEMENTAIRE
  // ===========================================================================

  async getParlementaireVotes(parlementaireId: string, groupeId: string | null, query: ParlementaireVotesQuery) {
    const { page, limit, position, tag, dateFrom, dateTo, dissidentOnly, chambre, dossier, nature } = query;
    const offset = (page - 1) * limit;

    // Si dissidentOnly et pas de groupe, retourner vide
    if (dissidentOnly && !groupeId) {
      return {
        data: [],
        meta: { total: 0, page, limit, totalPages: 0, hasNext: false, hasPrev: false },
      };
    }

    // Le groupe courant entre dans la clé : il sert de repli quand le mandat
    // d'époque est introuvable, deux valeurs donnent donc deux résultats.
    const cacheKey = `parlementaire:votes:${parlementaireId}:${JSON.stringify({
      groupeId,
      page,
      limit,
      position,
      tag,
      dateFrom,
      dateTo,
      dissidentOnly,
      chambre,
      dossier,
      nature,
    })}`;

    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    // Build dynamic WHERE conditions. Un scrutin où l'élu ne pouvait pas voter
    // (présidence, Gouvernement) n'est pas une absence : sa ligne « absent »
    // sort de la liste, comme elle sort du calcul de la présence.
    const conditions: string[] = ['v.parlementaire_id = $1', `NOT ${voteAbsentEmpeche('v', 's')}`];
    const countConditions: string[] = ['v.parlementaire_id = $1', `NOT ${voteAbsentEmpeche('v', 's')}`];
    const params: (string | Date)[] = [parlementaireId];
    let paramIndex = 2;

    if (position) {
      conditions.push(`v.position = $${paramIndex}`);
      countConditions.push(`v.position = $${paramIndex}`);
      params.push(position);
      paramIndex++;
    }

    if (tag) {
      conditions.push(`$${paramIndex} = ANY(s.tags)`);
      countConditions.push(`$${paramIndex} = ANY(s.tags)`);
      params.push(tag);
      paramIndex++;
    }

    if (dateFrom) {
      conditions.push(`s.date >= $${paramIndex}`);
      countConditions.push(`s.date >= $${paramIndex}`);
      params.push(dateFrom);
      paramIndex++;
    }

    if (dateTo) {
      conditions.push(`s.date <= $${paramIndex}`);
      countConditions.push(`s.date <= $${paramIndex}`);
      params.push(dateTo);
      paramIndex++;
    }

    if (chambre) {
      conditions.push(`s.chambre = $${paramIndex}`);
      countConditions.push(`s.chambre = $${paramIndex}`);
      params.push(chambre);
      paramIndex++;
    }

    // Les votes d'un dossier (déplier un dossier de la vue par dossier).
    if (dossier === 'aucun') {
      conditions.push('s.dossier_id IS NULL');
      countConditions.push('s.dossier_id IS NULL');
    } else if (dossier) {
      const c = `s.dossier_id = (SELECT d.id FROM dossiers_legislatifs d WHERE d.uid = $${paramIndex})`;
      conditions.push(c);
      countConditions.push(c);
      params.push(dossier);
      paramIndex++;
    }

    if (nature) {
      conditions.push(`s.nature_vote = $${paramIndex}`);
      countConditions.push(`s.nature_vote = $${paramIndex}`);
      params.push(nature);
      paramIndex++;
    }

    // Add dissident filter if needed. Une absence n'est pas une dissidence :
    // sans `<> 'absent'`, chaque absence à un scrutin où le groupe avait une
    // majorité sortait dans « Votes dissidents », que la fiche affichait
    // pourtant sans la marque de dissidence.
    if (dissidentOnly && groupeId) {
      conditions.push(`v.position != gm.majority_position`);
      conditions.push(`gm.majority_position IS NOT NULL`);
      conditions.push(`v.position <> 'absent'`);
      countConditions.push(`v.position != gm.majority_position`);
      countConditions.push(`gm.majority_position IS NOT NULL`);
      countConditions.push(`v.position <> 'absent'`);
    }

    const whereClause = conditions.join(' AND ');
    const countWhereClause = countConditions.join(' AND ');

    // Use raw SQL with group_majority CTE for efficiency
    // This calculates the group's majority position for each scrutin
    const groupeIdParam = groupeId || '00000000-0000-0000-0000-000000000000';

    interface VoteRow {
      id: string;
      position: string;
      groupe_position: string | null;
      scrutin_id: string;
      scrutin_numero: number;
      scrutin_chambre: string;
      scrutin_session: string | null;
      scrutin_date: Date;
      scrutin_titre: string;
      scrutin_sort: string;
      scrutin_type_vote: string;
      scrutin_nature: string | null;
      scrutin_tags: string[];
      scrutin_importance: number;
      scrutin_nombre_pour: number;
      scrutin_nombre_contre: number;
      scrutin_nombre_abstention: number;
    }

    // Un numéro de scrutin n'est unique que par (chambre, session) : deux
    // scrutins de sessions différentes peuvent partager date et numéro. Sans
    // départage, « la page N » n'est pas un ensemble stable et une ligne peut
    // se répéter d'une page à l'autre ou n'apparaître nulle part. `scrutin_id`
    // rend l'ordre total, comme dans GroupesService.
    const ORDRE_VOTES = `ORDER BY s.date DESC, s.numero DESC, s.id ASC`;

    // Colonnes du vote et de son scrutin, communes aux deux formes de requête.
    const COLONNES_VOTE = `
        v.id,
        v.position,
        v.scrutin_id,
        s.numero as scrutin_numero,
        s.chambre as scrutin_chambre,
        s.session as scrutin_session,
        s.date as scrutin_date,
        s.titre as scrutin_titre,
        s.sort as scrutin_sort,
        s.type_vote as scrutin_type_vote,
        s.nature_vote as scrutin_nature,
        s.tags as scrutin_tags,
        s.importance as scrutin_importance,
        s.nombre_pour as scrutin_nombre_pour,
        s.nombre_contre as scrutin_nombre_contre,
        s.nombre_abstention as scrutin_nombre_abstention`;

    // Deux régimes, selon que la majorité de groupe FILTRE ou seulement DÉCORE.
    //
    // `dissidentOnly` la met dans le WHERE : elle doit alors être connue pour
    // tous les votes candidats, avant pagination. La CTE reste donc complète et
    // la requête de comptage la porte aussi — c'est le prix du filtre, et la
    // raison pour laquelle on ne peut pas simplement borner la CTE partout.
    //
    // Sinon la majorité n'est qu'une colonne affichée : on sélectionne d'abord
    // la page (20 lignes), puis on ne calcule la majorité que pour ces
    // scrutins-là. Le comptage, lui, n'a plus aucune raison de porter la CTE :
    // aucune de ses conditions n'y fait référence.
    const votesQuery = dissidentOnly
      ? `
      WITH ${CTE_GROUP_MAJORITY_EPOQUE(parlementaireId, groupeIdParam)}
      SELECT
        ${COLONNES_VOTE},
        gm.majority_position as groupe_position
      FROM votes v
      JOIN scrutins s ON v.scrutin_id = s.id
      LEFT JOIN group_majority gm ON v.scrutin_id = gm.scrutin_id AND gm.rn = 1
      WHERE ${whereClause}
      ${ORDRE_VOTES}
      LIMIT ${limit} OFFSET ${offset}
    `
      : `
      WITH page AS (
        SELECT ${COLONNES_VOTE}
        FROM votes v
        JOIN scrutins s ON v.scrutin_id = s.id
        WHERE ${whereClause}
        ${ORDRE_VOTES}
        LIMIT ${limit} OFFSET ${offset}
      ),
      ${CTE_GROUP_MAJORITY_EPOQUE(parlementaireId, groupeIdParam, {
        scrutinIdsSubquery: 'SELECT scrutin_id FROM page',
      })}
      SELECT
        page.*,
        gm.majority_position as groupe_position
      FROM page
      LEFT JOIN group_majority gm ON gm.scrutin_id = page.scrutin_id AND gm.rn = 1
      ORDER BY page.scrutin_date DESC, page.scrutin_numero DESC, page.scrutin_id ASC
    `;

    const countQuery = dissidentOnly
      ? `
      WITH ${CTE_GROUP_MAJORITY_EPOQUE(parlementaireId, groupeIdParam)}
      SELECT COUNT(*)::int as total
      FROM votes v
      JOIN scrutins s ON v.scrutin_id = s.id
      LEFT JOIN group_majority gm ON v.scrutin_id = gm.scrutin_id AND gm.rn = 1
      WHERE ${countWhereClause}
    `
      : `
      SELECT COUNT(*)::int as total
      FROM votes v
      JOIN scrutins s ON v.scrutin_id = s.id
      WHERE ${countWhereClause}
    `;

    const [votesResult, countResult] = await Promise.all([
      this.prisma.$queryRawUnsafe<VoteRow[]>(votesQuery, ...params),
      this.prisma.$queryRawUnsafe<{ total: number }[]>(countQuery, ...params),
    ]);

    const total = countResult[0]?.total || 0;
    const totalPages = Math.ceil(total / limit);

    // Transform results to match expected format
    const data = votesResult.map((row) => ({
      id: row.id,
      position: row.position,
      groupePosition: row.groupe_position,
      scrutin: {
        id: row.scrutin_id,
        numero: row.scrutin_numero,
        chambre: row.scrutin_chambre,
        session: row.scrutin_session,
        date: row.scrutin_date,
        titre: row.scrutin_titre,
        sort: row.scrutin_sort,
        typeVote: row.scrutin_type_vote,
        nature: row.scrutin_nature,
        tags: row.scrutin_tags,
        importance: row.scrutin_importance,
        nombrePour: row.scrutin_nombre_pour,
        nombreContre: row.scrutin_nombre_contre,
        nombreAbstention: row.scrutin_nombre_abstention,
      },
    }));

    const result = {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    };

    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));

    return result;
  }

  // ===========================================================================
  // VOTES D'UN PARLEMENTAIRE, PAR DOSSIER
  // ===========================================================================

  /**
   * Les votes d'un parlementaire regroupés par dossier législatif : un résumé
   * par dossier, du plus récemment voté au plus ancien, les scrutins sans
   * dossier (motions de censure, demandes de suspension…) en dernier.
   *
   * Un député de la 17e a voté environ 2 000 fois sur une centaine de dossiers :
   * en liste, la fiche était une pile de cartes sans repère. Chaque résumé dit
   * combien de votes, dans quel sens, combien contre la majorité de son groupe,
   * et surtout son vote sur l'ensemble du texte, quand il y en a eu un. Le
   * détail d'un dossier se lit ensuite par `/votes?dossier=<uid>`.
   *
   * Dissidence : majorité du groupe d'époque connue (pas d'ex æquo), vote
   * exprimé (une absence n'est pas une dissidence) et différent d'elle. La
   * majorité doit être connue pour TOUS les votes, avant regroupement : la CTE
   * porte donc sur tous les scrutins de l'élu, d'où le cache.
   */
  async getParlementaireVotesParDossier(
    parlementaireId: string,
    groupeId: string | null,
    query: ParlementaireVotesParDossierQuery,
  ) {
    const { page, limit, dateFrom, dateTo, dissidentOnly, chambre } = query;
    const offset = (page - 1) * limit;

    if (dissidentOnly && !groupeId) {
      return {
        data: [],
        meta: { total: 0, totalVotes: 0, totalDossiers: 0, page, limit, totalPages: 0, hasNext: false, hasPrev: false },
      };
    }

    const cacheKey = `parlementaire:votes-dossiers:${parlementaireId}:${JSON.stringify({
      groupeId,
      page,
      limit,
      dateFrom,
      dateTo,
      dissidentOnly,
      chambre,
    })}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    const conditions: string[] = ['v.parlementaire_id = $1', `NOT ${voteAbsentEmpeche('v', 's')}`];
    const params: (string | Date)[] = [parlementaireId];
    if (dateFrom) {
      params.push(dateFrom);
      conditions.push(`s.date >= $${params.length}`);
    }
    if (dateTo) {
      params.push(dateTo);
      conditions.push(`s.date <= $${params.length}`);
    }
    if (chambre) {
      params.push(chambre);
      conditions.push(`s.chambre = $${params.length}`);
    }

    const dissident = (vote: string) =>
      `(gm.majority_position IS NOT NULL AND ${vote}.position <> 'absent' AND ${vote}.position <> gm.majority_position)`;
    const DISSIDENT = dissident('v');
    if (dissidentOnly) conditions.push(DISSIDENT);

    const groupeIdParam = groupeId || '00000000-0000-0000-0000-000000000000';

    interface GroupeRow {
      dossier_uid: string | null;
      dossier_titre: string | null;
      dossier_titre_court: string | null;
      nb_votes: number;
      pour: number;
      contre: number;
      abstention: number;
      absent: number;
      dissidents: number;
      sur_ensemble: number;
      sur_articles: number;
      sur_amendements: number;
      sur_motions: number;
      dernier_vote: Date;
      ensemble: Array<{
        scrutinId: string;
        numero: number;
        chambre: string;
        session: string | null;
        date: string;
        titre: string;
        sort: string;
        position: string;
        groupePosition: string | null;
      }>;
      total: number;
      total_dossiers: number;
      total_votes: number;
    }

    // Deux régimes, comme dans `getParlementaireVotes`.
    //
    // `dissidentOnly` met la majorité de groupe dans le WHERE : elle doit être
    // connue pour tous les votes candidats, avant regroupement et pagination,
    // donc la CTE porte sur toute la carrière.
    //
    // Sinon elle ne sert qu'à AFFICHER (dissidents d'un dossier, position du
    // groupe sur l'ensemble) : on regroupe et on pagine d'abord sans elle, puis
    // on ne la calcule que pour les scrutins des dossiers de la page. Calculée
    // sur toute la carrière, elle relisait les votes de tous les collègues sur
    // des milliers de scrutins (150 à 280 Mo lus pour 20 dossiers, 15 à 37 s en
    // prod quand ces pages ne sont pas en mémoire). Ni le tri ni les totaux n'en
    // dépendent : la réponse est la même.
    //
    // Départage total (`dossier_id`) : sans lui, deux dossiers votés le même
    // jour pourraient changer de page d'un appel à l'autre.
    const sql = dissidentOnly ? `
      WITH ${CTE_GROUP_MAJORITY_EPOQUE(parlementaireId, groupeIdParam)},
      base AS (
        SELECT
          v.position,
          gm.majority_position AS groupe_position,
          ${DISSIDENT} AS dissident,
          s.id AS scrutin_id, s.numero, s.chambre, s.session, s.date, s.titre, s.sort,
          s.nature_vote, s.dossier_id
        FROM votes v
        JOIN scrutins s ON s.id = v.scrutin_id
        LEFT JOIN group_majority gm ON gm.scrutin_id = v.scrutin_id AND gm.rn = 1
        WHERE ${conditions.join(' AND ')}
      ),
      groupes AS (
        SELECT
          dossier_id,
          COUNT(*)::int AS nb_votes,
          COUNT(*) FILTER (WHERE position = 'pour')::int AS pour,
          COUNT(*) FILTER (WHERE position = 'contre')::int AS contre,
          COUNT(*) FILTER (WHERE position = 'abstention')::int AS abstention,
          COUNT(*) FILTER (WHERE position = 'absent')::int AS absent,
          COUNT(*) FILTER (WHERE dissident)::int AS dissidents,
          COUNT(*) FILTER (WHERE nature_vote = 'ensemble')::int AS sur_ensemble,
          COUNT(*) FILTER (WHERE nature_vote = 'article')::int AS sur_articles,
          COUNT(*) FILTER (WHERE nature_vote = 'amendement')::int AS sur_amendements,
          COUNT(*) FILTER (WHERE nature_vote = 'motion')::int AS sur_motions,
          MAX(date) AS dernier_vote,
          COALESCE(
            json_agg(
              json_build_object(
                'scrutinId', scrutin_id, 'numero', numero, 'chambre', chambre, 'session', session,
                'date', date, 'titre', titre, 'sort', sort,
                'position', position, 'groupePosition', groupe_position
              ) ORDER BY date DESC, numero DESC
            ) FILTER (WHERE nature_vote = 'ensemble'),
            '[]'
          ) AS ensemble
        FROM base
        GROUP BY dossier_id
      )
      SELECT
        g.*,
        d.uid AS dossier_uid,
        d.titre AS dossier_titre,
        d.titre_court AS dossier_titre_court,
        COUNT(*) OVER ()::int AS total,
        (COUNT(*) FILTER (WHERE g.dossier_id IS NOT NULL) OVER ())::int AS total_dossiers,
        (SUM(g.nb_votes) OVER ())::int AS total_votes
      FROM groupes g
      LEFT JOIN dossiers_legislatifs d ON d.id = g.dossier_id
      ORDER BY (g.dossier_id IS NULL), g.dernier_vote DESC, g.dossier_id
      LIMIT ${limit} OFFSET ${offset}
    ` : `
      WITH base AS (
        SELECT
          v.position,
          s.id AS scrutin_id, s.numero, s.chambre, s.session, s.date, s.titre, s.sort,
          s.nature_vote, s.dossier_id
        FROM votes v
        JOIN scrutins s ON s.id = v.scrutin_id
        WHERE ${conditions.join(' AND ')}
      ),
      groupes AS (
        SELECT
          dossier_id,
          COUNT(*)::int AS nb_votes,
          COUNT(*) FILTER (WHERE position = 'pour')::int AS pour,
          COUNT(*) FILTER (WHERE position = 'contre')::int AS contre,
          COUNT(*) FILTER (WHERE position = 'abstention')::int AS abstention,
          COUNT(*) FILTER (WHERE position = 'absent')::int AS absent,
          COUNT(*) FILTER (WHERE nature_vote = 'ensemble')::int AS sur_ensemble,
          COUNT(*) FILTER (WHERE nature_vote = 'article')::int AS sur_articles,
          COUNT(*) FILTER (WHERE nature_vote = 'amendement')::int AS sur_amendements,
          COUNT(*) FILTER (WHERE nature_vote = 'motion')::int AS sur_motions,
          MAX(date) AS dernier_vote
        FROM base
        GROUP BY dossier_id
      ),
      -- le dossier n'entre ni dans le tri ni dans les totaux : il n'est lu
      -- que pour les lignes de la page, plus bas
      page AS (
        SELECT
          g.*,
          COUNT(*) OVER ()::int AS total,
          (COUNT(*) FILTER (WHERE g.dossier_id IS NOT NULL) OVER ())::int AS total_dossiers,
          (SUM(g.nb_votes) OVER ())::int AS total_votes
        FROM groupes g
        ORDER BY (g.dossier_id IS NULL), g.dernier_vote DESC, g.dossier_id
        LIMIT ${limit} OFFSET ${offset}
      ),
      -- les votes des dossiers de la page (« sans dossier » compris s'il y figure)
      votes_page AS (
        SELECT b.*
        FROM base b
        JOIN page p ON p.dossier_id IS NOT DISTINCT FROM b.dossier_id
      ),
      ${CTE_GROUP_MAJORITY_EPOQUE(parlementaireId, groupeIdParam, {
        scrutinIdsSubquery: 'SELECT scrutin_id FROM votes_page',
      })},
      majorites AS (
        SELECT
          vp.dossier_id,
          COUNT(*) FILTER (WHERE ${dissident('vp')})::int AS dissidents,
          COALESCE(
            json_agg(
              json_build_object(
                'scrutinId', vp.scrutin_id, 'numero', vp.numero, 'chambre', vp.chambre, 'session', vp.session,
                'date', vp.date, 'titre', vp.titre, 'sort', vp.sort,
                'position', vp.position, 'groupePosition', gm.majority_position
              ) ORDER BY vp.date DESC, vp.numero DESC
            ) FILTER (WHERE vp.nature_vote = 'ensemble'),
            '[]'
          ) AS ensemble
        FROM votes_page vp
        LEFT JOIN group_majority gm ON gm.scrutin_id = vp.scrutin_id AND gm.rn = 1
        GROUP BY vp.dossier_id
      )
      SELECT
        p.*,
        d.uid AS dossier_uid,
        d.titre AS dossier_titre,
        d.titre_court AS dossier_titre_court,
        m.dissidents,
        m.ensemble
      FROM page p
      JOIN majorites m ON m.dossier_id IS NOT DISTINCT FROM p.dossier_id
      LEFT JOIN dossiers_legislatifs d ON d.id = p.dossier_id
      ORDER BY (p.dossier_id IS NULL), p.dernier_vote DESC, p.dossier_id
    `;

    const rows = await this.prisma.$queryRawUnsafe<GroupeRow[]>(sql, ...params);
    const total = rows[0]?.total ?? 0;
    const totalPages = Math.ceil(total / limit);

    const result = {
      data: rows.map((r) => ({
        dossier: r.dossier_uid
          ? { uid: r.dossier_uid, titre: r.dossier_titre, titreCourt: r.dossier_titre_court }
          : null,
        nbVotes: r.nb_votes,
        positions: { pour: r.pour, contre: r.contre, abstention: r.abstention, absent: r.absent },
        dissidents: r.dissidents,
        parNature: {
          ensemble: r.sur_ensemble,
          article: r.sur_articles,
          amendement: r.sur_amendements,
          motion: r.sur_motions,
          autre: r.nb_votes - r.sur_ensemble - r.sur_articles - r.sur_amendements - r.sur_motions,
        },
        dernierVote: r.dernier_vote,
        // Les votes sur l'ensemble du texte, du plus récent au plus ancien :
        // un par lecture, le dernier fait foi.
        ensemble: r.ensemble.map((e) => ({
          position: e.position,
          groupePosition: e.groupePosition,
          scrutin: {
            id: e.scrutinId,
            numero: e.numero,
            chambre: e.chambre,
            session: e.session,
            date: e.date,
            titre: e.titre,
            sort: e.sort,
          },
        })),
      })),
      meta: {
        total,
        totalVotes: rows[0]?.total_votes ?? 0,
        /** Groupes qui sont des dossiers (`total` compte aussi celui des votes sans dossier). */
        totalDossiers: rows[0]?.total_dossiers ?? 0,
        page,
        limit,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    };

    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  // ===========================================================================
  // AMENDEMENTS D'UN PARLEMENTAIRE
  // ===========================================================================

  /**
   * Amendements d'un parlementaire : déposés, cosignés, ou les deux (`role`,
   * voir `perimetreAmendements`). `tous` par défaut, le périmètre historique
   * de la route publique.
   *
   * On ne ramène que les identifiants de la page, dont Prisma charge ensuite
   * le détail avec ses relations : deux allers-retours courts plutôt qu'un long.
   */
  async getParlementaireAmendements(
    parlementaireId: string,
    query: {
      page: number;
      limit: number;
      sort?: string;
      dateFrom?: string;
      dateTo?: string;
      votedOnly?: boolean;
      chambre?: Chambre;
      /** Uid du dossier, ou `aucun` pour les amendements sans dossier. */
      dossier?: string;
      role?: RoleAmendement;
    }
  ) {
    const { page, limit, sort, dateFrom, dateTo, votedOnly, chambre, dossier, role = 'tous' } = query;
    const offset = (page - 1) * limit;

    const cacheKey = `parlementaire:amendements:${parlementaireId}:${JSON.stringify({
      page,
      limit,
      sort,
      dateFrom,
      dateTo,
      votedOnly,
      chambre,
      dossier,
      role,
    })}`;

    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    const perimetre = perimetreAmendements(role);
    const conditions: string[] = perimetre.condition ? [perimetre.condition] : [];
    const params: (string | Date)[] = [parlementaireId];
    let paramIndex = 2;

    if (sort) {
      conditions.push(`a.sort = $${paramIndex}`);
      params.push(sort);
      paramIndex++;
    }
    if (dateFrom) {
      conditions.push(`a.date_depot >= $${paramIndex}`);
      params.push(new Date(dateFrom));
      paramIndex++;
    }
    if (dateTo) {
      conditions.push(`a.date_depot <= $${paramIndex}`);
      params.push(new Date(dateTo));
      paramIndex++;
    }
    if (votedOnly) {
      conditions.push(`EXISTS (SELECT 1 FROM "_AmendementToScrutin" ats WHERE ats."A" = a.id)`);
    }
    if (chambre) {
      conditions.push(`a.chambre = $${paramIndex}`);
      params.push(chambre);
      paramIndex++;
    }
    // Les amendements d'un dossier (déplier un dossier de la vue par dossier).
    if (dossier === 'aucun') {
      conditions.push('a.dossier_id IS NULL');
    } else if (dossier) {
      conditions.push(`a.dossier_id = (SELECT d.id FROM dossiers_legislatifs d WHERE d.uid = $${paramIndex})`);
      params.push(dossier);
      paramIndex++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Le tri porte sur trois colonnes dont deux acceptent NULL : des ex æquo
    // parfaits existent (même dépôt, même dossier, même rang). Sans départage,
    // deux exécutions les ordonnent différemment et la pagination peut répéter
    // ou sauter une ligne d'une page à l'autre. `id` rend l'ordre total.
    const ORDRE = `ORDER BY a.date_depot DESC NULLS LAST, a.dossier_id ASC,
                            a.numero_ordre DESC NULLS LAST, a.id ASC`;

    // Comptage séparé plutôt qu'un `COUNT(*) OVER ()` : la fenêtre ne renvoie
    // aucune ligne — donc aucun total — dès que la page demandée est au-delà de
    // la fin, et l'interface afficherait « 0 résultat » sur un jeu non vide.
    const pageQuery = `
      ${perimetre.cte}
      SELECT a.id
      FROM amendements a
      ${perimetre.jointure}
      ${whereClause}
      ${ORDRE}
      LIMIT ${limit} OFFSET ${offset}
    `;

    const countQuery = `
      ${perimetre.cte}
      SELECT COUNT(*)::int as total
      FROM amendements a
      ${perimetre.jointure}
      ${whereClause}
    `;

    const [rows, countResult] = await Promise.all([
      this.prisma.$queryRawUnsafe<{ id: string }[]>(pageQuery, ...params),
      this.prisma.$queryRawUnsafe<{ total: number }[]>(countQuery, ...params),
    ]);

    const total = countResult[0]?.total ?? 0;
    const totalPages = Math.ceil(total / limit);

    let amendements: unknown[] = [];
    if (rows.length > 0) {
      const ids = rows.map((r) => r.id);
      const charges = await this.prisma.amendement.findMany({
        where: { id: { in: ids } },
        select: AMENDEMENT_SELECT,
      });
      // `IN` ne garantit aucun ordre : on rétablit celui décidé par le tri SQL.
      const parId = new Map((await avecNombreDeSousAmendements(this.prisma, charges.map(avecRenvois))).map((a) => [a.id, a]));
      amendements = ids.map((id) => parId.get(id)).filter(Boolean);
    }

    const result = {
      data: amendements,
      meta: {
        total,
        page,
        limit,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    };

    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));

    return result;
  }

  // ===========================================================================
  // AMENDEMENTS D'UN PARLEMENTAIRE, PAR DOSSIER
  // ===========================================================================

  /**
   * Les amendements d'un parlementaire (déposés, cosignés ou les deux, selon
   * `role`) regroupés par dossier : un résumé par dossier, du dépôt le plus récent au plus ancien,
   * les amendements sans dossier en dernier. Le détail d'un dossier se lit
   * par `/amendements?dossier=<uid>`.
   *
   * Le regroupement se fait ici et non en SQL : la cinquantaine de sorts
   * publiés se range en familles par `familleSort`, une règle testée qu'un
   * CASE SQL dupliquerait sans test. On ne lit que trois colonnes par
   * amendement ; un élu en compte au plus quelques milliers, cosignatures
   * comprises.
   */
  async getParlementaireAmendementsParDossier(
    parlementaireId: string,
    query: {
      page: number;
      limit: number;
      dateFrom?: string;
      dateTo?: string;
      votedOnly?: boolean;
      chambre?: Chambre;
      role?: RoleAmendement;
    }
  ) {
    const { page, limit, dateFrom, dateTo, votedOnly, chambre, role = 'tous' } = query;

    const cacheKey = `parlementaire:amendements-dossiers:${parlementaireId}:${JSON.stringify({
      page,
      limit,
      dateFrom,
      dateTo,
      votedOnly,
      chambre,
      role,
    })}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    const perimetre = perimetreAmendements(role);
    const conditions: string[] = perimetre.condition ? [perimetre.condition] : [];
    const params: (string | Date)[] = [parlementaireId];
    if (dateFrom) {
      params.push(new Date(dateFrom));
      conditions.push(`a.date_depot >= $${params.length}`);
    }
    if (dateTo) {
      params.push(new Date(dateTo));
      conditions.push(`a.date_depot <= $${params.length}`);
    }
    if (votedOnly) {
      conditions.push(`EXISTS (SELECT 1 FROM "_AmendementToScrutin" ats WHERE ats."A" = a.id)`);
    }
    if (chambre) {
      params.push(chambre);
      conditions.push(`a.chambre = $${params.length}`);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Même périmètre que la liste.
    const lignes = await this.prisma.$queryRawUnsafe<
      { dossier_id: string | null; date_depot: Date | null; sort: string | null }[]
    >(
      `
      ${perimetre.cte}
      SELECT a.dossier_id, a.date_depot, a.sort
      FROM amendements a
      ${perimetre.jointure}
      ${whereClause}
    `,
      ...params
    );

    interface Groupe {
      dossierId: string | null;
      nb: number;
      comptes: Record<FamilleSort, number>;
      dernierDepot: Date | null;
    }
    const groupes = new Map<string, Groupe>();
    for (const l of lignes) {
      const cle = l.dossier_id ?? '';
      let g = groupes.get(cle);
      if (!g) {
        g = {
          dossierId: l.dossier_id,
          nb: 0,
          comptes: Object.fromEntries(FAMILLES_SORT.map((f) => [f, 0])) as Record<FamilleSort, number>,
          dernierDepot: null,
        };
        groupes.set(cle, g);
      }
      g.nb++;
      g.comptes[familleSort(l.sort)]++;
      if (l.date_depot && (!g.dernierDepot || l.date_depot > g.dernierDepot)) g.dernierDepot = l.date_depot;
    }

    // Dossiers du dépôt le plus récent au plus ancien, sans dossier en dernier ;
    // l'identifiant départage les ex æquo pour une pagination stable.
    const tries = Array.from(groupes.values()).sort((x, y) => {
      if (!x.dossierId !== !y.dossierId) return x.dossierId ? -1 : 1;
      const dx = x.dernierDepot?.getTime() ?? 0;
      const dy = y.dernierDepot?.getTime() ?? 0;
      if (dx !== dy) return dy - dx;
      return (x.dossierId ?? '').localeCompare(y.dossierId ?? '');
    });

    const total = tries.length;
    const totalPages = Math.ceil(total / limit);
    const pageGroupes = tries.slice((page - 1) * limit, page * limit);

    const ids = pageGroupes.map((g) => g.dossierId).filter((id): id is string => !!id);
    const dossiers = ids.length
      ? await this.prisma.dossierLegislatif.findMany({
          where: { id: { in: ids } },
          select: { id: true, uid: true, titre: true, titreCourt: true },
        })
      : [];
    const dossierParId = new Map(dossiers.map((d) => [d.id, d]));

    const result = {
      data: pageGroupes.map((g) => {
        const d = g.dossierId ? dossierParId.get(g.dossierId) : undefined;
        return {
          dossier: d ? { uid: d.uid, titre: d.titre, titreCourt: d.titreCourt } : null,
          nbAmendements: g.nb,
          sorts: g.comptes,
          dernierDepot: g.dernierDepot,
        };
      }),
      meta: {
        total,
        totalAmendements: lignes.length,
        /** Groupes qui sont des dossiers (`total` compte aussi celui des amendements sans dossier). */
        totalDossiers: tries.filter((g) => g.dossierId).length,
        page,
        limit,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
    };

    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  // ===========================================================================
  // COMPARAISON DE PARLEMENTAIRES (optimisé avec stats pré-calculées)
  // ===========================================================================

  async compareParlementaires(slugs: string[]) {
    // Cache par combinaison de slugs (triés pour cohérence)
    const sortedSlugs = [...slugs].sort();
    const cacheKey = `parlementaires:compare:${sortedSlugs.join(',')}`;

    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    // Charger tous les parlementaires en UNE SEULE requête avec leurs stats pré-calculées
    const parlementaires = await this.prisma.parlementaire.findMany({
      where: {
        slug: { in: slugs },
      },
      include: {
        groupe: true,
        circonscription: true,
      },
    });

    // Transformer les résultats avec les stats pré-calculées
    const result = parlementaires.map((p) => ({
      ...p,
      // sourceData retiré : voir getParlementaires. Reste sur le détail.
      sourceData: undefined,
      stats: p.statsCalculatedAt
        ? {
            presence: p.statsPresence,
            presenceSolennel: p.statsPresenceSolennel ?? null,
            loyaute: p.statsLoyaute,
            participation: p.statsParticipation ?? 0,
            interventions: p.statsInterventions ?? 0,
            amendements: {
              proposes: p.statsAmendements ?? 0,
              adoptes: p.statsAmendementsAdoptes ?? 0,
            },
            questions: p.statsQuestions ?? 0,
          }
        : null,
      // Retirer les champs stats bruts de la réponse
      statsPresence: undefined,
      statsPresenceSolennel: undefined,
      statsLoyaute: undefined,
      statsParticipation: undefined,
      statsInterventions: undefined,
      statsAmendements: undefined,
      statsAmendementsAdoptes: undefined,
      statsQuestions: undefined,
      statsCalculatedAt: undefined,
    }));

    // Cache pour 12h (données rafraîchies en daily)
    await this.redis.setex(cacheKey, 43200, JSON.stringify(result));

    return result;
  }

  // ===========================================================================
  // GROUPES POLITIQUES
  // ===========================================================================

  /**
   * Groupes politiques d'une période.
   *
   * Un sigle de groupe n'a de sens qu'à un instant donné : RE, LAREM et GDR-NUPES
   * coexistent en base sur trois législatures. Sans borne, la liste en mélangeait
   * 36 à l'Assemblée, dont des groupes dissous présentés comme actuels.
   *
   * Les effectifs viennent des MANDATS du groupe (et non des parlementaires dont
   * c'est le groupe courant), sans quoi tout groupe dissous afficherait 0 membre.
   *
   * Défaut : la législature la plus récente en base — dérivée des données, donc
   * sans constante à maintenir au changement de législature.
   */
  async getGroupes(chambre?: Chambre, legislature?: number, session?: string) {
    const legislatureAN =
      legislature ??
      (
        await this.prisma.groupePolitique.findFirst({
          where: { chambre: 'assemblee', legislature: { not: null } },
          orderBy: { legislature: 'desc' },
          select: { legislature: true },
        })
      )?.legislature ??
      null;

    // Sénat : session demandée, ou courante par défaut (dérivée du scrutin le plus récent).
    const sessionCouranteSenat =
      chambre === 'assemblee'
        ? null
        : (
            await this.prisma.scrutin.findFirst({
              where: { chambre: 'senat' },
              orderBy: { date: 'desc' },
              select: { session: true },
            })
          )?.session ?? null;
    const sessionSenat = chambre === 'assemblee' ? undefined : session ?? sessionCouranteSenat ?? undefined;
    // Effectif Sénat : session passée → chevauchement d'intervalle ; session courante
    // → « siège actuellement » (dateFin null). Sinon `_count` mélangerait les époques.
    const senatWhereSession =
      sessionSenat && sessionSenat !== (sessionCouranteSenat ?? undefined) ? sessionSenat : undefined;

    const cacheKey = `groupes:${chambre || 'all'}:${legislatureAN ?? 'na'}:${sessionSenat ?? 'na'}`;

    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    // Le Sénat n'a pas de législature : seule l'Assemblée est bornée.
    const periode: Prisma.GroupePolitiqueWhereInput =
      chambre === 'senat'
        ? { chambre: 'senat' }
        : chambre === 'assemblee'
          ? { chambre: 'assemblee', legislature: legislatureAN }
          : {
              OR: [
                { chambre: 'senat' },
                { chambre: 'assemblee', legislature: legislatureAN },
              ],
            };

    const groupes = await this.prisma.groupePolitique.findMany({
      where: { actif: true, ...periode },
      include: {
        _count: { select: { mandatsParlementaires: true } },
      },
      orderBy: { ordre: 'asc' },
    });

    // Effectif Sénat borné à la période (le `_count` global cumulerait toutes les
    // époques). L'AN reste sur son `_count` (ligne déjà propre à sa législature).
    const senatIds = groupes.filter((g) => g.chambre === 'senat').map((g) => g.id);
    const senatCounts = new Map<string, number>();
    if (senatIds.length > 0) {
      const base: Prisma.MandatParlementaireWhereInput = { groupeId: { in: senatIds } };
      let where: Prisma.MandatParlementaireWhereInput;
      if (senatWhereSession) {
        const y = parseInt(senatWhereSession, 10);
        const debut = new Date(Date.UTC(y, 9, 1));
        const fin = new Date(Date.UTC(y + 1, 8, 30, 23, 59, 59));
        where = { ...base, dateDebut: { lte: fin }, OR: [{ dateFin: null }, { dateFin: { gte: debut } }] };
      } else {
        where = { ...base, dateFin: null };
      }
      const counts = await this.prisma.mandatParlementaire.groupBy({
        by: ['groupeId'],
        where,
        _count: { _all: true },
      });
      for (const c of counts) if (c.groupeId) senatCounts.set(c.groupeId, c._count._all);
    }

    const effectifsAN = await personnesParGroupe(
      this.prisma,
      groupes.filter((g) => g.chambre !== 'senat').map((g) => g.id),
    );
    const result = groupes.map((g) => ({
      ...g,
      // AN : des personnes, pas des lignes de mandat (un député revenu en a deux).
      membresCount: g.chambre === 'senat' ? senatCounts.get(g.id) ?? 0 : effectifsAN.get(g.id) ?? 0,
      _count: undefined,
    }));

    await this.redis.setex(cacheKey, this.CACHE_TTL_LONG, JSON.stringify(result));

    return result;
  }

  // ===========================================================================
  // LÉGISLATURES DISPONIBLES (pour le sélecteur de période côté front)
  // Data-driven : ne renvoie que les législatures effectivement présentes en
  // base (mandats_parlementaires). En prod, seule la courante existe tant que
  // l'historique 15e/16e n'a pas été ingéré → le front masque le sélecteur.
  // ===========================================================================
  async getLegislatures(chambre?: Chambre) {
    const cacheKey = `legislatures:${chambre || 'all'}`;

    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    // Des personnes, pas des lignes de mandat : un député revenu dans la
    // législature y a deux périodes.
    const grouped = await this.prisma.$queryRaw<Array<{ legislature: number; count: number }>>`
      SELECT legislature, COUNT(DISTINCT personne_id)::int AS count
      FROM mandats_parlementaires
      WHERE legislature IS NOT NULL
        ${chambre ? Prisma.sql`AND chambre = ${chambre}` : Prisma.empty}
      GROUP BY legislature
      ORDER BY legislature DESC`;

    const result = grouped.map((g) => ({ legislature: g.legislature, count: g.count }));

    await this.redis.setex(cacheKey, this.CACHE_TTL_LONG, JSON.stringify(result));

    return result;
  }

  /**
   * Le tri « carrière » a-t-il un sens dans cette chambre ? Il ne diffère du tri
   * « mandat en cours » que s'il existe un élu EN FONCTION dont la carrière dépasse
   * le mandat courant, c.-à-d. réélu (≥ 2 mandats dans SA chambre — la carrière est
   * agrégée par chambre, cf. stats-calculator). Sans réélu, les colonnes
   * `stats_carriere_*` et `stats_*` sont identiques et le sélecteur ne départagerait
   * rien : on le masque, exactement comme le sélecteur de législature côté AN.
   *
   * Data-driven : dès que l'historique (anciens mandats) est ingéré, le sélecteur
   * apparaît de lui-même. `m.chambre = p.chambre` gère aussi le cas « toutes chambres »
   * (chambre indéfinie) sans compter un mandat d'AN comme un réélu du Sénat.
   */
  async hasCarriereHistorique(chambre?: Chambre): Promise<boolean> {
    const cacheKey = `carriere-historique:${chambre ?? 'all'}`;
    const cached = await this.redis.get(cacheKey);
    if (cached !== null) return cached === '1';

    const rows = await this.prisma.$queryRaw<{ present: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM parlementaires p
        WHERE p.actif = true
          ${chambre ? Prisma.sql`AND p.chambre = ${chambre}` : Prisma.empty}
          AND (
            SELECT COUNT(*) FROM mandats_parlementaires m
            WHERE m.personne_id = p.id AND m.chambre = p.chambre
          ) > 1
      ) AS present
    `;
    const present = rows[0]?.present ?? false;
    await this.redis.setex(cacheKey, this.CACHE_TTL_LONG, present ? '1' : '0');
    return present;
  }

  // ===========================================================================
  // SESSIONS SÉNAT DISPONIBLES (pour le sélecteur de période côté front)
  //
  // Data-driven, et volontairement CONSERVATEUR : on n'expose qu'une session dont
  // la couverture en mandats est plausible (≥ SENAT_COUVERTURE_MIN). Aujourd'hui,
  // les mandats de la série 1 démarrent au 01/10/2023 (leur mandat 2017-2023 n'est
  // pas en base) : toute session antérieure ne contiendrait que la série 2, soit
  // ~179/348 sénateurs. Mieux vaut ne pas offrir la session que mentir sur la
  // composition de la chambre.
  //
  // Le jour où l'historique sénatorial est ingéré, les sessions correspondantes
  // apparaissent d'elles-mêmes — aucun code à changer.
  //
  // Perf : la table des mandats Sénat fait quelques centaines de lignes → on charge
  // les intervalles une fois et on compte en mémoire, puis on cache (une session ne
  // change qu'une fois par an).
  // ===========================================================================
  async getSessionsSenat() {
    const cacheKey = 'sessions:senat';

    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    const mandats = await this.prisma.mandatParlementaire.findMany({
      where: { chambre: 'senat' },
      select: { dateDebut: true, dateFin: true },
    });

    const result: Array<{ session: string; count: number }> = [];

    if (mandats.length > 0) {
      const now = new Date();
      const premiereAnnee = Math.min(...mandats.map((m) => m.dateDebut.getUTCFullYear()));

      for (let annee = premiereAnnee; annee <= now.getUTCFullYear(); annee++) {
        const w = sessionWindow(annee);
        if (w.debut > now) continue; // session pas encore ouverte

        const count = mandats.filter(
          (m) => m.dateDebut <= w.fin && (m.dateFin === null || m.dateFin >= w.debut),
        ).length;

        if (count >= SENAT_COUVERTURE_MIN) {
          // Non cappé : `count` est le nombre de mandats chevauchant la session,
          // qui dépasse légitimement 348 dès qu'il y a eu démission + remplacement.
          result.push({ session: w.label, count });
        }
      }
      result.reverse(); // la plus récente d'abord
    }

    await this.redis.setex(cacheKey, this.CACHE_TTL_LONG, JSON.stringify(result));

    return result;
  }

  // ===========================================================================
  // INVALIDATION DU CACHE
  // ===========================================================================

  // ===========================================================================
  // RECHERCHE FUZZY (fallback quand la recherche exacte ne donne rien)
  // ===========================================================================

  private async getFuzzyCandidates(filters: {
    chambre?: string;
    groupe?: string;
    departement?: string;
    actif?: boolean;
  }): Promise<FuzzyCandidate[]> {
    const cacheKey = `parlementaires:fuzzy-candidates:${JSON.stringify(filters)}`;

    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    const where: Prisma.ParlementaireWhereInput = {
      ...(filters.actif !== undefined && { actif: filters.actif }),
      ...(filters.chambre && { chambre: filters.chambre }),
      ...(filters.groupe && { groupe: { slug: filters.groupe } }),
      ...(filters.departement && { circonscription: { departement: filters.departement } }),
    };

    const candidates = await this.prisma.parlementaire.findMany({
      where,
      select: { id: true, nom: true, prenom: true, slug: true },
    });

    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(candidates));

    return candidates;
  }

  private async fuzzySearchParlementaires(
    search: string,
    filters: {
      chambre?: string;
      groupe?: string;
      departement?: string;
      actif?: boolean;
      limit: number;
      skip: number;
    },
  ): Promise<{ parlementaires: ParlementaireListRow[]; total: number }> {
    const candidates = await this.getFuzzyCandidates({
      chambre: filters.chambre,
      groupe: filters.groupe,
      departement: filters.departement,
      actif: filters.actif,
    });

    const fuzzyResults = fuzzySearchCandidates(search, candidates);

    if (fuzzyResults.length === 0) {
      return { parlementaires: [], total: 0 };
    }

    const matchingIds = fuzzyResults.map((r) => r.id);
    const total = matchingIds.length;

    // Apply pagination to the sorted fuzzy results
    const pageIds = matchingIds.slice(filters.skip, filters.skip + filters.limit);

    const parlementaires = await this.prisma.parlementaire.findMany({
      where: { id: { in: pageIds } },
      select: PARLEMENTAIRE_LIST_SELECT,
    });

    // Preserve fuzzy score ordering
    const idOrder = new Map(pageIds.map((id, idx) => [id, idx]));
    parlementaires.sort((a, b) => (idOrder.get(a.id) ?? 0) - (idOrder.get(b.id) ?? 0));

    return { parlementaires, total };
  }

  // ===========================================================================
  // INVALIDATION DU CACHE
  // ===========================================================================

  async invalidateCache(parlementaireId?: string) {
    if (parlementaireId) {
      const parlementaire = await this.prisma.parlementaire.findUnique({
        where: { id: parlementaireId },
        select: { slug: true },
      });
      if (parlementaire) {
        await this.redis.del(`parlementaire:${parlementaire.slug}:*`);
        await this.redis.del(`parlementaire:stats:${parlementaireId}`);
      }
      // Les votes sont cachés par combinaison de filtres : il faut balayer, un
      // `del` sur un motif ne supprimerait rien (Redis ne développe pas le `*`).
      await this.deleteByPattern(`parlementaire:votes:${parlementaireId}:*`);
    }
    const keys = await this.redis.keys('parlementaires:list:*');
    if (keys.length > 0) {
      await this.redis.del(...keys);
    }
  }

  /**
   * Supprime toutes les clés d'un motif. `scan` plutôt que `keys` : le cache des
   * votes compte une entrée par (parlementaire × filtres × page), et `keys`
   * bloque Redis le temps du parcours complet de l'espace de clés.
   */
  private async deleteByPattern(pattern: string): Promise<void> {
    let cursor = '0';
    do {
      const [next, keys] = await this.redis.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
      cursor = next;
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }
    } while (cursor !== '0');
  }
}
