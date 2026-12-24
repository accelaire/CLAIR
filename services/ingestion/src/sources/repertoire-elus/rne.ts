// =============================================================================
// Mandats locaux, lus dans le Répertoire national des élus
// =============================================================================
//
// Le Répertoire national des élus (ministère de l'Intérieur, data.gouv) publie
// les mandats locaux EN COURS, un fichier par type, avec nom, prénom et date de
// naissance. Deux usages :
//  - les candidats aux sénatoriales 2026, qui n'avaient pas encore de fiche
//    (`senatoriales/mandats-locaux-client.ts`) ;
//  - toutes les fiches de parlementaires (`workers/mandats-locaux.ts`, #198).
//
// Le rapprochement suit les règles de `senatoriales/rattachement.ts` : nom +
// prénom + date de naissance (A), nom + date avec un prénom d'usage divergent
// (B), rien en cas de doute. Un mandat attribué à un homonyme serait une
// information fausse publiée sous le nom de quelqu'un.
//
// Ce que le répertoire ne dit pas, et qu'il ne faut pas lui faire dire :
//  - depuis quand : ses dates sont celles du mandat EN COURS. Les 34 845 maires
//    du fichier du 20/11/2026 y sont tous « depuis » mars 2026 ou après, même
//    réélus pour la quatrième fois ;
//  - qu'un mandat vient de cesser : il a plusieurs mois de retard sur les
//    démissions.
//
// Ce module est pur : il lit des lignes déjà découpées et rend des mandats. Le
// téléchargement est dans `rne-client.ts`.
// =============================================================================

import { clefDate, normaliserIdentite } from '../senatoriales/rattachement.js';

/** Fichiers du répertoire retenus, identifiés par le suffixe de leur titre. */
export type FichierRne = 'mai' | 'cm' | 'epci' | 'cd' | 'cr' | 'ma' | 'rpe' | 'afe' | 'consfde' | 'ca';

/** Fichiers lus pour les candidats aux sénatoriales 2026. */
export const FICHIERS_RNE: FichierRne[] = ['mai', 'cm', 'epci', 'cd', 'cr', 'ma', 'rpe', 'afe', 'consfde'];

/** Fichiers lus pour les parlementaires : les mêmes, et les arrondissements de Paris, Lyon et Marseille. */
export const FICHIERS_RNE_PARLEMENTAIRES: FichierRne[] = [...FICHIERS_RNE, 'ca'];

export type TypeMandat =
  | 'maire'
  | 'executif_collectivite'
  | 'adjoint'
  | 'executif_intercommunalite'
  | 'departement'
  | 'region'
  | 'collectivite'
  | 'intercommunalite'
  | 'conseil_municipal'
  | 'europe'
  | 'francais_etranger'
  | 'arrondissement';

/** Ordre d'affichage : l'exécutif d'abord, les simples sièges ensuite. */
const RANG: Record<TypeMandat, number> = {
  executif_collectivite: 0,
  maire: 1,
  europe: 2,
  departement: 3,
  region: 4,
  collectivite: 5,
  adjoint: 6,
  executif_intercommunalite: 7,
  francais_etranger: 8,
  intercommunalite: 9,
  arrondissement: 10,
  conseil_municipal: 11,
};

export interface MandatLocal {
  type: TypeMandat;
  /** Libellé prêt à afficher : « Maire de Bram », « Conseillère régionale (Occitanie) ». */
  libelle: string;
  /** Début de la fonction, à défaut du mandat (AAAA-MM-JJ). */
  depuis: string | null;
}

export interface LigneRne {
  nom: string;
  prenom: string;
  sexe: 'M' | 'F' | null;
  /** AAAA-MM-JJ. */
  dateNaissance: string;
  mandat: MandatLocal;
  /** Où le mandat s'exerce, et à quel titre : ce qui l'identifie d'une version du répertoire à l'autre. */
  exercice: ExerciceMandat;
}

/** Famille de collectivité, commune au répertoire et au fichier du Sénat. */
export type FamilleMandat =
  | 'commune'
  | 'arrondissement'
  | 'intercommunalite'
  | 'departement'
  | 'region'
  | 'collectivite'
  | 'europe'
  | 'francais_etranger';

/** Rôle tenu, sans son rang (« 5e vice-président » → vice-président) ni son accord. */
export type RoleMandat = 'maire' | 'maire_delegue' | 'adjoint' | 'president' | 'vice_president' | 'executif' | 'membre';

export interface ExerciceMandat {
  famille: FamilleMandat;
  role: RoleMandat;
  /** Code de la collectivité : INSEE pour une commune, SIREN pour une intercommunalité. */
  code: string | null;
  /** Nom de la collectivité, tel que publié. */
  lieu: string | null;
}

/**
 * Clé stable d'un mandat pour une personne. Ni le libellé ni le rang n'y
 * entrent : passer de 5e à 3e vice-président ne change pas de mandat.
 */
export function cleMandat({ famille, role, code, lieu }: ExerciceMandat): string {
  return [famille, role, code ?? normaliserIdentite(lieu ?? '')].join(':');
}

/**
 * Fonction que la loi interdit de cumuler avec un siège au Parlement (code
 * électoral, art. LO 141-1) : maire, maire délégué ou d'arrondissement, adjoint,
 * présidence et vice-présidence d'une intercommunalité, d'un département, d'une
 * région ou d'une collectivité à statut particulier.
 */
export function estFonctionExecutive({ famille, role }: Pick<ExerciceMandat, 'famille' | 'role'>): boolean {
  return role !== 'membre' && famille !== 'europe' && famille !== 'francais_etranger';
}

/** Rôle lu dans une fonction, du répertoire comme du Sénat. */
export function lireRole(fonctionBrute: string): RoleMandat {
  const f = fonctionBrute.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  // « Président de commission du conseil départemental » n'est pas l'exécutif.
  if (/commission/.test(f)) return 'membre';
  if (/adjointe?\b/.test(f)) return 'adjoint';
  if (/^maire deleguee?\b/.test(f)) return 'maire_delegue';
  if (/^maire\b/.test(f) && !/honoraire/.test(f)) return 'maire';
  if (/vice-?\s?presidente?\b/.test(f)) return 'vice_president';
  if (/^presidente?\b/.test(f)) return 'president';
  if (/organe executif/.test(f)) return 'executif';
  return 'membre';
}

// --- Mise en forme des libellés ---------------------------------------------

const PARTICULES = new Set([
  'sur', 'sous', 'les', 'le', 'la', 'de', 'des', 'du', 'en', 'et', 'aux', 'au', 'lès', 'lez', 'd', 'l',
]);

/**
 * Le répertoire écrit les noms de lieux en capitales initiales partout
 * (« Rozoy-Sur-Serre », « Cc De La Champagne Picarde ») : les particules
 * reprennent leur minuscule, sauf en tête.
 */
export function casseDeLieu(nom: string): string {
  let premier = true;
  return nom.replace(/[\p{L}]+/gu, (mot) => {
    const minuscule = mot.toLowerCase();
    const resultat = !premier && PARTICULES.has(minuscule) ? minuscule : mot;
    premier = false;
    return resultat;
  });
}

/** Accents que le répertoire perd toujours dans les noms d'intercommunalités et de régions. */
function accents(nom: string): string {
  return nom
    .replace(/metropole/g, 'métropole')
    .replace(/Metropole/g, 'Métropole')
    .replace(/\bCote d'/g, "Côte d'")
    // « Metropole Nantes Métropole », « Metropole Eurometropole de Strasbourg »
    .replace(/^Métropole (?=.*métropole)/i, '');
}

/** Les sigles d'intercommunalité, que le répertoire écrit « Cc », « Ca »… */
function casseDEpci(nom: string): string {
  return accents(casseDeLieu(nom)).replace(/^(Cc|Ca|Cu|Sm|Siv|Sivom)\b/, (sigle) => sigle.toUpperCase());
}

/** « de Bram », « d'Aguilcourt », « du Mans », « des Mureaux ». */
export function deCommune(commune: string): string {
  const nom = casseDeLieu(commune);
  if (/^Le /.test(nom)) return `du ${nom.slice(3)}`;
  if (/^Les /.test(nom)) return `des ${nom.slice(4)}`;
  if (/^[AEIOUYÀÂÉÈÊÎÔÛH]/i.test(nom)) return `d'${nom}`;
  return `de ${nom}`;
}

/** « 3ème », « 5eme » → « 3e » ; « 1er » → « 1re » au féminin. */
function ordinal(texte: string, sexe: 'M' | 'F' | null): string {
  return texte
    .replace(/\b(\d+)\s*(?:ème|eme|e)\b/gi, '$1e')
    .replace(/\b1\s*er\b/gi, sexe === 'F' ? '1re' : '1er');
}

/** « Paris 13Eme Secteur » → « Paris, 13e secteur » ; « Marseille Secteur 1 » → « Marseille, 1er secteur ». */
function nomDeSecteur(brut: string): string {
  const m = /^(\p{L}+)\s+(?:(\d+)\s*(?:er|eme|ème|e)?\s+secteur|secteur\s+(\d+))$/iu.exec(brut.trim());
  if (!m) return brut;
  const n = Number(m[2] ?? m[3]);
  return `${m[1]}, ${n}${n === 1 ? 'er' : 'e'} secteur`;
}

/**
 * Accorde la personne, que le répertoire écrit toujours au masculin, sans
 * toucher à l'institution : « Présidente du conseil départemental ».
 */
function accorder(texte: string, sexe: 'M' | 'F' | null): string {
  if (sexe !== 'F') return texte;
  return texte
    .replace(/\b([Pp])résident\b/g, '$1résidente')
    .replace(/\b([Cc])onseiller municipal\b/g, '$1onseillère municipale')
    .replace(/\b([Cc])onseiller\b/g, '$1onseillère')
    .replace(/\b([Aa])djoint\b/g, '$1djointe')
    .replace(/\bdélégué\b/g, 'déléguée');
}

/** Fonction du répertoire, mise en forme : « 5eme Vice-président du … » → « 5e vice-président du … ». */
function fonction(brute: string, sexe: 'M' | 'F' | null): string {
  const texte = ordinal(brute.trim(), sexe).replace(/\bVice-président/g, 'vice-président').replace(/\bau Maire\b/g, 'au maire');
  return accorder(texte.charAt(0).toUpperCase() + texte.slice(1), sexe);
}

function champ(ligne: Record<string, string>, ...noms: string[]): string {
  for (const nom of noms) {
    const valeur = ligne[nom];
    if (valeur !== undefined && valeur.trim() !== '') return valeur.trim();
  }
  return '';
}

function date(valeur: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(valeur) ? valeur : null;
}

/**
 * Lit une ligne d'un fichier du répertoire. Rend `null` pour une ligne qu'on
 * ne publie pas : un « Maire » du fichier des conseillers municipaux, déjà
 * porté par le fichier des maires, ou une ligne sans date de naissance.
 */
export function lireLigneRne(fichier: FichierRne, ligne: Record<string, string>): LigneRne | null {
  const nom = champ(ligne, "Nom de l'élu");
  const prenom = champ(ligne, "Prénom de l'élu");
  const naissance = date(champ(ligne, 'Date de naissance'));
  if (!nom || !naissance) return null;

  const sexeBrut = champ(ligne, 'Code sexe');
  const sexe = sexeBrut === 'F' ? 'F' : sexeBrut === 'M' ? 'M' : null;
  const fonctionBrute = champ(ligne, 'Libellé de la fonction');
  const depuis = date(champ(ligne, 'Date de début de la fonction')) ?? date(champ(ligne, 'Date de début du mandat'));
  const feminin = sexe === 'F';

  let mandat: MandatLocal | null = null;
  const role = lireRole(fonctionBrute);
  let exercice: ExerciceMandat;
  switch (fichier) {
    case 'mai': {
      const commune = champ(ligne, 'Libellé de la commune');
      mandat = { type: 'maire', libelle: `Maire ${deCommune(commune)}`, depuis };
      exercice = { famille: 'commune', role: 'maire', code: champ(ligne, 'Code de la commune') || null, lieu: commune };
      break;
    }
    case 'cm': {
      const commune = champ(ligne, 'Libellé de la commune');
      if (/^maire$/i.test(fonctionBrute)) return null;
      exercice = { famille: 'commune', role, code: champ(ligne, 'Code de la commune') || null, lieu: commune };
      if (/adjoint/i.test(fonctionBrute)) {
        mandat = { type: 'adjoint', libelle: `${fonction(fonctionBrute, sexe)} ${deCommune(commune)}`, depuis };
      } else {
        const base = fonctionBrute ? fonction(fonctionBrute, sexe) : feminin ? 'Conseillère municipale' : 'Conseiller municipal';
        mandat = { type: 'conseil_municipal', libelle: `${base} ${deCommune(commune)}`, depuis };
      }
      break;
    }
    case 'epci': {
      const epci = casseDEpci(champ(ligne, "Libellé de l'EPCI"));
      exercice = { famille: 'intercommunalite', role, code: champ(ligne, 'N° SIREN') || null, lieu: epci };
      if (fonctionBrute) {
        mandat = { type: 'executif_intercommunalite', libelle: `${fonction(fonctionBrute, sexe)} (${epci})`, depuis };
      } else {
        const base = feminin ? 'Conseillère communautaire' : 'Conseiller communautaire';
        mandat = { type: 'intercommunalite', libelle: `${base} (${epci})`, depuis };
      }
      break;
    }
    case 'cd': {
      const departement = casseDeLieu(champ(ligne, 'Libellé du département', 'Libellé du  département'));
      const canton = casseDeLieu(champ(ligne, 'Libellé du canton'));
      exercice = { famille: 'departement', role, code: champ(ligne, 'Code du département') || null, lieu: departement };
      const base = fonctionBrute
        ? fonction(fonctionBrute, sexe)
        : feminin
          ? 'Conseillère départementale'
          : 'Conseiller départemental';
      const president = role === 'president';
      // Le canton d'élection n'apprend rien sur un président de département.
      const precision = canton && !president ? `${departement}, canton ${deCommune(canton)}` : departement;
      mandat = { type: president ? 'executif_collectivite' : 'departement', libelle: `${base} (${precision})`, depuis };
      break;
    }
    case 'cr': {
      const region = accents(casseDeLieu(champ(ligne, 'Libellé de la région')));
      exercice = { famille: 'region', role, code: champ(ligne, 'Code de la région') || null, lieu: region };
      const base = fonctionBrute ? fonction(fonctionBrute, sexe) : feminin ? 'Conseillère régionale' : 'Conseiller régional';
      mandat = {
        type: role === 'president' ? 'executif_collectivite' : 'region',
        libelle: `${base} (${region})`,
        depuis,
      };
      break;
    }
    case 'ma': {
      // Assemblées des collectivités à statut particulier : Corse, Guyane,
      // Martinique, Métropole de Lyon, Wallis-et-Futuna, Saint-Pierre-et-Miquelon…
      const collectivite = champ(ligne, 'Libellé de la collectivité à statut particulier', 'Libellé du  département');
      exercice = {
        famille: 'collectivite',
        role,
        code: champ(ligne, 'Code de la collectivité à statut particulier', 'Code du département') || null,
        lieu: collectivite,
      };
      const executif = /président/i.test(fonctionBrute);
      const base =
        fonctionBrute && !/^autre membre$/i.test(fonctionBrute) ? fonction(fonctionBrute, sexe) : "Membre de l'assemblée";
      mandat = {
        type: executif ? 'executif_collectivite' : 'collectivite',
        libelle: `${base} (${casseDeLieu(collectivite)})`,
        depuis,
      };
      break;
    }
    case 'rpe': {
      exercice = { famille: 'europe', role: 'membre', code: null, lieu: null };
      mandat = { type: 'europe', libelle: feminin ? 'Députée européenne' : 'Député européen', depuis };
      break;
    }
    case 'afe': {
      const circonscription = champ(ligne, 'Libellé la circ. AFE', 'Libellé de la circonscription AFE');
      exercice = { famille: 'francais_etranger', role, code: null, lieu: `AFE ${circonscription}` };
      const base = fonctionBrute
        ? fonction(fonctionBrute, sexe)
        : feminin
          ? "Conseillère à l'Assemblée des Français de l'étranger"
          : "Conseiller à l'Assemblée des Français de l'étranger";
      mandat = { type: 'francais_etranger', libelle: `${base} (${circonscription})`, depuis };
      break;
    }
    case 'consfde': {
      const circonscription = champ(ligne, 'Libellé de la circonscription consulaire', 'Libellé la circonscription AFE');
      exercice = { famille: 'francais_etranger', role, code: null, lieu: circonscription };
      const base = fonctionBrute
        ? fonction(fonctionBrute, sexe)
        : feminin
          ? 'Conseillère des Français de l’étranger'
          : 'Conseiller des Français de l’étranger';
      mandat = { type: 'francais_etranger', libelle: `${base} (${circonscription})`, depuis };
      break;
    }
    case 'ca': {
      // Un maire d'arrondissement n'est pas le maire de Paris, de Lyon ou de
      // Marseille : le secteur est toujours écrit, jamais « Maire de Paris ».
      const secteur = nomDeSecteur(champ(ligne, 'Libellé du secteur'));
      const code = [champ(ligne, 'Code de la commune'), normaliserIdentite(secteur)].filter(Boolean).join('-');
      exercice = { famille: 'arrondissement', role, code: code || null, lieu: secteur };
      const base = fonctionBrute
        ? fonction(fonctionBrute, sexe)
        : feminin
          ? "Conseillère d'arrondissement"
          : "Conseiller d'arrondissement";
      mandat = { type: 'arrondissement', libelle: `${base} (${secteur})`, depuis };
      break;
    }
  }

  return { nom, prenom, sexe, dateNaissance: naissance, mandat, exercice };
}

// --- Rapprochement ------------------------------------------------------------

/** Une personne du répertoire : toutes ses lignes, tous fichiers confondus. */
export interface PersonneRne {
  nom: string;
  prenom: string;
  dateNaissance: string;
  mandats: MandatLocal[];
  /** Les lignes d'origine, dans l'ordre de lecture. */
  lignes: LigneRne[];
}

export interface CandidatIdentite {
  nom: string;
  prenom: string;
  dateNaissance: Date | null;
}

export interface MandatsRattaches {
  confiance: 'A' | 'B';
  mandats: MandatLocal[];
}

/** Regroupe les lignes par personne : même nom, même prénom, même date. */
export function regrouperPersonnes(lignes: LigneRne[]): Map<string, PersonneRne[]> {
  const personnes = new Map<string, PersonneRne>();
  for (const ligne of lignes) {
    const clef = `${normaliserIdentite(ligne.nom)}|${normaliserIdentite(ligne.prenom)}|${ligne.dateNaissance}`;
    const existante = personnes.get(clef);
    if (existante) {
      existante.mandats.push(ligne.mandat);
      existante.lignes.push(ligne);
    } else {
      personnes.set(clef, {
        nom: ligne.nom,
        prenom: ligne.prenom,
        dateNaissance: ligne.dateNaissance,
        mandats: [ligne.mandat],
        lignes: [ligne],
      });
    }
  }

  // Index par nom et date, comme `construireIndexPersonnes`.
  const index = new Map<string, PersonneRne[]>();
  for (const personne of personnes.values()) {
    const clef = `${normaliserIdentite(personne.nom)}|${personne.dateNaissance}`;
    const liste = index.get(clef);
    if (liste) liste.push(personne);
    else index.set(clef, [personne]);
  }
  return index;
}

/** Sans doublon (même libellé), dans l'ordre d'importance puis d'ancienneté. */
export function ordonnerMandats(mandats: MandatLocal[]): MandatLocal[] {
  const vus = new Map<string, MandatLocal>();
  for (const mandat of mandats) {
    const clef = mandat.libelle.toLowerCase();
    if (!vus.has(clef)) vus.set(clef, mandat);
  }
  return [...vus.values()].sort(
    (a, b) => RANG[a.type] - RANG[b.type] || (a.depuis ?? '9999').localeCompare(b.depuis ?? '9999') || a.libelle.localeCompare(b.libelle, 'fr')
  );
}

function distance(a: string, b: string): number {
  const ligne = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diagonale = ligne[0]!;
    ligne[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const haut = ligne[j]!;
      ligne[j] = Math.min(ligne[j]! + 1, ligne[j - 1]! + 1, diagonale + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonale = haut;
    }
  }
  return ligne[b.length]!;
}

/**
 * Deux prénoms peuvent-ils désigner la même personne ? Oui s'ils partagent un
 * prénom (« Loïc Murat Jean-Claude » / « Loïc », « Marie-Thérèse dite
 * Anne-Marie » / « Anne-Marie »), ou si le premier ne diffère que d'une
 * coquille (« Chistine » / « Christine », « Kamel » / « Kamal »). Non pour
 * « Bernard » / « Pascal » : même nom et même date de naissance, ce sont
 * peut-être des jumeaux.
 */
export function prenomsCompatibles(a: string, b: string): boolean {
  const jetons = (p: string) => p.split(/\s+/).map(normaliserIdentite).filter((j) => j.length > 0);
  const ja = jetons(a);
  const jb = jetons(b);
  if (ja.some((j) => jb.includes(j))) return true;
  const [pa, pb] = [ja[0] ?? '', jb[0] ?? ''];
  return pa.length >= 4 && pb.length >= 4 && distance(pa, pb) <= 2;
}

/**
 * La personne du répertoire qui correspond à une identité, ou `null` sans
 * certitude. Mêmes niveaux que `rattacher` : A si nom, prénom et date
 * concordent ; B si nom et date concordent pour une seule personne dont le
 * prénom est compatible (prénom d'usage, prénoms multiples, coquille d'un des
 * deux fichiers) ; rien sinon.
 */
export function trouverPersonne(
  identite: CandidatIdentite,
  index: Map<string, PersonneRne[]>
): { confiance: 'A' | 'B'; personne: PersonneRne } | null {
  const naissance = clefDate(identite.dateNaissance);
  if (!naissance) return null;
  const personnes = index.get(`${normaliserIdentite(identite.nom)}|${naissance}`);
  if (!personnes || personnes.length === 0) return null;

  const prenom = normaliserIdentite(identite.prenom);
  const memePrenom = personnes.filter((p) => normaliserIdentite(p.prenom) === prenom);
  if (memePrenom.length === 1) return { confiance: 'A', personne: memePrenom[0]! };
  if (memePrenom.length > 1) return null;
  if (personnes.length === 1 && prenomsCompatibles(identite.prenom, personnes[0]!.prenom)) {
    return { confiance: 'B', personne: personnes[0]! };
  }
  return null;
}

/** Une personne telle que le répertoire la nomme. */
export interface IdentiteRne {
  nom: string;
  prenom: string;
  /** AAAA-MM-JJ. */
  dateNaissance: string;
}

/** Deux noms partagent-ils un mot (« Bessin-Guérin » / « GUERIN », « Chazé » / « FOUCHER CHAZÉ ») ? */
function nomsApparentes(a: string, b: string): boolean {
  const mots = (n: string) => n.split(/[^\p{L}]+/u).map(normaliserIdentite).filter((j) => j.length >= 3);
  const mb = new Set(mots(b));
  return mots(a).some((j) => mb.has(j));
}

/**
 * Comme `trouverPersonne`, en passant s'il le faut par le nom que le répertoire
 * donne lui-même à ce parlementaire. Nos fiches portent le nom d'usage de
 * l'Assemblée ou du Sénat (« Vermorel », « Alexandra Martin (Gironde) »), le
 * répertoire le sien (« VERMOREL-MARQUES », « MARTIN »).
 *
 * `parlementairesRne` : ses fichiers des députés et des sénateurs en exercice.
 * Même date de naissance, même prénom, un mot du nom en commun et un siège au
 * Parlement : c'est la même personne, à condition d'être seule dans ce cas.
 */
export function trouverParlementaire(
  identite: CandidatIdentite,
  index: Map<string, PersonneRne[]>,
  parlementairesRne: readonly IdentiteRne[]
): { confiance: 'A' | 'B'; personne: PersonneRne } | null {
  const directe = trouverPersonne(identite, index);
  if (directe) return directe;

  const naissance = clefDate(identite.dateNaissance);
  const prenom = normaliserIdentite(identite.prenom);
  const noms = new Set(
    parlementairesRne
      .filter((p) => p.dateNaissance === naissance && normaliserIdentite(p.prenom) === prenom)
      .filter((p) => nomsApparentes(p.nom, identite.nom))
      .map((p) => p.nom)
  );
  if (noms.size !== 1) return null;
  const autrement = trouverPersonne({ ...identite, nom: [...noms][0]! }, index);
  return autrement && { confiance: 'B', personne: autrement.personne };
}

/** Mandats d'un candidat, ordonnés, ou `null` sans certitude. */
export function mandatsDuCandidat(
  candidat: CandidatIdentite,
  index: Map<string, PersonneRne[]>
): MandatsRattaches | null {
  const trouvee = trouverPersonne(candidat, index);
  return trouvee && { confiance: trouvee.confiance, mandats: ordonnerMandats(trouvee.personne.mandats) };
}
