// =============================================================================
// Lire une recherche : ses mots, et ce qu'elle nomme
// =============================================================================
//
// La phrase entière est cherchée d'abord, telle quelle. Ces règles ne servent
// qu'ensuite : « prix de l'essence » se cherche alors mot à mot, « vote marine
// le pen » nomme une personne, « scrutin 9759 » un scrutin.

import { normalizeForFuzzy } from '../../utils/fuzzy-search';

/** Mots sans contenu : ils ne disent rien d'un titre. */
const MOTS_VIDES = new Set([
  'a', 'au', 'aux', 'avec', 'ce', 'ces', 'cette', 'combien', 'comment', 'dans', 'de', 'des', 'du', 'elle', 'en', 'est', 'et', 'il', 'la', 'le',
  'les', 'leur', 'leurs', 'mes', 'mon', 'ou', 'par', 'pour', 'pourquoi', 'que', 'quel', 'quelle', 'qui', 'quoi', 'sa', 'se', 'ses', 'son', 'sont',
  'sur', 'un', 'une',
]);

/** Ce que les gens ajoutent à un nom (« vote retailleau », « panot lfi », « qui est… ») sans que ce soit le nom. */
const MOTS_AUTOUR_D_UN_NOM = new Set([
  'amendement', 'amendements', 'assemblee', 'depute', 'deputee', 'deputes', 'deputees', 'groupe', 'loi', 'lois', 'ministre', 'nationale',
  'parti', 'politique', 'scrutin', 'scrutins', 'senat', 'senateur', 'senateurs', 'senatrice', 'senatrices', 'vote', 'votes',
  'age', 'biographie', 'conjoint', 'enfant', 'enfants', 'epouse', 'etudes', 'formation', 'metier', 'parcours', 'profession',
]);

/** Sigles de partis : autour du nom d'une personne, mais noms de groupes eux-mêmes. */
const PARTIS = new Set(['lfi', 'lr', 'pcf', 'ps', 'rn']);

/** Une recherche en mots : minuscules, sans accent ni ponctuation, apostrophes et tirets coupés. */
export function motsDe(texte: string): string[] {
  return normalizeForFuzzy(texte)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** Mots que presque tout ce que CLAIR publie sous-entend : « loi immigration » cherche « immigration ». */
const MOTS_SOUS_ENTENDUS = new Set(['loi', 'lois', 'scrutin', 'scrutins', 'vote', 'votes']);

/** Mots trop courants pour chercher à eux seuls : « qui est mon député » n'est pas un titre qui dit « député ». */
const MOTS_TROP_COURANTS = /^(amendements?|assemblee|deputee?s?|lois?|ministres?|nationale?|scrutins?|senat|senateurs?|senatrices?|votes?)$/;

/** Les mots qui portent le sens de la recherche ; une lettre seule (« l », « d ») n'en est pas un. Vide si aucun n'est précis. */
export function motsUtiles(recherche: string): string[] {
  const mots = [...new Set(motsDe(recherche).filter((m) => m.length > 1 && !MOTS_VIDES.has(m) && !MOTS_SOUS_ENTENDUS.has(m)))];
  return mots.some((m) => !MOTS_TROP_COURANTS.test(m)) ? mots : [];
}

/**
 * La recherche sans les mots qui entourent un nom, ou `null` si elle n'en
 * contient pas, ou s'il ne reste rien. Les mots vides ne tombent qu'aux deux
 * bouts : « le » fait partie de « Le Pen ».
 */
export function nomDansLaRecherche(recherche: string, de: 'personne' | 'groupe' = 'personne'): string | null {
  const mots = motsDe(recherche);
  const restants = mots.filter((m) => !MOTS_AUTOUR_D_UN_NOM.has(m) && !(de === 'personne' && PARTIS.has(m)));
  while (restants.length > 0 && MOTS_VIDES.has(restants.at(-1)!)) restants.pop();
  // « qui est guiraud » : tout ce qui précède le nom, sauf un « le » ou « de » qui le commence.
  while (restants.length > 0 && MOTS_VIDES.has(restants[0]!) && !['de', 'des', 'du', 'la', 'le'].includes(restants[0]!)) restants.shift();
  if (restants.length === 0 || restants.length === mots.length || restants.every((m) => MOTS_VIDES.has(m))) return null;
  return restants.join(' ');
}

/** Vrai si la recherche contient le prénom et le nom entiers, à la suite, dans un ordre ou l'autre. */
export function nommeLaPersonne(motsRecherche: readonly string[], p: { prenom: string; nom: string }): boolean {
  const prenom = motsDe(p.prenom).join(' ');
  const nom = motsDe(p.nom).join(' ');
  if (!prenom || !nom) return false;
  const phrase = ` ${motsRecherche.join(' ')} `;
  return phrase.includes(` ${prenom} ${nom} `) || phrase.includes(` ${nom} ${prenom} `);
}

/** Vrai si la recherche parle d'un élu : le mot qui reste peut alors être un lieu (« député lyon »). */
export function parleDUnElu(recherche: string): boolean {
  return motsDe(recherche).some((m) => /^(depute|senat(eur|rice))/.test(m));
}

/** « scrutin 9759 », « scrutin public n° 8609 assemblée nationale », « vote 12 sénat » : le numéro, et la chambre si elle est dite. */
export function numeroDeScrutin(recherche: string): { numero: number; chambre?: 'assemblee' | 'senat' } | null {
  const m = /^(?:scrutins?|votes?)(?: publics?)?(?: n| no| numero)? (\d{1,6})(?: (?:a l |au |du |de l )?(assemblee(?: nationale)?|senat))?$/.exec(
    motsDe(recherche.replace(/n°/gi, 'n ')).join(' '),
  );
  if (!m) return null;
  return { numero: Number(m[1]), ...(m[2] ? { chambre: m[2] === 'senat' ? ('senat' as const) : ('assemblee' as const) } : {}) };
}

/** Le mot cherché au singulier : « retraites » trouve « retraite ». Les mots courts gardent leur s (« paris »). */
const sansPluriel = (mot: string) => (mot.length >= 6 && mot.endsWith('s') ? mot.slice(0, -1) : mot);

/**
 * Vrai si chaque mot commence un mot du texte : « immigr » trouve
 * « immigration », « mourir » ne trouve pas « nourrir ». Un nombre ou un mot de
 * trois lettres au plus doit être le mot entier : « fin » n'est pas « finances ».
 */
export function contientTousLesMots(texte: string, mots: readonly string[]): boolean {
  const motsTexte = motsDe(texte);
  return mots.every((m) => {
    const cherche = sansPluriel(m);
    return motsTexte.some((t) => (cherche.length <= 3 || /^\d+$/.test(cherche) ? t === cherche : t.startsWith(cherche)));
  });
}

/**
 * Motif `ILIKE` d'un mot, sans égard aux accents (la base n'a pas `unaccent`) :
 * chaque lettre qui peut en porter un devient `_`, un caractère quelconque.
 * Il laisse passer trop de lignes : `contientTousLesMots` fait le tri.
 */
export function motifSansAccent(mot: string): string {
  return `%${sansPluriel(mot).replace(/[aceinouy]/g, '_')}%`;
}
