// =============================================================================
// Pétitions → textes parlementaires : règles pures
// =============================================================================
//
// Aucune source ne dit de quel texte parle une pétition (ni le jeu de
// données, ni les plateformes, ni l'agenda, ni les dossiers « Pétitions »).
// Deux sortes de liens, jamais confondues :
//
// - la pétition CITE un texte : numéro de loi, numéro de proposition ou de
//   projet, lien officiel. Fait vérifiable dans son texte, sans interprétation ;
// - la pétition PORTE SUR un texte : jugé par Mistral parmi des candidats, et
//   gardé seulement avec une citation de la pétition retrouvée mot pour mot.
//
// Ce fichier ne contient que les règles sans base ni réseau.
// =============================================================================

export type ReferenceCitee =
  /** « loi n° 2025-794 » */
  | { type: 'loi'; numero: string; extrait: string }
  /** « proposition de loi n° 1133 », « PPL n° 691 », lien vers le texte n° 788 */
  | { type: 'texte'; numero: number; legislature: number | null; extrait: string }
  /** lien vers un dossier de l'Assemblée (`DLR5L17N50819` ou son adresse lisible) */
  | { type: 'dossier_an'; chemin: string; extrait: string }
  /** lien vers un dossier ou un texte du Sénat : `ppl24-108` */
  | { type: 'signet_senat'; signet: string; extrait: string }
  /** lien Légifrance : `JORFTEXT…` ou `LEGITEXT…` */
  | { type: 'legifrance'; cid: string; extrait: string };

const NUMERO = String.raw`n\s*[°ºo]\.?\s*`;

/**
 * Références explicites à un texte, dans l'ordre du texte, sans doublon
 * (même type et même identifiant).
 */
export function referencesCitees(texte: string): ReferenceCitee[] {
  const refs: { index: number; ref: ReferenceCitee }[] = [];

  // Les liens d'abord : leurs chiffres ne doivent pas être relus comme numéros.
  const liens = /https?:\/\/[^\s)\]>"'«»]+/gi;
  const masque = texte.replace(liens, (url, index: number) => {
    const ref = referenceDeLien(url.replace(/[.,;:!?]+$/, ''));
    if (ref) refs.push({ index, ref });
    return ' '.repeat(url.length);
  });

  for (const m of masque.matchAll(new RegExp(String.raw`\bloi\s+(?:organique\s+)?${NUMERO}(\d{4})\s*[-‑–]\s*(\d{1,4})\b`, 'gi'))) {
    refs.push({ index: m.index!, ref: { type: 'loi', numero: `${m[1]}-${m[2]}`, extrait: m[0] } });
  }

  // « PPL19-319 » : signet du Sénat (session 2019-2020, texte n° 319).
  for (const m of masque.matchAll(/\b((?:ppl|pjl|ppr)\d{2}-\d{1,4})\b/gi)) {
    refs.push({ index: m.index!, ref: { type: 'signet_senat', signet: m[1]!.toLowerCase(), extrait: m[0] } });
  }

  // « proposition de loi (organique|constitutionnelle) … n° N » : le numéro suit
  // l'intitulé, parfois long ; on ne franchit ni une fin de phrase ni un autre
  // « n° » (le premier numéro rencontré est celui du texte).
  const texteNumero = new RegExp(
    String.raw`\b(?:propositions?|projets?)\s+de\s+loi\b(?:(?!\bn\s*[°ºo]|[.;!?]\s)[^\n]){0,160}?${NUMERO}(\d{1,5})\b` +
      String.raw`|\bPPL[OC]?\s*(?:${NUMERO})?(\d{1,5})\b(?!-\d)`,
    'gi',
  );
  for (const m of masque.matchAll(texteNumero)) {
    const numero = Number(m[1] ?? m[2]);
    // « PPL 2024 » : une année, pas un numéro.
    if (m[2] && !/n\s*[°ºo]/i.test(m[0]) && numero >= 1900 && numero <= 2100) continue;
    refs.push({ index: m.index!, ref: { type: 'texte', numero, legislature: null, extrait: m[0] } });
  }

  refs.sort((a, b) => a.index - b.index);
  const vus = new Set<string>();
  return refs
    .map((r) => r.ref)
    .filter((r) => {
      const cle = `${r.type}:${cleReference(r)}`;
      if (vus.has(cle)) return false;
      vus.add(cle);
      return true;
    });
}

function cleReference(r: ReferenceCitee): string {
  switch (r.type) {
    case 'loi': return r.numero;
    case 'texte': return `${r.legislature ?? ''}:${r.numero}`;
    case 'dossier_an': return r.chemin;
    case 'signet_senat': return r.signet;
    case 'legifrance': return r.cid;
  }
}

function referenceDeLien(url: string): ReferenceCitee | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const hote = u.hostname.replace(/^www\d?\./, '');
  const chemin = decodeURIComponent(u.pathname);

  if (hote === 'assemblee-nationale.fr') {
    // /dyn/17/textes/l17b0788_proposition-resolution
    const t = chemin.match(/\/(?:dyn\/)?(\d{2})\/textes\/l\d{2}b(\d{1,5})/i);
    if (t) return { type: 'texte', numero: Number(t[2]), legislature: Number(t[1]), extrait: url };
    // /dyn/17/dossiers/DLR5L17N50819 ou /dyn/17/dossiers/lever_contraintes_agriculteur
    const d = chemin.match(/\/dyn\/\d{2}\/dossiers\/([^/?#]+)/i);
    if (d) return { type: 'dossier_an', chemin: d[1]!.replace(/\.html?$/i, ''), extrait: url };
    return null;
  }
  if (hote === 'senat.fr') {
    // /dossier-legislatif/ppl24-108.html, /leg/ppl24-768.pdf, /leg/ppl24-768.html
    const s = chemin.match(/\/(?:dossier-legislatif|leg)\/((?:ppl|pjl|ppr|tas)\d{2}-\d{1,4})/i);
    return s ? { type: 'signet_senat', signet: s[1]!.toLowerCase(), extrait: url } : null;
  }
  if (hote === 'legifrance.gouv.fr') {
    const l = url.match(/\b((?:JORF|LEGI)TEXT\d{12})\b/);
    return l ? { type: 'legifrance', cid: l[1]!, extrait: url } : null;
  }
  return null;
}

/**
 * Noms d'usage d'une loi (« loi Duplomb », « Loi Kasbarian-Bergé ») et noms
 * de parlementaires après une civilité ou une fonction (« M. Duplomb ») : des
 * noms propres. Seul un auteur du texte peut les confirmer,
 * d'où des noms normalisés, comparés à ceux des initiateurs des dossiers.
 */
export function nomsDUsage(texte: string): string[] {
  const noms = new Set<string>();
  // « loi Duplomb », « M. Duplomb », « Monsieur Duplomb », « le sénateur Duplomb »
  const re = /\b(?:[Ll]ois?|LOIS?|M\.|MM\.|Mme|[Mm]onsieur|[Mm]adame|[Dd]éputée?|[Ss]énat(?:eur|rice)|[Mm]inistre)\s+((?:[A-ZÀ-ÖØ-Þ][\p{Ll}'’]+|[A-ZÀ-ÖØ-Þ]{3,})(?:[-‑ ](?:[A-ZÀ-ÖØ-Þ][\p{Ll}'’]+|[A-ZÀ-ÖØ-Þ]{3,}))?)/gu;
  for (const m of texte.matchAll(re)) {
    for (const nom of m[1]!.split(/[-‑ ]/)) {
      const n = normaliserNom(nom);
      if (n.length >= 3) noms.add(n);
    }
  }
  return [...noms];
}

export function normaliserNom(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

/**
 * Normalisation pour retrouver une citation : casse, accents, apostrophes,
 * guillemets, tirets, blancs. Chaque caractère produit garde l'indice du
 * caractère d'origine, pour rendre le passage exact de la pétition.
 */
function normaliserAvecPositions(texte: string): { t: string; pos: number[] } {
  let t = '';
  const pos: number[] = [];
  for (let i = 0; i < texte.length; i++) {
    let c = texte[i]!
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[’‘`´]/g, "'")
      .replace(/[«»“”"]/g, '')
      .replace(/[‐‑‒–—]/g, '-')
      .replace(/…/g, '...');
    if (/^\s+$/.test(c)) {
      if (t.length === 0 || t.endsWith(' ')) continue;
      c = ' ';
    }
    for (const x of c) {
      t += x;
      pos.push(i);
    }
  }
  while (t.endsWith(' ')) {
    t = t.slice(0, -1);
    pos.pop();
  }
  return { t, pos };
}

export function normaliserCitation(texte: string): string {
  return normaliserAvecPositions(texte).t;
}

/**
 * Où la citation se trouve dans le texte de la pétition, mot pour mot (à la
 * normalisation près), en indices du texte d'origine ; `null` si elle n'y est
 * pas. Une citation de moins de 12 caractères ne prouve rien. Les points de
 * suspension marquent des coupes : chaque morceau doit s'y trouver, dans
 * l'ordre, et le passage va du premier au dernier.
 */
export function localiserCitation(citation: string, texte: string): { debut: number; fin: number } | null {
  const { t, pos } = normaliserAvecPositions(texte);
  const morceaux = normaliserCitation(citation)
    .replace(/^\.\.\.|\.\.\.$/g, '')
    .split(/\s*(?:\.\.\.|\[\.\.\.\])\s*/)
    .map((m) => m.trim().replace(/^[\s.,;:]+|[\s,;:]+$/g, ''))
    .filter((m) => m.length > 0);
  if (morceaux.join(' ').length < 12) return null;
  let depuis = 0;
  let debut = -1;
  for (const m of morceaux) {
    const i = t.indexOf(m, depuis);
    if (i < 0) return null;
    if (debut < 0) debut = i;
    depuis = i + m.length;
  }
  return { debut: pos[debut]!, fin: pos[depuis - 1]! + 1 };
}

export function citationRetrouvee(citation: string, texte: string): boolean {
  return localiserCitation(citation, texte) !== null;
}

/**
 * Le passage de la pétition que la citation désigne, tel qu'il y est écrit
 * (apostrophes, guillemets, capitales), sans dépasser 400 caractères ; `null`
 * si la citation n'y est pas. Quand ses coupes couvrent un passage plus long
 * (le titre « [...] » une phrase du texte), le premier morceau retrouvé qui se
 * suffit à lui-même (12 caractères au moins).
 */
export function passageExact(citation: string, texte: string): string | null {
  const l = localiserCitation(citation, texte);
  if (!l) return null;
  const passage = (x: { debut: number; fin: number }) => texte.slice(x.debut, x.fin).replace(/\s+/g, ' ').trim();
  if (l.fin - l.debut <= 400) return passage(l);
  for (const morceau of citation.split(/\s*\[?(?:\.\.\.|…)\]?\s*/)) {
    const m = localiserCitation(morceau, texte);
    if (m && m.fin - m.debut <= 400) return passage(m);
  }
  return null;
}

/**
 * Passages d'une pétition pour la similarité : phrases regroupées jusqu'à
 * `longueurMax` caractères. Une pétition longue noie le texte qu'elle vise dans
 * son plaidoyer (AN 3034 : « justice fiscale » partout, l'impôt plancher de 2 %
 * dans une seule phrase) ; un passage, non. Une phrase plus longue que
 * `longueurMax` reste entière.
 */
export function passagesPetition(texte: string, longueurMax = 400, nombreMax = 40): string[] {
  const phrases = texte
    .split(/(?<=[.!?…])\s+|(?<=[.!?…])(?=\p{Lu})|\n+/u)
    .map((ph) => ph.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const passages: string[] = [];
  let courant = '';
  for (const ph of phrases) {
    if (courant && courant.length + 1 + ph.length > longueurMax) {
      passages.push(courant);
      courant = '';
    }
    courant = courant ? `${courant} ${ph}` : ph;
  }
  if (courant) passages.push(courant);
  return [...new Set(passages.filter((ps) => ps.length >= 40))].slice(0, nombreMax);
}

/** Session du Sénat (ouverte le 1er octobre) d'une date : 2024 pour 2024-2025. */
export function sessionSenat(date: Date): number {
  return date.getUTCMonth() >= 9 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
}

/** Législature de l'Assemblée en cours à une date (15e législature et suivantes). */
export function legislatureAN(date: Date): number {
  const jour = date.toISOString().slice(0, 10);
  if (jour >= '2024-07-18') return 17;
  if (jour >= '2022-06-28') return 16;
  return 15;
}

/**
 * Lit la réponse JSON du modèle (blocs ```json tolérés). Ne garde que les
 * liens bien formés vers un identifiant proposé.
 */
export function lireReponseLiens(
  brut: string,
  identifiants: ReadonlySet<string>,
): { id: string; citation: string; raison: string }[] | null {
  const debut = brut.indexOf('{');
  const fin = brut.lastIndexOf('}');
  if (debut < 0 || fin <= debut) return null;
  let json: unknown;
  try {
    json = JSON.parse(brut.slice(debut, fin + 1));
  } catch {
    return null;
  }
  const liens = (json as { liens?: unknown }).liens;
  if (!Array.isArray(liens)) return null;
  const vus = new Set<string>();
  const out: { id: string; citation: string; raison: string }[] = [];
  for (const l of liens) {
    if (!l || typeof l !== 'object') continue;
    const { id, citation, raison } = l as Record<string, unknown>;
    if (typeof id !== 'string' || !identifiants.has(id) || vus.has(id)) continue;
    if (typeof citation !== 'string' || typeof raison !== 'string') continue;
    vus.add(id);
    out.push({ id, citation: citation.trim(), raison: raison.trim() });
  }
  return out;
}
