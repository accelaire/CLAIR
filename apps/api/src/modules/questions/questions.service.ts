import { Prisma, PrismaClient } from '@prisma/client';
import { Redis } from 'ioredis';
import { jourAParis } from '../../utils/jour-paris';
import { DELAI_REGLEMENTAIRE_MOIS, NATURES_QUESTION, SOURCE_QUESTIONS, type NatureQuestion, type StatutQuestion } from './questions-stats';

// =============================================================================
// Questions au Gouvernement : une question, et celles d'un parlementaire.
// Les statistiques des postes et des gouvernements sont dans questions-stats.ts.
// =============================================================================

/** Une date civile de la source, sans heure ni fuseau. */
const jour = (d: Date): string => d.toISOString().slice(0, 10);
const jourOuNull = (d: Date | null): string | null => (d ? jour(d) : null);

/** Délai de réponse en jours (dates de JO), null sans réponse. */
export function delaiJours(dateDepot: Date, dateReponse: Date | null): number | null {
  return dateReponse ? Math.round((dateReponse.getTime() - dateDepot.getTime()) / 86_400_000) : null;
}

/**
 * Réponse publiée au plus tard deux mois après la question (délai
 * réglementaire), même règle que le SQL des statistiques (`date + interval
 * '2 months'` : le 31 janvier mène au 31 mars, le 31 décembre au 28 février).
 */
export function dansLesDelais(dateDepot: Date, dateReponse: Date | null): boolean | null {
  if (!dateReponse) return null;
  return dateReponse.getTime() <= finDuDelai(dateDepot).getTime();
}

/** `date + interval '2 months'` de Postgres : le 31 janvier mène au 31 mars, le 31 décembre au 28 février. */
export function finDuDelai(dateDepot: Date): Date {
  const y = dateDepot.getUTCFullYear();
  const m = dateDepot.getUTCMonth() + DELAI_REGLEMENTAIRE_MOIS;
  const dernierJour = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(dateDepot.getUTCDate(), dernierJour)));
}

/**
 * La dernière date de dépôt d'une question « en attente depuis plus de deux
 * mois » au jour `aujourdhui` (`YYYY-MM-DD`) : la plus grande date d telle
 * que d + 2 mois < aujourd'hui, la règle du SQL des statistiques
 * (`enAttenteEchues`). `finDuDelai` ne décroît jamais : on part de quelques
 * jours avant aujourd'hui − 2 mois et on avance tant que la règle tient.
 */
export function dernierDepotHorsDelai(aujourdhui: string): Date {
  const jourMs = 86_400_000;
  const ref = new Date(`${aujourdhui}T00:00:00Z`);
  let d = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() - DELAI_REGLEMENTAIRE_MOIS, ref.getUTCDate() - 5));
  while (finDuDelai(new Date(d.getTime() + jourMs)).getTime() < ref.getTime()) d = new Date(d.getTime() + jourMs);
  return d;
}

const selectionPoste = {
  uid: true,
  qualite: true,
  qualiteAccordee: true,
  intitule: true,
  intituleCourt: true,
  dateDebut: true,
  dateFin: true,
  membre: { select: { slug: true, civilite: true, prenom: true, nom: true, parlementaire: { select: { slug: true } } } },
  gouvernement: { select: { uid: true, slug: true } },
} as const;

type PosteLu = Prisma.PosteMinisterielGetPayload<{ select: typeof selectionPoste }>;

function poste(p: PosteLu | null) {
  if (!p) return null;
  return {
    uid: p.uid,
    qualite: p.qualiteAccordee ?? p.qualite,
    intitule: p.intitule,
    intituleCourt: p.intituleCourt,
    dateDebut: jour(p.dateDebut),
    dateFin: jourOuNull(p.dateFin),
    membre: {
      slug: p.membre.slug,
      civilite: p.membre.civilite,
      prenom: p.membre.prenom,
      nom: p.membre.nom,
      parlementaireSlug: p.membre.parlementaire?.slug ?? null,
    },
    gouvernement: { uid: p.gouvernement.uid, slug: p.gouvernement.slug },
  };
}

/** Ce qu'une liste montre d'une question : ni le texte ni la réponse (cf. le poids des listes). */
const selectionListe = {
  uid: true,
  chambre: true,
  nature: true,
  legislature: true,
  numero: true,
  titre: true,
  rubrique: true,
  dateDepot: true,
  statut: true,
  dateCloture: true,
  dateReponse: true,
  ministereReponse: true,
  groupeSource: true,
  dateSignalement: true,
  urlSource: true,
  liaison: true,
  attributions: { orderBy: { rang: 'desc' }, take: 1, select: { libelle: true, libelleCourt: true } },
  poste: { select: selectionPoste },
} as const;

type QuestionListee = Prisma.QuestionGetPayload<{ select: typeof selectionListe }>;

function questionListee(q: QuestionListee) {
  return {
    uid: q.uid,
    chambre: q.chambre,
    nature: q.nature,
    legislature: q.legislature,
    numero: q.numero,
    titre: q.titre,
    rubrique: q.rubrique,
    dateDepot: jour(q.dateDepot),
    statut: q.statut,
    dateCloture: jourOuNull(q.dateCloture),
    dateReponse: jourOuNull(q.dateReponse),
    delaiJours: delaiJours(q.dateDepot, q.dateReponse),
    dansLesDelais: dansLesDelais(q.dateDepot, q.dateReponse),
    // Le ministère qui a répondu, tel que publié ; à défaut, le dernier attributaire.
    ministere: q.ministereReponse ?? q.attributions[0]?.libelleCourt ?? q.attributions[0]?.libelle ?? null,
    groupeSource: q.groupeSource,
    signalee: q.dateSignalement !== null,
    poste: poste(q.poste),
    /** Le ministre est déduit du thème de la réponse et de la date (Sénat avant 2017), pas publié. */
    ministreDeduit: q.liaison === 'theme_date',
    urlSource: q.urlSource,
  };
}

/** Les questions reçues par un membre du Gouvernement ou un poste ministériel (`GET /questions`). */
export interface FiltresQuestionsRecues {
  /** Un et un seul des trois : un membre (tous ses postes), un gouvernement (tous ses postes) ou un poste. */
  membre?: string;
  gouvernement?: string;
  /** Avec `gouvernement` : les postes d'un domaine (`postes_ministeriels.domaine`). */
  domaine?: string;
  poste?: string;
  nature?: NatureQuestion;
  statut?: StatutQuestion;
  /** En attente depuis plus de deux mois (délai réglementaire dépassé), comme `enAttenteHorsDelai`. */
  horsDelai?: boolean;
  chambre?: 'assemblee' | 'senat';
  page: number;
  limit: number;
}

/** Une question reçue : la ligne de liste, et son auteur. */
const selectionRecue = {
  ...selectionListe,
  auteurRef: true,
  parlementaire: { select: { slug: true, sexe: true, prenom: true, nom: true, chambre: true } },
} as const;

export interface FiltresQuestionsParlementaire {
  nature?: NatureQuestion;
  statut?: StatutQuestion;
  chambre?: 'assemblee' | 'senat';
  page: number;
  limit: number;
}

export class QuestionsService {
  private readonly CACHE_TTL = 3600;

  constructor(
    private prisma: PrismaClient,
    private redis: Redis,
  ) {}

  /** Questions déposées par un parlementaire, par nature (carte « Questions posées » de la fiche, D4). */
  async compterParNature(parlementaireId: string): Promise<Record<NatureQuestion, number>> {
    const lignes = await this.prisma.question.groupBy({
      by: ['nature'],
      where: { parlementaireId },
      _count: { _all: true },
    });
    const comptes = Object.fromEntries(NATURES_QUESTION.map((n) => [n, 0])) as Record<NatureQuestion, number>;
    for (const l of lignes) if (l.nature in comptes) comptes[l.nature as NatureQuestion] = l._count._all;
    return comptes;
  }

  /** Les questions d'un parlementaire, de la plus récente à la plus ancienne (tri total : date, puis uid). */
  async duParlementaire(parlementaireId: string, filtres: FiltresQuestionsParlementaire) {
    const { page, limit, nature, statut, chambre } = filtres;
    const cacheKey = `parlementaire:questions:${parlementaireId}:${JSON.stringify({ page, limit, nature, statut, chambre })}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const where: Prisma.QuestionWhereInput = {
      parlementaireId,
      ...(nature && { nature }),
      ...(statut && { statut }),
      ...(chambre && { chambre }),
    };
    const [total, questions, parNature] = await Promise.all([
      this.prisma.question.count({ where }),
      this.prisma.question.findMany({
        where,
        orderBy: [{ dateDepot: 'desc' }, { uid: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: selectionListe,
      }),
      this.compterParNature(parlementaireId),
    ]);
    const totalPages = Math.ceil(total / limit);
    const result = {
      data: questions.map(questionListee),
      // Toutes ses questions, sans les filtres : pour les onglets.
      parNature,
      meta: { total, page, limit, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
      source: SOURCE_QUESTIONS,
    };
    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  /**
   * Les questions reçues par un membre du Gouvernement (tous ses postes), par
   * un gouvernement (tous ses postes) ou par un poste : celles que les statistiques lui comptent (`questions.poste_id` :
   * le poste qui a répondu ; en attente, le dernier attributaire ; close sans
   * réponse, le poste en fonction à la clôture). Tri total : date, puis uid.
   * Null si le membre, le gouvernement ou le poste n'existe pas.
   */
  async recues(filtres: FiltresQuestionsRecues, aujourdhui: string = jourAParis(new Date())) {
    const { membre, gouvernement, domaine, poste, page, limit, nature, statut, horsDelai, chambre } = filtres;
    // Le jour compte : il fait passer une question en attente « hors délai ».
    const cacheKey = `question:recues:${aujourdhui}:${JSON.stringify({ membre, gouvernement, domaine, poste, page, limit, nature, statut, horsDelai, chambre })}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const postes = await this.prisma.posteMinisteriel.findMany({
      where: poste
        ? { uid: poste }
        : gouvernement
          ? { gouvernement: { slug: gouvernement }, ...(domaine && { domaine }) }
          : { membre: { slug: membre } },
      select: { id: true },
    });
    if (postes.length === 0) return null;
    const perimetre: Prisma.QuestionWhereInput = { posteId: { in: postes.map((p) => p.id) } };
    const where: Prisma.QuestionWhereInput = {
      ...perimetre,
      ...(nature && { nature }),
      ...(chambre && { chambre }),
      ...(horsDelai
        ? { statut: 'en_attente', dateDepot: { lte: dernierDepotHorsDelai(aujourdhui) } }
        : statut && { statut }),
    };
    const [total, questions, natures] = await Promise.all([
      this.prisma.question.count({ where }),
      this.prisma.question.findMany({
        where,
        orderBy: [{ dateDepot: 'desc' }, { uid: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: selectionRecue,
      }),
      this.prisma.question.groupBy({ by: ['nature'], where: perimetre, _count: { _all: true } }),
    ]);
    const parNature = Object.fromEntries(NATURES_QUESTION.map((n) => [n, 0])) as Record<NatureQuestion, number>;
    for (const l of natures) if (l.nature in parNature) parNature[l.nature as NatureQuestion] = l._count._all;
    const totalPages = Math.ceil(total / limit);
    const result = {
      data: questions.map((q) => ({
        ...questionListee(q),
        auteur: { ref: q.auteurRef, groupeSource: q.groupeSource, parlementaire: q.parlementaire },
      })),
      // Toutes les questions reçues, sans les filtres : pour les onglets.
      parNature,
      meta: { total, page, limit, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
      dateCalcul: aujourdhui,
      source: SOURCE_QUESTIONS,
    };
    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }

  /** Une question, sa réponse, ses attributions successives, l'échange en séance pour une QG de l'Assemblée. */
  async parUid(uid: string) {
    const cacheKey = `question:${uid}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const q = await this.prisma.question.findUnique({
      where: { uid },
      select: {
        uid: true,
        chambre: true,
        nature: true,
        legislature: true,
        numero: true,
        auteurRef: true,
        groupeSource: true,
        titre: true,
        rubrique: true,
        texte: true,
        dateDepot: true,
        statut: true,
        codeCloture: true,
        dateCloture: true,
        reponseTexte: true,
        dateReponse: true,
        ministereReponse: true,
        liaison: true,
        dateSignalement: true,
        renouvellements: true,
        questionRappeleeUid: true,
        transformeeEnUid: true,
        urlSource: true,
        parlementaire: { select: { slug: true, sexe: true, prenom: true, nom: true, chambre: true, photoUrl: true } },
        poste: { select: selectionPoste },
        attributions: {
          orderBy: { rang: 'asc' },
          select: { rang: true, libelle: true, libelleCourt: true, nomMinistre: true, dateJo: true, poste: { select: selectionPoste } },
        },
        interventions: {
          // Assemblée : rang dans la séance ; Sénat (sans `ordre_absolu`) : rang dans la journée.
          orderBy: [{ intervention: { ordreAbsolu: 'asc' } }, { intervention: { ordre: 'asc' } }, { interventionId: 'asc' }],
          select: {
            role: true,
            intervention: { select: { id: true, chambre: true, seanceId: true, seanceUid: true, date: true, sourceUrl: true } },
          },
        },
      },
    });
    if (!q) return null;

    // Les questions qui la rappellent (Sénat), et celle dont elle est issue.
    const [rappels, issueDe, rappelee, transformeeEn] = await Promise.all([
      this.prisma.question.findMany({
        where: { questionRappeleeUid: q.uid },
        orderBy: [{ dateDepot: 'asc' }, { uid: 'asc' }],
        select: { uid: true, dateDepot: true, statut: true },
      }),
      this.prisma.question.findFirst({ where: { transformeeEnUid: q.uid }, select: { uid: true, dateDepot: true } }),
      q.questionRappeleeUid
        ? this.prisma.question.findUnique({ where: { uid: q.questionRappeleeUid }, select: { uid: true, dateDepot: true } })
        : Promise.resolve(null),
      q.transformeeEnUid
        ? this.prisma.question.findUnique({ where: { uid: q.transformeeEnUid }, select: { uid: true, dateDepot: true } })
        : Promise.resolve(null),
    ]);
    const renvoi = (cible: string | null, trouvee: { uid: string; dateDepot: Date } | null) =>
      cible ? { uid: cible, dateDepot: trouvee ? jour(trouvee.dateDepot) : null, enBase: trouvee !== null } : null;
    const premiere = q.interventions[0]?.intervention;

    const result = {
      data: {
        uid: q.uid,
        chambre: q.chambre,
        nature: q.nature,
        legislature: q.legislature,
        numero: q.numero,
        titre: q.titre,
        rubrique: q.rubrique,
        texte: q.texte,
        dateDepot: jour(q.dateDepot),
        statut: q.statut,
        codeCloture: q.codeCloture,
        dateCloture: jourOuNull(q.dateCloture),
        auteur: {
          ref: q.auteurRef,
          groupeSource: q.groupeSource,
          parlementaire: q.parlementaire,
        },
        reponse:
          q.dateReponse || q.reponseTexte
            ? {
                date: jourOuNull(q.dateReponse),
                texte: q.reponseTexte,
                ministere: q.ministereReponse,
                delaiJours: delaiJours(q.dateDepot, q.dateReponse),
                dansLesDelais: dansLesDelais(q.dateDepot, q.dateReponse),
              }
            : null,
        // Le poste qui a répondu ; en attente, le dernier attributaire à ce jour ; close, celui de la clôture.
        poste: poste(q.poste),
        liaison: q.liaison,
        attributions: q.attributions.map((a) => ({
          rang: a.rang,
          libelle: a.libelle,
          libelleCourt: a.libelleCourt,
          nomMinistre: a.nomMinistre,
          dateJo: jourOuNull(a.dateJo),
          poste: poste(a.poste),
        })),
        dateSignalement: jourOuNull(q.dateSignalement),
        renouvellements: q.renouvellements.map(jour),
        questionRappelee: renvoi(q.questionRappeleeUid, rappelee),
        rappels: rappels.map((r) => ({ uid: r.uid, dateDepot: jour(r.dateDepot), statut: r.statut })),
        transformeeEn: renvoi(q.transformeeEnUid, transformeeEn),
        issueDe: issueDe ? { uid: issueDe.uid, dateDepot: jour(issueDe.dateDepot) } : null,
        // QG : l'échange dans le compte rendu de la séance.
        // `reunionUid` : la séance de l'Assemblée à l'agenda (/agenda/:uid), `uid` :
        // son compte rendu ; au Sénat, ni l'un ni l'autre (`seance_id` y est le jour,
        // « d20250122 », pas une réunion). `url` : la première prise de l'échange
        // dans le compte rendu publié. Les débats datent leurs prises de parole à
        // l'heure de Paris écrite en UTC (`dateDeSeance`) : le jour est celui de la
        // date telle quelle, comme la liaison (`veille`) et le site (`jourDeSeance`).
        seance: premiere
          ? {
              reunionUid: premiere.chambre === 'assemblee' ? premiere.seanceId : null,
              uid: premiere.chambre === 'assemblee' ? premiere.seanceUid : null,
              date: jour(premiere.date),
              url: premiere.sourceUrl,
            }
          : null,
        interventions: q.interventions.map((i) => ({ id: i.intervention.id, role: i.role })),
        urlSource: q.urlSource,
      },
      source: SOURCE_QUESTIONS,
    };
    await this.redis.setex(cacheKey, this.CACHE_TTL, JSON.stringify(result));
    return result;
  }
}
