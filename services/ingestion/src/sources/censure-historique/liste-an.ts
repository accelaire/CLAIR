// =============================================================================
// Censure : les deux listes officielles de l'Assemblée nationale
// =============================================================================
//
// L'Assemblée publie depuis 1958 deux tableaux tenus à la main, une table par
// législature, chacune précédée de son titre (« XVIIème législature ») :
//
//  - les engagements de responsabilité du Gouvernement (article 49, alinéa 3)
//    et les motions de censure qui y répondent :
//    https://www.assemblee-nationale.fr/dyn/engagements_responsabilite-motions_censures/engagements-de-responsabilite-du-gouvernement-et-motions-de-censure-depuis-1958
//  - les motions de censure « spontanées » (article 49, alinéa 2) :
//    https://www.assemblee-nationale.fr/dyn/engagements_responsabilite-motions_censures/motions-de-censure-depuis-1958
//
// Chaque page se termine par un « Bilan par Premier ministre », lu à part et
// reconnu à son en-tête, jamais à sa position.
//
// Saisie manuelle, donc irrégulière (pages relevées le 14/12/2026) :
//  - une cellule porte une valeur par motion, séparées par `<br>` ou par des
//    paragraphes `<p>` ;
//  - jour sur un chiffre (« 5.02.2025 »), « Pas de vote », cellules vides ;
//  - deux dépôts pour un seul vote (18.10.2023), un vote daté un an après le
//    dépôt (« 12.02.2026 » pour un dépôt du 10.02.2025), un vote antérieur au
//    dépôt (dépôt du 30.05.2025, vote du « 04.05.2025 ») ;
//  - motions spontanées sans objet ni Premier ministre (deux lignes de 2023) ;
//  - auteurs sous trois formes : « Nom Prénom (Grp.) » un par ligne puis
//    « et N membres » seul sur sa ligne (encore en juillet 2018), une phrase
//    « Prénom Nom (Grp.), … et N membres de l'Assemblée », civilités comprises
//    (depuis juillet 2018), ou un groupe « Groupe socialiste (49 membres) »
//    (années 1960 et 1970).
// Rien n'est corrigé ici : une ligne irrégulière est lue telle quelle et porte
// ses `anomalies` ; seule une page sans aucune ligne de données lève une
// erreur (structure changée).
//
// Module pur : il reçoit le HTML en chaîne, sans accès disque, réseau ni base.
// =============================================================================

import { load } from 'cheerio';

export interface MotionLue {
  /** ISO ; null si absente ou illisible (voir `anomalies` de l'engagement). */
  dateDepot: string | null;
  /** ISO ; null si « Pas de vote » ou absente. */
  dateVote: string | null;
  requis: number | null;
  obtenus: number | null;
}

export interface EngagementLu {
  legislature: number | null;
  /** Position dans la page, 0-based, ordre du document. */
  rang: number;
  /** Tel que publié (« Barre »). */
  premierMinistre: string;
  /** Lignes de la cellule « Projet de loi », nettoyées. */
  texteLignes: string[];
  /** `texteLignes` jointes par une espace. */
  texteTitre: string;
  /** Date d'engagement ISO ; chaîne vide si illisible (voir `anomalies`). */
  date: string;
  /** « séance du 16 » : date ISO du jour de séance. */
  seance: string | null;
  /** Appariées par position dans les cellules dépôt, vote, requis, obtenus. */
  motions: MotionLue[];
  anomalies: string[];
}

export interface MotionSpontaneeLue {
  legislature: number | null;
  rang: number;
  /** ISO ; chaîne vide si illisible (voir `anomalies`). */
  dateDepot: string;
  /** Cellule Auteurs, lignes jointes par une espace. */
  auteursBruts: string;
  /** Premier auteur nommé, « Prénom Nom », étiquette retirée ; null si l'auteur est un groupe. */
  premierSignataire: string | null;
  /** Auteurs nommés + « et N membres » ; N si « Groupe … (N membres) » ; null si illisible. */
  nombreSignataires: number | null;
  interpellations: string | null;
  /** Objet sans la parenthèse du Premier ministre ; null si vide. */
  objet: string | null;
  /** « Michel Debré », depuis la parenthèse finale de l'objet. */
  premierMinistre: string | null;
  dateVote: string | null;
  majoriteRequise: number | null;
  pour: number | null;
  /** La cellule « Pour » dit « adoptée ». */
  marqueeAdoptee: boolean;
  anomalies: string[];
}

export interface BilanEngagements { premierMinistre: string; engagements: number; textes: number; motions: number }
export interface BilanMotionsSpontanees { premierMinistre: string; motions: number }

/**
 * Délai au-delà duquel un vote paraît mal daté. Le vote a lieu quarante-huit
 * heures au moins après le dépôt, en pratique dans les jours qui suivent : au
 * delà d'un mois, la date est sans doute une coquille (« 12.02.2026 » pour un
 * dépôt du 10.02.2025).
 */
const DELAI_VOTE_MAX_JOURS = 31;

const ROMAINS = [
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
  'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX',
];

/** Civilités de la forme récente (« Mme Mathilde Panot », « MM. Boris Vallaud ») : la plus longue d'abord. */
const CIVILITE = /^(?:Mmes|Mme|Mlles|Mlle|MM|M)\.?\s+/;

/** « Michel Debré », « Dominique de Villepin » : une majuscule, puis au moins deux mots. */
const NOM_DE_PERSONNE = /^\p{Lu}[\p{L}'’.-]*(?:\s+[\p{L}'’.-]+)+$/u;

const nettoyer = (texte: string): string => texte.replace(/[\s\u00A0\u202F]+/g, ' ').trim();

/** Forme de comparaison d'un en-tête : minuscules, sans accents. */
const forme = (texte: string): string => texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** `17.11.1979` -> `1979-11-17` ; null si la cellule ne contient pas de date jj.mm.aaaa valide (date de calendrier réelle). */
export function dateListe(texte: string): string | null {
  // Le jour s'écrit parfois sur un chiffre (« 5.02.2025 »).
  const m = /(?<!\d)(\d{1,2})\.(\d{1,2})\.(\d{4})(?!\d)/.exec(texte);
  return m ? dateCivile(Number(m[3]), Number(m[2]), Number(m[1])) : null;
}

/** Date ISO d'un jour de calendrier réel ; null pour un 31 juin. */
function dateCivile(annee: number, mois: number, jour: number): string | null {
  const d = new Date(Date.UTC(annee, mois - 1, jour));
  if (d.getUTCFullYear() !== annee || d.getUTCMonth() !== mois - 1 || d.getUTCDate() !== jour) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Jour de séance d'après « (séance du 16) » : même mois que l'engagement, ou
 * mois précédent si le jour est plus grand que celui de l'engagement (séance
 * ouverte le 31 et levée le 1er).
 */
function dateSeance(dateEngagement: string, jourSeance: number): string | null {
  const [annee = 0, mois = 0, jour = 0] = dateEngagement.split('-').map(Number);
  if (jourSeance <= jour) return dateCivile(annee, mois, jourSeance);
  return mois === 1 ? dateCivile(annee - 1, 12, jourSeance) : dateCivile(annee, mois - 1, jourSeance);
}

/** `XVIIème législature` -> 17 ; `Ière législature` -> 1 ; null sinon. Chiffres romains I à XX. */
export function numeroLegislature(titre: string): number | null {
  const m = /^([IVX]+)\s*(?:ère|ere|re|ème|eme|e)?\s+l[ée]gislature$/iu.exec(nettoyer(titre));
  if (!m) return null;
  const rang = ROMAINS.indexOf((m[1] ?? '').toUpperCase());
  return rang === -1 ? null : rang + 1;
}

/**
 * Ordre « Nom Prénom (Grp.) » de l'Assemblée avant 2019 environ -> « Prénom Nom » :
 * si le nom est suivi d'une étiquette de groupe entre parenthèses, le dernier mot est le prénom
 * (« Bayou Raoul (Soc.) » -> « Raoul Bayou », « Le Pen Jean-Marie (FN) » -> « Jean-Marie Le Pen »,
 * « Giscard d'Estaing Valéry (UDF) » -> « Valéry Giscard d'Estaing ») ; sans étiquette, le nom est
 * déjà dans l'ordre (« Mathilde Panot ») et rendu tel quel. Espaces insécables normalisés.
 * Une civilité (« Mme Mathilde Panot (LFI-NUPES) ») annonce l'ordre « Prénom Nom » : elle est
 * retirée avec l'étiquette, sans inversion.
 */
export function prenomNom(auteur: string): string {
  const propre = nettoyer(auteur);
  const civilite = CIVILITE.exec(propre);
  const sansCivilite = propre.slice(civilite?.[0].length ?? 0);
  // Étiquette finale, parfois mal fermée.
  const etiquette = /^(.+?)\s*\([^()]*\)?\s*$/.exec(sansCivilite);
  if (!etiquette) return sansCivilite;
  const nom = etiquette[1] ?? '';
  if (civilite) return nom;
  const mots = nom.split(' ');
  const prenom = mots.pop();
  return prenom && mots.length > 0 ? `${prenom} ${mots.join(' ')}` : nom;
}

/**
 * Lignes d'une cellule, nettoyées, sans les vides : le HTML est coupé sur
 * `<br>` et sur les paragraphes (les deux séparent les valeurs d'une même
 * cellule), puis chaque morceau est ramené à son texte, entités décodées.
 */
function lignesCellule(html: string): string[] {
  return html
    .split(/<br\s*\/?>|<\/?p(?:\s[^>]*)?>/i)
    .map((morceau) => nettoyer(load(morceau, null, false).root().text()))
    .filter((ligne) => ligne !== '');
}

/** Cellule d'en-tête : tout son texte est en `<strong>` (« Gouvernement », « Dépôt », « Total »). */
function celluleEnTete(html: string): boolean {
  return /<strong\b/i.test(html)
    && lignesCellule(html.replace(/<strong\b[^>]*>[\s\S]*?<\/strong>/gi, '')).length === 0;
}

/**
 * Rangée d'en-tête, reconnue à sa première cellule : la cellule « Pour »
 * d'une motion adoptée est elle aussi tout en `<strong>`, elle ne compte pas.
 */
function estEnTete(rangee: string[]): boolean {
  const premiere = rangee[0];
  return premiere !== undefined && celluleEnTete(premiere);
}

type NatureTable = 'engagements' | 'motionsSpontanees' | 'bilanEngagements' | 'bilanMotionsSpontanees' | 'autre';

interface TableLue {
  nature: NatureTable;
  legislature: number | null;
  /** Rangées hors en-tête : le HTML de chaque cellule. */
  lignes: string[][];
}

/** Nature d'une table d'après le texte de ses rangées d'en-tête. */
function natureTable(enTetes: string[][]): NatureTable {
  const libelles = forme(enTetes.flat().map((cellule) => lignesCellule(cellule).join(' ')).join(' '));
  if (libelles.includes('premier ministre')) {
    if (libelles.includes('engagements')) return 'bilanEngagements';
    if (libelles.includes('spontanees')) return 'bilanMotionsSpontanees';
  }
  if (libelles.includes('gouvernement') && libelles.includes('projet de loi')) return 'engagements';
  if (libelles.includes('depot') && libelles.includes('auteurs')) return 'motionsSpontanees';
  return 'autre';
}

/** Les tables de la page, chacune avec la législature du dernier titre qui la précède. */
function lireTables(html: string): TableLue[] {
  const $ = load(html);
  return $('table').toArray().map((table) => {
    const rangees = $(table).find('tr').toArray()
      .map((tr) => $(tr).children('td, th').toArray().map((cellule) => $(cellule).html() ?? ''));
    let legislature: number | null = null;
    for (const precedent of $(table).prevAll('p, h2, h3, h4').toArray()) {
      legislature = numeroLegislature($(precedent).text());
      if (legislature !== null) break;
    }
    return {
      nature: natureTable(rangees.filter(estEnTete)),
      legislature,
      lignes: rangees.filter((rangee) => !estEnTete(rangee)),
    };
  });
}

/** Entier d'une cellule ; null si elle est vide ou porte « - » ; NaN si elle est illisible. */
function entierCellule(texte: string): number | null {
  const t = nettoyer(texte);
  if (t === '' || /^[-–—]$/.test(t)) return null;
  return /^\d+$/.test(t) ? Number(t) : Number.NaN;
}

/** Entier d'une cellule ; une valeur illisible (ou absente, si `obligatoire`) est consignée. */
function entier(texte: string, libelle: string, anomalies: string[], obligatoire = false): number | null {
  const valeur = entierCellule(texte);
  if (valeur === null) {
    if (obligatoire) anomalies.push(`${libelle} : valeur absente`);
    return null;
  }
  if (Number.isNaN(valeur)) {
    anomalies.push(`${libelle} : valeur illisible « ${nettoyer(texte)} »`);
    return null;
  }
  return valeur;
}

/** Vote antérieur au dépôt, ou trop tardif pour être bien daté. */
function controlerDelai(dateDepot: string, dateVote: string, prefixe: string, anomalies: string[]): void {
  const jours = (Date.parse(dateVote) - Date.parse(dateDepot)) / 86_400_000;
  if (jours < 0) {
    anomalies.push(`${prefixe}vote (${dateVote}) antérieur au dépôt (${dateDepot})`);
  } else if (jours > DELAI_VOTE_MAX_JOURS) {
    anomalies.push(`${prefixe}vote (${dateVote}) plus de ${DELAI_VOTE_MAX_JOURS} jours après le dépôt (${dateDepot})`);
  }
}

/** Motions d'un engagement, appariées par position dans les quatre cellules. */
function apparierMotions(
  depots: string[],
  votes: string[],
  requis: string[],
  obtenus: string[],
  dateReference: string | null,
  anomalies: string[],
): MotionLue[] {
  const tailles = [depots.length, votes.length, requis.length, obtenus.length];
  const nombre = Math.max(...tailles);
  if (nombre === 0) return [];
  if (tailles.some((taille) => taille !== nombre)) {
    anomalies.push(
      `nombres de valeurs différents : ${depots.length} dépôt(s), ${votes.length} vote(s), `
      + `${requis.length} requis, ${obtenus.length} obtenus`,
    );
  }

  const motions: MotionLue[] = [];
  for (let i = 0; i < nombre; i++) {
    const prefixe = `motion ${i + 1} : `;
    const depot = depots[i] ?? '';
    const vote = votes[i] ?? '';

    const dateDepot = depot ? dateListe(depot) : null;
    if (depot && !dateDepot) anomalies.push(`${prefixe}date de dépôt illisible « ${depot} »`);
    if (dateDepot && dateReference && dateDepot < dateReference) {
      anomalies.push(`${prefixe}dépôt (${dateDepot}) antérieur à l'engagement (${dateReference})`);
    }

    let dateVote: string | null = null;
    if (/pas de vote/i.test(vote)) {
      anomalies.push(`${prefixe}pas de vote`);
    } else if (vote) {
      dateVote = dateListe(vote);
      if (!dateVote) anomalies.push(`${prefixe}date du vote illisible « ${vote} »`);
    }
    if (dateDepot && dateVote) controlerDelai(dateDepot, dateVote, prefixe, anomalies);

    motions.push({
      dateDepot,
      dateVote,
      requis: entier(requis[i] ?? '', `${prefixe}suffrages requis`, anomalies),
      obtenus: entier(obtenus[i] ?? '', `${prefixe}suffrages obtenus`, anomalies),
    });
  }
  return motions;
}

function lireEngagement(cellules: string[], legislature: number | null, rang: number): EngagementLu {
  const [gouvernement = [], projet = [], engagement = [], depots = [], votes = [], requis = [], obtenus = []] =
    cellules.map(lignesCellule);
  const anomalies: string[] = [];

  const premierMinistre = gouvernement.join(' ');
  if (!premierMinistre) anomalies.push('Premier ministre absent');
  if (projet.length === 0) anomalies.push('intitulé du texte absent');

  const date = dateListe(engagement.join(' '));
  if (!date) anomalies.push(`date d'engagement illisible « ${engagement.join(' ')} »`);

  let seance: string | null = null;
  const ligneSeance = engagement.find((ligne) => /s[ée]ance/i.test(ligne));
  if (ligneSeance) {
    const jour = /s[ée]ance\s+du\s+(\d{1,2})\b/i.exec(ligneSeance)?.[1];
    seance = date && jour ? dateSeance(date, Number(jour)) : null;
    if (!seance) anomalies.push(`jour de séance illisible « ${ligneSeance} »`);
  }

  return {
    legislature,
    rang,
    premierMinistre,
    texteLignes: projet,
    texteTitre: projet.join(' '),
    date: date ?? '',
    seance,
    motions: apparierMotions(depots, votes, requis, obtenus, seance ?? date, anomalies),
    anomalies,
  };
}

/** Engagements de responsabilité (article 49, alinéa 3), dans l'ordre de la page. */
export function lireEngagements(html: string): EngagementLu[] {
  const engagements: EngagementLu[] = [];
  for (const table of lireTables(html)) {
    if (table.nature !== 'engagements') continue;
    // Une législature sans recours n'a qu'une cellule « Néant » : écartée ici.
    for (const cellules of table.lignes) {
      if (cellules.length !== 7) continue;
      engagements.push(lireEngagement(cellules, table.legislature, engagements.length));
    }
  }
  if (engagements.length === 0) {
    throw new Error('Engagements de responsabilité (AN) : aucune ligne de données, la structure de la page a changé');
  }
  return engagements;
}

interface Signataires {
  premier: string | null;
  nombre: number | null;
}

/** Premier signataire et nombre de signataires, selon les trois formes de la cellule Auteurs. */
function lireAuteurs(lignes: string[]): Signataires {
  const texte = lignes.join(' ');

  // « Groupe socialiste (49 membres) » : le groupe dépose, aucun nom.
  const groupe = /^groupe\b.*\(\s*(\d+)\s+membres\s*\)/i.exec(texte);
  if (groupe) return { premier: null, nombre: Number(groupe[1]) };

  // Forme ancienne : un auteur par ligne, « Nom Prénom (Grp.) », puis
  // « et N membres » seul sur sa ligne.
  const membres = /^et\s+(\d+)\s+membres\b/i.exec(lignes[lignes.length - 1] ?? '');
  if (lignes.length >= 2 && membres) {
    const noms = lignes.slice(0, -1);
    return { premier: prenomNom(noms[0] ?? ''), nombre: noms.length + Number(membres[1]) };
  }

  // Forme récente : une phrase « Prénom Nom (Grp.), Prénom Nom et N membres
  // de l'Assemblée », civilités comprises. Les noms y sont déjà dans l'ordre :
  // les étiquettes sont retirées avant `prenomNom`, qui n'inverse donc rien.
  const phrase = /^(.+?)\s+et\s+(\d+)\s+membres\b/i.exec(texte);
  if (phrase) {
    const noms = (phrase[1] ?? '')
      .replace(/\s*\([^()]*\)/g, '')
      .split(/\s*,\s*|\s+et\s+/)
      .map((nom) => prenomNom(nom))
      .filter((nom) => nom !== '');
    if (noms.length > 0) return { premier: noms[0] ?? null, nombre: noms.length + Number(phrase[2]) };
  }

  return { premier: lignes[0] ? prenomNom(lignes[0]) : null, nombre: null };
}

/**
 * Objet et Premier ministre : la dernière ligne finit par le Premier
 * ministre entre parenthèses (« (Michel Debré) », ou en fin de phrase
 * « Mercosur et budget (Sébastien Lecornu) »). Une parenthèse qui ne contient
 * pas un nom de personne (« (crise agricole) », « (PPE3) ») reste dans l'objet.
 */
function lireObjet(lignes: string[], anomalies: string[]): { objet: string | null; premierMinistre: string | null } {
  const derniere = lignes[lignes.length - 1];
  if (derniere === undefined) {
    anomalies.push('objet et Premier ministre absents');
    return { objet: null, premierMinistre: null };
  }

  const m = /\(([^()]*)(\))?\s*$/.exec(derniere);
  const candidat = nettoyer(m?.[1] ?? '');
  if (!m || !NOM_DE_PERSONNE.test(candidat)) {
    anomalies.push('Premier ministre absent de l\'objet');
    return { objet: lignes.join(' ') || null, premierMinistre: null };
  }
  if (!m[2]) anomalies.push(`parenthèse du Premier ministre non fermée « ${derniere} »`);

  const objet = [...lignes.slice(0, -1), nettoyer(derniere.slice(0, m.index))].filter(Boolean).join(' ');
  return { objet: objet || null, premierMinistre: candidat };
}

function lireMotionSpontanee(cellules: string[], legislature: number | null, rang: number): MotionSpontaneeLue {
  const [depot = [], auteurs = [], interpellations = [], objet = [], vote = [], majorite = [], pour = []] =
    cellules.map(lignesCellule);
  const anomalies: string[] = [];

  const dateDepot = dateListe(depot.join(' '));
  if (!dateDepot) anomalies.push(`date de dépôt illisible « ${depot.join(' ')} »`);

  const auteursBruts = auteurs.join(' ');
  const signataires = lireAuteurs(auteurs);
  if (signataires.nombre === null) anomalies.push(`signataires illisibles « ${auteursBruts} »`);

  const lu = lireObjet(objet, anomalies);

  const texteVote = vote.join(' ');
  const dateVote = dateListe(texteVote);
  if (!dateVote) anomalies.push(texteVote ? `date du vote illisible « ${texteVote} »` : 'date du vote absente');
  if (dateDepot && dateVote) controlerDelai(dateDepot, dateVote, '', anomalies);

  const majoriteRequise = entier(majorite.join(' '), 'majorité requise', anomalies, true);
  const marqueeAdoptee = pour.some((ligne) => /adopt/i.test(ligne));
  const voixPour = entier(pour.filter((ligne) => !/adopt/i.test(ligne)).join(' '), 'voix pour', anomalies, true);
  if (voixPour !== null && majoriteRequise !== null && (voixPour >= majoriteRequise) !== marqueeAdoptee) {
    anomalies.push(
      marqueeAdoptee
        ? `marquée adoptée avec ${voixPour} voix pour une majorité requise de ${majoriteRequise}`
        : `${voixPour} voix pour atteignent la majorité requise de ${majoriteRequise} sans la mention « adoptée »`,
    );
  }

  return {
    legislature,
    rang,
    dateDepot: dateDepot ?? '',
    auteursBruts,
    premierSignataire: signataires.premier,
    nombreSignataires: signataires.nombre,
    interpellations: interpellations.join(' ') || null,
    objet: lu.objet,
    premierMinistre: lu.premierMinistre,
    dateVote,
    majoriteRequise,
    pour: voixPour,
    marqueeAdoptee,
    anomalies,
  };
}

/** Motions de censure « spontanées » (article 49, alinéa 2), dans l'ordre de la page. */
export function lireMotionsSpontanees(html: string): MotionSpontaneeLue[] {
  const motions: MotionSpontaneeLue[] = [];
  for (const table of lireTables(html)) {
    if (table.nature !== 'motionsSpontanees') continue;
    for (const cellules of table.lignes) {
      if (cellules.length !== 7) continue;
      motions.push(lireMotionSpontanee(cellules, table.legislature, motions.length));
    }
  }
  if (motions.length === 0) {
    throw new Error('Motions de censure spontanées (AN) : aucune ligne de données, la structure de la page a changé');
  }
  return motions;
}

/**
 * Lignes d'un bilan par Premier ministre. La période qui suit le nom est
 * retirée, sous toutes ses formes (« Michel Debré (1959-1962) », « Pierre
 * Mauroy(1981-1984) », « Pierre Messmer (1972-1974 », « Gabriel Attal (9
 * janvier au 16 juillet 2024) »). La ligne « Total » est écartée, comme une
 * ligne au nombre illisible : le bilan sert de contrôle, il n'invente aucun
 * compte.
 */
function lireBilan(
  html: string,
  nature: NatureTable,
  colonnes: number,
  libelle: string,
): { premierMinistre: string; nombres: number[] }[] {
  const lignes: { premierMinistre: string; nombres: number[] }[] = [];
  for (const table of lireTables(html)) {
    if (table.nature !== nature) continue;
    for (const cellules of table.lignes) {
      if (cellules.length !== colonnes + 1) continue;
      const [nom = [], ...valeurs] = cellules.map(lignesCellule);
      const premierMinistre = nettoyer(nom.join(' ').replace(/\(.*$/, ''));
      if (!premierMinistre || /^total$/i.test(premierMinistre)) continue;
      const nombres = valeurs.map((valeur) => entierCellule(valeur.join(' ')));
      if (nombres.some((n) => n === null || Number.isNaN(n))) continue;
      lignes.push({ premierMinistre, nombres: nombres.map((n) => n ?? 0) });
    }
  }
  if (lignes.length === 0) {
    throw new Error(`${libelle} (AN) : aucune ligne de bilan, la structure de la page a changé`);
  }
  return lignes;
}

/** « Bilan par Premier ministre » de la page des engagements de responsabilité. */
export function lireBilanEngagements(html: string): BilanEngagements[] {
  return lireBilan(html, 'bilanEngagements', 3, 'Bilan des engagements de responsabilité')
    .map(({ premierMinistre, nombres: [engagements = 0, textes = 0, motions = 0] }) => ({
      premierMinistre,
      engagements,
      textes,
      motions,
    }));
}

/** « Bilan par Premier ministre » de la page des motions de censure spontanées. */
export function lireBilanMotionsSpontanees(html: string): BilanMotionsSpontanees[] {
  return lireBilan(html, 'bilanMotionsSpontanees', 1, 'Bilan des motions de censure spontanées')
    .map(({ premierMinistre, nombres: [motions = 0] }) => ({ premierMinistre, motions }));
}
