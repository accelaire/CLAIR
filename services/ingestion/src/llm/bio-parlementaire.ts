// =============================================================================
// Fiche IA d'un parlementaire : quand la régénérer, et quand la refuser
// =============================================================================
//
// Une fiche ne doit jamais rester en ligne une fois fausse. Jusqu'au 2026-10-11,
// seules les fiches neuves et 25 fiches tirées au sort chaque nuit parmi les
// élus en exercice étaient régénérées : un député devenu maire, un sénateur
// sorti ou un élu changé de groupe gardaient indéfiniment un texte au présent
// (« David Guiraud est un député français », sous le badge « Mandat terminé »).
//
// Deux pièces :
//
// - `signatureEditoriale` : l'empreinte des seuls faits qui, en changeant,
//   rendent le texte faux. La nuit, toute fiche dont l'empreinte diffère de
//   celle stockée est régénérée. Les statistiques d'activité n'y sont PAS : elles
//   bougent à chaque scrutin et feraient régénérer tout le parc chaque nuit. Le
//   prompt interdit donc de les citer, la page les affiche à jour.
// - `defautsBio` : les erreurs qu'une consigne ne suffit pas à empêcher et
//   qu'une regex sait voir (âge, durée qui court encore, chiffre d'activité,
//   mandat terminé au présent, rôle national ou mairie continue prêtés à un
//   ancien). Une fiche qui en porte n'est pas publiée.
// =============================================================================

import { computeContentHash } from './content-hash.js';
import { defautsDatesMandats, type DatesMandatsContexte } from './dates-mandats.js';
import { defautsPresidences, type FonctionsCommissionContexte } from './presidences-commission.js';
import { PROMPT_PARLEMENTAIRE_VERSION } from './prompts.js';

export interface SignatureEditorialeInput {
  nom: string;
  prenom: string;
  chambre: string;
  actif: boolean;
  groupe: string | null | undefined;
  commissionPermanente: string | null | undefined;
  circonscription: { departement: string | null; numero: number | null } | null | undefined;
  mandatsParlementaires: {
    chambre: string;
    legislature: number | null;
    mandature: number | null;
    dateDebut: Date;
    dateFin: Date | null;
  }[];
  /**
   * Postes ministériels et présidences (République, Assemblée, Sénat), par leur
   * identifiant source. Une entrée au gouvernement, un remaniement ou une sortie
   * font ainsi régénérer la fiche concernée, et elle seule.
   */
  fonctionsHorsChambre?: { uid: string; dateDebut: Date; dateFin: Date | null }[];
  /**
   * Mairie ou présidence locale en cours (`cle` de `mandats_locaux`, #198) : la
   * prendre ou la quitter fait régénérer la fiche. Sans date : le répertoire ne
   * donne que celle du mandat en cours.
   */
  fonctionsLocales?: { cle: string }[];
  /** Présidences de commission en cours (`presidencesEnCours`) : en changer périme la fiche. */
  presidencesCommission?: string[];
}

/**
 * Empreinte de ce que la fiche affirme sur la personne : son statut, sa chambre,
 * son groupe, sa commission, sa circonscription et ses mandats, plus la version
 * du prompt (une correction de consigne périme toutes les fiches écrites avant).
 *
 * Mandats en années seulement, comme dans le prompt : une date de fin corrigée
 * au jour près ne rend aucun texte faux.
 */
export function signatureEditoriale(p: SignatureEditorialeInput): string {
  // Tri total : un mandat scindé par une entrée au gouvernement donne deux
  // lignes de même date de début (Agnès Canayer, 2020-2024 et 2020-2026). Trié
  // sur la seule date, leur ordre restait celui de la requête, et la sélection
  // nocturne, sans ORDER BY, voyait une autre empreinte que l'écriture : la
  // fiche était retenue comme périmée puis sautée, chaque nuit.
  const mandats = p.mandatsParlementaires
    .map(m => ({
      debut: m.dateDebut.getTime(),
      cle: [
        m.chambre,
        m.legislature ?? m.mandature ?? '',
        m.dateDebut.getUTCFullYear(),
        m.dateFin?.getUTCFullYear() ?? '',
      ].join(':'),
    }))
    .sort((a, b) => a.debut - b.debut || (a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : 0))
    .map(m => m.cle)
    .join(',');
  // En années, comme les mandats. N'entre dans l'empreinte que s'il y en a :
  // l'empreinte des fiches sans poste ni présidence reste celle d'avant
  // (SPEC-BILAN-MINISTRE §14), et seules les fiches concernées se régénèrent.
  const fonctions = (p.fonctionsHorsChambre ?? [])
    .map(f => [f.uid, f.dateDebut.getUTCFullYear(), f.dateFin?.getUTCFullYear() ?? ''].join(':'))
    .sort()
    .join(',');
  const locales = (p.fonctionsLocales ?? []).map(f => f.cle).sort().join(',');
  const presidences = (p.presidencesCommission ?? []).join(',');
  return computeContentHash(
    `v${PROMPT_PARLEMENTAIRE_VERSION}`,
    p.nom,
    p.prenom,
    p.chambre,
    p.actif ? 'actif' : 'ancien',
    p.groupe,
    p.commissionPermanente,
    p.circonscription ? `${p.circonscription.departement ?? ''}-${p.circonscription.numero ?? ''}` : '',
    mandats,
    ...(fonctions ? [`fonctions:${fonctions}`] : []),
    ...(locales ? [`locales:${locales}`] : []),
    ...(presidences ? [`presidences:${presidences}`] : []),
  );
}

// -----------------------------------------------------------------------------
// Défauts détectables
// -----------------------------------------------------------------------------

// Nombres écrits en lettres que le modèle emploie pour un âge ou une durée
// (« depuis près de trente ans », « vingt-cinq ans »). « vingt-cinq » est
// attrapé par « cinq ans ».
const NOMBRES_EN_LETTRES =
  'deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente|quarante|cinquante|soixante|quelques|plusieurs';

const NOMBRE_D_ANS = `(?:\\d+|${NOMBRES_EN_LETTRES})[\\s\\u00a0-]+ans(?![\\p{L}])`;

// Âge : faux une fois sur deux à l'écriture (soustraction ratée), faux de toute
// façon un an plus tard. « à 32 ans », « À seulement 22 ans », « âgé de 81 ans »,
// « Antoine Armand est un homme politique français de 33 ans ». Mais pas « l'abaissement
// du droit de vote à 16 ans » (Louis Boyard) ni « la retraite à 60 ans ».
const AGE = new RegExp(
  `(?<!(?:vote|majorité|retraite|départ)\\s+)(?<![\\p{L}])à\\s+(?:seulement\\s+|peine\\s+|tout\\s+juste\\s+)?${NOMBRE_D_ANS}`
    + `|(?<![\\p{L}])âgée?s?\\s+de(?![\\p{L}])`
    + `|(?<![\\p{L}])(?:est|était)\\s+(?:un|une)\\s+[^.]{0,80}?(?<![\\p{L}])de\\s+${NOMBRE_D_ANS}`,
  'iu',
);

// Durée ouverte : « depuis plus de trente ans » est juste le jour de l'écriture
// et faux ensuite, comme un âge.
//
// Les durées de périodes closes (« sénateur pendant plus de vingt ans ») ne sont
// PAS refusées. Le prompt les déconseille, mais le modèle y revient même après
// trois essais (Alain Milon, 2004-2026, le 2026-10-11) : les refuser laissait
// en ligne une fiche bien plus fausse (« est un sénateur » pour un sortant).
const DUREE_OUVERTE = new RegExp(
  `(?<![\\p{L}])depuis\\s+(?:plus\\s+de\\s+|près\\s+de\\s+|presque\\s+|environ\\s+|bientôt\\s+)?${NOMBRE_D_ANS}`
    + "|(?<![\\p{L}])depuis\\s+(?:(?:plus|près)\\s+d['’]|presque\\s+|environ\\s+)?une\\s+(?:décennie|(?:dizaine|quinzaine|vingtaine|trentaine)\\s+d['’]années)",
  'iu',
);

const ROLES_AN = 'députée?s?';
const ROLES_SENAT = 'sénat(?:eur|eurs|rice|rices)';

// `\b` ignore les lettres accentuées en JavaScript, même avec le drapeau `u` :
// « député » suivi d'une espace n'y finit pas un mot. D'où les assertions
// `(?![\p{L}])` en fin de motif.

/** « est (un|une|l'un des)… <rôle> », au présent, sans « ancien » intercalé. */
function presentDeRole(roles: string): RegExp {
  return new RegExp(
    `\\b(?:est|reste|demeure)\\s+(?:actuellement\\s+|aujourd['’]hui\\s+|toujours\\s+|désormais\\s+)?`
      + `(?:un\\s+|une\\s+|l['’]une?\\s+des\\s+)?(?:${roles})(?![\\p{L}])`
      // « est un député puis sénateur », « député devenu sénateur » : un parcours.
      + `(?!\\s+(?:puis|devenue?s?)(?![\\p{L}]))`,
    'iu',
  );
}

/** « Sénateur du Rhône depuis 2017, il a siégé… » (Gilbert-Luc Devinaz) : « depuis » vaut encore aujourd'hui. */
const MANDAT_DEPUIS = new RegExp(`(?<=^|[.\\n]\\s*)(?:${ROLES_AN}|${ROLES_SENAT})(?![\\p{L}])[^.;,\\n]{0,80}\\sdepuis\\s+(?:\\p{L}+\\s+)?\\d{4}`, 'iu');

/** « siège à l'Assemblée », « siège au Sénat » : le verbe, pas « il a retrouvé son siège au Sénat ». */
function siegeDans(chambre: 'assemblee' | 'senat'): RegExp {
  return chambre === 'senat'
    ? /(?<!\b(?:son|leur|un)\s)\bsiège\s+(?:actuellement\s+|toujours\s+)?(?:au\s+Sénat|au\s+Palais\s+du\s+Luxembourg)/iu
    : /(?<!\b(?:son|leur|un)\s)\bsiège\s+(?:actuellement\s+|toujours\s+)?(?:à\s+l['’]Assemblée|au\s+Palais\s+Bourbon)/iu;
}

// Chiffres d'activité : périmés au scrutin suivant, et affichés à jour par la
// page. « 148 amendements », « dont 21 ont été adoptés », « 26 % » de présence.
const CHIFFRE_ACTIVITE = new RegExp(
  // Sauf un score électoral (« 1,67 % des suffrages »), qui ne périme pas :
  // faux positif sur la fiche de Jean-Louis Roumegas le 2026-10-11.
  '\\d[\\d\\s\\u00a0.,]*\\s?%(?!\\s*(?:des\\s+(?:suffrages|voix|exprimés|votants|inscrits)|aux\\s+(?:élections\\s+)?(?:régionales|départementales|municipales|législatives|européennes|sénatoriales|cantonales)))'
    + '|\\b\\d[\\d\\s\\u00a0]*\\s+(?:amendements?|votes?|scrutins?|interventions?|questions?|prises?\\s+de\\s+parole)\\b'
    + '|\\bdont\\s+\\d+\\s+(?:ont\\s+été\\s+)?adoptés?\\b',
  'iu',
);

// « Son taux de présence reste modéré » (Florence Joubert, 2026-12-28) : un chiffre
// d'activité sans le chiffre, périmé de la même façon, et un jugement sur l'assiduité.
const TAUX_COMMENTE =
  /(?<![\p{L}])(?:taux\s+de\s+(?:présence|participation|loyauté)|assidue?s?|assiduité|présence\s+(?:aux\s+scrutins\s+)?(?:modeste|modérée|limitée|faible|élevée))(?![\p{L}])/iu;

// Ancien parlementaire devenu maire (#198), deux erreurs relevées en prod le
// 2026-12-24 :
//
// - un rôle national au présent : « il est maire de Carcassonne, cumulant ainsi
//   des responsabilités locales et nationales ». Un cumul passé et borné (« il
//   cumule les deux mandats jusqu'en 2017 ») reste permis ;
const PERIODE_CLOSE = "(?:jusqu['’](?:en|à|au)|entre\\s+\\d{4}\\s+et|de\\s+\\d{4}\\s+à)(?![\\p{L}])"
  // « a été une figure du Rhône, cumulant des mandats locaux et nationaux » : au passé.
  + "|(?<![\\p{L}])a\\s+été\\s(?:(?!(?<![\\p{L}])est(?![\\p{L}]))[^.])*cumulant";
const ROLE_NATIONAL_ACTUEL = new RegExp(
  `(?<![^.])(?![^.]*(?:${PERIODE_CLOSE}))[^.]*?(?<![\\p{L}])`
    + '(?:cumul(?:e|ant)|conserv(?:e|ant)|gard(?:e|ant)|exerce\\s[^.]{0,40}parallèlement\\s+à)(?![\\p{L}])'
    + '[^.]*(?<![\\p{L}])(?:national(?:e|es)?|nationaux|parlementaires?)(?![\\p{L}])',
  'iu',
);
// - une mairie présentée comme continue : « maire de Tinchebray-Bocage, qu'il
//   occupe sans discontinuer depuis 2008 », pour un maire de 2008 à 2017 puis de
//   nouveau en 2026. Le répertoire ne donne que le début du mandat en cours, et
//   la loi interdit depuis 2017 d'être à la fois maire et parlementaire.
const MAIRIE_CONTINUE = new RegExp(
  '(?<![\\p{L}])maire(?![\\p{L}])[^.]*(?<![\\p{L}])sans\\s+(?:discontinu(?:er|ité)|interruption)\\s+depuis(?![\\p{L}])'
    + '|(?<![\\p{L}])(?:est|exerce|occupe|reste|demeure)\\s+(?:encore\\s+et\\s+)?toujours\\s+[^.]{0,40}?(?<![\\p{L}])maire(?![\\p{L}])'
    + '|(?<![\\p{L}])maire(?![\\p{L}])[^.]{0,40}(?<![\\p{L}])(?:exerce|occupe)\\s+toujours(?![\\p{L}])'
    + '|(?<![\\p{L}])maire(?![\\p{L}])[^.]{0,40}(?<![\\p{L}])depuis\\s+(?:plusieurs|quelques|de\\s+(?:longues|nombreuses))\\s+années',
  'iu',
);

// « maire de Tinchebray-Bocage, un poste qu'il occupe déjà depuis 2008 », avec
// l'année. Une autre fonction entre les deux (« maire et conseiller régional
// depuis 2010 ») interrompt la lecture.
const SANS_AUTRE_FONCTION = '(?:(?!conseill|déput|sénat|membre|présid|(?<![\\p{L}])et(?![\\p{L}]))[^.;])';
const MAIRE_DEPUIS = new RegExp(
  `(?<![\\p{L}])maire(?![\\p{L}])${SANS_AUTRE_FONCTION}{0,60}?(?<![\\p{L}])depuis\\s+(\\d{4})`
    + `|(?<![\\p{L}])depuis\\s+(\\d{4}),?\\s+(?:il|elle)\\s${SANS_AUTRE_FONCTION}{0,40}?(?<![\\p{L}])maire(?![\\p{L}])`,
  'giu',
);
// Dernière année où un parlementaire sortant a pu être aussi maire (loi
// organique du 14 février 2014, appliquée aux renouvellements de 2017).
const DERNIERE_ANNEE_DE_CUMUL = 2017;

// Affaires, polémiques et étiquettes, qu'un résumé automatique ne doit pas
// publier : la fiche d'Antoine Villedieu a repris une suspension et une enquête
// le 2026-12-24, malgré la consigne. Y compris pour dire qu'il n'y en a pas
// (« aucune controverse majeure n'est associée à son nom »).
const SUJET_ECARTE = new RegExp(
  "(?<![\\p{L}])(?:mise?s? en (?:examen|cause)|garde à vue|(?:été|est|fut) interpellée?|ivresse|condamnée?s? (?:à|pour|par|en)(?![\\p{L}])"
    + '|polémiques?(?![\\p{L}])|controvers|néo-?(?:fasci|nazi)|suspendue? (?:par|de) son (?:parti|groupe)'
    + '|(?:extrême|ultra)[- ](?:droite|gauche)|(?:gauche|droite) (?:\\p{L}+ )?radicale'
    // « Une approche radicale » (Sandrine Rousseau) juge ; « étiquette radicale » est un parti.
    + '|(?:approche|positions?|positionnement|écologie|écologiste|engagement|ligne) (?:(?!parti |mouvement )\\p{L}+ ){0,2}radicale?s?(?![\\p{L}])'
    // « Des missions d'observation électorale, bien que ces engagements aient suscité des
    // débats » (Julie Lechanteux) : la polémique, sans la dire.
    + '|suscit(?:é|ée|és|ées|ant|e|ent) (?:des|de nombreux|de vifs|de nombreuses|de vives) (?:débats|critiques|réactions)'
    + '|anti-immigration|(?<!parti )populistes?(?![\\p{L}])|xénophob'
    // Sanction pour ses propres frais, devenue « a participé aux débats sur la gestion
    // des frais de mandat » (Christine Engrand, 2026-12-26).
    + '|frais\\s+de\\s+mandat(?![\\p{L}]))',
  'iu',
);

// « l'affaire Benalla », y compris pour qui y a travaillé en commission d'enquête : la
// majuscule la distingue des « affaires sociales ».
const AFFAIRE_NOMMEE = /(?<![\p{L}])affaire\s+(?:(?:de|du|des)\s+(?:la\s+)?|d['’])?\p{Lu}/u;

// Santé de la personne : « son refus de se faire vacciner contre la Covid-19 »
// (Marie-Laure Phinéra-Horth, 2026-12-28). Les textes qu'elle porte sur le sujet restent permis.
const SANTE =
  /(?<![\p{L}])(?:se\s+(?:faire|fait|soit\s+fait)\s+vacciner|(?:est|était|n['’]est|n['’]était)\s+(?:pas\s+|non\s+)?vaccinée?|(?:atteinte?|souffr(?:e|ant)|opérée?)\s+(?:de|du|d['’])\s*[^.]{0,30}(?:cancer|maladie|dépression|leucémie|sclérose))(?![\p{L}])/iu;

// Violences subies, même rendues publiques par la personne : un résumé automatique n'a pas
// à les reprendre (2026-12-28). Les textes portés sur le sujet restent permis.
const VIOLENCE_SUBIE = /(?<![\p{L}])(?:victime\s+(?:de|d['’]un)\s+(?:viol|violences?|agression)|(?:été|fut)\s+violée?)(?![\p{L}])/iu;

// « Conseiller municipal de Rouillac, une fonction qu'il occupe sans interruption
// depuis » (François Bonneau) : tiré d'un article antérieur aux municipales de
// 2026, alors que le répertoire ne lui connaît plus ce mandat.
const CONSEILLER_CONTINU =
  /(?<![\p{L}])(?:conseill|adjoint)[^.]{0,80}(?<![\p{L}])(?:sans\s+(?:discontinuer|interruption)\s+depuis|depuis\s+sans\s+(?:discontinuer|interruption))(?![\p{L}])/iu;

// Consigne ou lacune des données recopiée dans le texte : « un mandat qu'elle
// exerce sans que la fin ne soit précisée » (Agnès Firmin-Le Bodo), « sans que les
// circonstances exactes de son entrée ne soient précisées » (Sandra Paire), « sans
// exercer de fonction de présidence » (Gilbert-Luc Devinaz).
const LACUNE_RECOPIEE =
  /(?<![\p{L}])(?:fin|date|année)s?(?![\p{L}])[^.]{0,40}(?<![\p{L}])(?:non|(?:n['’]est|ne\s+soit|ne\s+sont|n['’]étant|soit)\s+(?:pas\s+)?)\s*(?:précisée?s?|renseignée?s?|connue?s?|publiée?s?)(?![\p{L}])|(?<![\p{L}])sans\s+que\s[^.]{0,120}?(?<![\p{L}])(?:soit|soient)\s+(?:pas\s+)?(?:précisé|documenté|renseigné|indiqué|connu)e?s?(?![\p{L}])|(?<![\p{L}])sans\s+(?:y\s+)?(?:exercer|occuper|avoir\s+exercé)\s+(?:de|aucune)\s+(?:fonctions?\s+(?:de\s+(?:vice-)?présidence|en\s+commission)|présidence|vice-présidence)(?![\p{L}])/iu;

const MANDAT_MUNICIPAL =
  /(?<![\p{L}])(?:maire|conseill(?:er|ère)\s+municipale?(?:\s+d['’]opposition)?)\s+(?:de\s+(?:la\s+|l['’])?|d['’]|du\s+|des\s+|à\s+(?:la\s+|l['’])?|au\s+)(\p{Lu}[\p{L}'’-]+)/gu;
const sansAccents = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'").toLowerCase();

/**
 * Commune d'un mandat municipal absente de tout ce que le modèle a reçu : il
 * « corrige » les noms rares, à chaque essai (Maizery devenue Maizières, Frédéric Petit).
 */
export function communesInconnues(texte: string, sources: string): string[] {
  const connues = sansAccents(sources);
  const citees = (t: string) => [...new Set([...t.matchAll(MANDAT_MUNICIPAL)].map(m => m[1]!))];
  const deSources = citees(sources).slice(0, 5).map(c => `« ${c} »`).join(', ');
  return citees(texte).filter(c => !connues.includes(sansAccents(c)))
    .map(c => `commune absente des sources : « ${c} » ; ${deSources ? `les sources écrivent ${deSources}, recopie ce nom lettre pour lettre` : 'retire-la'}`);
}

const CONSEILLER_DEPUIS = new RegExp(
  "(?<![\\p{L}])(?:conseill(?:er|ère)|adjointe?)(?![\\p{L}])(?:(?!déput|sénat|présid|élue?|(?<![\\p{L}])maire(?![\\p{L}]))[^.;]){0,120}?(?<![\\p{L}])depuis\\s+(?:\\p{L}+\\s+)?(\\d{4}|la\\s+même\\s+année)"
    + "|(?<![\\p{L}])depuis\\s+(?:\\p{L}+\\s+)?(\\d{4}),?\\s+(?:il|elle)\\s+(?:est|siège)\\s+(?:(?!déput|sénat|présid)[^.;]){0,40}?(?<![\\p{L}])(?:conseill|adjoint)",
  'giu',
);

/**
 * « Conseillère municipale depuis 2026 » pour une élue de 2020 réélue en 2026 (Sandrine
 * Dogor-Such) : le répertoire ne date que le mandat du moment. Vérifié à l'écriture
 * seulement : pour une première élection, la formule est juste.
 */
export function conseillerDateDuMandatEnCours(texte: string, mandatsLocaux: { role: string; dateDebut: Date | null }[]): string[] {
  const annees = new Set(mandatsLocaux.map(m => m.dateDebut?.getUTCFullYear()));
  const m = [...texte.matchAll(CONSEILLER_DEPUIS)].find(x => /même/iu.test(x[1] ?? '') || annees.has(Number(x[1] ?? x[2])));
  return m ? [`mandat local daté de sa dernière élection, qui peut être une réélection ; écris « est conseiller… » sans date, ou « élu(e) en … », et non « depuis … » : « …${m[0].replace(/\s+/g, ' ')}… »`] : [];
}

const GROUPE_DEPUIS = new RegExp(
  "(?<![\\p{L}])depuis\\s+(?:\\p{L}+\\s+)?\\d{4},?\\s+(?:il|elle)\\s+(?:est\\s+(?:\\p{L}+\\s+)?membre\\s+du|siège\\s+(?:au(?:\\s+sein\\s+du)?|dans\\s+le))\\s+groupe(?![\\p{L}])(?!\\s+(?:d['’]|de\\s+travail))[^.;,]{0,40}"
    + "|(?<![\\p{L}])(?:membre\\s+du|siège\\s+(?:au(?:\\s+sein\\s+du)?|dans\\s+le))\\s+groupe(?![\\p{L}])(?!\\s+(?:d['’]|de\\s+travail))(?:(?!déput|sénat(?:eur|rice)|présid|élue?(?![\\p{L}]))[^.;,]){0,90}?(?<![\\p{L}])depuis\\s+(?:\\p{L}+\\s+)?\\d{4}",
  'iu',
);

/**
 * « Avant d'intégrer le RDSE en 2023 », « membre du groupe RDSE depuis 2023 » pour une
 * entrée en octobre 2026 (Dany Wattebled, daté par le Sénat) : nos mandats ne portent
 * qu'un groupe, sans sa date. Acceptée si une phrase des sources la donne.
 */
export function groupeDate(texte: string, sources: string, groupe: string | null | undefined): string[] {
  const sigle = groupe ? `|${groupe.replace(/[^\p{L}\d]/gu, '.')}` : '';
  const entree = new RegExp(`(?<![\\p{L}])(?:rejoi|intègr|intégr)\\p{L}*\\s+(?:le\\s+|au\\s+)?(?:groupe${sigle})(?![\\p{L}])(?!\\s+(?:d['’]|de\\s+travail))[^.;]{0,80}?(?<![\\p{L}])en\\s+(?:\\p{L}+\\s+)?\\d{4}`, 'iu');
  const phrases = sources.split(/(?<=[.!?])\s+|\n+/u).filter(p => /groupe/iu.test(p) || (!!groupe && p.includes(groupe)));
  for (const motif of [GROUPE_DEPUIS, entree]) {
    const m = motif.exec(texte);
    const annee = m && /\d{4}/.exec(m[0])?.[0];
    if (annee && !phrases.some(p => p.includes(annee))) {
      return [`date d'entrée dans le groupe que les sources ne donnent pas ; écris le groupe sans date : « …${extrait(texte, motif)}… »`];
    }
  }
  return [];
}

export interface DefautsBioContexte {
  actif: boolean;
  chambre: string;
  mandatsParlementaires: { dateFin: Date | null }[];
  /** Mandats et fonctions de nos tables, pour vérifier les dates du texte. */
  dates?: DatesMandatsContexte;
  /** Commissions et présidences de nos tables, pour vérifier celles du texte. */
  commissions?: FonctionsCommissionContexte;
}

/** Extrait autour d'une correspondance, pour le journal et le message de retry. */
function extrait(texte: string, motif: RegExp): string | null {
  const m = motif.exec(texte);
  if (!m) return null;
  const debut = Math.max(0, m.index - 40);
  return texte.slice(debut, m.index + m[0].length + 40).replace(/\s+/g, ' ').trim();
}

/**
 * Défauts d'une fiche, en clair, prêts à être renvoyés au modèle. Vide si la
 * fiche peut être publiée.
 */
export function defautsBio(texte: string, ctx: DefautsBioContexte): string[] {
  const defauts: string[] = [];
  const signaler = (motif: RegExp, quoi: string) => {
    const e = extrait(texte, motif);
    if (e) defauts.push(`${quoi} : « …${e}… »`);
  };

  signaler(AGE, 'âge');
  signaler(DUREE_OUVERTE, 'durée qui court encore');
  signaler(CHIFFRE_ACTIVITE, "chiffre d'activité");
  signaler(TAUX_COMMENTE, 'taux ou assiduité commentés : retire la phrase');
  signaler(CONSEILLER_CONTINU, 'mandat dit continu, ce que les sources ne garantissent pas');
  signaler(LACUNE_RECOPIEE, 'lacune des données citée : tais-la');
  signaler(SUJET_ECARTE, 'affaire, polémique ou étiquette politique');
  signaler(AFFAIRE_NOMMEE, 'affaire citée : retire-la');
  signaler(SANTE, 'santé de la personne, qui relève de sa vie privée');
  signaler(VIOLENCE_SUBIE, 'violence subie, qui relève de la vie privée : retire-la');

  const chambre = ctx.chambre === 'senat' ? 'senat' : 'assemblee';
  const autre = chambre === 'senat' ? 'assemblee' : 'senat';
  const roleDe = (c: 'assemblee' | 'senat') => (c === 'senat' ? ROLES_SENAT : ROLES_AN);

  if (!ctx.actif) {
    // Un ancien n'est plus rien au présent, dans aucune des deux chambres.
    signaler(presentDeRole(`${ROLES_AN}|${ROLES_SENAT}`), 'mandat terminé décrit au présent');
    signaler(MANDAT_DEPUIS, 'mandat terminé décrit au présent');
    signaler(siegeDans(chambre), 'mandat terminé décrit au présent');
    signaler(siegeDans(autre), 'mandat terminé décrit au présent');
    signaler(ROLE_NATIONAL_ACTUEL, 'rôle national prêté à un ancien parlementaire');
    signaler(MAIRIE_CONTINUE, 'mairie présentée comme continue, alors que le mandat en cours est récent');
    const sortie = Math.max(0, ...ctx.mandatsParlementaires.map(m => m.dateFin?.getUTCFullYear() ?? 0));
    if (sortie > DERNIERE_ANNEE_DE_CUMUL) {
      for (const m of texte.matchAll(MAIRE_DEPUIS)) {
        if (Number(m[1] ?? m[2]) >= sortie) continue;
        defauts.push(`maire en continu depuis une année où la personne était parlementaire, ce que la loi interdit : « …${m[0].replace(/\s+/g, ' ')}… »`);
        break;
      }
    }
  } else {
    // Un élu en exercice n'est pas, au présent, membre de l'autre chambre :
    // c'est la bio restée figée d'un député élu sénateur.
    signaler(presentDeRole(roleDe(autre)), "présenté au présent comme membre de l'autre chambre");
    signaler(siegeDans(autre), "présenté au présent comme membre de l'autre chambre");
  }

  if (ctx.dates) defauts.push(...defautsDatesMandats(texte, ctx.dates));
  if (ctx.commissions) {
    const chambres = new Set((ctx.dates?.mandatsParlementaires ?? [{ chambre }]).map(m => (m.chambre === 'senat' ? 'senat' as const : 'assemblee' as const)));
    defauts.push(...defautsPresidences(texte, ctx.commissions, [...chambres]));
  }

  return defauts;
}
