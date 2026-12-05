// =============================================================================
// Application des lois (G3, #126) : lecture des fichiers du baromètre
// =============================================================================
//
// Le jeu « Données du baromètre de l'application des lois » (data.gouv.fr,
// LexImpact, Licence Ouverte v2) publie deux fichiers CSV (UTF-8, `;`, CRLF),
// régénérés chaque jour vers 05:05 UTC :
//
//  - les lois promulguées depuis le 19/07/2002, une ligne par loi, clé
//    `Identifiant Légifrance de la loi` (JORFTEXT…) ;
//  - les mesures réglementaires qu'elles attendent, une ligne par mesure, clé
//    (loi, `N° ordre`).
//
// CE QUE DISENT LES CHIFFRES. Vérifié sur tout le fichier du 04/12/2026 :
//  - `Nombre de mesures à appliquer` = mesures hors « sans objet », et
//    `Nombre de mesures appliquées` = mesures « appliqué » : le recompte des
//    mesures redonne les deux comptes pour les 2 072 lois ;
//  - le taux publié vaut 1 pour une loi d'application directe et 0 pour une
//    loi sans échéancier, toutes deux SANS mesure : on ne le lit pas ;
//  - le délai va de la date de la loi à la parution du texte d'application.
//
// Le texte des champs est gardé tel que publié, à trois retouches près :
// blancs successifs (espaces insécables et sauts de ligne compris) réduits à
// une espace, bords rognés, entités HTML décodées (`&amp;` apparaît).
// =============================================================================

/** En-têtes attendus du fichier des lois, dans l'ordre. */
export const COLONNES_LOIS = [
  'Date de publication de la loi',
  'Titre de la loi',
  'Identifiant Légifrance de la loi',
  'Identifiant Légifrance du dossier législatif',
  'Identifiant Assemblée du dossier législatif',
  'Chemin Assemblée du dossier législatif',
  'Identifiant Sénat du dossier législatif',
  "Identifiant de la commission de l'Assemblée saisie au fond",
  "Libellé de la commission de l'Assemblée saisie au fond",
  'Législature',
  'Présidence',
  'Gouvernement',
  'Loi sans échéancier',
  "Loi d'application directe",
  "Loi autorisant la ratification d'accords internationaux",
  "Loi d'habilitation (ordonnances)",
  'Loi de ratification (ordonnances)',
  'Nombre de mesures à appliquer',
  'Nombre de mesures appliquées',
  "Taux d'application des mesures",
  'Mots-clés',
] as const;

/** En-têtes attendus du fichier des mesures, dans l'ordre. */
export const COLONNES_MESURES = [
  'Titre loi',
  'Identifiant loi',
  'N° ordre',
  'Articles',
  'Article 1',
  'Identifiant article 1',
  'Article 2',
  'Identifiant article 2',
  'Article 3',
  'Identifiant article 3',
  'Base légale',
  'Objet',
  'Objectif initial de publication, observations',
  'Identifiant décret',
  'Date prévue',
  'État',
  "Délai d'application (en jours)",
] as const;

export type LigneLoiSource = Record<(typeof COLONNES_LOIS)[number], string>;
export type LigneMesureSource = Record<(typeof COLONNES_MESURES)[number], string>;

/** Une ligne qu'on ne sait pas lire : comptée, jamais écrite. */
export class LigneInvalide extends Error {}

/**
 * Vérifie l'en-tête d'un fichier. Une source qui change de forme arrête la
 * lecture au lieu d'écrire des champs décalés.
 */
export function verifierColonnes(fichier: 'lois' | 'mesures', colonnes: readonly string[]): void {
  const attendues: readonly string[] = fichier === 'lois' ? COLONNES_LOIS : COLONNES_MESURES;
  const recues = colonnes.map((c) => c.replace(/^\uFEFF/, '').trim());
  if (recues.length !== attendues.length || recues.some((c, i) => c !== attendues[i])) {
    throw new Error(
      `Application des lois, fichier des ${fichier} : colonnes inattendues (${recues.join(';')}), ` +
      `attendues ${attendues.join(';')}`,
    );
  }
}

/** Texte nettoyé (voir l'en-tête), null s'il est vide. */
export function texte(valeur: string | undefined): string | null {
  if (valeur === undefined) return null;
  const t = valeur
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();
  return t === '' ? null : t;
}

/**
 * Numéro de la loi lu dans son titre : le premier « n° AAAA-N ». Le titre
 * commence par le numéro de la loi (« LOI n° 2017-1339 du… », ou « LOI de
 * finances rectificative pour 2002 (n° 2002-1050 du 6 août 2002) ») ; les
 * numéros suivants sont ceux des lois qu'elle modifie.
 */
export function numeroDuTitre(titre: string): string | null {
  return /n°\s*(\d{4}-\d+)/i.exec(titre)?.[1] ?? null;
}

/** AAAA-MM-JJ → date UTC à minuit ; null si la date n'existe pas. */
export function dateIso(valeur: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valeur.trim());
  if (!m) return null;
  return dateValide(Number(m[1]), Number(m[2]), Number(m[3]));
}

function dateValide(annee: number, mois: number, jour: number): Date | null {
  const d = new Date(Date.UTC(annee, mois - 1, jour));
  return d.getUTCFullYear() === annee && d.getUTCMonth() === mois - 1 && d.getUTCDate() === jour ? d : null;
}

/**
 * `Date prévue` : JJ/MM/AAAA ou JJ/MM/AA (années 2000), sinon null. La colonne
 * mêle les deux formats et du texte libre (« Décret n° 2024-268 du 25 mars
 * 2024 ») : la valeur brute est gardée à part.
 */
export function datePrevue(valeur: string): Date | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/.exec(valeur.trim());
  if (!m) return null;
  const annee = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return dateValide(annee, Number(m[2]), Number(m[1]));
}

function booleen(valeur: string, colonne: string): boolean {
  const v = valeur.trim().toLowerCase();
  if (v === 'oui') return true;
  if (v === 'non') return false;
  throw new LigneInvalide(`${colonne} : « ${valeur} » n'est ni oui ni non`);
}

function entier(valeur: string, colonne: string): number {
  const v = valeur.trim();
  if (!/^-?\d+$/.test(v)) throw new LigneInvalide(`${colonne} : « ${valeur} » n'est pas un entier`);
  return Number(v);
}

/**
 * Mots-clés Légifrance, séparés par des virgules. Certains contiennent une
 * virgule suivie d'une espace (« COMMISSION NATIONALE D'ORIENTATION, DE
 * SUIVI… ») : on ne coupe que sur une virgule collée au mot suivant.
 */
export function motsCles(valeur: string): string[] {
  const vus = new Set<string>();
  for (const brut of valeur.split(/,(?! )/)) {
    const m = texte(brut);
    if (m) vus.add(m);
  }
  return [...vus];
}

export type EtatMesure = 'appliquee' | 'en_attente' | 'sans_objet' | 'inconnu';

const ETATS: Record<string, EtatMesure> = {
  'appliqué': 'appliquee',
  "en attente d'application": 'en_attente',
  'sans objet': 'sans_objet',
};

/**
 * État de la mesure, déduit par LexImpact de l'observation de la DILA. Un état
 * inconnu est gardé (`inconnu`) et signalé par `check-quality` : la mesure
 * existe, seul son état manque.
 */
export function etatMesure(valeur: string): EtatMesure {
  return ETATS[valeur.trim().toLowerCase().replace(/’/g, "'")] ?? 'inconnu';
}

export interface LoiNormalisee {
  jorftext: string;
  numero: string | null;
  titre: string;
  dateLoi: Date;
  legislature: number;
  dossierLegifrance: string | null;
  anDossierUid: string | null;
  senatSignet: string | null;
  gouvernementSource: string | null;
  commissionOrganeUid: string | null;
  commissionLibelle: string | null;
  applicationDirecte: boolean;
  sansEcheancier: boolean;
  ratificationAccord: boolean;
  habilitation: boolean;
  ratificationOrdonnances: boolean;
  mesuresAttendues: number;
  mesuresAppliquees: number;
  motsCles: string[];
}

const JORFTEXT = /^JORFTEXT\d{12}$/;

/** Identifiant Légifrance de la loi d'une ligne, null s'il est illisible. */
export function jorftextLoi(ligne: Pick<LigneLoiSource, 'Identifiant Légifrance de la loi'>): string | null {
  const id = ligne['Identifiant Légifrance de la loi']?.trim() ?? '';
  return JORFTEXT.test(id) ? id : null;
}

export function normaliserLoi(ligne: LigneLoiSource): LoiNormalisee {
  const jorftext = jorftextLoi(ligne);
  if (!jorftext) throw new LigneInvalide(`identifiant de loi illisible : « ${ligne['Identifiant Légifrance de la loi']} »`);
  const titre = texte(ligne['Titre de la loi']);
  if (!titre) throw new LigneInvalide(`${jorftext} : titre vide`);
  const dateLoi = dateIso(ligne['Date de publication de la loi']);
  if (!dateLoi) throw new LigneInvalide(`${jorftext} : date illisible « ${ligne['Date de publication de la loi']} »`);
  const mesuresAttendues = entier(ligne['Nombre de mesures à appliquer'], 'Nombre de mesures à appliquer');
  const mesuresAppliquees = entier(ligne['Nombre de mesures appliquées'], 'Nombre de mesures appliquées');

  return {
    jorftext,
    numero: numeroDuTitre(titre),
    titre,
    dateLoi,
    legislature: entier(ligne['Législature'], 'Législature'),
    dossierLegifrance: texte(ligne['Identifiant Légifrance du dossier législatif']),
    anDossierUid: texte(ligne['Identifiant Assemblée du dossier législatif']),
    senatSignet: texte(ligne['Identifiant Sénat du dossier législatif'])?.toLowerCase() ?? null,
    gouvernementSource: texte(ligne['Gouvernement']),
    commissionOrganeUid: texte(ligne["Identifiant de la commission de l'Assemblée saisie au fond"]),
    commissionLibelle: texte(ligne["Libellé de la commission de l'Assemblée saisie au fond"]),
    applicationDirecte: booleen(ligne["Loi d'application directe"], "Loi d'application directe"),
    sansEcheancier: booleen(ligne['Loi sans échéancier'], 'Loi sans échéancier'),
    ratificationAccord: booleen(
      ligne["Loi autorisant la ratification d'accords internationaux"],
      "Loi autorisant la ratification d'accords internationaux",
    ),
    habilitation: booleen(ligne["Loi d'habilitation (ordonnances)"], "Loi d'habilitation (ordonnances)"),
    ratificationOrdonnances: booleen(ligne['Loi de ratification (ordonnances)'], 'Loi de ratification (ordonnances)'),
    mesuresAttendues,
    mesuresAppliquees,
    motsCles: motsCles(ligne['Mots-clés']),
  };
}

export interface MesureNormalisee {
  jorftextLoi: string;
  ordre: number;
  articles: string | null;
  baseLegale: string | null;
  objet: string | null;
  observation: string | null;
  texteCid: string | null;
  datePrevue: Date | null;
  datePrevueSource: string | null;
  etat: EtatMesure;
  /** État tel que publié, pour le rapport quand il est inconnu */
  etatSource: string;
  delaiJours: number | null;
}

export function normaliserMesure(ligne: LigneMesureSource): MesureNormalisee {
  const loi = ligne['Identifiant loi']?.trim() ?? '';
  if (!JORFTEXT.test(loi)) throw new LigneInvalide(`identifiant de loi illisible : « ${ligne['Identifiant loi']} »`);
  const ordre = entier(ligne['N° ordre'], 'N° ordre');
  const cid = ligne['Identifiant décret']?.trim() ?? '';
  if (cid && !JORFTEXT.test(cid)) throw new LigneInvalide(`${loi} n° ${ordre} : texte d'application illisible « ${cid} »`);
  const delai = ligne["Délai d'application (en jours)"]?.trim() ?? '';
  const prevue = texte(ligne['Date prévue']);

  return {
    jorftextLoi: loi,
    ordre,
    articles: texte(ligne['Articles']),
    baseLegale: texte(ligne['Base légale']),
    objet: texte(ligne['Objet']),
    observation: texte(ligne['Objectif initial de publication, observations']),
    texteCid: cid || null,
    datePrevue: prevue ? datePrevue(prevue) : null,
    datePrevueSource: prevue,
    etat: etatMesure(ligne['État']),
    etatSource: ligne['État'],
    delaiJours: delai === '' ? null : entier(delai, "Délai d'application (en jours)"),
  };
}
