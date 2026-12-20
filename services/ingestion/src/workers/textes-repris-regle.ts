// =============================================================================
// Textes repris (#165) : la règle de comparaison, sans base ni réseau
// =============================================================================
//
// Un texte déposé « reprend » un texte déposé avant lui quand on retrouve
// l'essentiel de l'ancien, mot pour mot, dans le nouveau. Pas d'IA : on compare
// les dispositifs (les articles déposés) par suites de 8 mots identiques.
//
// Calibrée le 06/12/2026 sur 123 paires étiquetées à la main (93/95 conformes,
// aucun faux positif), puis éprouvée le 07/12 sur tous les dépôts AN des 15e à
// 17e législatures (5 630 textes) :
//   - `reprend` : 20/20 justes sur un échantillon de titres dissemblables ;
//   - `en_partie` entre titres dissemblables : un lien sur quatre n'était que
//     des citations de lois et des formules d'insertion (« du code forestier
//     est ainsi modifié »). D'où le filtre des mots de fond, qui ne s'applique
//     qu'à ces titres-là : entre titres proches, il écarterait de vraies
//     reprises écrites en formules d'amendement (« les mots 2019-2020 à
//     2023-2024 sont supprimés »). Après filtre : 31/40 vraies reprises, 5
//     clauses de financement communes, 4 gabarits recopiés.
//
// Resserrée le 23/12/2026 (v2) : les textes fourre-tout se retrouvaient liés à
// des dizaines d'autres par un article de financement type (la contribution sur
// les bénéfices exceptionnels, dans une vingtaine de textes) ou par des miettes
// de formules. Entre textes de sujets différents, on ne compte plus que les
// passages propres à quelques sujets, et il en faut un d'un seul tenant. Mesuré
// sur des tirages neufs : 26 des 30 liens retirés étaient du bruit, 35 des 40
// liens gardés entre sujets différents sont de vraies reprises.
//
// Toute modification de ce fichier change les liens publiés : incrémenter
// METHODE, et refaire la mesure.
// =============================================================================

/** Version de la méthode, écrite sur chaque lien. */
export const METHODE = 'mots8-v2';

/** Longueur des suites de mots comparées. */
const K = 8;

/** Une suite présente dans plus de textes que cela est une formule type : elle ne fait pas un candidat. */
export const DF_MAX = 25;
/** Suites rares partagées qu'il faut pour comparer deux textes. */
export const MIN_SUITES_COMMUNES = 5;

/** Jaccard des titres à partir duquel deux textes portent sur le même sujet. */
const TITRES_PROCHES = 0.25;
/** Un mot de titre présent dans plus de titres que cela (« lutter », « protéger ») ne dit pas le sujet. */
const DF_TITRE_MAX = 80;
/** Un passage présent dans des textes de plus de sujets que cela est un article type (financement, peines). */
export const SUJETS_MAX = 7;
/** Mots de fond d'un seul tenant qu'il faut à une reprise partielle entre sujets différents. */
const PASSAGE_MIN = 10;

// -----------------------------------------------------------------------------
// Découpage en mots
// -----------------------------------------------------------------------------

/**
 * Compensation financière (« gage ») : la phrase type qui clôt presque toutes
 * les propositions. Ôtée avant de comparer, sinon deux textes sans rapport
 * partagent toujours ce paragraphe.
 */
const GAGE = /(La|Les) charges?[^.]*?(résulter|pour l.(É|E)tat|pour les collectivités|pour les organismes)[^.]*?(compensée|compensées|gagée)[^.]*\./gi;

/** Le dispositif d'un texte tel qu'on le compare : « [Article 1er] contenu », un article par ligne. */
export function dispositif(articles: ReadonlyArray<{ libelle: string; contenu: string }>): string {
  return articles.map((a) => `[${a.libelle}] ${a.contenu}`).join('\n').replace(GAGE, '');
}

function sansAccents(t: string): string {
  return t.normalize('NFKD').replace(/\p{Mn}/gu, '');
}

const MOT = /[a-z0-9]+(?:['’‑-][a-z0-9]+)*/g;

/**
 * Les mots d'un dispositif, en minuscules et sans accents. Les lignes du gage
 * résiduel (« à due concurrence ») et les libellés d'articles entre crochets
 * sont ignorés. Une apostrophe ou un trait d'union soude deux mots.
 */
export function mots(texte: string): string[] {
  const lignes = texte.split('\n').filter((l) => !l.includes('due concurrence')).join('\n');
  const t = sansAccents(lignes.toLowerCase()).replace(/\[[^\]]*\]/g, ' ');
  return t.match(MOT) ?? [];
}

// -----------------------------------------------------------------------------
// Empreintes des suites de 8 mots
// -----------------------------------------------------------------------------

/** cyrb53 : empreinte de 53 bits d'une chaîne, assez large pour ignorer les collisions. */
function cyrb53(s: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** Empreinte de chaque suite de 8 mots, dans l'ordre du texte. */
export function suites(m: readonly string[]): Float64Array {
  const n = Math.max(0, m.length - K + 1);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = cyrb53(m.slice(i, i + K).join(' '));
  return out;
}

// -----------------------------------------------------------------------------
// Couverture et règle
// -----------------------------------------------------------------------------

/**
 * Mots de `a` couverts par une suite de 8 mots présente dans `b`. Avec
 * `distinctes`, une suite répétée (citation reprise plusieurs fois) ne compte
 * qu'à sa première occurrence.
 */
function couverture(sa: Float64Array, nMots: number, sb: ReadonlySet<number>, distinctes: boolean): boolean[] {
  const c = new Array<boolean>(nMots).fill(false);
  const vues = new Set<number>();
  for (let i = 0; i < sa.length; i++) {
    const h = sa[i]!;
    if (!sb.has(h)) continue;
    if (distinctes) {
      if (vues.has(h)) continue;
      vues.add(h);
    }
    for (let j = i; j < i + K; j++) c[j] = true;
  }
  return c;
}

const compter = (c: readonly boolean[]): number => c.reduce((n, x) => (x ? n + 1 : n), 0);

export type Relation = 'reprend' | 'en_partie';

export interface Mesure {
  /** Mots de l'ancien couverts par le nouveau, et réciproquement. */
  couvertsAncien: number;
  couvertsRecent: number;
  /** Mots partagés, chaque suite comptée une fois (le plus petit des deux côtés). */
  communs: number;
}

export function mesurer(
  ancien: { mots: readonly string[]; suites: Float64Array },
  recent: { mots: readonly string[]; suites: Float64Array },
): Mesure {
  const sa = new Set(ancien.suites);
  const sr = new Set(recent.suites);
  const communs = Math.min(
    compter(couverture(ancien.suites, ancien.mots.length, sr, true)),
    compter(couverture(recent.suites, recent.mots.length, sa, true)),
  );
  return {
    couvertsAncien: compter(couverture(ancien.suites, ancien.mots.length, sr, false)),
    couvertsRecent: compter(couverture(recent.suites, recent.mots.length, sa, false)),
    communs,
  };
}

/**
 * La règle validée le 06/12/2026. `ca` = part de l'ancien retrouvée dans le
 * récent, `cr` = part du récent venue de l'ancien, `n` = mots partagés.
 */
export function classer(ca: number, cr: number, n: number): Relation | null {
  if (ca >= 0.7 && (n >= 30 || Math.min(ca, cr) >= 0.9)) return 'reprend';
  const max = Math.max(ca, cr);
  if ((n >= 150 && max >= 0.1) || (n >= 40 && max >= 0.3) || (n >= 25 && max >= 0.5)) return 'en_partie';
  return null;
}

// -----------------------------------------------------------------------------
// Titres
// -----------------------------------------------------------------------------

const MOTS_VIDES_TITRE = new Set(`a au aux de des du d l la le les un une et en pour par sur dans à visant tendant relative relatif relatives relatifs
proposition loi organique constitutionnelle portant afin ou leur leurs son sa ses ce cette qui que dont est sont plus mieux`.split(/\s+/));

function motsDuTitre(titre: string): Set<string> {
  const t = sansAccents(titre.toLowerCase());
  return new Set((t.match(/[a-z0-9]+/g) ?? []).filter((w) => !MOTS_VIDES_TITRE.has(w) && w.length > 1));
}

/**
 * Dit si deux textes (par leur rang) portent sur le même sujet d'après leur
 * titre : titres proches, ou deux mots peu courants en commun (« peines
 * planchers »).
 */
export function comparerSujets(titres: readonly string[]): (a: number, b: number) => boolean {
  const motsParTitre = titres.map(motsDuTitre);
  const df = new Map<string, number>();
  for (const m of motsParTitre) for (const w of m) df.set(w, (df.get(w) ?? 0) + 1);
  const connus = new Map<number, boolean>();
  return (a, b) => {
    const cle = Math.min(a, b) * TEXTES_MAX + Math.max(a, b);
    let meme = connus.get(cle);
    if (meme === undefined) {
      const ma = motsParTitre[a]!;
      const mb = motsParTitre[b]!;
      let inter = 0;
      let rares = 0;
      for (const w of ma) {
        if (!mb.has(w)) continue;
        inter++;
        if (w.length > 3 && df.get(w)! <= DF_TITRE_MAX) rares++;
      }
      meme = rares >= 2 || inter / Math.max(1, ma.size + mb.size - inter) >= TITRES_PROCHES;
      connus.set(cle, meme);
    }
    return meme;
  };
}

// -----------------------------------------------------------------------------
// Mots de fond
// -----------------------------------------------------------------------------

/** Vocabulaire de la rédaction légistique : il ne dit rien du fond d'un texte. */
const FORMULE = new Set(`
a au aux de des du d l la le les un une et ou en par pour sur dans avec sans que qui dont ce cet cette ces son sa ses leur leurs il ils elle elles
est sont ainsi modifie modifiee modifies modifiees redige redigee rediges redigees insere inseree inseres inserees ajoute ajoutee ajoutes ajoutees
complete completee completes completees remplace remplacee remplaces remplacees supprime supprimee supprimes supprimees abroge abrogee abroges abrogees
retabli retablie retablis retablies cree creee crees creees devient deviennent renumerote renumerotee renumerotes
mot mots phrase phrases alinea alineas article articles art apres avant fin debut premier premiere second seconde deuxieme troisieme quatrieme cinquieme
sixieme septieme huitieme neuvieme dixieme dernier derniere meme present presente precite precitee mentionne mentionnee mentionnes mentionnees prevu prevue prevus prevues
titre titres livre livres chapitre chapitres section sections sous paragraphe paragraphes partie parties annexe tableau ligne colonne
code loi lois organique ordonnance decret n no er ier bis ter quater quinquies sexies septies octies nonies decies
i ii iii iv v vi vii viii ix x xi xii xiii xiv xv a b c d e f g h
occurrence reference references lettre lettres numero numeros ci dessus dessous suivant suivants suivante suivantes ainsi conditions
`.trim().split(/\s+/));

/** Un mot coupé à ses apostrophes et traits d'union. */
function morceaux(mot: string): string[] {
  return mot.split(/[-‐‑'’]/).filter((p) => p.length > 0);
}

const NOMBRE = /^\d+$/;

/** Titres de lois, ordonnances, décrets et codes, pour reconnaître une citation. */
export interface TitresCites {
  /** Titres de 2 à 5 mots (« code penal »). */
  courts: Set<string>;
  /** Titres d'au moins 6 mots, rangés par leurs 6 premiers mots. */
  longs: Map<string, string[][]>;
}

const TETES = new Set(['loi', 'ordonnance', 'decret', 'code']);

/** Prépare les titres de l'index LEGI (`legi_textes.titre`). */
export function preparerTitres(titres: Iterable<string>): TitresCites {
  const courts = new Set<string>();
  const longs = new Map<string, string[][]>();
  for (const brut of titres) {
    const t = sansAccents(brut.trim().toLowerCase())
      .replace(/\s*\((?:\d+|ancien|edition[^)]*|nouveau)\)\s*/g, ' ')
      .replace(/[ .]+$/, '');
    const c = (t.match(MOT) ?? []).flatMap(morceaux);
    if (c.length < 2) continue;
    if (c.length < 6) {
      courts.add(c.join(' '));
    } else {
      const cle = c.slice(0, 6).join(' ');
      const l = longs.get(cle);
      if (l) l.push(c);
      else longs.set(cle, [c]);
    }
  }
  return { courts, longs };
}

/** Pour chaque mot, s'il appartient à une citation de loi, d'ordonnance, de décret ou de code. */
function citations(m: readonly string[], titres: TitresCites): boolean[] {
  const c: string[] = [];
  const origine: number[] = [];
  m.forEach((mot, i) => {
    for (const p of morceaux(mot)) {
      c.push(p);
      origine.push(i);
    }
  });
  const masqueC = new Array<boolean>(c.length).fill(false);
  let i = 0;
  while (i < c.length) {
    if (!TETES.has(c[i]!)) {
      i++;
      continue;
    }
    let best = 0;
    for (let L = 2; L < 6; L++) {
      if (i + L <= c.length && titres.courts.has(c.slice(i, i + L).join(' '))) best = Math.max(best, L);
    }
    for (const t of titres.longs.get(c.slice(i, i + 6).join(' ')) ?? []) {
      let k = 0;
      while (k < t.length && i + k < c.length && c[i + k] === t[k]) k++;
      best = Math.max(best, k);
    }
    for (let j = i; j < i + best; j++) masqueC[j] = true;
    i += Math.max(best, 1);
  }
  const masque = new Array<boolean>(m.length).fill(false);
  masqueC.forEach((x, j) => {
    if (x) masque[origine[j]!] = true;
  });
  return masque;
}

/** Pour chaque mot, s'il dit le fond : ni citation, ni formule légistique, ni nombre. */
export function motsDeFond(m: readonly string[], titres: TitresCites): boolean[] {
  const cite = citations(m, titres);
  return m.map((mot, i) => !cite[i] && !NOMBRE.test(mot)
    && !morceaux(mot).every((p) => FORMULE.has(p) || NOMBRE.test(p)));
}

/**
 * Entre textes de sujets différents, un lien `en_partie` doit partager assez
 * de mots de fond : au moins 12 couvrant 5 % d'un des deux textes, ou 5
 * couvrant 40 % (un texte très court, comme le repas à 1 €). Il faut aussi un
 * passage d'un seul tenant, sauf quand la reprise pèse 30 % d'un des textes.
 */
export function assezDeFond(
  masqueAncien: readonly boolean[], fondAncien: readonly boolean[],
  masqueRecent: readonly boolean[], fondRecent: readonly boolean[],
): boolean {
  const mesure = (masque: readonly boolean[], fond: readonly boolean[]) => {
    let couverts = 0;
    let total = 0;
    let passage = 0;
    let enCours = 0;
    for (let i = 0; i < fond.length; i++) {
      if (fond[i]) total++;
      if (!masque[i]) {
        enCours = 0;
      } else if (fond[i]) {
        couverts++;
        enCours++;
        passage = Math.max(passage, enCours);
      }
    }
    return { couverts, passage, part: couverts / Math.max(1, total) };
  };
  const a = mesure(masqueAncien, fondAncien);
  const r = mesure(masqueRecent, fondRecent);
  const n = Math.min(a.couverts, r.couverts);
  const max = Math.max(a.part, r.part);
  if (!((n >= 12 && max >= 0.05) || (n >= 5 && max >= 0.4))) return false;
  return Math.min(a.passage, r.passage) >= PASSAGE_MIN || max >= 0.3;
}

// -----------------------------------------------------------------------------
// Rapprochement de tous les textes
// -----------------------------------------------------------------------------

export interface TexteDepose {
  texteRef: string;
  dossierId: string;
  /** Date de dépôt AAAA-MM-JJ : le plus ancien est le texte repris. */
  dateDepot: string;
  titre: string;
  dispositif: string;
}

export interface Lien {
  /** Texte récent, qui reprend. */
  texteRef: string;
  dossierId: string;
  /** Texte ancien, repris. */
  texteReprisRef: string;
  dossierReprisId: string;
  relation: Relation;
  partRetrouvee: number;
  partReprise: number;
  motsCommuns: number;
}

export interface BilanRapprochement {
  textes: number;
  /** Textes sans dispositif comparable (couverture seule, moins de 8 mots). */
  sansDispositif: number;
  /** Paires partageant assez de suites rares pour être comparées. */
  candidats: number;
  reprend: number;
  enPartie: number;
  /** Liens `en_partie` entre sujets différents écartés faute de passage de fond propre à ces textes. */
  ecartesSansFond: number;
}

/** Bits réservés au numéro du texte dans la clé triée de l'index. */
const BITS_TEXTE = 16;
const TEXTES_MAX = 2 ** BITS_TEXTE;
const MODULO_EMPREINTE = 2 ** (53 - BITS_TEXTE);

/**
 * Paires de textes qui partagent au moins MIN_SUITES_COMMUNES suites rares
 * (présentes dans 2 à DF_MAX textes). Index inversé sans Map géante : chaque
 * (suite, texte) devient un nombre « empreinte tronquée × 2^16 + texte », on
 * trie le tableau et on lit les groupes d'empreinte égale. Une collision des
 * empreintes tronquées (37 bits) ne fait au pire qu'un candidat de trop : la
 * règle est ensuite appliquée sur les empreintes complètes.
 */
function candidats(suitesParTexte: readonly Float64Array[]): Array<[number, number]> {
  if (suitesParTexte.length > TEXTES_MAX) throw new Error(`Plus de ${TEXTES_MAX} textes : élargir BITS_TEXTE`);
  let total = 0;
  const distinctes = suitesParTexte.map((s) => {
    const d = Float64Array.from(new Set(s));
    total += d.length;
    return d;
  });
  const cles = new Float64Array(total);
  let k = 0;
  distinctes.forEach((d, t) => {
    for (const h of d) cles[k++] = (h % MODULO_EMPREINTE) * TEXTES_MAX + t;
  });
  cles.sort();

  const communes = new Map<number, number>();
  let debut = 0;
  while (debut < cles.length) {
    const groupe = Math.floor(cles[debut]! / TEXTES_MAX);
    let fin = debut + 1;
    while (fin < cles.length && Math.floor(cles[fin]! / TEXTES_MAX) === groupe) fin++;
    const taille = fin - debut;
    if (taille >= 2 && taille <= DF_MAX) {
      for (let x = debut; x < fin; x++) {
        for (let y = x + 1; y < fin; y++) {
          const a = cles[x]! % TEXTES_MAX;
          const b = cles[y]! % TEXTES_MAX;
          const paire = Math.min(a, b) * TEXTES_MAX + Math.max(a, b);
          communes.set(paire, (communes.get(paire) ?? 0) + 1);
        }
      }
    }
    debut = fin;
  }
  const paires: Array<[number, number]> = [];
  for (const [paire, n] of communes) {
    if (n >= MIN_SUITES_COMMUNES) paires.push([Math.floor(paire / TEXTES_MAX), paire % TEXTES_MAX]);
  }
  return paires.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

/**
 * Le test des reprises partielles entre sujets différents : ne compter que les
 * suites présentes dans SUJETS_MAX sujets au plus. On compte des sujets et non
 * des textes, sinon une proposition redéposée dix fois passerait pour un
 * article type. Seules les suites communes aux paires à tester sont indexées.
 */
function filtreDeFond(
  motsParTexte: ReadonlyArray<readonly string[]>,
  suitesParTexte: readonly Float64Array[],
  titres: TitresCites,
  memeSujet: (a: number, b: number) => boolean,
  aTester: ReadonlyArray<{ ia: number; ir: number }>,
): (ia: number, ir: number) => boolean {
  const ensembles = new Map<number, Set<number>>();
  const suitesDe = (i: number) => {
    let e = ensembles.get(i);
    if (!e) {
      e = new Set(suitesParTexte[i]!);
      ensembles.set(i, e);
    }
    return e;
  };
  // Un texte par sujet où la suite apparaît, dans l'ordre des dépôts ; au-delà
  // de SUJETS_MAX, inutile de continuer à compter.
  const representants = new Map<number, number[]>();
  for (const { ia, ir } of aTester) {
    const sr = suitesDe(ir);
    for (const h of suitesDe(ia)) if (sr.has(h) && !representants.has(h)) representants.set(h, []);
  }
  suitesParTexte.forEach((s, t) => {
    for (const h of s) {
      const reps = representants.get(h);
      if (reps && reps.length <= SUJETS_MAX && !reps.some((r) => r === t || memeSujet(r, t))) reps.push(t);
    }
  });

  const fonds = new Map<number, boolean[]>();
  const fondDe = (i: number) => {
    let f = fonds.get(i);
    if (!f) {
      f = motsDeFond(motsParTexte[i]!, titres);
      fonds.set(i, f);
    }
    return f;
  };
  return (ia, ir) => {
    const sr = suitesDe(ir);
    const propres = new Set<number>();
    for (const h of suitesDe(ia)) if (sr.has(h) && representants.get(h)!.length <= SUJETS_MAX) propres.add(h);
    return assezDeFond(
      couverture(suitesParTexte[ia]!, motsParTexte[ia]!.length, propres, false), fondDe(ia),
      couverture(suitesParTexte[ir]!, motsParTexte[ir]!.length, propres, false), fondDe(ir),
    );
  };
}

/**
 * Tous les liens de reprise entre les textes donnés. Le lien va du plus récent
 * au plus ancien (date de dépôt, puis référence pour départager deux textes
 * déposés le même jour), quels que soient l'auteur et la législature.
 */
export function rapprocher(
  textes: readonly TexteDepose[],
  titres: TitresCites,
): { liens: Lien[]; bilan: BilanRapprochement } {
  const tries = [...textes].sort((a, b) =>
    a.dateDepot < b.dateDepot ? -1 : a.dateDepot > b.dateDepot ? 1 : a.texteRef < b.texteRef ? -1 : a.texteRef > b.texteRef ? 1 : 0);
  const motsParTexte = tries.map((t) => mots(t.dispositif));
  const suitesParTexte = motsParTexte.map(suites);
  const bilan: BilanRapprochement = {
    textes: tries.length,
    sansDispositif: motsParTexte.filter((m) => m.length < K).length,
    candidats: 0,
    reprend: 0,
    enPartie: 0,
    ecartesSansFond: 0,
  };

  const paires = candidats(suitesParTexte);
  bilan.candidats = paires.length;
  const memeSujet = comparerSujets(tries.map((t) => t.titre));

  // Les textes sont triés du plus ancien au plus récent : dans une paire, le
  // plus petit indice est l'ancien.
  const retenues: Array<{ ia: number; ir: number; relation: Relation; ca: number; cr: number; communs: number; aFiltrer: boolean }> = [];
  for (const [ia, ir] of paires) {
    const ancien = { mots: motsParTexte[ia]!, suites: suitesParTexte[ia]! };
    const recent = { mots: motsParTexte[ir]!, suites: suitesParTexte[ir]! };
    const m = mesurer(ancien, recent);
    const ca = m.couvertsAncien / ancien.mots.length;
    const cr = m.couvertsRecent / recent.mots.length;
    const relation = classer(ca, cr, m.communs);
    if (!relation) continue;
    retenues.push({ ia, ir, relation, ca, cr, communs: m.communs, aFiltrer: relation === 'en_partie' && !memeSujet(ia, ir) });
  }

  const estUneReprise = filtreDeFond(motsParTexte, suitesParTexte, titres, memeSujet, retenues.filter((p) => p.aFiltrer));
  const liens: Lien[] = [];
  for (const p of retenues) {
    if (p.aFiltrer && !estUneReprise(p.ia, p.ir)) {
      bilan.ecartesSansFond++;
      continue;
    }
    if (p.relation === 'reprend') bilan.reprend++;
    else bilan.enPartie++;
    liens.push({
      texteRef: tries[p.ir]!.texteRef,
      dossierId: tries[p.ir]!.dossierId,
      texteReprisRef: tries[p.ia]!.texteRef,
      dossierReprisId: tries[p.ia]!.dossierId,
      relation: p.relation,
      partRetrouvee: arrondi(p.ca),
      partReprise: arrondi(p.cr),
      motsCommuns: p.communs,
    });
  }
  return { liens, bilan };
}

/** Quatre décimales : la précision utile, et une valeur stable d'une nuit à l'autre. */
function arrondi(x: number): number {
  return Math.round(x * 10000) / 10000;
}
