// =============================================================================
// De qui vient un amendement, d'après son auteur : la règle, sans base ni réseau
// =============================================================================
//
// « Cet amendement a été travaillé avec la FNSEA. » L'auteur l'écrit dans son
// exposé, CLAIR le rapporte. Pas d'IA : des tournures et un dictionnaire relu.
//
//   1. `phrasesDOrigine` garde les phrases qui disent d'où vient l'amendement :
//      une amorce (« travaillé avec », « proposé par », « issu de ») ET
//      l'amendement pour sujet. « Comme le demande la FNSEA » est un argument,
//      pas une source.
//   2. `Lecteur.lire` cherche dans ce qui suit l'amorce les noms du dictionnaire
//      (`ecritures_acteurs`). Un nom absent ne publie rien : il est rendu à part,
//      pour relecture.
//
// Portée du script qui a donné la livraison du 24/12/2026 (v1) : même résultat sur
// ses 5 176 phrases de contrôle, sauf celles de `citations-cas-corriges.json`, que la
// livraison lisait mal (v2) ; ni un nom du dictionnaire ni une phrase à « &amp; » ne sont
// plus coupés (v3) ; un sigle partagé se lit aussi d'après l'exposé (v4). Toute modification change les citations publiées : incrémenter
// METHODE_CITATIONS et rejouer ces phrases (`citations-regle.test.ts`).
// =============================================================================

import { suiteDeMots } from '../utils/passage';

/** Version de la règle, écrite sur chaque citation qu'elle crée ou change. */
export const METHODE_CITATIONS = 'citations-v4';

export type Relation = 'source' | 'soutenu' | 'demande';

/**
 * Compile un motif où `\w`, `\W` et `\b` connaissent les lettres accentuées, ce
 * que JavaScript ne fait pas : pour lui, « é » termine un mot.
 */
function motif(source: string, drapeaux = ''): RegExp {
  let enClasse = false;
  const unicode = source.replace(/\\[\s\S]|[[\]]/g, (s) => {
    if (s === '[') enClasse = true;
    else if (s === ']') enClasse = false;
    else if (s === '\\w') return enClasse ? '\\p{L}\\p{N}_' : '[\\p{L}\\p{N}_]';
    else if (s === '\\W') return '[^\\p{L}\\p{N}_]';
    else if (s === '\\b') return '(?:(?<=[\\p{L}\\p{N}_])(?![\\p{L}\\p{N}_])|(?<![\\p{L}\\p{N}_])(?=[\\p{L}\\p{N}_]))';
    return s;
  });
  return new RegExp(unicode, `u${drapeaux}`);
}
const r = String.raw;

// -----------------------------------------------------------------------------
// 1. Les phrases qui disent d'où vient l'amendement
// -----------------------------------------------------------------------------

const PARTICIPE =
  r`(?:co[-‑ ]?)?(?:travaill|[ée]labor|r[ée]dig|construi|con[çc]u|pr[ée]par|[ée]cri|d[ée]velopp|propos|sugg[ée]r|transmi|` +
  r`inspir|port|soutenu|demand|recommand|pr[ée]conis|souhait|relay|appuy|formul|d[ée]fendu|co[-‑ ]?sign|imagin|pens|` +
  r`r[ée]alis|discut|[ée]chang|partag|issu|tir|repri|sollicit|initi|remont|fourni|adress|souffl)\w*`;
const AVEC_OU_PAR =
  r`(?:(?:en|dans le cadre d['’]une?|[ée]troitement|conjointement|directement|notamment|largement|initialement|[àa])\s+)*` +
  r`(?:(?:lien|[ée]troite|collaboration|partenariat|concertation|coordination|relation|commun|dialogue|consultation|coop[ée]ration)\s+)*` +
  r`(?:[ée]troite\s+)?(?:avec|par|aupr[èe]s)\b`;
const DE = r`(?:de|des|du|d['’])`;

const AMORCE = motif(
  [
    PARTICIPE + r`\s+(?:\w+\s+){0,3}?` + AVEC_OU_PAR,
    r`issue?s?\s+(?:\w+\s+){0,2}?${DE}`,
    r`fruit\s+${DE}`,
    r`[àa] l['’]\s*(?:initiative|invitation)\s+${DE}`,
    r`[àa] la (?:demande|suggestion|suite)\s+${DE}`,
    r`sur (?:une? |la )?(?:proposition|suggestion|recommandation|demande|initiative)\s+${DE}`,
    r`(?:reprend|reprenant|reprise|traduit|traduisant|relaie|relaye|transcrit|s['’]\s*inspire|inspir[ée]e?|s['’]\s*appuie|correspond|r[ée]pond|` +
      r`fait suite|fait [ée]cho|porte)\s+(?:\w+['’]?\s*){0,6}?(?:proposition|recommandation|pr[ée]conisation|demande|suggestion|travaux|travail|` +
      r`contribution|revendication|amendement|r[ée]daction|plaidoyer|propos[ée]e?s?|livre blanc|manifeste)`,
    r`(?:en|[ée]troite)\s+(?:[ée]troite\s+)?(?:lien|collaboration|partenariat|concertation|coordination|coop[ée]ration)\s+(?:\w+\s+)?avec`,
    r`(?:avec|gr[âa]ce [àa]) (?:l['’]\s*(?:appui|aide|expertise|concours|accompagnement)|le (?:concours|soutien)|la (?:collaboration|contribution|participation))\s+${DE}`,
    r`(?:suite|r[ée]ponse) (?:[àa]|aux?) (?:\w+['’]?\s*){0,4}?(?:[ée]changes?|audition|demande|sollicitation|alerte|proposition|travaux|rencontre)`,
    r`remerci\w+`,
  ].join('|'),
  'i',
);

/** La phrase parle de l'amendement, en le nommant ou en commençant par lui. */
const PARLE_DE_LUI = motif(
  r`\b(?:sous[-‑ ]?amendements?|amendements?|r[ée]daction|proposition|dispositif|disposition|mesure|article additionnel|pr[ée]sente? (?:mesure|disposition|proposition))\b`,
  'i',
);
const COMMENCE_PAR_LUI = motif(
  r`^\W*(?:il|elle|celui|celle|ce(?:tte)?|ces|${PARTICIPE}|en (?:lien|collaboration|partenariat|concertation)|[àa] l['’]|sur (?:une |la )?proposition|source|remerci)`,
  'i',
);
/** Sans une de ces racines, aucune amorce ne passe : écarte d'emblée presque tout le corpus. */
const RACINE = /avec|par |issu|fruit|initiative|demande|suggestion|proposition|recommandation|conisation|travaux|contribution|revendication|inspir|remerci|plaidoyer|manifeste|suite |ponse /i;

const ABREVIATION = motif(r`\b(?:M|MM|Mme|Mmes|art|al|cf|n|no|St|Ste|etc|R|L|D|p)\.\s`, 'g');
/** Tient la place du point d'une abréviation, qui ne finit pas la phrase. */
const POINT_GARDE = '\u2024';

export function decouperEnPhrases(texte: string): string[] {
  return texte
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/\u2011/g, '-')
    .replace(ABREVIATION, (a) => a.replace('.', POINT_GARDE))
    .split(/\n+|(?<=[.!?]|(?<!&#?\w{2,6});)\s+(?=[A-ZÀ-Ý«])/u)
    .map((p) => p.replace(/\s+/g, ' ').replaceAll(POINT_GARDE, '.').trim())
    .filter((p) => p !== '');
}

/** Les phrases d'un exposé qui disent d'où vient l'amendement, dans l'ordre, sans répétition. */
export function phrasesDOrigine(expose: string): string[] {
  if (!RACINE.test(expose)) return [];
  return [...new Set(decouperEnPhrases(expose))].filter(
    (p) => p.length >= 18 && p.length <= 1500 && RACINE.test(p) && (PARLE_DE_LUI.test(p) || COMMENCE_PAR_LUI.test(p)) && AMORCE.test(p),
  );
}

// -----------------------------------------------------------------------------
// 2. Ce que la phrase nomme
// -----------------------------------------------------------------------------

const SUJET =
  r`(?:(?:sous[- ]?)?amendements?(?: [a-zà-ÿ'’-]+){0,3}?|r[ée]daction|proposition|dispositif|disposition|mesure|article additionnel|` +
  r`\b(?:il|elle|celui[- ]ci|celle[- ]ci|ce dernier|cette derni[èe]re|qui|et|texte)\b)`;
/** Entre le sujet et le participe : des mots de liaison, jamais un verbe d'action. */
const ENTRE =
  r`(?:[\s,()–-]+(?!(?:vise|propose|permet|pr[ée]voit|supprime|cr[ée]e|modifie|vient|demande|souhaite|introduit|[ée]tend|int[èe]gre|` +
  r`garantit|instaure|pr[ée]cise|tend|entend|r[ée]tablit|ajoute|porte sur|n['’]|ne)\b)[\wà-ÿ'’°-]+){0,14}?[\s,()–-]+`;
const VERBE =
  r`(?:co[- ]?)?(?:travaill[ée]e?s?|[ée]labor[ée]e?s?|r[ée]dig[ée]e?s?|construite?s?|con[çc]ue?s?|pr[ée]par[ée]e?s?|[ée]crite?s?|` +
  r`d[ée]velopp[ée]e?s?|propos[ée]e?s?|sugg[ée]r[ée]e?s?|transmis(?:e|es)?|inspir[ée]e?s?|port[ée]e?s?|soutenue?s?|demand[ée]e?s?|` +
  r`recommand[ée]e?s?|pr[ée]conis[ée]e?s?|souhait[ée]e?s?|relay[ée]e?s?|appuy[ée]e?s?|formul[ée]e?s?|d[ée]fendue?s?|imagin[ée]e?s?|` +
  r`pens[ée]e?s?|r[ée]alis[ée]e?s?|discut[ée]e?s?|[ée]chang[ée]e?s?|partag[ée]e?s?|initi[ée]e?s?|remont[ée]e?s?|fournie?s?|adress[ée]e?s?|` +
  r`souffl[ée]e?s?|d[ée]pos[ée]e?s?|pr[ée]sent[ée]e?s?|issue?s?|co-?construite?s?|valid[ée]e?s?|r[ée]fl[ée]chie?s?|[ée]tablie?s?|co-?sign[ée]e?s?)`;
const ADVERBE =
  r`(?:\s+(?:conjointement|directement|[ée]troitement|notamment|largement|initialement|collectivement|en commun|ensemble|avec attention|` +
  r`main dans la main|et (?:\w+)|de concert|en amont|sp[ée]cifiquement|entre autres))*`;
const EN_LIEN_AVEC =
  r`(?:en|dans le cadre d['’]une?)\s+(?:[ée]troite?\s+|parfaite?\s+)?(?:lien|collaboration|partenariat|concertation|coordination|relation|consultation|` +
  r`coop[ée]ration|accord|dialogue|commun)(?:\s+[ée]troite?)?\s+avec`;
const TRAVAUX =
  r`(?:propositions?|recommandations?|pr[ée]conisations?|demandes?|suggestions?|travaux|travail|contributions?|revendications?|[ée]changes?|` +
  r`auditions?|r[ée]flexions?|concertations?|consultations?|discussions?|rencontres?|amendements?|r[ée]dactions?|plaidoyers?|livre blanc|manifeste|` +
  r`rapport|sollicitations?|alertes?|observations?|constats?|collaborations?|partenariats?|analyses?|remont[ée]es?(?: de terrain)?)`;
const EPITHETE =
  r`(?:\s+(?:[a-zà-ÿ]+[ée]e?s?|communes?|r[ée]centes?|formelles?|men[ée]e?s?|approfondie?s?|r[ée]gulie?re?s?|communs?|conjoints?|constructifs?|n°? ?\d+))*`;

type Forme = 'participe' | 'participe_tete' | 'lien' | 'initiative' | 'travaux' | 'issu_direct' | 'appui';

/** Les sept tournures, dans l'ordre où elles sont essayées. `m` : tout ce qui suit l'amorce. */
const FORMES: ReadonlyArray<{ forme: Forme; motif: RegExp }> = (
  [
    // travaillé, proposé, transmis… avec X, par X
    ['participe', r`${SUJET}${ENTRE}${VERBE}${ADVERBE}\s+(?:${EN_LIEN_AVEC}|avec|par)\s+(?<m>.+)`],
    ['participe_tete', r`^\W*(?:${VERBE})${ADVERBE}\s+(?:${EN_LIEN_AVEC}|avec|par)\s+(?<m>.+)`],
    // amendement […] en lien avec X
    ['lien', r`(?:sous[- ]?)?(?:amendements?|r[ée]daction)${ENTRE}${EN_LIEN_AVEC}\s+(?<m>.+)`],
    // à l'initiative de, sur proposition de, à la demande de X
    [
      'initiative',
      r`${SUJET}${ENTRE}(?:[àa] l['’]\s*initiative|[àa] la (?:demande|suggestion)|sur (?:une? |la )?(?:proposition|suggestion|recommandation|demande|initiative))` +
        r`(?: conjointe| commune)?\s+(?<m>${DE}.+)`,
    ],
    // issu, fruit, inspiré, reprend… les travaux de X
    [
      'travaux',
      r`${SUJET}${ENTRE}(?:issue?s?|fruit|r[ée]sultat|inspir[ée]e?s?|s['’]\s*inspire|reprend|reprenant|traduit|traduisant|relaie|relaye|transcrit|r[ée]pond|` +
        r`fait suite|fait [ée]cho|s['’]\s*appuie|correspond|porte|repris)\s+(?:[\wà-ÿ'’°-]+\s+){0,5}?(?:d['’]|l['’])?${TRAVAUX}${EPITHETE}\s+(?:${VERBE}\s+)?` +
        r`(?<m>(?:${DE}|avec|par|aupr[èe]s)\s*.+)`,
    ],
    ['issu_direct', r`${SUJET}${ENTRE}(?:issue?s?)\s+(?<m>${DE}.+)`],
    [
      'appui',
      r`${SUJET}${ENTRE}(?:avec|gr[âa]ce [àa]) (?:l['’]\s*(?:appui|aide|expertise|concours|accompagnement)|le (?:concours|soutien)|` +
        r`la (?:collaboration|contribution|participation))\s+(?<m>${DE}.+)`,
    ],
  ] as const
).map(([forme, source]) => ({ forme, motif: motif(source, 'i') }));

/** « L'amendement n° 2670, travaillé avec X, proposait déjà » : X est la source d'un autre amendement. */
const AUTRE_AMENDEMENT = motif(r`(?:\b[lL]['’]\s*|\b[uU]n\s+)(?:sous[- ]?)?amendement\s+(?:n(?:°|o\b|\.)\s*|num[ée]ro\s+)?(?:[A-Z]{1,4}[- ]?){0,2}\d`);
/** « À la différence de l'amendement proposé par X, il est proposé ici… » */
const COMPARE_A_UN_AUTRE = motif(r`^\W*(?:[àa] la diff[ée]rence|contrairement|[àa] l['’]inverse)\s+(?:de |d['’]|[àa] )(?:l['’]|un\s+)amendement`, 'i');
const CET_AMENDEMENT = motif(r`\b(?:cet|ce|pr[ée]sent|notre)\s+(?:sous[- ]?)?amendement`, 'i');
/** « médecins nommés sur proposition de X », « association créée à l'initiative de X » : X n'a pas proposé l'amendement. */
const NOMME_OU_CREE = motif(
  r`\b(?:nomm|d[ée]sign|cr[ée]|fond|lanc|constitu)[ée]e?s?(?:\s+en\s+\d{4})?\s*,?\s+(?:[àa] l['’]\s*initiative|[àa] la (?:demande|suggestion)|sur (?:une? |la )?(?:proposition|recommandation|demande|initiative))`,
  'i',
);

/** Là où s'arrête le nom : ponctuation, relative, « afin de », « vise à »… */
const FIN = motif(
  r`[;:.!?«»"“”]|\s[–—-]\s|,?\s+(?:qui|que|dont|afin|visant|vise(?:nt)?|permet\w*|concernant|propose(?:nt)?|a pour|ont pour|est\b|sont\b|` +
    r`souhaite(?:nt)?|demande(?:nt)?|entend\w*|tend\b|cherche|pr[ée]voit|consiste|en vue|lors\b|dans (?:le|la|l['’]|un|une|sa|son|leur|ses)\b|sur (?:la|le|les|l['’]|un|une|ce)\b|` +
    r`pour\s+(?:que\b|[a-zà-ÿ'’]+(?:er|ir|re)\b|une?\b|la\b|le\b|l['’]|les\b)|s['’]inscrit|a [ée]t[ée]|ont [ée]t[ée]|ainsi (?:qu['’]il|que le pr)|il s['’]agit|cet amendement|ce sous|le pr[ée]sent|` +
    r`instaure|introduit|supprime|modifie|pr[ée]cise|cr[ée]e\b|[ée]tend\b|r[ée]tablit|ajoute|porte\b|reprend|r[ée]pond|int[èe]gre|car\b|mais\b|` +
    r`(?:cr[ée]|fond|lanc)[ée]e?s?(?:\s+en\s+\d{4})?\s*,?\s+(?:[àa] l['’]\s*initiative|par)\b|` +
    r`et (?:faisant|vise\w*|propose\w*|permet\w*|d[ée]pos[ée]\w*|adopt[ée]\w*|a |ayant)|tout en|adopt[ée]\w*|d[ée]pos[ée]\w*|publi[ée]\w*|relati(?:f|ve)s?\b|remis\b|compl[èe]te|garantit|` +
    r`en (?:pr[ée]voyant|permettant|proposant|ajoutant|supprimant|faisant)|` +
    r`rappelle|sugg[èe]re|inscrit|ouvre|fixe|limite|renforce|clarifie|assure|insiste|appelle|transpose|exclut|oblige|autorise|substitue|remplace|corrige|adapte|aligne|maintient|r[ée]affirme|encadre|interdit|facilite)\b`,
  'gi',
);
/** Un nom d'organisation contient souvent « pour le » : « Fondation pour le Logement ». */
const TETE_DE_NOM = motif(
  r`(?:fondation|union|alliance|association|comit[ée]|collectif|ligue|soci[ée]t[ée]|f[ée]d[ée]ration|syndicat|institut|conseil|r[ée]seau|` +
    r`coalition|agence|mouvement|plateforme|observatoire|centre|groupement|agir|ensemble|haute autorit[ée]|coordination|fonds|initiative|` +
    r`sociale|nationale?|fran[çc]aise?|interprofession\w*|europ[ée]enne?)\s*$`,
  'i',
);
const POUR = motif(r`^\s*(?:pour|dans|sur|en vue)\b`, 'i');

/** Coupe à la première fin qui ne prolonge pas un nom d'organisation. `connus` : place des noms du dictionnaire, jamais coupés. */
function jusquaLaFin(suite: string, connus: ReadonlyArray<readonly [debut: number, fin: number]> = []): string {
  for (const fin of suite.matchAll(FIN)) {
    if (connus.some(([a, b]) => a < fin.index && fin.index < b)) continue;
    if (POUR.test(fin[0]) && TETE_DE_NOM.test(suite.slice(0, fin.index))) continue;
    return suite.slice(0, fin.index);
  }
  return suite;
}

const RELATIONS: ReadonlyArray<{ relation: Relation; motif: RegExp }> = [
  { relation: 'soutenu', motif: /^(?:souten|appuy|salu|port[ée]|d[ée]fend|co-?sign)/i },
  { relation: 'demande', motif: /^(?:demand|souhait|recommand|pr[ée]conis|revendic|r[ée]pond|alert|sollicit)/i },
];
const MOT_DE_L_AMORCE = motif(
  r`\b(?:travaill|[ée]labor|r[ée]dig|co-?|construi|con[çc]u|pr[ée]par|[ée]cri|propos|sugg[ée]r|transmi|inspir|souten|appuy|salu|port[ée]|d[ée]fend|demand|souhait|` +
    r`recommand|pr[ée]conis|revendic|r[ée]pond|alert|sollicit|issu|reprend|d[ée]pos|fruit|initiative|formul|[ée]chang|discu)\w*`,
  'gi',
);

/** Ce que l'amorce dit du lien. Travailler le texte ensemble l'emporte sur le soutenir ou le demander. */
function relationDe(amorce: string): Relation {
  const mots = amorce.match(MOT_DE_L_AMORCE) ?? [''];
  const forts = mots.filter((m) => !/^(?:formul|exprim)/i.test(m));
  if (/issu|inspir|reprend|travaill|r[ée]dig|[ée]labor/i.test(mots.slice(-3).join(' '))) return 'source';
  const dernier = (forts.length > 0 ? forts : mots).at(-1)!;
  return RELATIONS.find((x) => x.motif.test(dernier))?.relation ?? 'source';
}

const LIEU =
  'Ain|Aisne|Allier|Ardèche|Ardennes|Ariège|Aube|Aude|Aveyron|Calvados|Cantal|Charente|Cher|Corrèze|Corse|Côte|Côtes|Creuse|Dordogne|Doubs|Drôme|Eure|Finistère|Gard|' +
  'Garonne|Haute|Hautes|Hauts|Gers|Gironde|Hérault|Ille|Indre|Isère|Jura|Landes|Loir|Loire|Loiret|Lot|Lozère|Maine|Manche|Marne|Mayenne|Meurthe|Meuse|Morbihan|Moselle|Nièvre|' +
  'Nord|Oise|Orne|Pas|Puy|Pyrénées|Rhin|Rhône|Saône|Sarthe|Savoie|Seine|Yvelines|Deux|Somme|Tarn|Var|Vaucluse|Vendée|Vienne|Vosges|Yonne|Essonne|Val|Guadeloupe|Martinique|Guyane|' +
  'Réunion|Mayotte|Bas|Alsace|Aquitaine|Auvergne|Bourgogne|Bretagne|Centre|Champagne|Grand|Languedoc|Limousin|Lorraine|Normandie|Nouvelle|Occitanie|Provence|Pays|PACA|Paris|Ile|Île|Franche|Alpes|Bouches|Lyon|Belfort';
/** Le nom est suivi d'un lieu : « CAPEB Mayotte », « FDSEA 45 », « UNICEM) Occitanie ». */
const SUITE_LOCALE = motif(
  r`^\s*(?:de construction\s*)?\)?\s*(?:\([^)]*\)\s*)?(?:(?:de [lL]a|de l['’]|du|des|de|d['’]|en|à)\s*)?(?:(?:${LIEU})\b|\d{2,3}\b)`,
);
/** Le reste du lieu : « -et-Loire », « -Rhône-Alpes », « de Marne ». */
const FIN_DU_LIEU = motif(r`^(?:[-\s](?:(?:et|de|du|des|la|le|en|sur)[-\s]|[ld]['’])*\p{Lu}\p{L}+)*`);

/** Le lieu vient avant le nom : « l'antenne Bretagne de l'Association… », « la section régionale Bourgogne du syndicat… ». */
const ANTENNE_AVANT = motif(
  r`\b(?:section|antenne|d[ée]l[ée]gation|branche|comit[ée]|f[ée]d[ée]ration|union|coordination)\s+(?:(?:r[ée]gionale?|d[ée]partementale?|locale?|territoriale?)\b[^,;()|]{0,40}?|` +
    r`(?:de\s+|du\s+|d['’])?(?:${LIEU})\b[^,;()|]{0,30}?)\s(?:de la|de l['’]|des|du|de|d['’])\s*(?:(?:syndicat|association|organisation|f[ée]d[ée]ration)(?:\s+[a-zà-ÿ]+)?\s+)?$`,
);

/** Sans accents ni apostrophe courbe, à longueur constante : les positions restent valables. */
function aplatir(texte: string): string {
  let plat = '';
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i]!;
    if (c === '’') plat += "'";
    else if (c === '‑' || c === '–') plat += '-';
    else if (c === '\u00a0') plat += ' ';
    else plat += c < '\u0080' ? c : c.normalize('NFD')[0];
  }
  return plat;
}

const ENTITES: Record<string, string> = { '&amp;': '&', '&nbsp;': '\u00a0', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decoder = (texte: string): string => texte.replace(/&(?:amp|nbsp|lt|gt|quot|#39);/g, (e) => ENTITES[e]!);

/** Du lien le plus direct au plus lointain : ce que l'amendement garde quand deux phrases citent la même organisation. */
export const RELATIONS_PAR_FORCE: readonly Relation[] = ['source', 'demande', 'soutenu'];

export interface ActeurConnu {
  id: string;
  nom: string;
  /** Façons relues d'écrire son nom. */
  ecritures: readonly string[];
}

/** Phrase relue où l'organisation est nommée sans être la source. `acteur` nul : aucune ne l'est. */
export interface Ecart {
  phrase: string;
  acteur: string | null;
}

export interface Citation {
  acteurId: string;
  relation: Relation;
  /** Antenne locale : son nom tel qu'écrit. Jamais reliée à l'organisation nationale. */
  antenne: string | null;
}

export interface Lecture {
  citations: Citation[];
  /** Noms qui suivent l'amorce et ne sont pas au dictionnaire, tels qu'écrits. */
  inconnus: string[];
}

const SER = 'syndicat-des-energies-renouvelables-ser';
const UNAF_FAMILLES = 'unaf';
const SMA_MUSIQUES = 'sma-musiques-actuelles';
const MOUVEMENT_ASSOCIATIF = 'mouvement-associatif';

/** L'exposé parle d'une autre organisation de même sigle. `devient` nul : elle n'est pas de celles qu'on cite (régulateur, établissement public). */
const SIGLES_PARTAGES: ReadonlyArray<{ acteur: string; si: RegExp; sauf: RegExp; devient: string | null }> = [
  // FAS : la Fédération des ascenseurs.
  { acteur: 'federation-des-acteurs-de-la-solidarite', si: /ascenseur/i, sauf: /solidarit/i, devient: 'federation-des-ascenseurs' },
  // AMF : l'Autorité des marchés financiers.
  {
    acteur: 'association-des-maires-de-france-amf',
    si: /march[ée]s financiers|\bADLC\b|\bACPR\b|actifs num[ée]riques|soci[ée]t[ée]s cot[ée]es/i,
    sauf: /\bmaires\b|intercommunalit/i,
    devient: null,
  },
  // ADLC : l'Autorité de la concurrence, et non les loueurs de véhicules à double commande.
  { acteur: 'adlc', si: /concurrence/i, sauf: /double[- ]commande/i, devient: null },
  // CNL : le Centre national du livre, et non la Confédération nationale du logement.
  { acteur: 'cnl', si: /\blivres?\b|librair/i, sauf: /logement|locatai/i, devient: null },
];
const UNAF_APICULTEURS = 'union-nationale-de-l-apiculture-francaise';

/** Début de phrase sur lequel un écart se reconnaît : la fin varie d'un exposé à l'autre. */
const debutDePhrase = (phrase: string): string => suiteDeMots(phrase).trim().slice(0, 160);

/** Lit les phrases d'origine avec un dictionnaire donné. */
export class Lecteur {
  private readonly longs = new Map<string, string>();
  private readonly sigles = new Map<string, string>();
  private readonly motifs: ReadonlyArray<{ noms: Map<string, string>; motif: RegExp; casseLibre: boolean }>;
  private readonly noms: ReadonlyMap<string, string>;
  private readonly ecarts: ReadonlySet<string>;
  private readonly lues = new Map<string, Lecture>();

  constructor(acteurs: readonly ActeurConnu[], ecarts: readonly Ecart[]) {
    this.noms = new Map(acteurs.map((a) => [a.id, suiteDeMots(a.nom)]));
    // Un sigle ou un nom court se reconnaît à sa casse (« SER », « AIDES ») ; un nom long, non.
    for (const { texte, acteurId } of acteurs.flatMap((a) => a.ecritures.map((texte) => ({ texte, acteurId: a.id })))) {
      const plat = aplatir(texte);
      const long = plat.trim().split(/\s+/).length > 1 || plat.length > 14;
      const [noms, cle] = long ? [this.longs, plat.toLowerCase()] : [this.sigles, plat];
      const autre = noms.get(cle);
      if (autre && autre !== acteurId) throw new Error(`« ${texte} » désigne deux acteurs : ${autre} et ${acteurId}`);
      noms.set(cle, acteurId);
    }
    const unDe = (noms: Map<string, string>): RegExp =>
      motif(
        r`(?<![\w&-])(?:${
          // Le plus long d'abord : « CFDT Cadres » avant « CFDT ».
          [...noms.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\/]/g, r`\$&`).replace(/\s+/g, r`\s+`)).join('|') || '(?!)'
        })(?![\w&]|-[A-Za-z])`,
        'g',
      );
    this.motifs = [
      { noms: this.longs, motif: unDe(this.longs), casseLibre: true },
      { noms: this.sigles, motif: unDe(this.sigles), casseLibre: false },
    ];
    this.ecarts = new Set(ecarts.map((e) => `${debutDePhrase(e.phrase)}|${e.acteur ?? '*'}`));
  }

  /**
   * Un sigle partagé par deux organisations, quand c'est le reste de l'exposé qui
   * dit laquelle. À appliquer après `lire`, qui ne voit que la phrase.
   */
  selonLExpose(citations: readonly Citation[], expose: string): Citation[] {
    return citations.flatMap((c) => {
      const autre = SIGLES_PARTAGES.find((x) => x.acteur === c.acteurId && x.si.test(expose) && !x.sauf.test(expose));
      if (!autre) return [c];
      return autre.devient && this.noms.has(autre.devient) ? [{ ...c, acteurId: autre.devient }] : [];
    });
  }

  /** Une même phrase revient sur des dizaines d'amendements : elle n'est lue qu'une fois. */
  lire(phrase: string): Lecture {
    let lecture = this.lues.get(phrase);
    if (!lecture) this.lues.set(phrase, (lecture = this.analyser(phrase)));
    return lecture;
  }

  private analyser(phrase: string): Lecture {
    const p = decoder(phrase);
    const trouves = new Map<string, Citation>();
    const inconnus = new Set<string>();
    for (const { forme, motif: tournure } of FORMES) {
      const m = tournure.exec(p);
      const suite = m?.groups?.m;
      if (!m || !suite) continue;
      const avant = p.slice(0, p.length - suite.length);
      if (COMPARE_A_UN_AUTRE.test(p) || (AUTRE_AMENDEMENT.test(avant) && !CET_AMENDEMENT.test(avant))) continue;
      const amorce = avant.slice(m.index);
      if (forme === 'initiative' && NOMME_OU_CREE.test(amorce)) continue;
      // La ponctuation d'une parenthèse ne finit pas le nom.
      const lisible = suite.slice(0, 700).replace(/\([^)]*\)/g, (par) => par.replace(/[;:.!?«»–]/g, ','));
      const portee = jusquaLaFin(lisible, this.placesDesNomsLongs(lisible));
      const plat = aplatir(portee);
      const minuscules = plat.toLowerCase();
      const pris: Array<[debut: number, fin: number]> = [];
      for (const { noms, motif: nom, casseLibre } of this.motifs) {
        for (const z of (casseLibre ? minuscules : plat).matchAll(nom)) {
          const [debut, fin] = [z.index, z.index + z[0].length];
          if (pris.some(([a, b]) => a < fin && debut < b)) continue;
          pris.push([debut, fin]);
          const acteurId = noms.get(casseLibre ? z[0].replace(/\s+/g, ' ') : z[0])!;
          if (trouves.has(acteurId)) continue;
          const antenne = nomDAntenne(suite, portee, debut, fin);
          // « Prom'Haies Nouvelle-Aquitaine » est l'acteur lui-même, pas son antenne.
          const cEstLui = antenne !== null && suiteDeMots(antenne) === this.noms.get(acteurId);
          trouves.set(acteurId, { acteurId, relation: relationDe(amorce), antenne: cEstLui ? null : antenne });
        }
      }
      let reste = portee;
      for (const [a, b] of pris) reste = reste.slice(0, a) + RECONNU.repeat(b - a) + reste.slice(b);
      for (const nom of enumeration(reste, forme)) inconnus.add(nom);
    }
    this.departager(p, trouves);
    const debut = debutDePhrase(phrase);
    const citations = this.ecarts.has(`${debut}|*`) ? [] : [...trouves.values()].filter((c) => !this.ecarts.has(`${debut}|${c.acteurId}`));
    return { citations, inconnus: [...inconnus] };
  }

  /** « Association pour la recherche sur la SLA » : « sur la » n'y finit pas le nom. */
  private placesDesNomsLongs(texte: string): Array<[debut: number, fin: number]> {
    return [...aplatir(texte).toLowerCase().matchAll(this.motifs[0]!.motif)].map((z) => [z.index, z.index + z[0].length]);
  }

  /** Deux organisations, un même sigle : le reste de la phrase tranche. */
  private departager(phrase: string, trouves: Map<string, Citation>): void {
    // SER : aussi le groupe Socialiste, Écologiste et Républicain du Sénat.
    if (phrase.includes('SER') && /groupe|CRCE|GEST|s[ée]nat/i.test(phrase)) trouves.delete(SER);
    // SMA : aussi le Service militaire adapté, outre-mer.
    if (/LADOM|militaire/i.test(phrase)) trouves.delete(SMA_MUSIQUES);
    // « AVECsanté, mouvement associatif national » : un nom commun.
    if (/mouvement (?:national associatif|associatif national)/i.test(phrase)) trouves.delete(MOUVEMENT_ASSOCIATIF);
    // UNAF : les familles, ou les apiculteurs.
    const unaf = trouves.get(UNAF_FAMILLES);
    if (unaf && /apicult/i.test(phrase)) {
      trouves.delete(UNAF_FAMILLES);
      trouves.set(UNAF_APICULTEURS, { ...unaf, acteurId: UNAF_APICULTEURS });
    }
  }
}

function nomDAntenne(suite: string, portee: string, debut: number, fin: number): string | null {
  const avant = ANTENNE_AVANT.exec(portee.slice(0, debut));
  if (avant) return suite.slice(avant.index, fin);
  const lieu = SUITE_LOCALE.exec(portee.slice(fin));
  if (!lieu) return null;
  const jusquAu = fin + lieu[0].length;
  // Lu dans la suite entière : la portée s'arrête à « est », donc à « Grand Est ».
  const nom = suite.slice(debut, jusquAu) + FIN_DU_LIEU.exec(suite.slice(jusquAu))![0];
  // « (UNICEM) Occitanie » : le nom commence dans la parenthèse.
  return nom.includes('(') ? nom : nom.replace(/\)/g, '');
}

// -----------------------------------------------------------------------------
// 3. Les noms inconnus, pour relecture
// -----------------------------------------------------------------------------

/** Remplace, à longueur égale, un nom déjà reconnu : ce qui y reste collé n'est pas un autre nom. */
const RECONNU = '|';
const SEPARATEUR = r`\s*,\s*(?:et\s+|ainsi que\s+|puis\s+)?|\s+(?:ainsi qu(?:e|['’])|et (?:avec|par|notamment)|puis)\s*|\s*/\s*|\s+et\s+(?=\|)|(?<=\|)\s+et\s+`;
// « avec la FNSEA et les JA » coupe devant un article ; « Conseil national de la mer et
// des littoraux », non : après « avec » ou « par », un « et des » prolonge le nom.
const COUPE_AVEC = motif(SEPARATEUR + r`|\s+et\s+(?=(?:l[ae]\s|les\s|l['’]|d['’]Une))`);
const COUPE_DE = motif(SEPARATEUR + r`|\s+et\s+(?=(?:l[ae]\s|les\s|l['’]|du\s|des\s|de l|d['’]))`);
const FORMES_EN_DE: ReadonlySet<Forme> = new Set(['travaux', 'initiative', 'issu_direct', 'appui']);

const DETERMINANTS = motif(
  r`^(?:(?:avec|par|aupr[èe]s|notamment|et|de|des|du|d['’]|la|le|les|l['’]|aux?|un|une|plusieurs|nos|notre|leurs?|ses|entre autres|ainsi que|` +
    r`celles? de|ceux de|(?:les |des |l['’])?(?:repr[ée]sentants?|[ée]quipes?|services?|membres|acteurs|adh[ée]rents|responsables|professionnels|experts?|juristes) (?:de|des|du|d['’]))(?:\s+|(?<=['’])))+`,
  'i',
);
const TRAVAUX_DE = motif(
  r`^(?:(?:une?|la|les|des|l['’])\s+)?(?:propositions?|recommandations?|pr[ée]conisations?|demandes?|suggestions?|travaux|travail|contributions?|[ée]changes?|` +
    r`auditions?|r[ée]flexions?|concours|soutien|appui|expertise|aide|remont[ée]es?|plaidoyers?|revendications?|consultations?|concertations?|collaborations?|discussions?|` +
    r`rencontres?|sollicitations?|alertes?|analyses?|observations?|rapports?)\s+(?:[a-zà-ÿ]+\s+){0,2}?` +
    r`(?:de l['’]|de la|des|du|de|d['’]|par l['’]|par la|par les|par le|par|avec l['’]|avec la|avec les|avec le|avec)\s*`,
  'i',
);

/** Institutions, élus, groupes politiques, débris de phrase : pas des organisations à relire. */
const HORS_SUJET = new RegExp(
  '^(?:(?:le|la|les|l) )?(?:gouvernement|senat\\b|assemblee|parlement|groupes?\\b|collegues?|co rapporteu?r|rapporteu?r|depute|senat(?:eur|rice)|commissions?\\b|cmp\\b|minist|president|' +
    'conseil (?:d etat|constitutionnel|economique social)|cour (?:des|de)\\b|projet|proposition|loi\\b|article|alinea|code\\b|decret|directive|mission\\b|delegation|convention citoyenne|' +
    'socialistes|m$|mme\\b|m |union europeenne|etat\\b|premiere? |rapport|amendement|haut conseil|igas|igf|igedd|cese\\b|insee|autorite|defenseur|rn$|lfi|ps$|ecologiste|insoumis|' +
    'nouveau front|rassemblement national|union centriste|republicain|legislat|plf|pjl|ppl|cnc?dh|dgccrf|direction g|secretariat|marie |jean |charles |paragraphe|deuxieme|debats?|texte|' +
    'dispositif|seance|majorite|parti\\b|france insoumise|gauche|nfp|ondam|budget|rdse|crce|travaux|apporter|preserver|financer|sans |tout |plusieurs|nombreu|toute|chaque|celles|ceux|' +
    'aucun|aide\\b|region|ville de|initiative|expertise|ensemble de|droit |mise en|a l |dans |selon|comme |premier ministre|union des droites|bloc|ancien|ex |present|celui|cette|nous|' +
    'il |elle |on |ce |qui|annee|\\d)',
);

/** Un nom commence par une majuscule, ou par ce qu'est l'organisation : « collectif Vacataires ». */
const DEBUT_DE_NOM = motif(
  r`^(?:\p{Lu}|(?:association|agence|alliance|cabinet|centre|coalition|collectif|comit[ée]|conf[ée]d[ée]ration|conseil|coop[ée]rative|coordination|entreprise|f[ée]d[ée]ration|fondation|` +
    r`groupement|institut|intersyndicale|mouvement|mutuelle|observatoire|ONG|ordre|plateforme|r[ée]seau|soci[ée]t[ée]|syndicat|think tank|union|universit[ée])s?\s.*\p{Lu})`,
);
/** Coupé trop court pour désigner quelqu'un. */
const TROP_VAGUE = /^(?:(?:the|une?|l[ae]s?|d[eu]s?|et|ong|associations?|collectifs?|comites?|confederations?|conseil|entreprises?|federations?|fondation|france|groupement|national|nationale|permanent|reseau|societes?|syndicats?|transport|union|chambres?|bail|acteurs?) ?)+$/;

const sansBords = (t: string): string => t.replace(/^[\s'’"«»,;:\-–.“”]+|[\s'’"«»,;:\-–.“”]+$/g, '');

/** Les noms d'une énumération (« avec X, Y et Z »), tels qu'écrits. « et » ne coupe que devant un article. */
function enumeration(portee: string, forme: Forme): string[] {
  // Une parenthèse ne coupe pas : un sigle reste avec son nom, le reste s'en va.
  const texte = jusquaLaFin(
    portee.slice(0, 260).replace(/\s*\(([^)]*)\)/g, (_, dedans: string) => (dedans.length <= 25 && /[A-Z]{2}/.test(dedans) ? ` ⟨${dedans.trim()}⟩` : '')),
  );
  return texte.split(FORMES_EN_DE.has(forme) ? COUPE_DE : COUPE_AVEC).flatMap((morceau) => {
    if (morceau.includes(RECONNU)) return [];
    const nom = sansBords(
      sansBords(morceau.replace(/⟨/g, '(').replace(/⟩/g, ')')).replace(DETERMINANTS, '').replace(TRAVAUX_DE, '').replace(DETERMINANTS, ''),
    )
      .replace(/^\(([^()]*)\)?$/, '$1')
      .replace(/\s+(?:et|ou|la|le|les|de|des|du)$/, '');
    const mots = suiteDeMots(nom).trim();
    return mots.length > 1 && DEBUT_DE_NOM.test(nom) && !HORS_SUJET.test(mots) && !TROP_VAGUE.test(mots) ? [nom] : [];
  });
}
