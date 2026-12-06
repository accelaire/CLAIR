// =============================================================================
// Déclarations HATVP (G4, #127) : ce que dit la source, sous une forme stable
// =============================================================================
//
// Deux fichiers de l'open data de la HATVP (Licence Ouverte), régénérés
// ensemble :
//  - `liste.csv` : une ligne par déclaration listée, publiée ou non encore
//    publiée, avec la page de la personne (`url_dossier`), l'identifiant AN ou
//    Sénat d'un parlementaire (`id_origine`) et le PDF publié (`nom_fichier`) ;
//  - `declarations.xml` : le contenu des déclarations publiées en open data.
//    Aucune clé commune avec la liste : la jointure se fait sur la personne, la
//    famille de déclaration et la date de dépôt (`joindreContenus`).
//
// Ce que CLAIR reprend, et pourquoi (SPEC-DECLARATIONS-HATVP §2, §5) :
//  - périmètre : députés, sénateurs, membres du Gouvernement ;
//  - le patrimoine d'un parlementaire n'est que consultable en préfecture
//    (Code électoral, art. LO 135-2) : ni document, ni contenu ;
//  - le patrimoine d'un ministre est publié, mais la loi n'en prévoit pas la
//    réutilisation (loi 2013-907, art. 5 IV) : son document, pas son contenu ;
//  - le contenu des déclarations d'intérêts est repris tel que saisi par le
//    déclarant, sans interprétation. Le nom du conjoint, que la loi exclut de
//    la publication, n'est jamais repris.
// =============================================================================

/** Types de mandat repris. Les élus locaux, députés européens, etc. sont hors périmètre. */
export const TYPES_MANDAT = ['depute', 'senateur', 'gouvernement'] as const;
export type TypeMandat = (typeof TYPES_MANDAT)[number];

export const TYPES_PARLEMENTAIRES: readonly string[] = ['depute', 'senateur'];

/** Libellés des types de document, tels que la HATVP les nomme. */
export const LIBELLES_DOCUMENT: Record<string, string> = {
  dia: "Déclaration d'intérêts et d'activités",
  diam: "Déclaration d'intérêts et d'activités (modification)",
  di: "Déclaration d'intérêts",
  dim: "Déclaration d'intérêts (modification)",
  dsp: 'Déclaration de situation patrimoniale',
  dspm: 'Déclaration de situation patrimoniale (modification)',
  dspfm: 'Déclaration de situation patrimoniale de fin de mandat',
  appreciation: 'Appréciation de la Haute Autorité',
};

/** Famille d'une déclaration : ce que le XML appelle `typeDeclaration` (une modificative y est un drapeau). */
export function familleDocument(typeDocument: string): 'dia' | 'di' | 'dsp' | 'dspfm' | null {
  switch (typeDocument) {
    case 'dia':
    case 'diam':
      return 'dia';
    case 'di':
    case 'dim':
      return 'di';
    case 'dsp':
    case 'dspm':
      return 'dsp';
    case 'dspfm':
      return 'dspfm';
    default:
      return null;
  }
}

export const estPatrimoine = (typeDocument: string): boolean => typeDocument.startsWith('dsp');
export const estInterets = (typeDocument: string): boolean => familleDocument(typeDocument) === 'dia' || familleDocument(typeDocument) === 'di';

/** Statut d'une déclaration publiée, tel que la liste l'écrit. */
export const STATUT_LIVREE = 'Livrée';

/** Marque des champs que la HATVP ne publie pas (adresses, noms des proches…). */
export const MARQUE_NON_PUBLIE = '[Données non publiées]';

export class LigneInvalide extends Error {}

// -----------------------------------------------------------------------------
// Noms
// -----------------------------------------------------------------------------

/**
 * Clé de comparaison d'un nom : sans accents ni casse, sans ponctuation, sans
 * la précision entre parenthèses que la HATVP ajoute aux homonymes
 * (« MARTIN (ALPES-MARITIMES) »). Égalité stricte entre clés : jamais de
 * sous-chaîne (AGENTS.md).
 */
export function cleNom(valeur: string): string {
  return valeur
    .replace(/\([^)]*\)/g, ' ')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim();
}

const mots = (valeur: string): Set<string> => new Set(cleNom(valeur).split(' ').filter(Boolean));
const seCroisent = (a: Set<string>, b: Set<string>): boolean => [...a].some((m) => b.has(m));

// -----------------------------------------------------------------------------
// liste.csv
// -----------------------------------------------------------------------------

/** Colonnes de `liste.csv` lues ici. Une colonne absente arrête la synchronisation. */
export const COLONNES_LISTE = [
  'civilite', 'prenom', 'nom', 'type_mandat', 'qualite', 'type_document', 'departement',
  'date_publication', 'date_depot', 'nom_fichier', 'url_dossier', 'statut_publication', 'id_origine',
] as const;

export type LigneListe = Record<(typeof COLONNES_LISTE)[number], string>;

export function verifierColonnesListe(entete: readonly string[]): void {
  const manquantes = COLONNES_LISTE.filter((c) => !entete.includes(c));
  if (manquantes.length > 0) {
    throw new Error(`HATVP liste.csv : colonnes absentes (${manquantes.join(', ')}), la source a changé de forme`);
  }
}

export interface DeclarationListee {
  urlDossier: string;
  civilite: string | null;
  prenom: string;
  nom: string;
  typeMandat: TypeMandat;
  typeDocument: string;
  qualite: string | null;
  departement: string | null;
  dateDepot: string | null; // AAAA-MM-JJ
  datePublication: string | null; // AAAA-MM-JJ
  statut: string;
  /** Nom du fichier tel que listé (clé de la ligne), même quand le document n'est pas public */
  nomFichier: string | null;
  /** PDF publié, s'il est public (cf. `documentPublic`) */
  document: string | null;
  /** Identifiant AN (`PA…`) ou matricule Sénat, quand la liste le donne */
  identifiantParlementaire: string | null;
}

const vide = (v: string | undefined): string | null => {
  const t = (v ?? '').trim();
  return t === '' ? null : t;
};

function dateIso(v: string | undefined, champ: string): string | null {
  const t = vide(v);
  if (!t) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || Number.isNaN(Date.parse(`${t}T00:00:00Z`))) {
    throw new LigneInvalide(`${champ} illisible : « ${t} »`);
  }
  return t;
}

/**
 * Le PDF d'une déclaration est public quand la HATVP l'a livré, sauf le
 * patrimoine d'un parlementaire : « Livrée » veut alors dire transmise à la
 * préfecture, et le fichier n'est pas en ligne (404 sur hatvp.fr, vérifié le
 * 06/12/2026).
 */
export function documentPublic(l: { typeMandat: string; typeDocument: string; statut: string; nomFichier: string | null }): string | null {
  if (!l.nomFichier || l.statut !== STATUT_LIVREE) return null;
  if (TYPES_PARLEMENTAIRES.includes(l.typeMandat) && estPatrimoine(l.typeDocument)) return null;
  return l.nomFichier;
}

/** Une ligne de la liste dans le périmètre, ou null si elle est hors périmètre. */
export function normaliserLigneListe(l: LigneListe): DeclarationListee | null {
  const typeMandat = (l.type_mandat ?? '').trim();
  if (!(TYPES_MANDAT as readonly string[]).includes(typeMandat)) return null;

  const urlDossier = vide(l.url_dossier);
  if (!urlDossier || !urlDossier.startsWith('/pages_nominatives/')) {
    throw new LigneInvalide(`url_dossier illisible : « ${l.url_dossier ?? ''} » (${l.prenom} ${l.nom})`);
  }
  const typeDocument = (l.type_document ?? '').trim();
  if (!(typeDocument in LIBELLES_DOCUMENT)) {
    throw new LigneInvalide(`type_document inconnu : « ${typeDocument} » (${urlDossier})`);
  }
  const prenom = vide(l.prenom);
  const nom = vide(l.nom);
  if (!prenom || !nom) throw new LigneInvalide(`nom ou prénom absent (${urlDossier})`);

  const idOrigine = vide(l.id_origine);
  let identifiantParlementaire: string | null = null;
  if (idOrigine && typeMandat === 'depute') {
    if (!/^\d+$/.test(idOrigine)) throw new LigneInvalide(`id_origine de député illisible : « ${idOrigine} » (${urlDossier})`);
    identifiantParlementaire = `PA${idOrigine}`;
  } else if (idOrigine && typeMandat === 'senateur') {
    if (!/^\d+[A-Z]$/.test(idOrigine)) throw new LigneInvalide(`id_origine de sénateur illisible : « ${idOrigine} » (${urlDossier})`);
    identifiantParlementaire = idOrigine;
  }

  const base = {
    typeMandat: typeMandat as TypeMandat,
    typeDocument,
    statut: (l.statut_publication ?? '').trim(),
    nomFichier: vide(l.nom_fichier),
  };
  return {
    urlDossier,
    civilite: vide(l.civilite),
    prenom,
    nom,
    ...base,
    qualite: vide(l.qualite),
    departement: vide(l.departement),
    dateDepot: dateIso(l.date_depot, 'date_depot'),
    datePublication: dateIso(l.date_publication, 'date_publication'),
    document: documentPublic(base),
    identifiantParlementaire,
  };
}

/**
 * Clé de chaque ligne au sein de sa personne : le nom du fichier s'il y en a un
 * (unique dans la liste), sinon type, date de dépôt et rang parmi les lignes
 * identiques. La liste a des lignes identiques : deux modificatives déposées le
 * même jour, pas encore publiées (sénatrice Belim, 12/11/2026).
 */
export function clesSource(lignes: readonly DeclarationListee[]): string[] {
  const rangs = new Map<string, number>();
  return lignes.map((l) => {
    if (l.nomFichier) return l.nomFichier;
    const base = `${l.urlDossier}|${l.typeMandat}|${l.typeDocument}|${l.dateDepot ?? ''}`;
    const rang = (rangs.get(base) ?? 0) + 1;
    rangs.set(base, rang);
    return `${l.typeMandat}|${l.typeDocument}|${l.dateDepot ?? 'sans-date'}|${rang}`;
  });
}

// -----------------------------------------------------------------------------
// declarations.xml
// -----------------------------------------------------------------------------

/** Nœud tel que rendu par xml2js avec `explicitArray: false`. */
type Noeud = Record<string, unknown>;

const estNoeud = (v: unknown): v is Noeud => typeof v === 'object' && v !== null && !Array.isArray(v);

function enListe(v: unknown): unknown[] {
  if (v === undefined || v === null || v === '') return [];
  return Array.isArray(v) ? v : [v];
}

function enfant(n: unknown, ...chemin: string[]): unknown {
  let courant: unknown = n;
  for (const c of chemin) {
    if (!estNoeud(courant)) return undefined;
    courant = courant[c];
  }
  return courant;
}

/**
 * Texte d'un champ saisi par le déclarant, tel quel : seuls les blancs de mise
 * en page autour de la marque « [Données non publiées] » et les espaces en
 * série sont réduits. Les retours à la ligne du déclarant restent.
 */
export function texte(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v
    .replace(/\s*\[Données non publiées\]\s*/g, ` ${MARQUE_NON_PUBLIE} `)
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return t === '' ? null : t;
}

function booleen(v: unknown): boolean | null {
  const t = texte(v);
  return t === 'true' ? true : t === 'false' ? false : null;
}

export interface Remuneration {
  /** « Net », « Brut », tel que déclaré */
  brutNet: string | null;
  /** Montants par année, tels que saisis (« 44 571 ») */
  montants: Array<{ annee: string; montant: string | null }>;
  /** Rémunération décrite en texte libre (participations financières) */
  texte: string | null;
}

function remuneration(v: unknown): Remuneration | null {
  if (typeof v === 'string') {
    const t = texte(v);
    return t ? { brutNet: null, montants: [], texte: t } : null;
  }
  if (!estNoeud(v)) return null;
  const montants = enListe(enfant(v, 'montant', 'montant'))
    .filter(estNoeud)
    .map((m) => ({ annee: texte(m.annee) ?? '', montant: texte(m.montant) }))
    .filter((m) => m.annee !== '' || m.montant !== null);
  const brutNet = texte(v.brutNet);
  if (montants.length === 0 && !brutNet) return null;
  return { brutNet, montants, texte: null };
}

/**
 * Les sections d'une déclaration d'intérêts, dans l'ordre du formulaire, avec
 * pour chaque champ repris sa clé stable et sa source dans le XML. Le nom du
 * conjoint (`nomConjoint`) n'est pas repris : la loi l'exclut de la publication
 * et la HATVP le masque toujours.
 */
const SECTIONS = {
  activitesProfessionnelles: {
    source: 'activProfCinqDerniereDto',
    champs: { description: 'description', employeur: 'employeur', debut: 'dateDebut', fin: 'dateFin' },
  },
  activitesConsultant: {
    source: 'activConsultantDto',
    champs: { employeur: 'nomEmployeur', description: 'description', debut: 'dateDebut', fin: 'dateFin' },
  },
  organesDirigeants: {
    source: 'participationDirigeantDto',
    champs: { societe: 'nomSociete', activite: 'activite', debut: 'dateDebut', fin: 'dateFin' },
  },
  participationsFinancieres: {
    source: 'participationFinanciereDto',
    champs: {
      societe: 'nomSociete', evaluation: 'evaluation', capitalDetenu: 'capitalDetenu', nombreParts: 'nombreParts',
      conseil: 'actiConseil', organisationConseil: 'nomOrganisationConseil',
    },
  },
  activitesConjoint: {
    source: 'activProfConjointDto',
    champs: { employeur: 'employeurConjoint', activite: 'activiteProf' },
  },
  fonctionsBenevoles: {
    source: 'fonctionBenevoleDto',
    champs: { structure: 'nomStructure', activite: 'descriptionActivite' },
  },
  mandatsElectifs: {
    source: 'mandatElectifDto',
    champs: { mandat: 'descriptionMandat', debut: 'dateDebut', fin: 'dateFin' },
  },
  collaborateurs: {
    source: 'activCollaborateursDto',
    champs: { nom: 'nom', employeur: 'employeur', activite: 'descriptionActivite' },
  },
  observations: {
    source: 'observationInteretDto',
    champs: { contenu: 'contenu' },
  },
} as const;

export type CleSection = keyof typeof SECTIONS;
export const ORDRE_SECTIONS = Object.keys(SECTIONS) as CleSection[];

export interface ElementDeclare {
  /** Champs propres à la section (cf. SECTIONS), textes tels que saisis */
  champs: Record<string, string | null>;
  remuneration: Remuneration | null;
  /** Activité conservée pendant le mandat ou les fonctions (null : non renseigné) */
  conservee: boolean | null;
  commentaire: string | null;
}

export interface SectionDeclaree {
  /** Le déclarant a coché « néant » */
  neant: boolean;
  elements: ElementDeclare[];
}

/** Contenu d'une déclaration d'intérêts. `version` change si la forme change. */
export interface ContenuInterets {
  version: 1;
  sections: Record<CleSection, SectionDeclaree>;
}

export function contenuInterets(declaration: Noeud): ContenuInterets {
  const sections = {} as Record<CleSection, SectionDeclaree>;
  for (const cle of ORDRE_SECTIONS) {
    const def = SECTIONS[cle];
    const noeud = declaration[def.source];
    const elements = enListe(enfant(noeud, 'items', 'items')).filter(estNoeud).map((item): ElementDeclare => {
      const champs: Record<string, string | null> = {};
      for (const [cleChamp, source] of Object.entries(def.champs)) champs[cleChamp] = texte(item[source]);
      return {
        champs,
        remuneration: remuneration(item.remuneration),
        conservee: booleen(item.conservee),
        commentaire: texte(item.commentaire),
      };
    });
    sections[cle] = { neant: booleen(enfant(noeud, 'neant')) === true && elements.length === 0, elements };
  }
  return { version: 1, sections };
}

export interface DeclarationXml {
  uuid: string;
  /** 'dia' | 'di' | 'dsp' | 'dspfm' : `typeDeclaration` en minuscules */
  famille: string;
  /** `codTypeMandatFichier` : 'depute', 'senateur', 'gouvernement' (aussi pour la Polynésie française) */
  typeMandat: string;
  /** Jour du dépôt, AAAA-MM-JJ, et horodatage complet pour ordonner les dépôts d'un même jour */
  dateDepot: string;
  horodatage: string;
  nom: string;
  prenom: string;
  /** Contenu repris : déclarations d'intérêts seulement */
  contenu: ContenuInterets | null;
}

/** « 29/11/2024 18:54:22 » → { jour: '2024-11-29', horodatage: '2024-11-29T18:54:22' } */
export function lireDateDepotXml(v: string): { jour: string; horodatage: string } {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{2}):(\d{2}):(\d{2}))?$/.exec(v.trim());
  if (!m) throw new LigneInvalide(`dateDepot illisible : « ${v} »`);
  const jour = `${m[3]}-${m[2]}-${m[1]}`;
  if (Number.isNaN(Date.parse(`${jour}T00:00:00Z`))) throw new LigneInvalide(`dateDepot illisible : « ${v} »`);
  return { jour, horodatage: `${jour}T${m[4] ?? '00'}:${m[5] ?? '00'}:${m[6] ?? '00'}` };
}

/** Une `<declaration>` du XML, rendue par xml2js (`explicitArray: false`, racine comprise). */
export function normaliserDeclarationXml(racine: Noeud): DeclarationXml {
  const d = estNoeud(racine.declaration) ? racine.declaration : racine;
  const general = d.general;
  const uuid = texte(d.uuid);
  if (!uuid) throw new LigneInvalide('déclaration sans uuid');
  const famille = (texte(enfant(general, 'typeDeclaration', 'id')) ?? '').toLowerCase();
  if (!famille) throw new LigneInvalide(`${uuid} : typeDeclaration absent`);
  const { jour, horodatage } = lireDateDepotXml(texte(d.dateDepot) ?? '');
  const nom = texte(enfant(general, 'declarant', 'nom'));
  const prenom = texte(enfant(general, 'declarant', 'prenom'));
  if (!nom || !prenom) throw new LigneInvalide(`${uuid} : nom ou prénom du déclarant absent`);
  return {
    uuid,
    famille,
    typeMandat: texte(enfant(general, 'qualiteMandat', 'codTypeMandatFichier')) ?? '',
    dateDepot: jour,
    horodatage,
    nom,
    prenom,
    contenu: famille === 'dia' || famille === 'di' ? contenuInterets(d) : null,
  };
}

/**
 * Le XML ne sert qu'à ces types de mandat. Lu sur le texte brut de la
 * déclaration, avant de l'analyser : 6 249 déclarations dans le fichier du
 * 02/12/2026, 1 693 dans le périmètre.
 */
export function dansLePerimetreXml(brut: string): boolean {
  return /<codTypeMandatFichier>\s*(depute|senateur|gouvernement)\s*<\/codTypeMandatFichier>/.test(brut);
}

// -----------------------------------------------------------------------------
// Jointure XML ↔ liste
// -----------------------------------------------------------------------------

const UN_JOUR = 86_400_000;
const ecartJours = (a: string, b: string): number =>
  Math.round(Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / UN_JOUR);

/** Le nom et le prénom se croisent, dans l'ordre ou inversés (« BARROS Pierre » saisi à l'envers). */
export function memePersonne(liste: { nom: string; prenom: string }, xml: { nom: string; prenom: string }): boolean {
  const [ln, lp, xn, xp] = [mots(liste.nom), mots(liste.prenom), mots(xml.nom), mots(xml.prenom)];
  return (seCroisent(ln, xn) && seCroisent(lp, xp)) || (seCroisent(ln, xp) && seCroisent(lp, xn));
}

/** Numéro d'ordre du fichier (« lahmar-abdelkader-dia31320-depute-69.pdf » → 31320), croissant avec le temps. */
export function numeroFichier(nomFichier: string | null): number {
  const m = nomFichier ? /-(?:dia|diam|di|dim|dsp|dspm|dspfm)(\d+)-/.exec(nomFichier) : null;
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
}

/**
 * Le contenu de chaque déclaration d'intérêts publiée de la liste : la
 * déclaration du XML de même type de mandat, de même famille, déposée le même
 * jour (à défaut, à un jour près : un dépôt à cheval sur minuit), par la même
 * personne. Les dépôts d'un même jour sont appariés dans l'ordre (numéro du
 * fichier, horodatage du dépôt). Une déclaration du XML ne sert qu'une fois.
 * Renvoie l'indice de la ligne de la liste → la déclaration du XML.
 */
export function joindreContenus(
  lignes: readonly DeclarationListee[],
  xmls: readonly DeclarationXml[],
): Map<number, DeclarationXml> {
  const parFamille = new Map<string, DeclarationXml[]>();
  for (const x of xmls) {
    const k = `${x.typeMandat}|${x.famille}`;
    const l = parFamille.get(k) ?? [];
    l.push(x);
    parFamille.set(k, l);
  }
  for (const l of parFamille.values()) l.sort((a, b) => (a.horodatage < b.horodatage ? -1 : a.horodatage > b.horodatage ? 1 : a.uuid < b.uuid ? -1 : 1));

  const aJoindre = lignes
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => l.document && l.dateDepot && estInterets(l.typeDocument))
    .sort((a, b) =>
      a.l.dateDepot! < b.l.dateDepot! ? -1 : a.l.dateDepot! > b.l.dateDepot! ? 1
        : numeroFichier(a.l.nomFichier) - numeroFichier(b.l.nomFichier) || a.i - b.i);

  const utilisees = new Set<string>();
  const r = new Map<number, DeclarationXml>();
  for (const ecartMax of [0, 1]) {
    for (const { l, i } of aJoindre) {
      if (r.has(i)) continue;
      const candidats = (parFamille.get(`${l.typeMandat}|${familleDocument(l.typeDocument)}`) ?? []).filter(
        (x) => !utilisees.has(x.uuid) && ecartJours(x.dateDepot, l.dateDepot!) <= ecartMax && memePersonne(l, x),
      );
      const choisi = candidats[0];
      if (choisi) {
        utilisees.add(choisi.uuid);
        r.set(i, choisi);
      }
    }
  }
  return r;
}
