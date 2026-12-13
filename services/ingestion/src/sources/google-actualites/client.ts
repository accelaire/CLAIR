// =============================================================================
// Google Actualités : les articles de presse dont on parle (liens seuls)
// =============================================================================
//
// Pendant de `apps/api/src/utils/google-news.ts` (presse des pages sujet), pour
// l'ingestion : les deux espaces de travail ne partagent pas de code. Même
// règle : on ne garde que le titre, le média, la date et l'URL, ce qui respecte
// le droit voisin, et la sélection est présentée comme celle de Google
// Actualités. Le flux n'a pas de contrat : une réponse vide ou en erreur ne
// lève rien, l'appelant le note et continue sans presse.
// =============================================================================

export interface ArticlePresse {
  titre: string;
  media: string | null;
  /** Domaine du site du média (attribut `url` de `<source>`), sans `www.` */
  domaine: string | null;
  url: string;
  /** ISO 8601 ; null si le flux ne date pas l'article */
  date: string | null;
}

const ENTITES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
  '&nbsp;': ' ',
};

function decoderEntites(texte: string): string {
  return texte
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g, (m) => ENTITES[m] ?? m)
    .trim();
}

function sansBalises(texte: string): string {
  return texte
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function balise(bloc: string, nom: string): string | null {
  const m = bloc.match(new RegExp(`<${nom}\\b[^>]*>([\\s\\S]*?)</${nom}>`, 'i'));
  return m?.[1] ?? null;
}

/** Domaine d'une URL, en minuscules et sans `www.` ; null si elle est illisible. */
export function domaineDe(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(decoderEntites(url)).hostname.toLowerCase().replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

/** URL du flux RSS de Google Actualités (France, en français) pour une requête. */
export function urlRecherche(requete: string): string {
  return `https://news.google.com/rss/search?q=${encodeURIComponent(requete)}&hl=fr&gl=FR&ceid=FR:fr`;
}

/** Les articles d'un flux RSS de Google Actualités. */
export function lireFluxRss(xml: string): ArticlePresse[] {
  const articles: ArticlePresse[] = [];
  const motif = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = motif.exec(xml)) !== null) {
    const bloc = m[1] ?? '';
    const titreBrut = balise(bloc, 'title');
    const lienBrut = balise(bloc, 'link');
    if (!titreBrut || !lienBrut) continue;

    const url = decoderEntites(sansBalises(lienBrut));
    if (!url.startsWith('http')) continue;

    const source = balise(bloc, 'source');
    const media = source ? decoderEntites(sansBalises(source)) || null : null;
    const domaine = domaineDe(bloc.match(/<source\b[^>]*\burl="([^"]*)"/i)?.[1]);

    let titre = decoderEntites(sansBalises(titreBrut));
    // Google suffixe le titre par « - <Média> » : on l'enlève.
    if (media && titre.endsWith(` - ${media}`)) titre = titre.slice(0, -(media.length + 3)).trim();
    if (!titre) continue;

    const dateBrute = balise(bloc, 'pubDate');
    const d = dateBrute ? new Date(decoderEntites(sansBalises(dateBrute))) : null;
    articles.push({ titre, media, domaine, url, date: d && !Number.isNaN(d.getTime()) ? d.toISOString() : null });
  }
  return articles;
}

/**
 * Les articles d'une requête. `null` si le flux n'a pas répondu (réseau,
 * statut HTTP), pour distinguer une panne d'une requête sans résultat.
 */
export async function chercherArticles(requete: string, delaiMs = 10_000): Promise<ArticlePresse[] | null> {
  try {
    const res = await fetch(urlRecherche(requete), {
      signal: AbortSignal.timeout(delaiMs),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CLAIR/1.0; +https://clair.vote)',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
    });
    if (!res.ok) return null;
    return lireFluxRss(await res.text());
  } catch {
    return null;
  }
}
