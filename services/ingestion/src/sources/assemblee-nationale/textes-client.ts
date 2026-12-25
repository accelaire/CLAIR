// =============================================================================
// Client AN — Texte des articles d'un texte législatif
// Source: https://www.assemblee-nationale.fr/dyn/opendata/{texteRef}.html
// =============================================================================
//
// POURQUOI CETTE SOURCE
//
// Jusqu'ici le contenu des articles n'était nulle part : on stockait les
// amendements (dispositif + exposé sommaire) mais jamais le texte qu'ils
// modifient. Conséquence, un scrutin « l'article 15 de la PPL … » n'avait pour
// toute matière que son propre titre — d'où des résumés IA inventés de bout en
// bout (retour utilisateur sur le scrutin 2076 : le résumé décrivait les
// critères d'accès à l'aide à mourir alors que l'article 15 crée la commission
// de contrôle et d'évaluation).
//
// L'AN expose chaque texte en HTML sous une URL indexée par le `texteRef` que
// l'on stocke DÉJÀ sur les amendements (`amendements.texte_ref`), sans aucune
// transformation à faire : PIONANR5L17BTC1364 → /dyn/opendata/PIONANR5L17BTC1364.html
// Vérifié sur les trois familles de textes AN : proposition de loi (PION…),
// projet de loi (PRJL…) et proposition de résolution européenne (PNRE…).
//
// Le Sénat n'est PAS couvert : ses `texteRef` suivent un autre schéma
// (`SENAT-TXT-105426`) et cette URL répond 500. Source dédiée à prévoir.
//
// STRUCTURE DU HTML
//
// Chaque article est introduit par `<p class="assnat9ArticleNum">Article 15</p>`
// suivi des paragraphes `<p class="assnatLoiTexte">`. Trois pièges :
//   - la feuille de style en tête déclare `.assnat9ArticleNum0 { … }` : il faut
//     ignorer le `<style>` sinon on compte des articles fantômes ;
//   - le libellé est sur plusieurs lignes (`>\n\t\tArticle 15\n\t</p>`), donc
//     tout parsing ligne à ligne le rate ;
//   - le corps embarque des images base64 (`<img src="data:image/png;…">`) de
//     plusieurs Ko qu'il faut retirer avant de stocker quoi que ce soit.
//
// Le texte est extrait paragraphe par paragraphe : concaténer le contenu d'un
// bloc d'un seul tenant coupe les mots, les références légales étant enrobées
// de `<span>` (« L. 1111‑12‑13 » ressort « L. 1111 ‑ 12 ‑ 13 »).
// =============================================================================

import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import * as https from 'https';
// `cheerio/slim` et non `cheerio` : l'entrée par défaut tire `undici` pour son
// helper `fromURL`, qui exige Node >= 20 et casse les tests en Node 18. On ne
// parse que des chaînes, ce helper ne sert à rien ici.
import * as cheerio from 'cheerio/slim';
import { logger } from '../../utils/logger';

export const BASE_URL = 'https://www.assemblee-nationale.fr/dyn/opendata';

export interface TexteArticle {
  /** Clé normalisée, alignée sur `amendements.article_vise` : "PREMIER", "15", "UNIQUE", "4 BIS". */
  numero: string;
  /** Libellé tel qu'il apparaît dans le texte : "Article 1er", "Article 1er A (nouveau)". */
  libelle: string;
  /** Rang dans le texte, à partir de 1. */
  ordre: number;
  contenu: string;
}

function httpsGet(
  url: string,
  siModifieDepuis?: string,
): Promise<{ status: number; body: string; modifieLe: string | null }> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        timeout: 30_000,
        headers: {
          'User-Agent': 'CLAIR-bot (transparence-politique, contact@clair.vote)',
          Accept: 'text/html',
          ...(siModifieDepuis ? { 'If-Modified-Since': siModifieDepuis } : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf-8'),
            modifieLe: res.headers['last-modified'] ?? null,
          })
        );
        res.on('error', reject);
      }
    );
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
    req.on('error', reject);
  });
}

/** Normalise un fragment de texte : espaces compactés, lignes vides supprimées. */
function normalizeLine(text: string): string {
  return text.split(/\s+/).filter(Boolean).join(' ');
}

/**
 * Clé de rapprochement entre un libellé d'article et `amendements.article_vise`.
 *
 * L'AN écrit « Article 1er » dans le texte mais « ART. PREMIER » sur les
 * amendements : sans cette normalisation, l'article le plus amendé de chaque
 * texte ne se rattacherait à rien.
 */
export function articleKeyFromLibelle(libelle: string): string | null {
  const withoutPrefix = libelle.replace(/^\s*article\s+/i, '').trim();
  if (!withoutPrefix) return null;
  const withoutParenthetical = withoutPrefix.replace(/\s*\([^)]*\)\s*$/, '').trim();
  const upper = withoutParenthetical.toUpperCase();
  return upper.replace(/^1ER\b/, 'PREMIER').replace(/\s+/g, ' ') || null;
}

/** Même clé, depuis un `article_vise` d'amendement ("ART. 15", "APRÈS ART. 15"). */
export function articleKeyFromArticleVise(articleVise: string): { key: string; apres: boolean } | null {
  const trimmed = articleVise.trim().toUpperCase();
  const apres = /^APR[ÈE]S\s+/.test(trimmed);
  const withoutApres = trimmed.replace(/^APR[ÈE]S\s+/, '');
  const match = withoutApres.match(/^ART\.?\s+(.+)$/);
  if (!match) return null;
  const key = match[1]!.replace(/\s+/g, ' ').trim();
  return key ? { key, apres } : null;
}

/**
 * Marqueur de début d'article. Le suffixe est libre (`assnat9ArticleNum0`) et
 * d'autres attributs peuvent suivre la classe, d'où le préfixe plutôt qu'une
 * égalité stricte.
 */
const MARKER_SELECTOR = 'p[class^="assnat9ArticleNum"]';

/** Sections du document : couverture, exposé des motifs, dispositif, annexes. */
const SECTION_SELECTOR = 'div[class^="assnatSection"]';

/**
 * Extrait les articles d'une page texte de l'AN.
 *
 * Un article court du marqueur `p.assnat9ArticleNum` jusqu'au marqueur suivant,
 * dans l'ordre du document. Le plus souvent les paragraphes sont frères, mais
 * certains textes déposés enrobent marqueurs et paragraphes dans des `<div>`
 * (PIONANR5L16B0647) : on descend donc dans les blocs qui contiennent un
 * marqueur, et chacun des autres blocs donne une ligne.
 */
export function parseArticles(html: string): TexteArticle[] {
  const $ = cheerio.load(html);
  // La feuille de style déclare `.assnat9ArticleNum` : si on la laissait, son
  // texte serait lu comme un libellé d'article.
  $('style, script, img').remove();

  const marqueurs = $(MARKER_SELECTOR).toArray();
  const estMarqueur = new Set<unknown>(marqueurs);
  const contientMarqueur = new Set<unknown>(marqueurs.flatMap((m) => $(m).parents().toArray()));

  const articles: TexteArticle[] = [];
  const seen = new Set<string>();
  let courant: { numero: string; libelle: string; lines: string[] } | null = null;

  const clore = () => {
    const contenu = courant?.lines.join('\n');
    if (courant && contenu) {
      articles.push({ numero: courant.numero, libelle: courant.libelle, ordre: articles.length + 1, contenu });
    }
    courant = null;
  };

  const visiter = (node: Parameters<typeof $>[0]) => {
    if (estMarqueur.has(node)) {
      clore();
      const libelle = normalizeLine($(node).text());
      const numero = articleKeyFromLibelle(libelle);
      // Un même numéro peut réapparaître (texte annexé, tableau comparatif) : on
      // garde la première occurrence, celle du dispositif.
      if (numero && !seen.has(numero)) {
        seen.add(numero);
        courant = { numero, libelle, lines: [] };
      }
      return;
    }
    if (contientMarqueur.has(node)) {
      // Un article ne franchit pas une frontière de section (première et
      // seconde parties d'une loi de finances).
      if ($(node).is(SECTION_SELECTOR)) clore();
      for (const enfant of $(node).contents().toArray()) visiter(enfant);
      return;
    }
    // Une section sans article (états annexés d'une loi de finances, notes)
    // n'appartient pas à l'article qui la précède.
    if (!courant || $(node).is(SECTION_SELECTOR)) return;
    const line = normalizeLine($(node).text());
    if (line) courant.lines.push(line);
  };

  // Le dispositif tient dans le plus petit bloc qui contient tous les marqueurs
  // et autre chose qu'eux (leur parent commun quand ils sont frères) : ce qui le
  // suit, notes de bas de page ou liste des cosignataires, n'appartient à aucun
  // article.
  const signes = (texte: string) => texte.replace(/\s+/g, '').length;
  const dispositifIncomplet = (bloc: NonNullable<(typeof marqueurs)[number]['parent']>) => {
    const dedans = $(bloc).find(MARKER_SELECTOR);
    return dedans.length < marqueurs.length || signes($(bloc).text()) <= signes(dedans.text());
  };
  let conteneur = marqueurs[0]?.parent ?? null;
  while (conteneur && dispositifIncomplet(conteneur)) conteneur = conteneur.parent;
  if (!conteneur) return [];
  for (const enfant of $(conteneur).contents().toArray()) visiter(enfant);
  clore();
  return articles;
}

export function texteUrl(texteRef: string): string {
  return `${BASE_URL}/${texteRef}.html`;
}

/**
 * Vrai si la page servie est celle d'un autre texte : une référence de
 * proposition (`PION`, `PNRE`) dont la couverture annonce un projet de loi, ou
 * l'inverse. L'AN sert ainsi, sous PIONANR5L17B3430 (désordres fonciers
 * outre-mer), le projet de loi relatif à la protection des enfants. La nature se
 * lit avant le premier article, sans les espaces : certaines couvertures
 * écrivent « pro POSITION DE LOI ».
 */
export function pageDUnAutreTexte(texteRef: string, html: string): boolean {
  const $ = cheerio.load(html);
  $('style, script, img').remove();
  const texte = $.root().text();
  const premierArticle = $(MARKER_SELECTOR).first().text();
  const fin = premierArticle ? texte.indexOf(premierArticle) : -1;
  const couverture = (fin >= 0 ? texte.slice(0, fin) : texte).replace(/\s+/g, '').toUpperCase();
  const nature = couverture.match(/PROJETDELOI|PROPOSITIONDE(?:LOI|RÉSOLUTION)/)?.[0];
  if (!nature) return false;
  return texteRef.startsWith('PRJL') !== nature.startsWith('PROJET');
}

/**
 * Empreinte de ce fichier, donc de la façon de lire une page. Une page notée
 * sans article ne l'est que pour le lecteur qui l'a lue : dès qu'il change,
 * toutes sont relues en entier.
 */
export const EMPREINTE_LECTEUR = createHash('sha256').update(readFileSync(__filename)).digest('hex').slice(0, 16);

/** Page servie par l'AN dont on ne tire aucun article, telle qu'elle a été lue. */
export interface PageSansArticle {
  /** En-tête `Last-Modified` de la page lue, renvoyé tel quel à l'AN. */
  modifieLe: string;
  /** Gabarit non couvert, ou page d'un autre texte (voir `pageDUnAutreTexte`). */
  raison: 'gabarit' | 'autre_texte';
}

/**
 * Issue d'une récupération de texte.
 *
 * `unparsed` est distingué de `unavailable` à dessein : une page servie en 200
 * dont on n'extrait rien signale un gabarit non couvert, pas une absence. C'est
 * le cas des textes budgétaires (PLF/PLFSS), bâtis sur un gabarit `assnatFPF*`
 * où les articles sont majoritairement des tableaux de crédits (états A, B, C).
 * Les confondre masquerait le trou de couverture.
 *
 * `page` est à redonner à la lecture suivante ; `inchangee` signale que l'AN a
 * répondu 304 et que rien n'a été téléchargé.
 */
export type FetchTexteResult =
  | { status: 'ok'; articles: TexteArticle[]; sourceUrl: string }
  | { status: 'unavailable'; httpStatus: number | null; page?: PageSansArticle; inchangee?: boolean }
  | { status: 'unparsed'; page?: PageSansArticle; inchangee?: boolean };

/** L'issue d'une page sans article, lue à l'instant ou inchangée depuis. */
function issueSansArticle(
  raison: PageSansArticle['raison'],
  modifieLe: string | null,
  inchangee: boolean,
): FetchTexteResult {
  const page = modifieLe ? { modifieLe, raison } : undefined;
  return raison === 'gabarit'
    ? { status: 'unparsed', page, inchangee }
    : { status: 'unavailable', httpStatus: 200, page, inchangee };
}

/**
 * Récupère les articles d'un texte AN. Avec `dejaLue`, la page n'est
 * téléchargée que si l'AN en sert une autre version (`If-Modified-Since`).
 */
export async function fetchTexteArticles(texteRef: string, dejaLue?: PageSansArticle): Promise<FetchTexteResult> {
  const url = texteUrl(texteRef);
  try {
    let reponse = await httpsGet(url, dejaLue?.modifieLe);
    if (dejaLue && reponse.status === 304) {
      if (reponse.modifieLe === dejaLue.modifieLe) {
        return issueSansArticle(dejaLue.raison, dejaLue.modifieLe, true);
      }
      // L'AN répond aussi 304 pour une version plus ancienne que la nôtre : ce
      // n'est pas la page lue, on la télécharge.
      reponse = await httpsGet(url);
    }
    const { status, body, modifieLe } = reponse;
    if (status !== 200) {
      logger.debug({ texteRef, status }, 'Texte AN indisponible');
      return { status: 'unavailable', httpStatus: status };
    }
    if (pageDUnAutreTexte(texteRef, body)) {
      logger.warn({ texteRef, url }, "Texte AN écarté : la page servie est celle d'un autre texte");
      return issueSansArticle('autre_texte', modifieLe, false);
    }
    const articles = parseArticles(body);
    if (articles.length === 0) {
      logger.warn(
        { texteRef, url, bytes: body.length },
        'Texte AN servi mais aucun article extrait : gabarit non couvert'
      );
      return issueSansArticle('gabarit', modifieLe, false);
    }
    return { status: 'ok', articles, sourceUrl: url };
  } catch (error) {
    logger.warn({ texteRef, error: (error as Error).message }, 'Échec de récupération du texte AN');
    return { status: 'unavailable', httpStatus: null };
  }
}
