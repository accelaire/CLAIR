// =============================================================================
// Worker — Texte des articles des textes législatifs (AN)
// =============================================================================
//
// Alimente `textes_articles` à partir des `texteRef` déjà présents sur les
// amendements. Sans cette table, un scrutin portant sur « l'article 15 » n'a
// aucune matière : le résumé IA n'a que le numéro de l'article, et l'invente.
//
// Périmètre : Assemblée nationale uniquement. Les `texteRef` du Sénat suivent
// un autre schéma (`SENAT-TXT-105426`) que la source AN ne sert pas.
//
// Idempotence : chaque exécution réécrit l'état complet d'un texte, articles
// disparus compris — sans quoi un article renuméroté resterait indéfiniment en
// base. Un texte déjà
// ingéré est ignoré sauf `force` — les versions publiées ne bougent plus une
// fois le texte voté, l'intérêt d'un rafraîchissement systématique est nul et
// le CDN de l'AN throttle au-delà de quelques dizaines de requêtes.
//
// Une page servie dont on ne tire aucun article (budgets, page d'un autre
// texte) est redemandée chaque nuit, mais avec la date de la version déjà lue :
// l'AN répond 304 sans la renvoyer. Ces dates sont gardées dans une ligne de
// `source_states`, avec l'empreinte du lecteur qui a lu les pages.
// =============================================================================

import { Prisma, PrismaClient } from '@prisma/client';
import pLimit from 'p-limit';
import {
  BASE_URL,
  EMPREINTE_LECTEUR,
  fetchTexteArticles,
  type PageSansArticle,
} from '../sources/assemblee-nationale/textes-client';
import { logger } from '../utils/logger';
import { errorMessage } from '../utils/errors';
import { differencier } from '../utils/synchro-differentielle';

const prisma = new PrismaClient();

/** Le CDN de l'AN throttle les rafales : une requête à la fois, espacée. */
const DELAY_BETWEEN_FETCHES_MS = 400;

/** Une réponse 304 est vide : ces demandes-là partent deux par deux, sans pause. */
const VERIFICATIONS_SIMULTANEES = 2;

/**
 * Une page modifiée depuis moins longtemps est toujours relue en entier : l'AN
 * peut servir la couverture d'un texte avant son contenu, et rien ne garantit
 * qu'elle date alors la page complétée d'un autre jour.
 */
const JOURS_PAGE_RECENTE = 60;

const CLE_PAGES_SANS_ARTICLE = { source: 'clair', dataType: 'textes_sans_article' };

export interface TextesArticlesSyncOptions {
  /** Ne traiter que ce texte. */
  texteRef?: string;
  /** Nombre maximum de textes traités. */
  limit?: number;
  /** Retraiter les textes déjà en base, et relire en entier les pages sans article. */
  force?: boolean;
  dryRun?: boolean;
}

export interface TextesArticlesSyncResult {
  textesConsideres: number;
  textesTraites: number;
  textesIgnores: number;
  /** Textes que la source ne sert pas (404/500) — tout le Sénat en fait partie. */
  textesNonServis: number;
  /** Textes servis mais bâtis sur un gabarit non couvert (budgets). */
  textesGabaritInconnu: number;
  /** `texteRef` des textes au gabarit non couvert, pour mesurer le trou. */
  refsGabaritInconnu: string[];
  /** Pages sans article que l'AN dit inchangées (304), comptées aussi ci-dessus. */
  pagesInchangees: number;
  articlesEcrits: number;
  /** Articles modifiés ou retirés lors d'une réingestion (`--force`). */
  articlesRemplaces: number;
}

/**
 * L'Assemblée ne sert le texte d'aucun texte de la 14e législature sous
 * /dyn/opendata (404 sur 29 textes tirés au hasard le 20/12/2026, alors que la
 * 15e y est en partie). Un texte non servi est redemandé chaque nuit : ses 843
 * textes coûteraient près de 6 minutes de 404 par nuit, pour toujours. Seule
 * une demande nommée (`--texte`) les lit encore.
 */
export const PREMIERE_LEGISLATURE_TEXTES_SERVIS = 15;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Textes AN à ingérer, du plus amendé au moins amendé.
 *
 * L'ordre n'est pas cosmétique : il fait porter les premiers appels sur les
 * textes les plus discutés, donc les scrutins les plus consultés. Un `--limit`
 * couvre ainsi le trafic réel plutôt qu'un échantillon arbitraire. Le `texteRef`
 * départage pour que deux exécutions traitent la même chose.
 */
async function selectTexteRefs(
  options: TextesArticlesSyncOptions
): Promise<{ texteRef: string; legislature: number; dossierId: string | null }[]> {
  if (options.texteRef) {
    const sample = await prisma.amendement.findFirst({
      where: { texteRef: options.texteRef },
      select: { texteRef: true, legislature: true, dossierId: true },
    });
    if (!sample?.texteRef) return [];
    return [
      { texteRef: sample.texteRef, legislature: sample.legislature, dossierId: sample.dossierId },
    ];
  }

  const rows = await prisma.$queryRaw<
    { texte_ref: string; legislature: number; dossier_id: string | null }[]
  >`
    SELECT DISTINCT ON (a.texte_ref)
           a.texte_ref, a.legislature, a.dossier_id
    FROM amendements a
    WHERE a.chambre = 'assemblee'
      AND a.texte_ref IS NOT NULL
      AND a.legislature >= ${PREMIERE_LEGISLATURE_TEXTES_SERVIS}
    ORDER BY a.texte_ref, a.dossier_id NULLS LAST
  `;

  const counts = await prisma.amendement.groupBy({
    by: ['texteRef'],
    where: { chambre: 'assemblee', texteRef: { not: null }, legislature: { gte: PREMIERE_LEGISLATURE_TEXTES_SERVIS } },
    _count: { _all: true },
  });
  const countByRef = new Map(counts.map((c) => [c.texteRef!, c._count._all]));

  return rows
    .map((r) => ({
      texteRef: r.texte_ref,
      legislature: r.legislature,
      dossierId: r.dossier_id,
    }))
    .sort((a, b) => {
      const diff = (countByRef.get(b.texteRef) ?? 0) - (countByRef.get(a.texteRef) ?? 0);
      return diff !== 0 ? diff : a.texteRef.localeCompare(b.texteRef);
    });
}

interface TexteALire {
  texteRef: string;
  legislature: number;
  dossierId: string | null;
}

/** Les pages sans article déjà lues par ce lecteur. Vide s'il a changé depuis. */
async function chargerPagesSansArticle(): Promise<Map<string, PageSansArticle>> {
  const etat = await prisma.sourceState.findUnique({
    where: { source_dataType: CLE_PAGES_SANS_ARTICLE },
    select: { metadata: true },
  });
  const note = etat?.metadata as { lecteur?: string; pages?: Record<string, PageSansArticle> } | null | undefined;
  return new Map(note?.lecteur === EMPREINTE_LECTEUR ? Object.entries(note.pages ?? {}) : []);
}

async function noterPagesSansArticle(pages: Map<string, PageSansArticle>): Promise<void> {
  const maintenant = new Date();
  const triees = [...pages].sort(([a], [b]) => a.localeCompare(b));
  const etat = {
    resourceUrl: BASE_URL,
    lastSyncAt: maintenant,
    lastCheckAt: maintenant,
    metadata: { lecteur: EMPREINTE_LECTEUR, pages: Object.fromEntries(triees) } as unknown as Prisma.InputJsonValue,
  };
  await prisma.sourceState.upsert({
    where: { source_dataType: CLE_PAGES_SANS_ARTICLE },
    create: { ...CLE_PAGES_SANS_ARTICLE, ...etat },
    update: etat,
  });
}

function estRecente(page: PageSansArticle): boolean {
  // Une date illisible donne NaN : la page est relue en entier.
  return !(Date.now() - Date.parse(page.modifieLe) >= JOURS_PAGE_RECENTE * 86_400_000);
}

/** Ingère une liste de textes, sans retélécharger les pages sans article restées inchangées. */
async function ingererTextes(
  textes: TexteALire[],
  result: TextesArticlesSyncResult,
  { dryRun, toutRelire = false }: { dryRun: boolean; toutRelire?: boolean },
): Promise<void> {
  if (textes.length === 0) return;
  const pages = await chargerPagesSansArticle();
  const aVerifier: Array<{ texte: TexteALire; page: PageSansArticle }> = [];
  const aTelecharger: TexteALire[] = [];
  for (const texte of textes) {
    const page = pages.get(texte.texteRef);
    if (page && !toutRelire && !estRecente(page)) aVerifier.push({ texte, page });
    else aTelecharger.push(texte);
  }

  for (const texte of aTelecharger) await ingererTexte(texte, undefined, pages, result, dryRun);
  const limite = pLimit(VERIFICATIONS_SIMULTANEES);
  await Promise.all(
    aVerifier.map(({ texte, page }) => limite(() => ingererTexte(texte, page, pages, result, dryRun))),
  );
  if (!dryRun) await noterPagesSansArticle(pages);
}

/**
 * Télécharge un texte et réécrit ses articles par différence. Compte l'issue
 * dans `result` et tient `pages` à jour. Un téléchargement en échec n'y change
 * rien : la page notée est toujours celle qu'on a lue.
 */
async function ingererTexte(
  candidate: TexteALire,
  dejaLue: PageSansArticle | undefined,
  pages: Map<string, PageSansArticle>,
  result: TextesArticlesSyncResult,
  dryRun: boolean,
): Promise<void> {
  const fetched = await fetchTexteArticles(candidate.texteRef, dejaLue);

  if (fetched.status !== 'ok') {
    if (fetched.page) pages.set(candidate.texteRef, fetched.page);
    if (fetched.inchangee) result.pagesInchangees++;
    else await sleep(DELAY_BETWEEN_FETCHES_MS);
    if (fetched.status === 'unavailable') {
      result.textesNonServis++;
    } else {
      result.textesGabaritInconnu++;
      result.refsGabaritInconnu.push(candidate.texteRef);
    }
    return;
  }
  pages.delete(candidate.texteRef);
  await sleep(DELAY_BETWEEN_FETCHES_MS);

  result.textesTraites++;
  if (dryRun) {
    result.articlesEcrits += fetched.articles.length;
    return;
  }

  // Un `upsert` par article ferait un aller-retour réseau par article — un
  // texte en compte jusqu'à 261, et la base de prod est derrière un proxy.
  // C'était le goulot du backfill (~68 s par texte, contre 3 à 8 s de fetch).
  // On écrit donc le texte par différence : une lecture, puis une requête
  // par article réellement changé, dans une transaction pour qu'aucun lecteur
  // ne voie le texte amputé de ses articles. Effacer puis recréer le texte
  // aurait aussi marché, mais en donnant un identifiant neuf à chaque
  // article, modifié ou non.
  const rows = fetched.articles.map((article) => ({
    texteRef: candidate.texteRef,
    numero: article.numero,
    libelle: article.libelle,
    ordre: article.ordre,
    contenu: article.contenu,
    chambre: 'assemblee',
    legislature: candidate.legislature,
    dossierId: candidate.dossierId,
    sourceUrl: fetched.sourceUrl,
  }));

  try {
    const remplaces = await prisma.$transaction(
      async (tx) => {
        const existants = await tx.texteArticle.findMany({ where: { texteRef: candidate.texteRef } });
        const d = differencier(
          existants,
          rows,
          { existant: (a) => a.numero, voulu: (a) => a.numero },
          ['libelle', 'ordre', 'contenu', 'chambre', 'legislature', 'dossierId', 'sourceUrl'],
        );
        if (d.aSupprimer.length > 0) {
          await tx.texteArticle.deleteMany({ where: { id: { in: d.aSupprimer.map((a) => a.id) } } });
        }
        for (const { existant, voulu } of d.aModifier) {
          await tx.texteArticle.update({ where: { id: existant.id }, data: voulu });
        }
        if (d.aCreer.length > 0) {
          await tx.texteArticle.createMany({ data: d.aCreer });
        }
        return d.aModifier.length + d.aSupprimer.length;
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
    result.articlesEcrits += rows.length;
    result.articlesRemplaces += remplaces;
  } catch (error) {
    logger.warn(
      { texteRef: candidate.texteRef, articles: rows.length, error: errorMessage(error) },
      'Échec écriture des articles'
    );
  }
}

export async function syncTextesArticles(
  options: TextesArticlesSyncOptions = {}
): Promise<TextesArticlesSyncResult> {
  const { force = false, dryRun = false, limit } = options;
  logger.info({ ...options }, 'Starting textes-articles sync...');

  const result: TextesArticlesSyncResult = {
    textesConsideres: 0,
    textesTraites: 0,
    textesIgnores: 0,
    textesNonServis: 0,
    textesGabaritInconnu: 0,
    refsGabaritInconnu: [],
    pagesInchangees: 0,
    articlesEcrits: 0,
    articlesRemplaces: 0,
  };

  const candidates = await selectTexteRefs(options);
  result.textesConsideres = candidates.length;

  const dejaIngeres = force
    ? new Set<string>()
    : new Set(
        (
          await prisma.texteArticle.groupBy({ by: ['texteRef'] })
        ).map((row) => row.texteRef)
      );

  const aLire = candidates.filter((c) => !dejaIngeres.has(c.texteRef));
  result.textesIgnores = candidates.length - aLire.length;
  await ingererTextes(limit === undefined ? aLire : aLire.slice(0, limit), result, { dryRun, toutRelire: force });

  logger.info({ ...result }, 'Textes-articles sync completed');
  return result;
}

// =============================================================================
// Textes déposés (#165)
// =============================================================================
//
// Le texte tel que déposé à l'Assemblée, pour chaque proposition (ordinaire,
// organique, constitutionnelle) depuis la 15e législature, examinée ou non. Sa
// référence est le `texteAssocie` de l'acte `AN1-DEPOT` du dossier ; les
// propositions déposées au Sénat n'en ont pas. Les textes repris (`textes-
// repris.ts`) comparent ces dispositifs.

/** Procédures comparées : propositions de loi ordinaires (2), organiques (5) et constitutionnelles (7). */
const PROCEDURES_DEPOSEES = ['2', '5', '7'];

/** La nuit ne retente que les dépôts récents : l'AN met parfois quelques jours à servir le HTML. */
const JOURS_DEPOTS_RECENTS = 60;

export interface TexteDeposeAN {
  texteRef: string;
  dossierId: string;
  legislature: number;
  /** AAAA-MM-JJ, jour de Paris (la base garde minuit à Paris, soit la veille en UTC). */
  dateDepot: string;
  titre: string;
}

/** Les textes déposés à l'Assemblée, avec leur dossier. Un dossier sans date de dépôt est ignoré. */
export async function listerTextesDeposes(depuisJours?: number): Promise<TexteDeposeAN[]> {
  const lignes = await prisma.$queryRaw<
    Array<{ texte_ref: string; dossier_id: string; legislature: number; date_depot: string; titre: string }>
  >`
    SELECT DISTINCT ON (t.ref) t.ref AS texte_ref, d.id AS dossier_id, d.legislature,
           (d.date_depot AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris')::date::text AS date_depot, d.titre
    FROM dossiers_legislatifs d
    CROSS JOIN LATERAL (
      SELECT a->>'texteAssocie' AS ref
      FROM jsonb_path_query(d.source_data->'actesLegislatifs', 'strict $.**') a
      WHERE jsonb_typeof(a) = 'object' AND a->>'codeActe' = 'AN1-DEPOT' AND a ? 'texteAssocie'
      LIMIT 1
    ) t
    WHERE d.legislature >= 15
      AND d.procedure_code IN (${Prisma.join(PROCEDURES_DEPOSEES)})
      AND d.date_depot IS NOT NULL
      AND (${depuisJours ?? null}::int IS NULL OR d.date_depot >= now() - make_interval(days => ${depuisJours ?? 0}::int))
    ORDER BY t.ref, d.date_depot, d.uid
  `;
  return lignes.map((l) => ({
    texteRef: l.texte_ref,
    dossierId: l.dossier_id,
    legislature: l.legislature,
    dateDepot: l.date_depot,
    titre: l.titre,
  }));
}

export interface TextesDeposesSyncOptions {
  /** Tous les dépôts depuis la 15e législature, et non les seuls dépôts récents. */
  tous?: boolean;
  /** Nombre maximum de textes téléchargés. */
  limit?: number;
  dryRun?: boolean;
}

/**
 * Télécharge les articles des textes déposés qui n'en ont pas encore. Un texte
 * déjà en base (déposé ou amendé) ne bouge plus : il n'est pas relu. La nuit
 * ne regarde que les dépôts des 60 derniers jours ; `tous` sert au premier
 * remplissage (~5 600 textes, ~40 min à une requête toutes les 400 ms) et
 * retente les textes dont l'AN ne servait que la couverture.
 */
export async function syncTextesDeposes(
  options: TextesDeposesSyncOptions = {},
): Promise<TextesArticlesSyncResult> {
  const { tous = false, dryRun = false, limit } = options;
  const result: TextesArticlesSyncResult = {
    textesConsideres: 0,
    textesTraites: 0,
    textesIgnores: 0,
    textesNonServis: 0,
    textesGabaritInconnu: 0,
    refsGabaritInconnu: [],
    pagesInchangees: 0,
    articlesEcrits: 0,
    articlesRemplaces: 0,
  };
  const depots = await listerTextesDeposes(tous ? undefined : JOURS_DEPOTS_RECENTS);
  result.textesConsideres = depots.length;
  const dejaIngeres = new Set(
    (await prisma.texteArticle.groupBy({
      by: ['texteRef'],
      where: { texteRef: { in: depots.map((d) => d.texteRef) } },
    })).map((row) => row.texteRef),
  );
  // Les plus récents d'abord : un `limit` sert les textes qu'on consulte.
  const aLire = depots
    .filter((d) => !dejaIngeres.has(d.texteRef))
    .sort((a, b) => (a.dateDepot === b.dateDepot ? a.texteRef.localeCompare(b.texteRef) : a.dateDepot < b.dateDepot ? 1 : -1));
  result.textesIgnores = depots.length - aLire.length;
  await ingererTextes(limit === undefined ? aLire : aLire.slice(0, limit), result, { dryRun });
  logger.info({ ...result, tous }, 'Textes déposés : articles à jour');
  return result;
}
