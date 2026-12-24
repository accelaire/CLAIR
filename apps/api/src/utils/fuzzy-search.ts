// =============================================================================
// Fuzzy search utilities — Jaro-Winkler distance, tokenization, partial matching
// =============================================================================

/**
 * Calculates the Jaro similarity between two strings.
 * Returns a value between 0 (no similarity) and 1 (identical).
 */
function jaroSimilarity(s1: string, s2: string): number {
  if (s1 === s2) return 1;
  if (s1.length === 0 || s2.length === 0) return 0;

  const matchWindow = Math.max(Math.floor(Math.max(s1.length, s2.length) / 2) - 1, 0);

  const s1Matches = new Array(s1.length).fill(false);
  const s2Matches = new Array(s2.length).fill(false);

  let matches = 0;
  let transpositions = 0;

  // Find matches
  for (let i = 0; i < s1.length; i++) {
    const start = Math.max(0, i - matchWindow);
    const end = Math.min(i + matchWindow + 1, s2.length);

    for (let j = start; j < end; j++) {
      if (s2Matches[j] || s1[i] !== s2[j]) continue;
      s1Matches[i] = true;
      s2Matches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0;

  // Count transpositions
  let k = 0;
  for (let i = 0; i < s1.length; i++) {
    if (!s1Matches[i]) continue;
    while (!s2Matches[k]) k++;
    if (s1[i] !== s2[k]) transpositions++;
    k++;
  }

  return (
    (matches / s1.length + matches / s2.length + (matches - transpositions / 2) / matches) / 3
  );
}

/**
 * Calculates the Jaro-Winkler similarity between two strings.
 * Gives a bonus to strings that share a common prefix (up to 4 chars).
 * Returns a value between 0 (no similarity) and 1 (identical).
 */
export function jaroWinklerSimilarity(s1: string, s2: string, prefixScale = 0.1): number {
  const jaroScore = jaroSimilarity(s1, s2);

  // Find common prefix length (max 4)
  let prefixLength = 0;
  const maxPrefix = Math.min(4, Math.min(s1.length, s2.length));
  for (let i = 0; i < maxPrefix; i++) {
    if (s1[i] === s2[i]) {
      prefixLength++;
    } else {
      break;
    }
  }

  return jaroScore + prefixLength * prefixScale * (1 - jaroScore);
}

/**
 * Normalize a string for fuzzy comparison:
 * - lowercase
 * - remove accents/diacritics
 * - trim whitespace
 */
export function normalizeForFuzzy(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Tokenize a string into individual words for token-level matching.
 */
export function tokenize(str: string): string[] {
  return normalizeForFuzzy(str)
    .split(/[\s\-']+/)
    .filter((w) => w.length > 0);
}

/**
 * Fautes tolérées pour un mot : aucune sous 5 lettres ou dans un nombre, une
 * jusqu'à 7, deux au-delà. Une similarité (Jaro-Winkler) ne suffit pas à dire
 * qu'un mot en est un autre mal tapé : elle rapprochait « azerty » d'Azerot et
 * « 75011 » d'une commission.
 */
function fautesTolerees(mot: string): number {
  if (mot.length < 5 || /\d/.test(mot)) return 0;
  return mot.length < 8 ? 1 : 2;
}

/** Lettres ajoutées, oubliées, changées ou interverties entre deux mots (distance d'édition). */
export function distanceDeFrappe(a: string, b: string): number {
  let avantDerniere: number[] = [];
  let derniere = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const ligne = [i];
    for (let j = 1; j <= b.length; j++) {
      const cout = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(derniere[j]! + 1, ligne[j - 1]! + 1, derniere[j - 1]! + cout);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, avantDerniere[j - 2]! + 1);
      ligne.push(d);
    }
    avantDerniere = derniere;
    derniere = ligne;
  }
  return derniere[b.length]!;
}

/** Vrai si `cherche` est `cible` à quelques fautes de frappe près. */
export function estUneFauteDeFrappe(cherche: string, cible: string): boolean {
  const tolerees = fautesTolerees(cherche);
  return Math.abs(cherche.length - cible.length) <= tolerees && distanceDeFrappe(cherche, cible) <= tolerees;
}

export interface FuzzyCandidate {
  id: string;
  nom: string;
  prenom: string;
  slug: string;
}

export interface FuzzyResult {
  id: string;
  score: number;
}

const PARTIAL_MATCH_SCORE = 0.85;

/**
 * Note d'une recherche contre les mots d'un nom ou d'un titre : chaque mot
 * cherché doit en commencer un, ou en être un à une faute de frappe près. 0
 * sinon ; la similarité ne sert qu'à classer.
 */
function noterMots(cherches: readonly string[], cibles: readonly string[]): number {
  if (cherches.length === 0) return 0;
  let somme = 0;
  for (const q of cherches) {
    let meilleure = 0;
    for (const c of cibles) {
      if (c.startsWith(q)) meilleure = Math.max(meilleure, PARTIAL_MATCH_SCORE, jaroWinklerSimilarity(q, c));
      else if (estUneFauteDeFrappe(q, c)) meilleure = Math.max(meilleure, jaroWinklerSimilarity(q, c));
    }
    if (meilleure === 0) return 0;
    somme += meilleure;
  }
  return somme / cherches.length;
}

/**
 * Score a single candidate against a search query: every word typed must start
 * a word of the name, or be one with a typo. Names typed as a single word
 * (« jeanluc melenchon ») are compared without their spaces.
 *
 * Returns a score between 0 and 1, or 0 if it does not match.
 */
export function scoreCandidate(query: string, candidate: FuzzyCandidate): number {
  const cherches = tokenize(query);
  const prenom = tokenize(candidate.prenom);
  const nom = tokenize(candidate.nom);

  const parMots = noterMots(cherches, [...prenom, ...nom]);
  if (parMots > 0) return parMots;

  const colle = cherches.join('');
  return Math.max(
    0,
    ...[[...prenom, ...nom], [...nom, ...prenom], nom]
      .map((mots) => mots.join(''))
      .filter((cible) => estUneFauteDeFrappe(colle, cible))
      .map((cible) => jaroWinklerSimilarity(colle, cible)),
  );
}

/**
 * Perform fuzzy search on a list of candidates.
 * Returns matching candidate IDs sorted by score (best first).
 */
export function fuzzySearchCandidates(
  query: string,
  candidates: FuzzyCandidate[],
  maxResults = 50
): FuzzyResult[] {
  const results: FuzzyResult[] = [];

  for (const candidate of candidates) {
    const score = scoreCandidate(query, candidate);
    if (score > 0) {
      results.push({ id: candidate.id, score });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, maxResults);
}

// =============================================================================
// Generic fuzzy search — for entities with text labels (groupes, commissions, sujets)
// =============================================================================

export interface GenericFuzzyCandidate {
  id: string;
  labels: string[];
}

export function scoreGenericCandidate(query: string, candidate: GenericFuzzyCandidate): number {
  const cherches = tokenize(query);
  return Math.max(0, ...candidate.labels.filter(Boolean).map((label) => noterMots(cherches, tokenize(label))));
}

export function fuzzySearchGeneric(
  query: string,
  candidates: GenericFuzzyCandidate[],
  maxResults = 50
): FuzzyResult[] {
  const results: FuzzyResult[] = [];

  for (const candidate of candidates) {
    const score = scoreGenericCandidate(query, candidate);
    if (score > 0) {
      results.push({ id: candidate.id, score });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, maxResults);
}
