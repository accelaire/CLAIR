// =============================================================================
// IA Enrichment Worker — Enrichit les entités parlementaires via Mistral LLM
// Batch processing pour éviter les OOM en prod (6GB heap max)
// =============================================================================

import { PrismaClient, Prisma } from '@prisma/client';
import pLimit from 'p-limit';
import { CLAIRMistralClient } from '../llm/mistral-client.js';
import { computeContentHash } from '../llm/content-hash.js';
import { articlesConstitutionCites, hashConstitution } from '../llm/articles-constitution.js';
import { cleanLLMOutput } from '../llm/clean-output.js';
import {
  SYSTEM_PROMPT,
  SYSTEM_PROMPT_DOSSIER,
  SYSTEM_PROMPT_SUJET,
  SYSTEM_PROMPT_SUJET_GROUPES,
  buildScrutinResumePrompt,
  buildDossierResumePrompt,
  buildSujetResumePrompt,
  buildGroupeAmendementPrompt,
  positionsAvecMotions,
  separerResumePositions,
} from '../llm/prompts.js';
import {
  articleNumeroFromTitre,
  articleLookupKeys,
  porteSurArticleEntier,
} from '../utils/article-scrutin.js';
import { articleKeyFromArticleVise } from '../sources/assemblee-nationale/textes-client.js';
import { logger } from '../utils/logger.js';
import { errorMessage } from '../utils/errors.js';
import { groupeDuVote, ordrePeriode } from '../utils/groupe-epoque.js';
import { voteSurLEnsemble } from '../utils/vote-ensemble.js';
import { parcoursDossier } from '../sources/assemblee-nationale/dossiers-client.js';
import { dossierANClosAvant } from '../utils/legislatures-dossier.js';

const prisma = new PrismaClient();

const MOTION_CENSURE = /motion de censure/i;

// -----------------------------------------------------------------------------
// Groupe d'époque
// -----------------------------------------------------------------------------
//
// Le groupe d'un vote est celui du mandat à sa date : voir utils/groupe-epoque.ts,
// partagé avec le contrôle checks/ia-quality.

/** Groupe d'époque d'un vote : attend les alias `v` (votes) et `s` (scrutins), expose `gp`. */
const GROUPE_DU_VOTE = groupeDuVote('v', 's');

/** Groupe d'époque de l'auteur d'un amendement (alias `a`), à son dépôt. Expose `gp`. */
const GROUPE_DE_L_AMENDEMENT = Prisma.sql`
  JOIN LATERAL (
    SELECT m.groupe_id
    FROM mandats_parlementaires m
    WHERE m.personne_id = a.parlementaire_id
      AND m.chambre = a.chambre
      AND m.groupe_id IS NOT NULL
      AND (
        (a.chambre = 'assemblee' AND a.legislature IS NOT NULL AND m.legislature = a.legislature)
        OR (a.chambre = 'senat' AND a.date_depot IS NOT NULL
            AND m.date_debut <= a.date_depot AND (m.date_fin IS NULL OR m.date_fin >= a.date_depot))
      )
    -- AN : la période du dépôt (cf. ordrePeriode) ; sans date de dépôt, la plus ancienne.
    ORDER BY ${ordrePeriode(Prisma.raw('m'), Prisma.raw('a.date_depot'))}, m.id
    LIMIT 1
  ) groupe_epoque ON TRUE
  JOIN groupes_politiques gp ON gp.id = groupe_epoque.groupe_id
`;

// =============================================================================
// RATTACHEMENT D'UN SCRUTIN AU TEXTE DE SON ARTICLE
// =============================================================================

interface ScrutinPourResolution {
  id: string;
  titre: string;
  date: Date;
  dossierId: string | null;
  amendements: { texteRef: string | null; articleVise: string | null }[];
}

export interface ArticleResolu {
  numero: string;
  libelle: string;
  contenu: string;
}

/**
 * Retrouve, pour chaque scrutin d'un lot, le texte de l'article qu'il vise.
 *
 * Deux inconnues à lever : QUEL article, et dans QUELLE version du texte.
 *
 * L'article vient de `articleVise` quand un amendement est rattaché — c'est la
 * donnée de l'Assemblée, pas une lecture de libellé — et du titre sinon.
 *
 * La version du texte est la vraie difficulté : un dossier en compte plusieurs
 * (texte de commission, texte adopté en séance, nouvelle lecture), et l'article
 * 15 de l'une n'est pas celui de l'autre. Le scrutin, lui, ne dit pas laquelle.
 * On la déduit des amendements votés le MÊME JOUR sur le MÊME dossier : ils
 * portent le `texteRef` en vigueur à cette séance. Déduction fondée sur des
 * données plutôt que sur un ordre supposé des lectures.
 *
 * Tout est résolu par lot : deux requêtes pour cent scrutins, et non deux par
 * scrutin — l'enrichissement balaie 21 731 lignes à chaque exécution.
 */
export async function resolveArticlesForBatch(
  scrutins: ScrutinPourResolution[]
): Promise<Map<string, ArticleResolu>> {
  const resultat = new Map<string, ArticleResolu>();

  // Étape 1 — quel article, et quel texte si un amendement nous le donne.
  type Besoin = { scrutinId: string; numero: string; texteRef: string | null };
  const besoins: Besoin[] = [];

  for (const scrutin of scrutins) {
    const amdt = scrutin.amendements[0];
    let numero: string | null = null;

    if (amdt?.articleVise) {
      const vise = articleKeyFromArticleVise(amdt.articleVise);
      // Un amendement « APRÈS ART. 3 » crée un article nouveau : le texte de
      // l'article 3 ne dit pas ce qu'il fait. Mieux vaut ne rien injecter que
      // de laisser croire qu'il le modifie.
      if (vise && !vise.apres) numero = vise.key;
    }
    if (!numero) numero = articleNumeroFromTitre(scrutin.titre);
    if (!numero) continue;

    besoins.push({ scrutinId: scrutin.id, numero, texteRef: amdt?.texteRef ?? null });
  }

  if (besoins.length === 0) return resultat;

  // Étape 2 — pour les scrutins sans amendement rattaché (les votes sur article
  // eux-mêmes), déduire le texte en vigueur des scrutins voisins du même jour.
  const aDeduire = besoins.filter(b => !b.texteRef);
  if (aDeduire.length > 0) {
    const cles = scrutins
      .filter(s => s.dossierId && aDeduire.some(b => b.scrutinId === s.id))
      .map(s => ({ dossierId: s.dossierId!, jour: s.date }));

    if (cles.length > 0) {
      const lignes = await prisma.$queryRaw<
        { dossier_id: string; jour: Date; texte_ref: string }[]
      >`
        SELECT s.dossier_id, DATE(s.date) AS jour, a.texte_ref
        FROM scrutins s
        JOIN "_AmendementToScrutin" j ON j."B" = s.id
        JOIN amendements a ON a.id = j."A"
        WHERE a.texte_ref IS NOT NULL
          AND (s.dossier_id, DATE(s.date)) IN (
            SELECT * FROM UNNEST(
              ${Prisma.sql`ARRAY[${Prisma.join(cles.map(c => c.dossierId))}]::text[]`},
              ${Prisma.sql`ARRAY[${Prisma.join(cles.map(c => c.jour))}]::date[]`}
            )
          )
        GROUP BY 1, 2, 3
        -- Départage explicite : sans lui, deux textes à égalité feraient varier
        -- le résumé d'une exécution à l'autre, donc le hash, donc le corpus.
        ORDER BY 1, 2, count(*) DESC, 3
      `;

      const texteParJour = new Map<string, string>();
      for (const l of lignes) {
        const cle = `${l.dossier_id}|${new Date(l.jour).toISOString().slice(0, 10)}`;
        if (!texteParJour.has(cle)) texteParJour.set(cle, l.texte_ref);
      }

      const scrutinsParId = new Map(scrutins.map(s => [s.id, s]));
      for (const besoin of aDeduire) {
        const scrutin = scrutinsParId.get(besoin.scrutinId);
        if (!scrutin?.dossierId) continue;
        const cle = `${scrutin.dossierId}|${scrutin.date.toISOString().slice(0, 10)}`;
        besoin.texteRef = texteParJour.get(cle) ?? null;
      }
    }
  }

  // Étape 3 — charger les articles en une requête.
  const paires = besoins.filter(b => b.texteRef);
  if (paires.length === 0) return resultat;

  const articles = await prisma.texteArticle.findMany({
    where: {
      OR: paires.map(b => ({
        texteRef: b.texteRef!,
        // « Article 1er » côté texte, « ART. PREMIER » côté amendement,
        // « l'article 1 » dans certains libellés : on tente les graphies.
        numero: { in: articleLookupKeys(b.numero) },
      })),
    },
    select: { texteRef: true, numero: true, libelle: true, contenu: true },
  });

  const parCle = new Map(articles.map(a => [`${a.texteRef}|${a.numero}`, a]));
  for (const besoin of paires) {
    for (const cle of articleLookupKeys(besoin.numero)) {
      const trouve = parCle.get(`${besoin.texteRef}|${cle}`);
      if (trouve) {
        resultat.set(besoin.scrutinId, {
          numero: trouve.numero,
          libelle: trouve.libelle,
          contenu: trouve.contenu,
        });
        break;
      }
    }
  }

  return resultat;
}


const BATCH_SIZE = 100;

/** Nombre d'articles transmis au LLM pour illustrer les positions nuancées. */
const MAX_ARTICLES_PROMPT = 5;

/**
 * Score de clivage d'un scrutin : nombre de voix exprimées hors de la position
 * majoritaire de l'hémicycle. Une abstention de groupe face à une majorité "pour"
 * compte donc comme un clivage, contrairement à un simple écart pour/contre.
 */
function scoreClivage(groupes: { pour: bigint; contre: bigint; abstention: bigint }[]): number {
  let pour = 0, contre = 0, abstention = 0;
  for (const g of groupes) {
    pour += Number(g.pour);
    contre += Number(g.contre);
    abstention += Number(g.abstention);
  }
  const total = pour + contre + abstention;
  return total - Math.max(pour, contre, abstention);
}

export interface EnrichmentResult {
  enriched: number;
  skipped: number;
  errors: number;
  totalTokensIn: number;
  totalTokensOut: number;
}

export interface EnrichmentOptions {
  limit?: number;
  dryRun?: boolean;
  concurrency?: number;
  force?: boolean;
  /** Parlementaires only: regenerate a random sample of N active fiches (ORDER BY random()). */
  randomSample?: number;
  /** Parlementaires + randomSample only: exclude fiches enrichies dans les N derniers jours (défaut 3). */
  skipRecentDays?: number;
  /**
   * Restreint le balayage à des entités précises (uid de dossier, slug de sujet).
   * Permet de corriger une fiche fautive sans relancer tout le corpus — un
   * `--force` global coûte plusieurs milliers d'appels LLM.
   */
  only?: string[];
  /**
   * Recalcule et stocke `iaContentHash` SANS appeler le LLM ni toucher aux
   * textes ni à `iaGeneratedAt`.
   *
   * À utiliser après un changement de FORMULE de hash, quand le corpus existant
   * est déjà correct : sans ça le passage suivant régénère tout (plusieurs
   * heures, millions de tokens) pour réécrire des résumés équivalents.
   *
   * Le hash est calculé par le même chemin de code que l'enrichissement — la
   * sortie se fait juste avant l'appel LLM — donc les deux ne peuvent pas
   * diverger.
   */
  rehashOnly?: boolean;
  /**
   * Scrutins, dossiers, sujets et parlementaires : appelle le LLM et AFFICHE le texte produit, sans rien
   * écrire. Sert à valider un changement de prompt sur des fiches réelles
   * (`--only … --force --preview`) avant que le cron ne régénère le corpus.
   */
  preview?: boolean;
  /**
   * Parlementaires : régénère au plus N fiches dont l'empreinte éditoriale ne
   * correspond plus aux données (mandat terminé, changement de groupe, de
   * commission ou de chambre, nouvelle version du prompt), les plus anciennes
   * d'abord. C'est ce qui empêche une fiche de rester fausse. Cf.
   * `llm/bio-parlementaire.ts`.
   */
  perimees?: number;
}

// =============================================================================
// SCRUTINS
// =============================================================================

/** Première législature de l'Assemblée dont les scrutins sont résumés par l'IA. */
export const PREMIERE_LEGISLATURE_IA_AN = 15;

export async function enrichScrutinsIA(options: EnrichmentOptions = {}): Promise<EnrichmentResult> {
  const { limit, dryRun = false, concurrency = 3, force = false, only, preview = false } = options;

  // `only` cible des ID de scrutin, et non des numéros : le numéro n'est unique
  // dans aucune des deux chambres (réinitialisé à chaque session au Sénat, à
  // chaque législature à l'Assemblée). Le n°2076 existe en 15e, 16e ET 17e —
  // le passer en argument corrigerait un scrutin au hasard parmi les trois.
  const onlyFilter: Prisma.ScrutinWhereInput | undefined =
    only && only.length > 0 ? { id: { in: only } } : undefined;
  // Les scrutins de la 14e (#188) restent hors IA, comme ses dossiers (voir
  // enrichDossiersIA) : archive figée, chargée une fois, consultable telle
  // quelle.
  const perimetre: Prisma.ScrutinWhereInput = {
    NOT: { chambre: 'assemblee', legislature: { lt: PREMIERE_LEGISLATURE_IA_AN } },
  };

  const result: EnrichmentResult = {
    enriched: 0, skipped: 0, errors: 0, totalTokensIn: 0, totalTokensOut: 0,
  };

  if (!process.env.MISTRAL_API_KEY) {
    logger.warn('MISTRAL_API_KEY not set — skipping IA enrichment');
    return result;
  }

  const mistral = new CLAIRMistralClient();
  const limiter = pLimit(concurrency);

  logger.info({ dryRun, concurrency, limit, force, only }, 'Starting scrutins IA enrichment...');

  // `limit` borne le nombre de fiches RÉGÉNÉRÉES, pas le nombre examinées : les
  // fiches inchangées ne doivent pas le consommer. Le budget est décrémenté au
  // plus près de l'appel LLM (pas de `await` entre le test et la décrémentation,
  // donc pas de dépassement malgré la parallélisation).
  let budget = limit ?? Infinity;
  let offset = 0;

  // On balaie TOUT le corpus, pas seulement les non-enrichis : c'est le hash de
  // contenu qui décide de régénérer ou non. Filtrer sur `resumeIA: null` rendait
  // le hash inatteignable — une fiche générée une fois ne repassait jamais, même
  // après changement de son contenu source.
  // Le balayage impose une pagination explicite (`offset`) et un tri TOTAL : sans
  // départage, deux lignes de même date peuvent s'échanger entre deux pages et
  // l'une d'elles n'est jamais examinée.
  while (budget > 0) {
    const scrutins = await prisma.scrutin.findMany({
      where: onlyFilter ? { AND: [onlyFilter, perimetre] } : perimetre,
      select: {
        id: true,
        titre: true,
        sort: true,
        typeVote: true,
        objetLibelle: true,
        tags: true,
        iaContentHash: true,
        date: true,
        chambre: true,
        dossierId: true,
        dossier: { select: { titre: true } },
        // Renvois du titre (`sync-renvois-legi`, juste avant dans la nuit) :
        // les articles de la Constitution cités, expliqués au modèle.
        renvoisLegi: { select: { renvois: true, empreinteTitre: true } },
        amendements: {
          // `texteRef` et `articleVise` ne servent pas au prompt mais à
          // retrouver le TEXTE de l'article visé : ce sont les seules clés
          // fiables, le libellé du scrutin n'étant qu'un repli.
          select: {
            numero: true,
            exposeSommaire: true,
            dispositif: true,
            texteRef: true,
            articleVise: true,
          },
          take: 3,
        },
      },
      orderBy: [{ date: 'desc' }, { id: 'asc' }],
      skip: offset,
      take: BATCH_SIZE,
    });

    if (scrutins.length === 0) break;

    const articlesParScrutin = await resolveArticlesForBatch(scrutins);

    const tasks = scrutins.map(scrutin =>
      limiter(async () => {
        try {
          const amendementsHash = scrutin.amendements
            .map(a => `${a.numero}:${a.exposeSommaire ?? ''}:${a.dispositif ?? ''}`)
            .join('|');
          const article = articlesParScrutin.get(scrutin.id) ?? null;
          const articlesConstitution = articlesConstitutionCites([scrutin]);
          const contentHash = computeContentHash(
            scrutin.titre, scrutin.sort, scrutin.typeVote,
            scrutin.objetLibelle, scrutin.tags?.join(','), amendementsHash,
            // Le titre du dossier est injecté dans le prompt : un scrutin
            // rattaché à un autre dossier change de contexte, donc de résumé.
            scrutin.dossier?.titre ?? '',
            // Le texte de l'article aussi. Il est absent des résumés déjà
            // produits : l'inclure les fait tous régénérer une fois, ce qui est
            // précisément le but — ce sont eux qui inventaient leur contenu.
            // C'est une donnée SOURCE, jamais réécrite par le modèle : elle ne
            // peut pas déclencher de régénération en boucle.
            article ? `${article.numero}:${article.contenu}` : '',
            // La chambre n'entre dans le hash que pour le Sénat : ses résumés
            // attribuaient le vote aux députés et doivent tous être refaits une
            // fois. À l'AN, le modèle supposait déjà les députés, à juste titre :
            // l'ajouter régénérerait 17 000 résumés corrects. Un élément vide
            // changerait lui aussi le hash (jointure par « | »), d'où le spread.
            ...(scrutin.chambre === 'senat' ? ['chambre:senat'] : []),
            // Le vote du Congrès (04/03/2024) était résumé comme un vote des
            // députés : refait une fois.
            ...(scrutin.chambre === 'congres' ? ['chambre:congres'] : []),
            // Portée d'une motion de censure ajoutée au prompt : à refaire une fois.
            ...(MOTION_CENSURE.test(scrutin.titre) ? ['motion:portee'] : []),
            // Explication des articles de la Constitution cités (#149).
            ...hashConstitution(articlesConstitution),
          );

          if (!force && scrutin.iaContentHash === contentHash) {
            result.skipped++;
            return;
          }

          // Quota atteint : ni régénéré, ni comptabilisé comme inchangé.
          if (budget <= 0) return;
          budget--;

          if (dryRun) {
            result.enriched++;
            return;
          }

          const userPrompt = buildScrutinResumePrompt({
            titre: scrutin.titre,
            sort: scrutin.sort,
            typeVote: scrutin.typeVote,
            chambre: scrutin.chambre === 'senat' || scrutin.chambre === 'congres' ? scrutin.chambre : 'assemblee',
            objetLibelle: scrutin.objetLibelle,
            tags: scrutin.tags,
            dossierTitre: scrutin.dossier?.titre,
            amendements: scrutin.amendements,
            article,
            porteSurArticleEntier: porteSurArticleEntier(scrutin.titre),
            articlesConstitution,
          });

          const resumeIA = cleanLLMOutput(await mistral.complete(SYSTEM_PROMPT, userPrompt));

          if (preview) {
            console.log(`\n===== APERÇU scrutin ${scrutin.id} (${scrutin.chambre}) =====\n${resumeIA}\n`);
            result.enriched++;
            return;
          }

          await prisma.scrutin.update({
            where: { id: scrutin.id },
            data: { resumeIA, iaContentHash: contentHash, iaGeneratedAt: new Date() },
          });

          result.enriched++;
        } catch (error) {
          result.errors++;
          logger.warn({ scrutinId: scrutin.id, error: errorMessage(error) }, 'Failed to enrich scrutin');
        }
      })
    );

    await Promise.all(tasks);
    // `limit` borne le nombre de fiches RÉGÉNÉRÉES, pas le nombre examinées :
    // sinon les fiches inchangées le consommeraient sans rien produire.
    offset += scrutins.length;

    logger.info({ processed: result.enriched + result.skipped + result.errors, offset, budget }, 'Scrutins batch processed');
    if (scrutins.length < BATCH_SIZE) break;
  }

  result.totalTokensIn = mistral.totalTokensIn;
  result.totalTokensOut = mistral.totalTokensOut;

  logger.info({
    enriched: result.enriched, skipped: result.skipped, errors: result.errors,
    tokensIn: result.totalTokensIn, tokensOut: result.totalTokensOut,
  }, 'Scrutins IA enrichment completed');

  return result;
}

// =============================================================================
// DOSSIERS LÉGISLATIFS
// =============================================================================

export async function enrichDossiersIA(options: EnrichmentOptions = {}): Promise<EnrichmentResult> {
  const { limit, dryRun = false, concurrency = 2, force = false, only, rehashOnly = false, preview = false } = options;

  const result: EnrichmentResult = {
    enriched: 0, skipped: 0, errors: 0, totalTokensIn: 0, totalTokensOut: 0,
  };

  // Un résumé survit sur un dossier qui n'a plus aucun vote quand ses scrutins
  // ont été rattachés ailleurs : il décrit alors les votes d'un autre texte. La
  // proposition de loi de 2024 sur l'hôpital public se disait « rejetée en
  // séance solennelle », comme celle de 2020 au même titre, seule à avoir été
  // votée (183 dossiers en prod le 2026-12-05). Un dossier sans vote n'a rien à
  // résumer : le texte est effacé, et régénéré si des votes reviennent. Ni en
  // simulation, ni en aperçu, ni avec `only`, qui vise des dossiers précis.
  if (!dryRun && !preview && !rehashOnly && !(only && only.length > 0)) {
    const { count } = await prisma.dossierLegislatif.updateMany({
      where: { resumeIA: { not: null }, scrutins: { none: {} } },
      data: { resumeIA: null, iaContentHash: null, iaGeneratedAt: null },
    });
    if (count > 0) logger.info({ count }, 'Résumés IA effacés : dossiers sans vote');
  }

  // Le rehash ne parle pas au LLM : la clé n'est pas requise.
  if (!rehashOnly && !process.env.MISTRAL_API_KEY) {
    logger.warn('MISTRAL_API_KEY not set — skipping IA enrichment');
    return result;
  }

  const mistral = new CLAIRMistralClient();
  const limiter = pLimit(concurrency);

  logger.info({ dryRun, concurrency, limit, force }, 'Starting dossiers IA enrichment...');

  // Voir enrichScrutinsIA : balayage complet, le hash arbitre. Le filtre sur
  // l'existence de scrutins reste — un dossier sans vote n'a rien à résumer.
  // `only` cible des uid de dossier.
  // Les dossiers de l'Assemblée clos avant la 15e (14e, #188) restent hors IA,
  // comme leurs scrutins : 75 d'entre eux ont des votes depuis le chargement
  // des scrutins de la 14e. Un dossier de la 14e poursuivi en 15e reste dedans.
  const historiques = await prisma.$queryRaw<{ id: string }[]>`
    SELECT d.id FROM dossiers_legislatifs d WHERE ${dossierANClosAvant('d', PREMIERE_LEGISLATURE_IA_AN)}
  `;
  const where: Prisma.DossierLegislatifWhereInput = {
    scrutins: { some: {} },
    ...(historiques.length > 0 ? { id: { notIn: historiques.map((d) => d.id) } } : {}),
    ...(only && only.length > 0 ? { uid: { in: only } } : {}),
  };

  // `limit` borne le nombre de fiches RÉGÉNÉRÉES, pas le nombre examinées : les
  // fiches inchangées ne doivent pas le consommer. Le budget est décrémenté au
  // plus près de l'appel LLM (pas de `await` entre le test et la décrémentation,
  // donc pas de dépassement malgré la parallélisation).
  let budget = limit ?? Infinity;
  let offset = 0;

  while (budget > 0) {
    const dossiers = await prisma.dossierLegislatif.findMany({
      where,
      select: {
        id: true,
        uid: true,
        titre: true,
        titreCourt: true,
        procedureLibelle: true,
        etat: true,
        iaContentHash: true,
        sourceData: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: offset,
      take: BATCH_SIZE,
    });

    if (dossiers.length === 0) break;

    const tasks = dossiers.map(dossier =>
      limiter(async () => {
        try {
          const scrutinsClefs = await prisma.scrutin.findMany({
            where: { dossierId: dossier.id },
            select: { id: true, titre: true, sort: true, typeVote: true, resumeIA: true, iaContentHash: true, date: true, chambre: true },
            // `id` départage : le tri alimente le hash ET la sélection des 10
            // scrutins clefs, deux ex æquo qui permutent suffiraient à faire
            // croire à un changement de contenu.
            orderBy: [{ typeVote: 'asc' }, { importance: 'desc' }, { id: 'asc' }],
            take: 10,
          });

          type GroupeRow = { nom: string; nom_complet: string | null; slug: string; pour: bigint; contre: bigint; abstention: bigint; orientation: string | null };
          type ArticleRow = { scrutin_id: string; article: string; sort: string; nom: string; nom_complet: string | null; slug: string; pour: bigint; contre: bigint; abstention: bigint; orientation: string | null };

          // Votes sur l'ensemble du texte (solennel OU ordinaire avec "ensemble" dans le titre)
          const positionsEnsemble = await prisma.$queryRaw<GroupeRow[]>`
            SELECT gp.nom, gp.nom_complet, gp.slug, gp.position as orientation,
              SUM(CASE WHEN v.position = 'pour' THEN 1 ELSE 0 END)::bigint AS pour,
              SUM(CASE WHEN v.position = 'contre' THEN 1 ELSE 0 END)::bigint AS contre,
              SUM(CASE WHEN v.position = 'abstention' THEN 1 ELSE 0 END)::bigint AS abstention
            FROM votes v
            JOIN scrutins s ON s.id = v.scrutin_id
            ${GROUPE_DU_VOTE}
            WHERE s.dossier_id = ${dossier.id}
              AND ${voteSurLEnsemble('s')}
              AND v.position != 'absent'
            GROUP BY gp.nom, gp.nom_complet, gp.slug, gp.position
            ORDER BY (SUM(CASE WHEN v.position = 'pour' THEN 1 ELSE 0 END) +
                      SUM(CASE WHEN v.position = 'contre' THEN 1 ELSE 0 END) +
                      SUM(CASE WHEN v.position = 'abstention' THEN 1 ELSE 0 END)) DESC,
                     gp.nom ASC, gp.nom_complet ASC, gp.slug ASC, gp.position ASC
          `;

          // Votes sur les articles clés (top 5 articles les plus votés).
          // L'abstention compte dans le seuil et le tri : une abstention de groupe EST une
          // position politique. L'exclure faisait disparaître du prompt les groupes qui
          // s'abstenaient en bloc, et le modèle leur inventait alors un vote.
          const votesArticlesRaw = await prisma.$queryRaw<ArticleRow[]>`
            SELECT s.id as scrutin_id, s.titre as article, s.sort,
              gp.nom, gp.nom_complet, gp.slug, gp.position as orientation,
              SUM(CASE WHEN v.position = 'pour' THEN 1 ELSE 0 END)::bigint AS pour,
              SUM(CASE WHEN v.position = 'contre' THEN 1 ELSE 0 END)::bigint AS contre,
              SUM(CASE WHEN v.position = 'abstention' THEN 1 ELSE 0 END)::bigint AS abstention
            FROM votes v
            JOIN scrutins s ON s.id = v.scrutin_id
            ${GROUPE_DU_VOTE}
            WHERE s.dossier_id = ${dossier.id}
              AND s.titre ILIKE '%article%'
              -- « l'article 49 » d'une motion de censure n'en fait pas un vote d'article
              AND s.titre !~* 'motion de censure'
              AND s.titre NOT ILIKE '%amendement%'
              AND s.titre NOT ILIKE '%ensemble%'
              AND v.position != 'absent'
            GROUP BY s.id, s.titre, s.sort, gp.nom, gp.nom_complet, gp.slug, gp.position
            HAVING SUM(CASE WHEN v.position = 'pour' THEN 1 ELSE 0 END) +
                   SUM(CASE WHEN v.position = 'contre' THEN 1 ELSE 0 END) +
                   SUM(CASE WHEN v.position = 'abstention' THEN 1 ELSE 0 END) > 1
            -- gp.nom departage : ces lignes alimentent le hash dans leur ordre de
            -- retour, deux groupes ex aequo qui permutent suffiraient a faire
            -- croire a un changement de contenu.
            ORDER BY s.id, (SUM(CASE WHEN v.position = 'pour' THEN 1 ELSE 0 END) +
                            SUM(CASE WHEN v.position = 'contre' THEN 1 ELSE 0 END) +
                            SUM(CASE WHEN v.position = 'abstention' THEN 1 ELSE 0 END)) DESC,
                           gp.nom ASC, gp.nom_complet ASC, gp.slug ASC, gp.position ASC
          `;

          // Regrouper par scrutin pour les articles
          const articlesMap = new Map<string, { article: string; sort: string; groupes: GroupeRow[] }>();
          for (const row of votesArticlesRaw) {
            if (!articlesMap.has(row.scrutin_id)) {
              articlesMap.set(row.scrutin_id, { article: row.article, sort: row.sort, groupes: [] });
            }
            articlesMap.get(row.scrutin_id)!.groupes.push(row);
          }
          // Prendre les articles les plus clivants
          const votesArticles = [...articlesMap.values()]
            .sort((a, b) => scoreClivage(b.groupes) - scoreClivage(a.groupes) || a.article.localeCompare(b.article))
            .slice(0, MAX_ARTICLES_PROMPT);

          // Motions de censure : seules les voix POUR existent (cf. porteeMotionDeCensure).
          type MotionRow = { id: string; date: Date; titre: string; sort: string; nom: string; pour: bigint };
          const motionsRaw = await prisma.$queryRaw<MotionRow[]>`
            SELECT s.id, s.date, s.titre, s.sort, gp.nom, COUNT(*)::bigint AS pour
            FROM votes v
            JOIN scrutins s ON s.id = v.scrutin_id
            ${GROUPE_DU_VOTE}
            WHERE s.dossier_id = ${dossier.id}
              AND s.titre ~* 'motion de censure'
              AND v.position = 'pour'
            GROUP BY s.id, s.date, s.titre, s.sort, gp.nom
            ORDER BY s.date, s.id, COUNT(*) DESC, gp.nom
          `;
          const motionsCensure: { date: Date; titre: string; sort: string; pourParGroupe: { nom: string; pour: number }[] }[] = [];
          for (const row of motionsRaw) {
            let m = motionsCensure.find((x) => x.titre === row.titre && x.date.getTime() === row.date.getTime());
            if (!m) {
              m = { date: row.date, titre: row.titre, sort: row.sort, pourParGroupe: [] };
              motionsCensure.push(m);
            }
            m.pourParGroupe.push({ nom: row.nom, pour: Number(row.pour) });
          }

          // Amendements clés : adoptés en priorité, puis rejetés, avec exposé sommaire
          const amendementsClefs = await prisma.amendement.findMany({
            where: { dossierId: dossier.id, exposeSommaire: { not: null } },
            select: { numero: true, exposeSommaire: true, auteurLibelle: true, sort: true },
            orderBy: [{ sort: 'asc' }, { dateDepot: 'desc' }, { id: 'asc' }],
            take: 8,
          });

          // Articles de la Constitution cités par les titres des votes du
          // prompt (votes clés et motions de censure), expliqués au modèle.
          const titresDuPrompt = await prisma.scrutin.findMany({
            where: { id: { in: [...new Set([...scrutinsClefs.map((s) => s.id), ...motionsRaw.map((m) => m.id)])] } },
            select: { titre: true, renvoisLegi: { select: { renvois: true, empreinteTitre: true } } },
          });
          const articlesConstitution = articlesConstitutionCites(titresDuPrompt);

          const ensembleForHash = positionsEnsemble.map(g => `ens:${g.slug}:${g.pour}:${g.contre}:${g.abstention}`).join('|');
          const articlesForHash = votesArticles
            .map(a => `art:${a.article.slice(0, 30)}:${a.groupes.map(g => `${g.slug}:${g.pour}/${g.contre}/${g.abstention}`).join(',')}`)
            .join('|');
          // Tout ce qui entre dans le prompt doit entrer dans le hash, sinon un
          // changement de contenu source ne déclenche aucune régénération.
          const amendementsForHash = amendementsClefs
            .map(a => `amd:${a.numero}:${a.sort ?? ''}`)
            .join('|');
          // Navette datée : n'existe que pour les dossiers AN (le Sénat n'a pas de
          // données source en base). Elle entre dans le hash : un texte qui avance
          // d'une étape doit voir son résumé régénéré. Ajoutée seulement si elle
          // existe, pour ne pas invalider les dossiers qui n'en ont pas.
          const parcours = parcoursDossier(dossier.sourceData);
          const hashParts = [
            dossier.titre,
            dossier.titreCourt,
            dossier.procedureLibelle,
            dossier.etat,
            // Le HASH suit `iaContentHash` du scrutin, pas son texte : un résumé
            // LLM est non déterministe (température 0,3), donc le régénérer
            // suffirait à invalider tous les dossiers qui le citent, en cascade.
            // Le prompt, lui, reçoit bien le texte.
            scrutinsClefs.map(s => `${s.sort}:${s.iaContentHash ?? s.titre}`).join('|'),
            ensembleForHash,
            articlesForHash,
            amendementsForHash,
            ...(parcours.length > 0 ? [`parcours:${parcours.join('|')}`] : []),
            ...(motionsCensure.length > 0
              ? [`motions:${motionsCensure.map((m) => `${m.date.toISOString().slice(0, 10)}:${m.sort}:${m.pourParGroupe.map((g) => `${g.nom}=${g.pour}`).join(',')}`).join('|')}`]
              : []),
            ...hashConstitution(articlesConstitution),
          ];
          const contentHash = computeContentHash(...hashParts);

          if (!force && dossier.iaContentHash === contentHash) {
            result.skipped++;
            return;
          }

          // Rehash : on aligne le hash sur la nouvelle formule et on s'arrête
          // là. Ni LLM, ni réécriture du résumé, ni `iaGeneratedAt` touché —
          // la date doit continuer de dire quand le TEXTE a été produit.
          if (rehashOnly) {
            if (!dryRun) {
              await prisma.dossierLegislatif.update({
                where: { id: dossier.id },
                data: { iaContentHash: contentHash },
              });
            }
            result.enriched++;
            return;
          }

          // Quota atteint : ni régénéré, ni comptabilisé comme inchangé.
          if (budget <= 0) return;
          budget--;

          if (dryRun) {
            result.enriched++;
            return;
          }

          const toGroupeArray = (rows: GroupeRow[]) => rows.map(g => ({
            nom: g.nom, nomComplet: g.nom_complet, slug: g.slug,
            pour: Number(g.pour), contre: Number(g.contre), abstention: Number(g.abstention),
            orientation: g.orientation,
          }));

          const chambre = dossier.uid.startsWith('SENAT') ? 'senat' : 'assemblee';
          const userPrompt = buildDossierResumePrompt({
            titre: dossier.titre,
            titreCourt: dossier.titreCourt,
            chambre,
            procedureLibelle: dossier.procedureLibelle,
            etat: dossier.etat,
            parcours,
            motionsCensure,
            scrutinsResumes: scrutinsClefs.map(s => ({
              titre: s.titre, sort: s.sort, typeVote: s.typeVote, resumeIA: s.resumeIA,
              date: s.date, chambre: s.chambre,
            })),
            positionsEnsemble: toGroupeArray(positionsEnsemble),
            votesArticles: votesArticles.map(va => ({
              article: va.article,
              sort: va.sort,
              groupes: toGroupeArray(va.groupes),
            })),
            amendementsClefs: amendementsClefs.map(a => ({
              numero: a.numero, exposeSommaire: a.exposeSommaire,
              auteurLibelle: a.auteurLibelle, sort: a.sort,
            })),
            articlesConstitution,
          });

          const response = await mistral.complete(SYSTEM_PROMPT_DOSSIER, userPrompt, { maxTokens: 1024 });
          // Les voix sur une motion de censure sont écrites par le code, pas par le modèle.
          let reponse = response.replace(/\n*---POSITIONS---\n*/g, '\n\n');
          if (motionsCensure.length > 0) {
            const { resume, positions } = separerResumePositions(response);
            reponse = `${resume}\n\n${positionsAvecMotions(positions.replace(/^.*voir ci-dessous\.?\s*$/im, ''), motionsCensure)}`;
          }
          const resumeIA = cleanLLMOutput(reponse);

          if (preview) {
            console.log(`\n===== APERÇU dossier ${dossier.uid} =====\n${resumeIA}\n`);
            result.enriched++;
            return;
          }

          await prisma.dossierLegislatif.update({
            where: { id: dossier.id },
            data: { resumeIA, iaContentHash: contentHash, iaGeneratedAt: new Date() },
          });

          result.enriched++;
        } catch (error) {
          result.errors++;
          logger.warn({ dossierId: dossier.id, error: errorMessage(error) }, 'Failed to enrich dossier');
        }
      })
    );

    await Promise.all(tasks);
    offset += dossiers.length;

    logger.info({ processed: result.enriched + result.skipped + result.errors, offset, budget }, 'Dossiers batch processed');
    if (dossiers.length < BATCH_SIZE) break;
  }

  result.totalTokensIn = mistral.totalTokensIn;
  result.totalTokensOut = mistral.totalTokensOut;

  logger.info({
    enriched: result.enriched, skipped: result.skipped, errors: result.errors,
    tokensIn: result.totalTokensIn, tokensOut: result.totalTokensOut,
  }, 'Dossiers IA enrichment completed');

  return result;
}

// =============================================================================
// SUJETS PARLEMENTAIRES
// =============================================================================

export async function enrichSujetsIA(options: EnrichmentOptions = {}): Promise<EnrichmentResult> {
  const { limit, dryRun = false, concurrency = 2, force = false, only, rehashOnly = false, preview = false } = options;

  const result: EnrichmentResult = {
    enriched: 0, skipped: 0, errors: 0, totalTokensIn: 0, totalTokensOut: 0,
  };

  // Le rehash ne parle pas au LLM : la clé n'est pas requise.
  if (!rehashOnly && !process.env.MISTRAL_API_KEY) {
    logger.warn('MISTRAL_API_KEY not set — skipping IA enrichment');
    return result;
  }

  const mistral = new CLAIRMistralClient();
  const limiter = pLimit(concurrency);

  logger.info({ dryRun, concurrency, limit, force }, 'Starting sujets IA enrichment...');

  // Voir enrichScrutinsIA : balayage complet, le hash arbitre.
  // `only` cible des slugs de sujet.
  const where: Prisma.SujetWhereInput = {
    dossiers: { some: {} },
    ...(only && only.length > 0 ? { slug: { in: only } } : {}),
  };

  // `limit` borne le nombre de fiches RÉGÉNÉRÉES, pas le nombre examinées : les
  // fiches inchangées ne doivent pas le consommer. Le budget est décrémenté au
  // plus près de l'appel LLM (pas de `await` entre le test et la décrémentation,
  // donc pas de dépassement malgré la parallélisation).
  let budget = limit ?? Infinity;
  let offset = 0;

  while (budget > 0) {
    const sujets = await prisma.sujet.findMany({
      where,
      select: {
        id: true,
        label: true,
        description: true,
        category: true,
        status: true,
        iaContentHash: true,
      },
      orderBy: [{ scrutinCount: 'desc' }, { id: 'asc' }],
      skip: offset,
      take: BATCH_SIZE,
    });

    if (sujets.length === 0) break;

    const tasks = sujets.map(sujet =>
      limiter(async () => {
        try {
          const dossiers = await prisma.dossierLegislatif.findMany({
            where: { sujetId: sujet.id },
            select: { id: true, uid: true, titre: true, etat: true, resumeIA: true, iaContentHash: true },
            // Ordre imposé : ces lignes alimentent le hash, un ordre non
            // déterministe le ferait varier à contenu identique.
            orderBy: { uid: 'asc' },
          });

          const dossierIds = dossiers.map(d => d.id);

          type SujetGroupeRow = { nom: string; nom_complet: string | null; slug: string; chambre: 'assemblee' | 'senat'; pour: bigint; contre: bigint; abstention: bigint; orientation: string | null };
          type SujetArticleRow = { scrutin_id: string; article: string; sort: string; chambre: 'assemblee' | 'senat'; nom: string; nom_complet: string | null; slug: string; pour: bigint; contre: bigint; abstention: bigint; orientation: string | null };

          // Votes sur l'ensemble du texte (solennel OU ordinaire avec "ensemble" dans le titre)
          const positionsEnsemble = dossierIds.length > 0
            ? await prisma.$queryRaw<SujetGroupeRow[]>`
                SELECT gp.nom, gp.nom_complet, gp.slug, s.chambre, gp.position as orientation,
                  SUM(CASE WHEN v.position = 'pour' THEN 1 ELSE 0 END)::bigint AS pour,
                  SUM(CASE WHEN v.position = 'contre' THEN 1 ELSE 0 END)::bigint AS contre,
                  SUM(CASE WHEN v.position = 'abstention' THEN 1 ELSE 0 END)::bigint AS abstention
                FROM votes v
                JOIN scrutins s ON s.id = v.scrutin_id
                ${GROUPE_DU_VOTE}
                WHERE s.dossier_id = ANY(${dossierIds})
                  AND ${voteSurLEnsemble('s')}
                  AND v.position != 'absent'
                GROUP BY gp.nom, gp.nom_complet, gp.slug, s.chambre, gp.position
                ORDER BY (SUM(CASE WHEN v.position = 'pour' THEN 1 ELSE 0 END) +
                          SUM(CASE WHEN v.position = 'contre' THEN 1 ELSE 0 END) +
                          SUM(CASE WHEN v.position = 'abstention' THEN 1 ELSE 0 END)) DESC,
                         gp.nom ASC, gp.nom_complet ASC, gp.slug ASC, gp.position ASC
              `
            : [];

          // Chambres où des voix ont réellement été comptées. Un sujet peut
          // porter un dossier d'une chambre sans en avoir le moindre scrutin :
          // le prompt doit le savoir, sinon le modèle invente la moitié
          // manquante (cf. SujetPromptData.chambresAvecVotes).
          const chambresAvecVotes = dossierIds.length > 0
            ? (await prisma.$queryRaw<{ chambre: string }[]>`
                SELECT DISTINCT s.chambre
                FROM scrutins s
                JOIN votes v ON v.scrutin_id = s.id
                WHERE s.dossier_id = ANY(${dossierIds}) AND v.position != 'absent'
                ORDER BY s.chambre
              `).map(r => r.chambre as 'assemblee' | 'senat')
            : [];

          // Votes sur les articles clés, les plus clivants d'abord.
          // L'abstention compte dans le seuil et le tri (cf. scoreClivage) : sans ça,
          // un groupe qui s'abstient en bloc disparaît du prompt et le modèle lui
          // invente une position.
          const votesArticlesRaw = dossierIds.length > 0
            ? await prisma.$queryRaw<SujetArticleRow[]>`
                SELECT s.id as scrutin_id, s.titre as article, s.sort, s.chambre,
                  gp.nom, gp.nom_complet, gp.slug, gp.position as orientation,
                  SUM(CASE WHEN v.position = 'pour' THEN 1 ELSE 0 END)::bigint AS pour,
                  SUM(CASE WHEN v.position = 'contre' THEN 1 ELSE 0 END)::bigint AS contre,
                  SUM(CASE WHEN v.position = 'abstention' THEN 1 ELSE 0 END)::bigint AS abstention
                FROM votes v
                JOIN scrutins s ON s.id = v.scrutin_id
                ${GROUPE_DU_VOTE}
                WHERE s.dossier_id = ANY(${dossierIds})
                  AND s.titre ILIKE '%article%'
              -- « l'article 49 » d'une motion de censure n'en fait pas un vote d'article
              AND s.titre !~* 'motion de censure'
                  AND s.titre NOT ILIKE '%amendement%'
                  AND s.titre NOT ILIKE '%ensemble%'
                  AND v.position != 'absent'
                GROUP BY s.id, s.titre, s.sort, s.chambre, gp.nom, gp.nom_complet, gp.slug, gp.position
                HAVING SUM(CASE WHEN v.position = 'pour' THEN 1 ELSE 0 END) +
                       SUM(CASE WHEN v.position = 'contre' THEN 1 ELSE 0 END) +
                       SUM(CASE WHEN v.position = 'abstention' THEN 1 ELSE 0 END) > 1
                -- gp.nom departage (cf. enrichDossiersIA).
                ORDER BY s.id, (SUM(CASE WHEN v.position = 'pour' THEN 1 ELSE 0 END) +
                                SUM(CASE WHEN v.position = 'contre' THEN 1 ELSE 0 END) +
                                SUM(CASE WHEN v.position = 'abstention' THEN 1 ELSE 0 END)) DESC,
                               gp.nom ASC, gp.nom_complet ASC, gp.slug ASC, gp.position ASC
              `
            : [];

          const articlesMap = new Map<string, { article: string; sort: string; chambre: 'assemblee' | 'senat'; groupes: SujetGroupeRow[] }>();
          for (const row of votesArticlesRaw) {
            if (!articlesMap.has(row.scrutin_id)) {
              articlesMap.set(row.scrutin_id, { article: row.article, sort: row.sort, chambre: row.chambre, groupes: [] });
            }
            articlesMap.get(row.scrutin_id)!.groupes.push(row);
          }
          const votesArticles = [...articlesMap.values()]
            .sort((a, b) => scoreClivage(b.groupes) - scoreClivage(a.groupes) || a.article.localeCompare(b.article))
            .slice(0, MAX_ARTICLES_PROMPT);

          // Des groupes des deux chambres dans le prompt : un même sigle (SOC)
          // y désigne alors deux groupes qui votent souvent différemment.
          const positionsDesDeuxChambres = new Set([
            ...positionsEnsemble.map(g => g.chambre),
            ...votesArticles.map(va => va.chambre),
          ]).size === 2;

          const ensembleForHash = positionsEnsemble.map(g => `ens:${g.slug}:${g.pour}:${g.contre}:${g.abstention}`).join('|');
          const articlesForHash = votesArticles
            .map(a => `art:${a.article.slice(0, 30)}:${a.groupes.map(g => `${g.slug}:${g.pour}/${g.contre}/${g.abstention}`).join(',')}`)
            .join('|');
          // `etat` et `chambre` sont injectés par dossier dans le prompt
          // (« Sénat [en_cours] : … ») : les omettre ici fige le résumé sur
          // l'état d'avancement du jour de sa génération. C'est ce qui laissait
          // des textes promulgués annoncer un examen « encore en cours ».
          const dossiersForHash = dossiers
            .map(d => {
              const chambre = d.uid.startsWith('SENAT') ? 'senat' : 'assemblee';
              return `${chambre}:${d.etat ?? ''}:${d.titre}:${d.iaContentHash ?? ''}`;
            })
            .join('|');
          // `sujet.label` est VOLONTAIREMENT absent : l'enrichissement le réécrit
          // lui-même avec le titre produit par le LLM. L'inclure rendait le hash
          // auto-invalidant — calculé sur l'ancien label, stocké, puis comparé au
          // passage suivant à un hash calculé sur le NOUVEAU label. 36 % des
          // sujets se régénéraient ainsi à chaque nuit sans qu'aucune source
          // n'ait bougé. Un hash de contenu ne contient que des sources.
          const hashParts = [
            sujet.status,
            sujet.description,
            sujet.category,
            dossiersForHash,
            ensembleForHash,
            articlesForHash,
            // Change la consigne envoyée au modèle, donc le résumé attendu.
            chambresAvecVotes.join(','),
            // Positions présentées chambre par chambre (cf. buildSujetResumePrompt).
            // Ajouté aux seuls sujets concernés, pour ne pas régénérer les autres.
            ...(positionsDesDeuxChambres ? ['positions-par-chambre'] : []),
          ];
          const contentHash = computeContentHash(...hashParts);

          if (!force && sujet.iaContentHash === contentHash) {
            result.skipped++;
            return;
          }

          // Rehash : voir enrichDossiersIA. `label` n'est pas retouché non plus.
          if (rehashOnly) {
            if (!dryRun) {
              await prisma.sujet.update({
                where: { id: sujet.id },
                data: { iaContentHash: contentHash },
              });
            }
            result.enriched++;
            return;
          }

          // Quota atteint : ni régénéré, ni comptabilisé comme inchangé.
          if (budget <= 0) return;
          budget--;

          if (dryRun) {
            result.enriched++;
            return;
          }

          const toGroupeArray = (rows: SujetGroupeRow[]) => rows.map(g => ({
            nom: g.nom, nomComplet: g.nom_complet, slug: g.slug, chambre: g.chambre,
            pour: Number(g.pour), contre: Number(g.contre), abstention: Number(g.abstention),
            orientation: g.orientation,
          }));

          const userPrompt = buildSujetResumePrompt({
            label: sujet.label,
            description: sujet.description,
            category: sujet.category,
            status: sujet.status,
            dossiersResumes: dossiers.map(d => ({
              titre: d.titre,
              chambre: d.uid.startsWith('SENAT') ? 'senat' : 'assemblee',
              etat: d.etat,
              resumeIA: d.resumeIA,
            })),
            positionsEnsemble: toGroupeArray(positionsEnsemble),
            votesArticles: votesArticles.map(va => ({
              article: va.article,
              sort: va.sort,
              chambre: va.chambre,
              groupes: toGroupeArray(va.groupes),
            })),
            chambresAvecVotes,
          });

          const response = await mistral.complete(SYSTEM_PROMPT_SUJET, userPrompt, { maxTokens: 1024 });

          const resumeSep = '---RESUME---';
          const enjeuxSep = '---ENJEUX---';
          const resumeSepIdx = response.indexOf(resumeSep);
          const enjeuxSepIdx = response.indexOf(enjeuxSep);

          let labelIA: string | null = null;
          let resume: string;
          let enjeux: string | null = null;

          if (resumeSepIdx !== -1 && enjeuxSepIdx !== -1) {
            labelIA = response.slice(0, resumeSepIdx).trim();
            resume = cleanLLMOutput(response.slice(resumeSepIdx + resumeSep.length, enjeuxSepIdx));
            enjeux = cleanLLMOutput(response.slice(enjeuxSepIdx + enjeuxSep.length));
          } else if (enjeuxSepIdx !== -1) {
            resume = cleanLLMOutput(response.slice(0, enjeuxSepIdx));
            enjeux = cleanLLMOutput(response.slice(enjeuxSepIdx + enjeuxSep.length));
          } else {
            resume = cleanLLMOutput(response);
            logger.warn({ sujetId: sujet.id }, 'Sujet response missing separators');
          }

          if (labelIA && labelIA.length > 2 && labelIA.length < 120 && !labelIA.startsWith('---')) {
            logger.debug({ sujetId: sujet.id, oldLabel: sujet.label, newLabel: labelIA }, 'Sujet label updated');
          } else {
            labelIA = null;
          }

          if (preview) {
            console.log(`\n===== APERÇU sujet ${sujet.id} (${sujet.label}) =====\n${resume}\n\n--- ENJEUX ---\n${enjeux ?? ''}\n`);
            result.enriched++;
            return;
          }

          await prisma.sujet.update({
            where: { id: sujet.id },
            data: {
              ...(labelIA ? { label: labelIA } : {}),
              resume,
              enjeux,
              iaContentHash: contentHash,
              iaGeneratedAt: new Date(),
            },
          });

          result.enriched++;
        } catch (error) {
          result.errors++;
          logger.warn({ sujetId: sujet.id, error: errorMessage(error) }, 'Failed to enrich sujet');
        }
      })
    );

    await Promise.all(tasks);
    offset += sujets.length;

    logger.info({ processed: result.enriched + result.skipped + result.errors, offset, budget }, 'Sujets batch processed');
    if (sujets.length < BATCH_SIZE) break;
  }

  result.totalTokensIn = mistral.totalTokensIn;
  result.totalTokensOut = mistral.totalTokensOut;

  logger.info({
    enriched: result.enriched, skipped: result.skipped, errors: result.errors,
    tokensIn: result.totalTokensIn, tokensOut: result.totalTokensOut,
  }, 'Sujets IA enrichment completed');

  return result;
}

// =============================================================================
// SUJETS — DESCRIPTIONS AMENDEMENTS PAR GROUPE
// =============================================================================

export async function enrichSujetGroupeAmendements(options: EnrichmentOptions = {}): Promise<EnrichmentResult> {
  const { limit, dryRun = false, concurrency = 2, force = false, only } = options;

  const result: EnrichmentResult = {
    enriched: 0, skipped: 0, errors: 0, totalTokensIn: 0, totalTokensOut: 0,
  };

  if (!process.env.MISTRAL_API_KEY) {
    logger.warn('MISTRAL_API_KEY not set — skipping groupe amendement enrichment');
    return result;
  }

  const mistral = new CLAIRMistralClient();
  const limiter = pLimit(concurrency);

  logger.info({ dryRun, concurrency, limit, force, only }, 'Starting groupe amendement descriptions enrichment...');

  // Voir enrichScrutinsIA : balayage complet, le hash arbitre. `only` cible des
  // slugs de sujet, comme pour enrichSujetsIA : sans lui, `--only <slug> --force`
  // régénérait les descriptions de TOUS les sujets.
  const where: Prisma.SujetWhereInput = {
    dossiers: { some: { amendements: { some: {} } } },
    ...(only && only.length > 0 ? { slug: { in: only } } : {}),
  };

  // `limit` borne le nombre de fiches RÉGÉNÉRÉES, pas le nombre examinées : les
  // fiches inchangées ne doivent pas le consommer. Le budget est décrémenté au
  // plus près de l'appel LLM (pas de `await` entre le test et la décrémentation,
  // donc pas de dépassement malgré la parallélisation).
  let budget = limit ?? Infinity;
  let offset = 0;

  while (budget > 0) {
    const sujets = await prisma.sujet.findMany({
      where,
      select: {
        id: true,
        label: true,
        iaGroupeAmendementHash: true,
      },
      orderBy: [{ scrutinCount: 'desc' }, { id: 'asc' }],
      skip: offset,
      take: BATCH_SIZE,
    });

    if (sujets.length === 0) break;

    const tasks = sujets.map(sujet =>
      limiter(async () => {
        try {
          const amendements = await prisma.$queryRaw<Array<{
            groupe_nom: string;
            groupe_slug: string;
            groupe_chambre: string;
            numero: string;
            expose_sommaire: string | null;
            sort: string | null;
          }>>`
            SELECT
              gp.nom as groupe_nom,
              gp.slug as groupe_slug,
              gp.chambre as groupe_chambre,
              a.numero,
              a.expose_sommaire,
              a.sort
            FROM amendements a
            JOIN dossiers_legislatifs dl ON a.dossier_id = dl.id
            ${GROUPE_DE_L_AMENDEMENT}
            WHERE dl.sujet_id = ${sujet.id}
              AND a.expose_sommaire IS NOT NULL
              AND a.expose_sommaire != ''
            -- a.id départage : les 8 premiers amendements de chaque groupe
            -- alimentent le prompt et le hash, deux dépôts du même jour qui
            -- permutent suffiraient à régénérer la description.
            ORDER BY gp.slug, gp.chambre, a.date_depot DESC NULLS LAST, a.id
          `;

          if (amendements.length === 0) {
            result.skipped++;
            return;
          }

          const groupeMap = new Map<string, {
            nom: string;
            slug: string;
            chambre: string;
            amendements: Array<{ numero: string; exposeSommaire: string; sort: string | null }>;
          }>();

          for (const a of amendements) {
            const key = `${a.groupe_slug}-${a.groupe_chambre}`;
            if (!groupeMap.has(key)) {
              groupeMap.set(key, {
                nom: a.groupe_nom,
                slug: a.groupe_slug,
                chambre: a.groupe_chambre,
                amendements: [],
              });
            }
            const group = groupeMap.get(key)!;
            if (group.amendements.length < 8) {
              group.amendements.push({
                numero: a.numero,
                exposeSommaire: a.expose_sommaire!,
                sort: a.sort,
              });
            }
          }

          const groupes = [...groupeMap.values()].filter(g => g.amendements.length > 0);
          if (groupes.length === 0) {
            result.skipped++;
            return;
          }

          const hashParts = groupes.map(g =>
            `${g.slug}-${g.chambre}:${g.amendements.map(a => a.numero).join(',')}`
          );
          const contentHash = computeContentHash(sujet.id, ...hashParts);

          if (!force && sujet.iaGroupeAmendementHash === contentHash) {
            result.skipped++;
            return;
          }

          // Quota atteint : ni régénéré, ni comptabilisé comme inchangé.
          if (budget <= 0) return;
          budget--;

          if (dryRun) {
            result.enriched++;
            return;
          }

          const userPrompt = buildGroupeAmendementPrompt({
            sujetLabel: sujet.label,
            groupes,
          });

          const response = await mistral.complete(SYSTEM_PROMPT_SUJET_GROUPES, userPrompt, { maxTokens: 1500 });

          const descriptions: Record<string, string> = {};
          const blocks = response.split('---').map(b => b.trim()).filter(Boolean);

          for (const block of blocks) {
            const lines = block.split('\n').map(l => l.trim()).filter((l): l is string => l.length > 0);
            if (lines.length < 2) continue;

            const firstLine = lines[0];
            const headerMatch = firstLine ? firstLine.match(/^GROUPE:\s*(.+)$/i) : null;
            if (headerMatch && headerMatch[1]) {
              const key = headerMatch[1].trim();
              const description = cleanLLMOutput(lines.slice(1).join(' '));
              if (description && description.length > 10) {
                descriptions[key] = description;
              }
            }
          }

          if (Object.keys(descriptions).length === 0 && blocks.length > 0) {
            const groupKeys = groupes.map(g => `${g.slug}-${g.chambre}`);
            let blockIdx = 0;
            for (const key of groupKeys) {
              const rawBlock = blocks[blockIdx];
              if (blockIdx < blocks.length && rawBlock !== undefined) {
                const desc = cleanLLMOutput(rawBlock);
                if (desc && desc.length > 10) {
                  descriptions[key] = desc;
                }
                blockIdx++;
              }
            }
          }

          if (Object.keys(descriptions).length > 0) {
            await prisma.sujet.update({
              where: { id: sujet.id },
              data: {
                groupeAmendementDescriptions: descriptions,
                iaGroupeAmendementHash: contentHash,
              },
            });
            result.enriched++;
          } else {
            logger.warn({ sujetId: sujet.id }, 'Failed to parse groupe amendement descriptions');
            result.errors++;
          }
        } catch (error) {
          result.errors++;
          logger.warn({ sujetId: sujet.id, error: errorMessage(error) }, 'Failed to enrich groupe amendement descriptions');
        }
      })
    );

    await Promise.all(tasks);
    offset += sujets.length;

    logger.info({ processed: result.enriched + result.skipped + result.errors, offset, budget }, 'Groupe amendement batch processed');
    if (sujets.length < BATCH_SIZE) break;
  }

  result.totalTokensIn = mistral.totalTokensIn;
  result.totalTokensOut = mistral.totalTokensOut;

  logger.info({
    enriched: result.enriched, skipped: result.skipped, errors: result.errors,
    tokensIn: result.totalTokensIn, tokensOut: result.totalTokensOut,
  }, 'Groupe amendement descriptions enrichment completed');

  return result;
}
