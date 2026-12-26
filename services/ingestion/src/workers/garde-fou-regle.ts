// =============================================================================
// Quelles citations faire vérifier avant de les publier, et comment lire la réponse
// =============================================================================
//
// La règle (`citations-regle.ts`) lit des tournures et un dictionnaire. Elle se
// trompe surtout de deux façons : un sigle que deux organisations portent, une
// phrase qui parle d'autre chose que de l'amendement. Une citation nouvelle qui
// court l'un de ces risques attend l'avis de Mistral (`garde-fou-citations.ts`).
//
// Trois questions, mesurées le 26/12/2026 sur 109 vraies erreurs et des citations
// justes tirées au hasard (README de `sources/lobbying-preuves`) :
//  - sur la phrase : des champs à remplir, jamais « est-ce juste ? », à quoi le
//    modèle répond oui ;
//  - sur le sigle : « qui est-ce ? », SANS lui dire quelle organisation la règle a
//    retenue. Prévenu, il confirme (« la FAS » d'un texte sur les ascenseurs) ;
//  - s'il donne un autre nom : est-ce une autre organisation, ou la même, dont il a
//    mal développé le sigle ? Il connaît mal les moins connues.
//
// Fonctions pures, sans base ni réseau.
// =============================================================================

import { suiteDeMots } from '../utils/passage';

export interface OrganisationCitee {
  nom: string;
  ecritures: readonly string[];
  /** Au répertoire de la HATVP : nom et nom d'usage. */
  inscrite: { nom: string; nomUsage: string | null; secteurs: readonly string[] } | null;
}

export interface CitationAVerifier {
  phrase: string;
  relation: string;
  /** Nom d'une antenne locale, tel qu'écrit. */
  nomTelQuel: string | null;
  expose: string;
  dossier: string | null;
  organisation: OrganisationCitee;
}

export interface Risques {
  /** L'exposé n'écrit l'organisation que par ce sigle, tout en capitales. « Coorace » est un nom, pas un sigle. */
  sigle: string | null;
  /** La phrase n'est pas de la forme « cet amendement a été travaillé avec… », ou le nom y est sans majuscule. */
  phrase: boolean;
}

/** Même limite que le `Lecteur` : au-delà, un nom ne désigne guère qu'une organisation. */
const estCourt = (nom: string): boolean => nom.trim().split(/\s+/).length === 1 && nom.trim().length <= 14;

const VERBE =
  '(?:co[- ]?)?(?:travaill|[ée]labor|r[ée]dig|[ée]cri|construi|con[çc]u|propos|sugg[ée]r|inspir|transmi|pr[ée]par|port|souten|demand|recommand|d[ée]velopp|r[ée]alis|initi|relay|appuy|formul|souhait)[a-zà-ÿ]*';
const AMENDEMENT = "(?:(?:cet|ce|le|un|notre|mon|ces|nos|les)\\s+)?(?:pr[ée]sents?\\s+)?(?:sous[- ]?)?amendements?(?:\\s+(?:de repli|d['’]appel|de suppression|r[ée]dactionnel|de coordination))?";
const AVEC_OU_PAR = '(?:en\\s+(?:[a-zé]+\\s+)?(?:lien|collaboration|partenariat|concertation|coordination)\\s+(?:[a-zé]+\\s+)?)?(?:avec|par)';
/** « (Tel est l'objet du présent) amendement (a été) travaillé (en lien) avec » : rien d'autre entre le début et le nom. */
const PHRASE_CLASSIQUE = new RegExp(
  `^\\W*(?:(?:tel est|c['’]est)\\s+(?:l['’]|le\\s+)(?:objet|sens|objectif)\\s+(?:du|de)\\s+(?:(?:cet|ce)\\s+)?)?(?:(?:${AMENDEMENT}|il|celui-ci)[\\s,(–-]+(?:(?:a|ont)\\s+[ée]t[ée]\\s+|est\\s+|sont\\s+)?)?` +
    `(?:[a-zà-ÿ]+ment\\s+)?(?:${VERBE}(?:\\s+[a-zà-ÿ]+ment)?\\s+${AVEC_OU_PAR}|issue?s?\\s+(?:des?|du|d['’])\\s*(?:un\\s+|une\\s+|la\\s+|l['’])?(?:propositions?|travaux|travail|r[ée]flexions?|[ée]changes?|recommandations?|contributions?)?)(?![\\p{L}])`,
  'iu',
);

/** Le nom, tel que la phrase l'écrit : à la casse et aux espaces près, pour savoir s'il porte une majuscule. */
function formesDansLaPhrase(phrase: string, noms: readonly string[]): string[] {
  return noms.flatMap((n) => {
    const mots = n.match(/[\p{L}\p{N}]+/gu);
    if (!mots) return [];
    const motif = new RegExp(`(?<![\\p{L}\\p{N}])${mots.join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`, 'giu');
    return [...phrase.normalize('NFC').matchAll(motif)].map((m) => m[0]);
  });
}

export function risquesDe(c: Pick<CitationAVerifier, 'phrase' | 'expose' | 'organisation'>): Risques {
  const { nom, ecritures, inscrite } = c.organisation;
  const noms = [...new Set([nom, ...ecritures])];
  const expose = suiteDeMots(c.expose);
  const longs = [...noms, inscrite?.nom, inscrite?.nomUsage].filter((n): n is string => !!n && !estCourt(n));
  const courts = noms.filter(estCourt).filter((n) => new RegExp(`(?<![\\p{L}\\p{N}])${n.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(c.phrase));
  const ecritEnEntier = courts.some((n) => /\p{Ll}/u.test(n)) || longs.some((n) => suiteDeMots(n).trim() !== '' && expose.includes(suiteDeMots(n)));
  const formes = formesDansLaPhrase(c.phrase, noms);
  const sansMajuscule = formes.length > 0 && formes.every((f) => f === f.toLowerCase());
  return {
    sigle: ecritEnEntier ? null : (courts.sort((a, b) => b.length - a.length)[0] ?? null),
    // Ni nom entier ni sigle retrouvés : la règle a lu une forme que ce tri ne connaît pas.
    phrase: !PHRASE_CLASSIQUE.test(c.phrase) || sansMajuscule || (!ecritEnEntier && courts.length === 0),
  };
}

export const estARisque = (r: Risques): boolean => r.sigle !== null || r.phrase;

// -----------------------------------------------------------------------------
// Les deux questions
// -----------------------------------------------------------------------------

export const CONSIGNE_PHRASE = `Tu contrôles une information avant sa publication. Un programme a lu une phrase de l'exposé d'un amendement et en a tiré : « cette organisation est à l'origine de cet amendement, ou le soutient, ou l'a demandé ». Il ne regarde que la tournure de la phrase : il se trompe quand le sigle désigne quelqu'un d'autre, ou quand la phrase parle d'autre chose que de l'amendement. À toi de le vérifier, sans le croire sur parole.

Remplis les champs dans l'ordre, chacun d'après le texte :

- "sujet" : de quoi traite l'amendement, en 8 mots au plus.
- "nom_ecrit" : les mots exacts de la phrase qui nommeraient l'organisation.
- "qui" : qui ces mots désignent dans CET exposé. Si c'est un sigle, demande-toi quelles organisations, autorités ou établissements publics le portent, et laquelle va avec le sujet et avec les autres noms cités. Un nom écrit sans majuscule peut être un nom commun.
- "meme_organisation" : "oui" si c'est l'organisation indiquée, d'après son nom au registre et ses secteurs ; "non" si c'en est une autre, ou un nom commun ; "incertain" si le sujet n'a pas de rapport avec ses secteurs et que rien ne confirme.
- "objet" : les mots exacts qui disent ce qui a été travaillé, proposé, demandé ou soutenu (par exemple « cet amendement », « un de nos amendements au PLF », « l'article 14 », « cette étude »).
- "cet_amendement" : "oui" si cet objet est l'amendement dont voici l'exposé, sa rédaction, ou la mesure qu'il propose ; "non" si c'est un autre amendement, un article ou un texte déjà existant, un rapport, une étude, une nomination, un organisme, ou une idée citée au passage ; "incertain" sinon.
- "role" : "oui" si l'organisation en est la source, l'appui ou le demandeur, y compris « travaillé avec », « en lien avec », « répond à une demande de » ; "non" si elle est un argument, un exemple, une cible, ou si l'amendement s'en écarte ou s'y oppose.
- "antenne" : "oui" si la phrase accole à son nom une ville, un département ou une région, alors que "antenne_locale" est faux ; sinon "non".

La phrase peut nommer plusieurs organisations : ne juge que celle indiquée. Un registre abrège les noms et peut porter celui d'une antenne : ce n'est pas une différence. Le reste de l'exposé n'a pas à confirmer la phrase.

Réponds par ce seul objet JSON.`;

export const CONSIGNE_SIGLE = `On te donne l'exposé d'un amendement du Parlement français, une phrase de cet exposé et un sigle ou un nom court qui y figure. Dis quelle organisation il désigne ICI.

Un même sigle est souvent porté par plusieurs organisations : associations, syndicats, fédérations professionnelles, autorités publiques, établissements publics. Commence par en chercher plusieurs, y compris les moins connues, puis choisis d'après le métier, le public et le sujet précis dont parle l'exposé, et d'après les autres noms cités. La plus connue n'est pas toujours la bonne : une organisation qui travaille avec l'auteur sur un sujet technique est le plus souvent celle de ce métier.

Réponds par ce seul objet JSON : {"sujet": "métier ou sujet précis, 8 mots au plus", "possibles": ["nom complet", "…"], "retenue": "nom complet de celle désignée ici", "certitude": "haute" | "moyenne" | "faible"}. « haute » seulement si l'exposé lui-même l'établit.`;

export const CONSIGNE_DEPARTAGE = `On te donne l'exposé d'un amendement du Parlement français, une phrase de cet exposé et un sigle qui y figure. Deux lecteurs ne lui donnent pas le même nom : "a" et "b". L'un des deux peut avoir mal développé le sigle, ou les deux noms désignent deux organisations différentes qui le portent.

Remplis les champs dans l'ordre :
- "sujet" : le métier ou le sujet précis de l'amendement, en 8 mots au plus.
- "a_fait" et "b_fait" : ce que fait chacune, en 8 mots au plus.
- "meme" : "oui" si "a" et "b" sont la même organisation sous deux noms, ou si l'un des deux n'est qu'un mauvais développement du sigle de l'autre ; "non" si ce sont deux organisations différentes, qui existent toutes deux ; "incertain" sinon.
- "designee" : "a" ou "b", celle dont le métier est celui de l'amendement ; "les deux" si "meme" vaut "oui" ; "aucune" si ni l'une ni l'autre ne va avec le sujet.

Un registre abrège souvent les noms. Réponds par ce seul objet JSON.`;

const EXPOSE_MAX = 9_000;

/** L'exposé, réduit autour de la phrase s'il est trop long. */
function extrait(expose: string, phrase: string): string {
  if (expose.length <= EXPOSE_MAX) return expose;
  const place = Math.max(0, expose.indexOf(phrase.slice(0, 60)));
  const debut = Math.max(0, Math.min(place - EXPOSE_MAX / 2, expose.length - EXPOSE_MAX));
  return expose.slice(debut, debut + EXPOSE_MAX);
}

export function questionPhrase(c: CitationAVerifier): string {
  const { nom, inscrite } = c.organisation;
  return JSON.stringify({
    organisation: nom,
    nom_dans_le_registre: inscrite?.nom ?? null,
    nom_d_usage: inscrite?.nomUsage ?? null,
    secteurs: inscrite?.secteurs.join(', ') || null,
    antenne_locale: c.nomTelQuel !== null,
    nom_de_l_antenne: c.nomTelQuel,
    relation: c.relation,
    phrase: c.phrase,
    dossier: c.dossier,
    expose: extrait(c.expose, c.phrase),
  });
}

export const questionSigle = (c: CitationAVerifier, sigle: string): string => JSON.stringify({ sigle, phrase: c.phrase, expose: extrait(c.expose, c.phrase) });

/** `retenue` : le nom que le modèle a donné à l'aveugle. */
export function questionDepartage(c: CitationAVerifier, sigle: string, retenue: string): string {
  const { nom, inscrite } = c.organisation;
  const noms = [nom, inscrite?.nom, inscrite?.nomUsage].filter(Boolean).join(' / ');
  const a = inscrite && inscrite.secteurs.length > 0 ? `${noms} (secteurs déclarés : ${inscrite.secteurs.join(', ')})` : noms;
  return JSON.stringify({ sigle, phrase: c.phrase, a, b: retenue, expose: extrait(c.expose, c.phrase) });
}

// -----------------------------------------------------------------------------
// Lire les réponses
// -----------------------------------------------------------------------------

/** `null` : rien à redire. Sinon, ce qui empêche de publier. */
export type Objection = string | null;

/**
 * Les mots qui désignent l'amendement lui-même. Le modèle les recopie bien
 * (« ces indicateurs », « un de nos amendements au PLF »), mais répond parfois
 * « oui » quand même à la question suivante.
 */
const C_EST_L_AMENDEMENT = new RegExp(
  "^\\W*(?:(?:l['’]objet\\s+)?(?:du|de)\\s+)?(?:(?:cette|cet|ce|le|mon|notre|ces|les|l['’])\\s*)*(?:pr[ée]sents?\\s+)?(?:sous[- ]?)?amendements?(?!\\p{L})(?!\\s+(?:n[°o]|num[ée]ro|au\\s|aux\\s|d[ée]j[àa]\\s))" +
    '|^\\W*(?:cette|la|sa)\\s+(?:pr[ée]sente\\s+)?(?:r[ée]daction|proposition|mesure|disposition)\\W*$' +
    '|^\\W*(?:il|elle|celui-ci|(?:ce|le)\\s+(?:pr[ée]sent\\s+)?dispositif|ce texte)\\W*$',
  'iu',
);

/** « Cet amendement reprend la demande de X » : le modèle recopie ce que l'organisation apporte. À ne croire que s'il y voit l'amendement. */
const C_EST_SON_APPORT =
  /^\W*(?:(?:de|des|du|la|les|le|une?|l['’]|d['’]|ses|leurs?|cette|ces)\s*)*(?:demandes?|propositions?|travaux|[ée]changes?|recommandations?|pr[ée]conisations?|suggestions?|contributions?|r[ée]flexions?)(?!\p{L})/iu;

function objetJson(texte: string): Record<string, unknown> {
  const lu: unknown = JSON.parse(texte);
  if (typeof lu !== 'object' || lu === null || Array.isArray(lu)) throw new Error('Réponse sans objet JSON');
  return lu as Record<string, unknown>;
}
const champ = (o: Record<string, unknown>, nom: string): string => {
  const v = o[nom];
  if (typeof v !== 'string') throw new Error(`Réponse sans « ${nom} »`);
  return v.trim();
};

/** Lève une erreur si la réponse est incomplète : la citation reste à vérifier. */
export function lireReponsePhrase(texte: string): Objection {
  const r = objetJson(texte);
  const [meme, cet, role, antenne] = ['meme_organisation', 'cet_amendement', 'role', 'antenne'].map((n) => champ(r, n).toLowerCase());
  const objet = champ(r, 'objet');
  if (meme !== 'oui') return `le nom désignerait « ${champ(r, 'qui')} »`;
  if (cet !== 'oui' || !(C_EST_L_AMENDEMENT.test(objet) || C_EST_SON_APPORT.test(objet))) return `la phrase parlerait de « ${objet} », pas de l'amendement`;
  if (role !== 'oui') return "l'organisation ne serait ni la source, ni l'appui, ni le demandeur";
  if (antenne !== 'non') return 'la phrase nommerait une antenne locale';
  return null;
}

const MOTS_VIDES = new Set('a au aux d de des du en et l la le les pour sur'.split(' '));
/** Seuls, ils ne distinguent personne. */
const MOTS_COMMUNS = new Set('association collectif comite confederation conseil federation fondation france francais francaise groupe national nationale ong reseau societe syndicat union'.split(' '));
const motsDe = (nom: string): string[] => [...new Set(suiteDeMots(nom.replace(/\([^)]*\)/g, ' ')).trim().split(' ').filter((m) => m !== '' && !MOTS_VIDES.has(m)))];

/** Deux noms de la même organisation : tous les mots du plus court sont dans le plus long, et l'un d'eux la distingue. */
export function memeOrganisation(a: string, b: string): boolean {
  const [court, long] = [motsDe(a), motsDe(b)].sort((x, y) => x.length - y.length) as [string[], string[]];
  if (court.length === 0) return false;
  const propres = (mots: string[]) => mots.filter((m) => !MOTS_COMMUNS.has(m));
  if (court.length === 1) return propres(court).length === 1 && propres(long).join(' ') === court[0];
  return propres(court).length > 0 && court.every((m) => long.includes(m));
}

/** Le nom trouvé à l'aveugle est-il celui de l'organisation que la règle a retenue ? */
export function lireReponseSigle(texte: string, { nom, ecritures, inscrite }: OrganisationCitee): { objection: Objection; autreNom: string | null } {
  const r = objetJson(texte);
  const retenue = champ(r, 'retenue');
  // Le registre écrit plusieurs noms à la suite : « CONFEDERATION DE L'ARTISANAT… / CAPEB ».
  const noms = [nom, ...ecritures, ...[inscrite?.nom, inscrite?.nomUsage].flatMap((n) => n?.split(' / ') ?? [])];
  if (!noms.some((n) => memeOrganisation(n, retenue))) return { objection: `le sigle désignerait « ${retenue} »`, autreNom: retenue };
  return { objection: champ(r, 'certitude').toLowerCase() === 'haute' ? null : `le sigle désignerait bien « ${retenue} », sans certitude`, autreNom: null };
}

/** Le nom trouvé à l'aveugle diffère : autre organisation (`true`), ou la nôtre mal nommée (`false`) ? */
export function estUneAutre(texte: string): boolean {
  const r = objetJson(texte);
  const [meme, designee] = [champ(r, 'meme').toLowerCase(), champ(r, 'designee').toLowerCase()];
  return !((meme === 'oui' && designee === 'les deux') || (meme === 'non' && designee === 'a'));
}
