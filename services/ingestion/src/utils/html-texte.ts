// =============================================================================
// Texte publié en HTML → texte brut
// =============================================================================
//
// Les questions et réponses arrivent tantôt en texte, tantôt en HTML (AN :
// `<p>`, `<br>`, tableaux ; Sénat : `<p>`, `<div>`, entités numériques). En
// base, on garde du texte, rendu tel quel par le site (jamais en HTML, comme
// les amendements) : les paragraphes deviennent des lignes vides, les cellules
// d'un tableau sont séparées par « | ».
//
// Deux pièges que ce module évite :
// - décoder les entités en plusieurs passes (`&amp;lt;` deviendrait `<` au lieu
//   de `&lt;`) : ici, une seule passe ;
// - prendre un « < » du texte pour une balise : seules les balises de la forme
//   `<mot …>` ou `</mot>` sont retirées, et les entités sont décodées APRÈS.
// =============================================================================

const ENTITES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  laquo: '«', raquo: '»', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', sbquo: '‚', bdquo: '„',
  ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', deg: '°', euro: '€', percnt: '%',
  times: '×', divide: '÷', plusmn: '±', sect: '§', para: '¶', copy: '©', reg: '®', trade: '™',
  sup1: '¹', sup2: '²', sup3: '³', frac12: '½', frac14: '¼', frac34: '¾', ordm: 'º', ordf: 'ª',
  shy: '', thinsp: ' ', ensp: ' ', emsp: ' ',
  oelig: 'œ', OElig: 'Œ', aelig: 'æ', AElig: 'Æ', szlig: 'ß',
  agrave: 'à', aacute: 'á', acirc: 'â', atilde: 'ã', auml: 'ä', aring: 'å',
  Agrave: 'À', Aacute: 'Á', Acirc: 'Â', Atilde: 'Ã', Auml: 'Ä', Aring: 'Å',
  ccedil: 'ç', Ccedil: 'Ç',
  egrave: 'è', eacute: 'é', ecirc: 'ê', euml: 'ë', Egrave: 'È', Eacute: 'É', Ecirc: 'Ê', Euml: 'Ë',
  igrave: 'ì', iacute: 'í', icirc: 'î', iuml: 'ï', Igrave: 'Ì', Iacute: 'Í', Icirc: 'Î', Iuml: 'Ï',
  ntilde: 'ñ', Ntilde: 'Ñ',
  ograve: 'ò', oacute: 'ó', ocirc: 'ô', otilde: 'õ', ouml: 'ö', Ograve: 'Ò', Oacute: 'Ó', Ocirc: 'Ô', Otilde: 'Õ', Ouml: 'Ö',
  ugrave: 'ù', uacute: 'ú', ucirc: 'û', uuml: 'ü', Ugrave: 'Ù', Uacute: 'Ú', Ucirc: 'Û', Uuml: 'Ü',
  yacute: 'ý', yuml: 'ÿ', Yacute: 'Ý', Yuml: 'Ÿ',
};

/** Décode les entités HTML en une seule passe ; une entité inconnue reste telle quelle. */
export function decoderEntites(texte: string): string {
  return texte.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (brut, corps: string) => {
    if (corps.startsWith('#')) {
      const code = corps[1] === 'x' || corps[1] === 'X' ? parseInt(corps.slice(2), 16) : parseInt(corps.slice(1), 10);
      // Hors de l'Unicode, ou caractère nul : on garde la forme publiée.
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return brut;
      return String.fromCodePoint(code);
    }
    return ENTITES[corps] ?? brut;
  });
}

const BALISE = /<\/?[a-zA-Z][^<>]*>/;

/** La valeur contient-elle des balises HTML ? */
export function estHtml(valeur: string): boolean {
  return BALISE.test(valeur);
}

/** Espaces et lignes : espaces multiples réduits, lignes rognées, au plus une ligne vide. */
function ranger(texte: string): string | null {
  const r = texte
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return r === '' ? null : r;
}

/**
 * Texte brut d'un fragment HTML. Les sauts de ligne du HTML lui-même sont des
 * espaces ; les blocs (`<p>`, `<div>`, `<br>`, lignes de tableau, éléments de
 * liste) font les lignes.
 */
export function htmlVersTexte(html: string): string | null {
  const texte = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(p|div|center|table|tbody|thead|ul|ol|h[1-6])\b[^<>]*>/gi, '\n\n')
    .replace(/<\/(tr|li)\s*>/gi, '\n')
    .replace(/<\/(td|th)\s*>/gi, ' | ')
    .replace(/<\/?[a-zA-Z][^<>]*>/g, '');
  const decode = decoderEntites(texte)
    // La dernière cellule d'une ligne ne laisse pas de séparateur pendant.
    .replace(/[ \t]*\|[ \t]*(?=\n|$)/g, '');
  return ranger(decode);
}

/**
 * Texte publié, HTML ou non : le HTML est réduit par `htmlVersTexte`, le texte
 * garde ses sauts de ligne (paragraphes du Sénat) et perd ses entités.
 */
export function texteSource(valeur: string | null | undefined): string | null {
  if (!valeur) return null;
  return estHtml(valeur) ? htmlVersTexte(valeur) : ranger(decoderEntites(valeur));
}
