// =============================================================================
// Client Wikipedia FR — Récupère les bios des parlementaires via l'API publique
// Aucune clé API requise. Rate-limit friendly (1 req/parlementaire).
// =============================================================================

import { logger } from '../../utils/logger.js';
import { anneeDeNaissance, extraitUtile, introduction } from './extrait.js';
import { getWikimedia, WikimediaIndisponible } from '../wikimedia-http.js';

const WIKIPEDIA_API_URL = 'https://fr.wikipedia.org/w/api.php';
/** Taille de l'extrait transmis au modèle, environ 1 700 jetons. */
export const MAX_EXTRACT_CHARS = 6000;
/** Articles lus au plus par recherche avant d'abandonner (homonymes écartés). */
const CANDIDATS_MAX = 4;
/** Nouvelles tentatives après un 429, un 5xx ou une coupure réseau */
const REPRISES = 3;

/** Lecture de l'API ; lève `WikimediaIndisponible` si Wikipédia ne répond pas. */
async function lireWikipedia<T>(params: Record<string, string>): Promise<T> {
  const r = await getWikimedia<T>(WIKIPEDIA_API_URL, params, { reprises: REPRISES });
  if (!r.ok) throw new WikimediaIndisponible(`Wikipédia indisponible (${params.action}, ${r.raison})`);
  // Une erreur de l'API arrive en HTTP 200, dans un objet `error`.
  const erreur = (r.json as { error?: { code?: string } } | null)?.error;
  if (erreur) throw new WikimediaIndisponible(`Wikipédia : erreur ${erreur.code ?? 'inconnue'} (${params.action})`);
  return r.json;
}

export interface WikipediaResult {
  title: string;
  extract: string;
  pageUrl: string;
  found: boolean;
}

/**
 * Article Wikipédia FR d'un parlementaire, réduit à ce qui sert à sa fiche.
 * Une page d'homonymie est écartée, comme l'article de quelqu'un né une autre
 * année : le 2026-12-24, 23 fiches au moins lisaient une page d'homonymie, et
 * celle de Sébastien Humbert, né en 1990, l'article d'un homonyme né en 1750.
 *
 * Lève `WikimediaIndisponible` si Wikipédia ne répond pas : une panne n'est
 * pas une absence d'article.
 */
export async function fetchWikipediaBio(
  prenom: string,
  nom: string,
  options?: { role?: string; dateNaissance?: Date | null },
): Promise<WikipediaResult | null> {
  const lus = new Set<string>();
  const recherches = [
    () => titresParPrefixe(`${prenom} ${nom}`),
    // Un article titré autrement (« X (homme politique) » hors des premiers résultats).
    () => titresParContenu(`"${prenom} ${nom}" ${options?.role ?? 'homme politique'}`),
  ];

  for (const chercher of recherches) {
    const titres = (await chercher())
      .filter(t => sansAccents(t).includes(sansAccents(nom)) && !lus.has(t))
      .sort((a, b) => rangDuTitre(a, prenom, nom) - rangDuTitre(b, prenom, nom))
      .slice(0, CANDIDATS_MAX);
    for (const titre of titres) {
      lus.add(titre);
      const article = await lireArticle(titre, options?.dateNaissance ?? null);
      if (article) return article;
    }
  }
  return null;
}

const sansAccents = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * « X (homme politique) » d'abord, puis « X », « X (autre) », et les noms qui ne
 * font que commencer pareil : pour Patrice Martin, le sportif, Martinez et
 * Martinet épuisaient les lectures permises avant l'article du député.
 */
function rangDuTitre(titre: string, prenom: string, nom: string): number {
  const [, base, precision] = /^(.*?)(?:\s+\((.*)\))?$/.exec(titre)!;
  if (sansAccents(base!) !== sansAccents(`${prenom} ${nom}`)) return 3;
  if (precision === undefined) return 1;
  return /politique|déput|sénat/i.test(precision) ? 0 : 2;
}

async function titresParPrefixe(recherche: string): Promise<string[]> {
  const [, titres] = await lireWikipedia<[string, string[]]>({
    action: 'opensearch',
    search: recherche,
    limit: '10',
    namespace: '0',
  });
  return titres ?? [];
}

async function titresParContenu(recherche: string): Promise<string[]> {
  const data = await lireWikipedia<{ query?: { search?: { title: string }[] } }>({
    action: 'query',
    list: 'search',
    srsearch: recherche,
    srlimit: '5',
  });
  return (data.query?.search ?? []).map(r => r.title);
}

async function lireArticle(titre: string, dateNaissance: Date | null): Promise<WikipediaResult | null> {
  const data = await lireWikipedia<{
    query?: {
      pages?: Record<string, {
        title: string;
        extract?: string;
        missing?: boolean;
        pageprops?: { disambiguation?: string };
      }>;
    };
  }>({
    action: 'query',
    titles: titre,
    redirects: '1',
    prop: 'extracts|pageprops',
    ppprop: 'disambiguation',
    // Article complet : ni `exintro`, que MediaWiki lit comme vrai dès qu'il est
    // présent, même à « 0 », ni `exchars`, qu'il plafonne à 1 200 caractères.
    explaintext: '1',
  });

  const page = Object.values(data.query?.pages ?? {})[0];
  if (!page || page.missing !== undefined || !page.extract) return null;
  if (page.pageprops?.disambiguation !== undefined) return null;

  // Vérifier que l'article parle bien d'un politique (heuristique simple), sur
  // la seule introduction : un article long contient toujours l'un de ces mots.
  const intro = introduction(page.extract).toLowerCase();
  const politicalTerms = [
    'député', 'sénateur', 'sénatrice', 'politique', 'parlementaire',
    'assemblée nationale', 'sénat', 'ministre', 'élu', 'élue',
    'législature', 'parti', 'groupe politique', 'mandat',
  ];
  if (!politicalTerms.some(term => intro.includes(term))) {
    logger.debug({ title: page.title }, 'Wikipedia article found but not political, skipping');
    return null;
  }

  const naissance = anneeDeNaissance(page.extract);
  if (naissance && dateNaissance && naissance !== dateNaissance.getUTCFullYear()) {
    logger.info(
      { title: page.title, naissance, attendue: dateNaissance.getUTCFullYear() },
      "Article Wikipédia d'un homonyme écarté",
    );
    return null;
  }

  return {
    title: page.title,
    extract: extraitUtile(page.extract, MAX_EXTRACT_CHARS),
    pageUrl: `https://fr.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
    found: true,
  };
}
