// =============================================================================
// Corrections apportées au relevé data.gouv.fr avant construction
// =============================================================================
//
// Une entrée par ligne du fichier des membres (numéro de ligne, en-tête = 1),
// chacune avec son motif et sa preuve. Le fichier source est figé (sha256 dans
// le README) : les numéros de ligne ne bougent pas.
//
// Ne sont corrigées que les erreurs établies : une contradiction interne au
// relevé, ou un décret consulté. Une ligne douteuse sans preuve reste telle
// quelle.
// =============================================================================

export interface CorrectionLigne {
  ligne: number;
  motif: string;
  /** La preuve : lignes du relevé qui contredisent la ligne, ou décret vérifié (JORF) */
  preuve: string;
  fonction?: string;
  code?: string;
  prenom?: string;
  nom?: string;
  /** Date de fin corrigée, AAAA-MM-JJ */
  fin?: string;
  /** La ligne est retirée (doublon) */
  supprimer?: true;
}

const FAURE = {
  prenom: 'Edgar',
  motif: '« Edgard Faure » : orthographe fautive d’Edgar Faure (1908-1988), seul Faure de ce prénom, qui figure sous son vrai prénom ligne 321',
  preuve: 'Ligne 321 du relevé (« Edgar Faure », ministre d’État, 1972) ; ministre de l’agriculture de 1966 à 1968 puis de l’éducation nationale de 1968 à 1969',
};

export const CORRECTIONS: readonly CorrectionLigne[] = [
  { ligne: 147, ...FAURE },
  { ligne: 177, ...FAURE },
  { ligne: 208, ...FAURE },
  { ligne: 237, ...FAURE },
  {
    ligne: 285,
    supprimer: true,
    motif: 'Ligne qui finit avant de commencer (22/06/1969 → 20/06/1969), doublon sans attribution de la ligne 288',
    preuve: 'Ligne 288 du relevé : même personne, même gouvernement, même début, « chargé du tourisme »',
  },
  {
    ligne: 286,
    supprimer: true,
    motif: 'Ligne qui finit avant de commencer (22/06/1969 → 20/06/1969), doublon sans attribution de la ligne 287',
    preuve: 'Ligne 287 du relevé : même personne, même gouvernement, même début, « chargé du logement »',
  },
  {
    ligne: 350,
    fonction: 'Premier ministre, Garde des sceaux, ministre de la justice par intérim',
    motif: 'Ligne fusionnée avec la suivante : « …par intérimAndré BettencourtMinistre délégué… » reprend la ligne 351 (André Bettencourt)',
    preuve: 'Ligne 351 du relevé : André Bettencourt, mêmes dates, même libellé que la fin de la ligne 350 ; ligne 322 : René Pleven, garde des sceaux jusqu’au 15/03/1973',
  },
  {
    ligne: 503,
    code: 'ME',
    motif: 'Code « SE » pour une fonction de ministre d’État (« Ministre d’État, chargé du Plan et de l’aménagement du territoire »)',
    preuve: 'Libellé de la ligne elle-même, qui ne peut pas être celui d’un secrétaire d’État',
  },
  {
    ligne: 568,
    fonction: 'Premier ministre',
    motif: 'Raymond Barre n’a pas gardé l’économie et les finances dans son troisième gouvernement, partagées entre René Monory (économie) et Maurice Papon (budget)',
    preuve: 'Lignes 576 et 584 du relevé : René Monory, ministre de l’économie, et Maurice Papon, ministre du budget, aux mêmes dates (05/04/1978 → 13/05/1981) ; la ligne 568 reprend celles des deux gouvernements Barre précédents',
  },
  {
    ligne: 1228,
    fin: '2000-03-27',
    motif: 'Christian Sautter est resté ministre de l’économie, des finances et de l’industrie jusqu’à l’arrivée de Laurent Fabius, le 27/03/2000 ; le relevé le fait partir le 03/01/2000, jour où Florence Parly devient secrétaire d’État au budget',
    preuve: 'Ligne 1233 du relevé : Laurent Fabius, ministre de l’économie, des finances et de l’industrie à partir du 27/03/2000 ; lignes 1210, 1213, 1227 et 1229 : quatre secrétaires d’État « auprès du ministre de l’économie, des finances et de l’industrie » en fonction du 03/01 au 27/03/2000, sans ministre selon la ligne 1228',
  },
];

/** Prénoms et noms mal découpés par le relevé, corrigés partout où ils figurent. */
export const NOMS_REDECOUPES: ReadonlyArray<{ avant: [string, string]; apres: [string, string]; motif: string }> = [
  { avant: ['Jean', 'Michel Baylet'], apres: ['Jean-Michel', 'Baylet'], motif: 'prénom composé coupé' },
  { avant: ['Léopold', 'Sédar Senghor'], apres: ['Léopold Sédar', 'Senghor'], motif: 'second prénom pris pour le nom' },
  { avant: ['Christian', 'de la Malène'], apres: ['Christian', 'De La Malène'], motif: 'deux graphies dans le relevé : « de La Malène »' },
];

/**
 * Personnes d'avant 2007 déjà membres par l'AMO30 sous un autre nom : clé du
 * relevé (prénom et nom normalisés) → clé de l'AMO30.
 */
export const ALIAS_AMO30: Readonly<Record<string, { cle: string; motif: string }>> = {
  'roselyne bachelot narquin': { cle: 'roselyne bachelot', motif: 'nom d’usage de l’époque (Bachelot-Narquin), « Roselyne Bachelot » dans l’AMO30' },
};

/**
 * Personnes revues à la main : rapprochement Wikidata imposé ou écarté, état
 * civil donné par une autre source. Clé : prénom et nom normalisés du relevé.
 */
export interface PersonneRevue {
  /** QID imposé, ou null pour écarter tout rapprochement */
  qid?: string | null;
  civilite?: 'M.' | 'Mme';
  dateNaissance?: string | null;
  motif: string;
  preuve: string;
}

export const PERSONNES_REVUES: Readonly<Record<string, PersonneRevue>> = {
  'alain lambert': { qid: 'Q429805', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q429805 : « homme politique français », né en 1946 ; les autres homonymes : poète, latiniste, maires d’Avrecourt et de Saint-Germain-sur-Rhône' },
  'alain vivien': { qid: 'Q2830362', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q2830362 : « personnalité politique française », né en 1938 ; l’autre homonyme (né en 1950) n’a ni description ni fonction' },
  'andre giraud': { qid: 'Q518853', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q518853 : « homme politique français », né en 1925 ; les autres : dirigeant sportif, prélat congolais' },
  'andre henry': { qid: 'Q2847953', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q2847953 : « homme politique français », né en 1934 ; les autres : cycliste belge, résistant' },
  'annie lesur': { qid: 'Q2851680', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q2851680 : seule personne de ce nom, « personnalité politique française »' },
  'azouz begag': { qid: 'Q794087', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q794087 : seule personne de ce nom, « sociologue, économiste et écrivain français »' },
  'brigitte girardin': { qid: 'Q2925422', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q2925422 : seule personne de ce nom, « personnalité politique française »' },
  'georges kiejman': { qid: 'Q3102972', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3102972 : seule personne de ce nom, « avocat et homme politique français »' },
  'gerard renon': { qid: 'Q3124272', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3124272 : seule personne de ce nom, « homme politique français »' },
  'helene dorlhac': { qid: 'Q3144752', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3144752 : seule personne de ce nom, « médecin et femme politique française »' },
  'jacques pelletier': { qid: 'Q3159731', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3159731 : « agriculteur, sénateur, ministre de la coopération »' },
  'jacques soufflet': { qid: 'Q3160022', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3160022 : « personnalité politique française », né en 1912 ; l’autre homonyme (né en 1951) n’a ni description ni fonction' },
  'jean farge': { qid: 'Q3171974', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3171974 : seule personne de ce nom, « personnalité politique française »' },
  'jean noel jeanneney': { qid: 'Q714993', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q714993 : seule personne de ce nom, « historien et homme politique français » ; deux dates de naissance sur Wikidata, aucune retenue' },
  'jean pierre prouteau': { qid: 'Q3169673', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3169673 : seule personne de ce nom, « homme politique et franc-maçon français »' },
  'jean pierre sueur': { qid: 'Q3169778', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3169778 : « homme politique français » ; l’autre homonyme est une « personnalité politique vaudoise »' },
  'luc ferry': { qid: 'Q740110', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q740110 : « philosophe et homme politique français » ; l’autre homonyme est hydrologue' },
  'lucien paye': { qid: 'Q3265667', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3265667 : seule personne de ce nom, « homme politique français »' },
  'marcel bigeard': { qid: 'Q728229', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q728229 : « Marcel Maurice Bigeard, militaire et homme politique français (1916-2010) », seul candidat' },
  'monique pelletier': { qid: 'Q1944831', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q1944831 : « avocate et femme politique française », née en 1926 ; les autres : bibliothécaire, personne née en 1969' },
  'nicole pasquier': { qid: 'Q3341100', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3341100 : seule personne de ce nom sur Wikidata, née en 1930' },
  'philippe essig': { qid: 'Q3379809', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3379809 : seule personne de ce nom, « homme politique français »' },
  'pierre andre perissol': { qid: 'Q3382822', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3382822 : « politicien français », né le 30/04/1947 ; Q65595724 est un doublon (même nom, même naissance)' },
  'raymond mondon': { qid: 'Q3421052', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3421052 : « homme politique français », né en 1914 ; l’autre homonyme est « député de La Réunion de 1956 à 1958 »' },
  'rene lenoir': { qid: 'Q3426531', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3426531 : « homme politique français », né en 1927 ; les autres : compagnon de la Libération, fusillé du Mont-Valérien' },
  'roger bambuck': { qid: 'Q1379905', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q1379905 : seule personne de ce nom, « athlète et homme politique français »' },
  'thierry de beauce': { qid: 'Q3524576', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3524576 : seule personne de ce nom, « haut fonctionnaire, homme politique et écrivain français »' },
  'theo braun': { qid: 'Q3526302', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3526302 : « homme politique français », né en 1920 ; l’autre homonyme est un peintre autrichien' },
  'xavier emmanuelli': { qid: 'Q3570666', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3570666 : seule personne de ce nom, « médecin français »' },
  'yvon morandat': { qid: 'Q3574137', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3574137 : seule personne de ce nom, « homme politique français »' },
  'emile biasini': { qid: 'Q3588350', motif: 'aucune fonction datée sur Wikidata', preuve: 'Wikidata Q3588350 : seule personne de ce nom, « administrateur civil et homme politique français »' },
  'jean michel boucheron': {
    qid: null,
    civilite: 'M.',
    motif: 'deux hommes politiques homonymes (nés en 1946 et en 1948), aucune fonction datée qui les départage',
    preuve: 'Wikidata Q3167962 et Q3167963 : deux hommes ; civilité seule retenue',
  },
};
