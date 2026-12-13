// =============================================================================
// Construction du fichier historique des gouvernements (1959-2007)
// =============================================================================
//
// Calculs purs du script `construire.ts`, lancé à la main en local, jamais en
// prod : il lit le relevé publié sur data.gouv.fr (« Historique des
// Gouvernements de la Vème République », M. Adrien Rosi-dit-Rozzi, Licence
// Ouverte 2.0), applique les règles de SPEC-HISTORIQUE-GOUVERNEMENTS.md (§5) et
// écrit les fichiers JSON que charge `sync-gouvernements-historique`.
//
// - D3 : un gouvernement commence au décret de nomination de son Premier
//   ministre et finit au début du suivant (les jours d'affaires courantes entre
//   une démission et la nomination suivante lui reviennent). Le dernier,
//   Villepin, finit la veille de Fillon I, premier gouvernement de l'AMO30.
// - D4 : un poste quitté avec la démission du gouvernement court jusqu'à sa fin.
// - D5 : un intérim, ou un second portefeuille tenu par le Premier ministre,
//   est un poste à part.
//
// Ce module n'est importé que par le script : il n'entre pas dans le build.
// =============================================================================

import { parse } from 'csv-parse/sync';
import { normaliserNom } from '../assemblee-nationale/gouvernements-client';
import type { CorrectionLigne } from './corrections';
import { DEBUT_AMO30, FIN_HISTORIQUE } from './frontiere';

/** Dernier gouvernement du relevé repris (Villepin) ; les suivants viennent de l'AMO30. */
const DERNIER_GOUVERNEMENT_CSV = 531;

// -----------------------------------------------------------------------------
// Lecture du CSV
// -----------------------------------------------------------------------------

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** « jeudi 8 janvier 1959 », « 1er mai 1988 », « 21 mai 1988 » → 1959-01-08 ; vide → null. */
export function dateFrancaise(texte: string): string | null {
  const t = texte.trim();
  if (!t) return null;
  const m = /(\d{1,2})(?:er)?\s+(\p{L}+)\s+(\d{4})/u.exec(t);
  const mois = m ? MOIS.indexOf(m[2]!.toLowerCase()) : -1;
  if (!m || mois < 0) throw new Error(`Date illisible : « ${texte} »`);
  return `${m[3]}-${String(mois + 1).padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
}

export interface LigneMembre {
  /** Numéro de ligne dans le fichier (1 = en-tête), pour la provenance */
  ligne: number;
  gouvernement: number;
  code: string;
  prenom: string;
  nom: string;
  fonction: string;
  debut: string;
  fin: string | null;
}

export interface LignePersonneDatee {
  id: number;
  prenom: string;
  nom: string;
  debut: string;
  fin: string | null;
}

function lignesCsv(texte: string): Record<string, string>[] {
  return parse(texte, { delimiter: ';', columns: true, bom: true, skip_empty_lines: true, relax_column_count: false });
}

export function lireMembres(texte: string): LigneMembre[] {
  return lignesCsv(texte).map((r, i) => ({
    ligne: i + 2,
    gouvernement: Number(r.id),
    code: r.code_fonction!.trim(),
    prenom: r.prenom!.trim(),
    nom: r.nom!.trim(),
    fonction: r.fonction!.trim(),
    debut: dateFrancaise(r.date_debut_fonction!)!,
    fin: dateFrancaise(r.date_fin_fonction!),
  }));
}

/** Fichier des Premiers ministres (une ligne par gouvernement) ou des présidents (une par mandat). */
export function lirePersonnesDatees(texte: string, debut: string, fin: string): LignePersonneDatee[] {
  return lignesCsv(texte).map((r) => ({
    id: Number(r.id),
    prenom: r.prenom!.trim(),
    nom: r.nom!.trim(),
    debut: dateFrancaise(r[debut]!)!,
    fin: dateFrancaise(r[fin]!),
  }));
}

// -----------------------------------------------------------------------------
// Noms
// -----------------------------------------------------------------------------

/** Les corrections (`corrections.ts`) appliquées aux lignes du relevé ; une correction sans sa ligne est une erreur. */
export function appliquerCorrections(
  lignes: readonly LigneMembre[],
  corrections: readonly CorrectionLigne[],
  nomsRedecoupes: ReadonlyArray<{ avant: [string, string]; apres: [string, string] }>,
): LigneMembre[] {
  const parLigne = new Map(corrections.map((c) => [c.ligne, c]));
  const connues = new Set(lignes.map((l) => l.ligne));
  for (const c of corrections) if (!connues.has(c.ligne)) throw new Error(`Correction de la ligne ${c.ligne}, absente du relevé`);
  const resultat: LigneMembre[] = [];
  for (const l of lignes) {
    const c = parLigne.get(l.ligne);
    if (c?.supprimer) continue;
    let { prenom, nom } = l;
    const redecoupe = nomsRedecoupes.find((n) => n.avant[0] === prenom && n.avant[1] === nom);
    if (redecoupe) [prenom, nom] = redecoupe.apres;
    resultat.push({
      ...l,
      prenom: c?.prenom ?? prenom,
      nom: c?.nom ?? nom,
      code: c?.code ?? l.code,
      fonction: c?.fonction ?? l.fonction,
      fin: c?.fin ?? l.fin,
    });
  }
  return resultat;
}

/**
 * Le relevé met une majuscule aux particules (« De Villepin », « Giscard
 * D'Estaing ») et pas toujours de la même façon (« Couve de Murville ») : la
 * particule est rendue en minuscules, comme dans les décrets.
 */
export function nomUsuel(nom: string): string {
  return nom
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/(^|\s)(De|Du|Des)(?=\s)/g, (_m, avant: string, p: string) => `${avant}${p.toLowerCase()}`)
    .replace(/(^|\s)D'(?=\p{Lu})/gu, "$1d'");
}

/** Clé d'une personne : prénom et nom normalisés. */
export function clePersonne(prenom: string, nom: string): string {
  return normaliserNom(`${prenom} ${nom}`);
}

// -----------------------------------------------------------------------------
// Fonctions : qualité et portefeuille
// -----------------------------------------------------------------------------

export interface Segment {
  texte: string;
  /** « … par intérim » : un intérim, poste à part */
  interim: boolean;
}

/**
 * Découpe une fonction en postes (D5) :
 * - « Premier ministre, Ministre de l'économie et des finances » : le poste de
 *   Premier ministre, et un portefeuille tenu en plus ;
 * - « Ministre d'État, chargé des affaires algériennes, Ministre de
 *   l'éducation nationale par intérim » : le poste, et l'intérim.
 * Les virgules internes d'un titre (« auprès du ministre d'État, Ministre de
 * l'économie, chargé du budget ») ne découpent rien : seul un intérim final, ou
 * ce qui suit « Premier ministre », est détaché.
 */
export function decouperFonction(fonction: string): Segment[] {
  const t = fonction.trim();
  const pm = /^Premier ministre\s*,\s*(.+)$/i.exec(t);
  if (pm) return [{ texte: 'Premier ministre', interim: false }, ...decouperFonction(pm[1]!)];
  if (/par int[ée]rim$/i.test(t)) {
    // Le dernier titre de ministre ou de garde des sceaux ouvre l'intérim. La
    // casse compte : « Garde des sceaux, ministre de la justice par intérim »
    // est un seul titre.
    const debuts = [...t.matchAll(/,\s*(?=Ministre\b|Garde des sceaux\b)/g)];
    const coupe = debuts[debuts.length - 1];
    if (coupe && coupe.index! > 0) {
      return [
        { texte: t.slice(0, coupe.index).trim(), interim: false },
        { texte: t.slice(coupe.index! + coupe[0].length).trim(), interim: true },
      ];
    }
    return [{ texte: t, interim: true }];
  }
  return [{ texte: t, interim: false }];
}

export interface Qualite {
  qualite: string;
  rang: number;
  /** Ce qui suit la qualité dans le libellé (« auprès du …, chargé de … », « de l'agriculture ») */
  reste: string;
}

const RANGS = { premierMinistre: 1, ministreEtat: 10, gardeDesSceaux: 20, ministre: 30, delegue: 40, secretaire: 50 } as const;

/** La qualité au début d'un libellé, et le rang protocolaire de l'AMO30. */
export function qualiteDuLibelle(texte: string): Qualite | null {
  const t = texte.trim();
  const essais: Array<[RegExp, (m: RegExpExecArray) => Qualite]> = [
    [/^Premier ministre$/i, () => ({ qualite: 'Premier ministre', rang: RANGS.premierMinistre, reste: '' })],
    [
      /^Ministre d'[ÉE]tat\s*,\s*Garde des sceaux\s*,\s*ministre de la justice\s*(.*)$/i,
      (m) => ({ qualite: "Ministre d'État, Garde des Sceaux, ministre de la justice", rang: RANGS.gardeDesSceaux, reste: m[1]! }),
    ],
    [
      /^Ministre d'[ÉE]tat\s*,\s*Ministre\s+(.*)$/i,
      (m) => ({ qualite: "Ministre d'État, ministre", rang: RANGS.ministreEtat, reste: m[1]! }),
    ],
    [/^Ministre d'[ÉE]tat\s*,?\s*(.*)$/i, (m) => ({ qualite: "Ministre d'État", rang: RANGS.ministreEtat, reste: m[1]! })],
    [
      /^Gardes? de(?:s)? sceaux\s*,\s*ministre de la justice\s*(.*)$/i,
      (m) => ({ qualite: 'Garde des sceaux, ministre de la justice', rang: RANGS.gardeDesSceaux, reste: m[1]! }),
    ],
    [/^Ministre d[ée]l[ée]gu[ée]e?\s*,?\s*(.*)$/i, (m) => ({ qualite: 'Ministre délégué', rang: RANGS.delegue, reste: m[1]! })],
    [/^Ministre conseiller$/i, () => ({ qualite: 'Ministre conseiller', rang: RANGS.ministre, reste: '' })],
    [/^Ministre\s+(.*)$/i, (m) => ({ qualite: 'Ministre', rang: RANGS.ministre, reste: m[1]! })],
    [/^Secr[ée]taire d'[ÉE]tat\s*,?\s*(.*)$/i, (m) => ({ qualite: "Secrétaire d'État", rang: RANGS.secretaire, reste: m[1]! })],
  ];
  for (const [motif, qualite] of essais) {
    const m = motif.exec(t);
    if (m) return { ...qualite(m), reste: qualite(m).reste.trim() };
  }
  return null;
}

/** Le code de fonction du relevé attendu pour chaque qualité (contrôle du découpage). */
export const CODE_DE_LA_QUALITE: Record<string, string[]> = {
  'Premier ministre': ['PM'],
  "Ministre d'État": ['ME'],
  "Ministre d'État, ministre": ['ME'],
  "Ministre d'État, Garde des Sceaux, ministre de la justice": ['ME'],
  'Garde des sceaux, ministre de la justice': ['M'],
  Ministre: ['M'],
  'Ministre conseiller': ['MC'],
  'Ministre délégué': ['MD'],
  "Secrétaire d'État": ['SE'],
};

const ARTICLE = String.raw`(?:de la |de l['’]|des |du |de |d['’]|aux |à la |à l['’]|au |à |pour la |pour l['’]|pour les |pour le |la |le |les |l['’])`;

/**
 * Noms propres et sigles gardés en capitales dans un intitulé court ; tout le
 * reste passe en minuscules (le relevé écrit « Affaires Européennes »,
 * « Commerce Extérieur », « de l'Industrie, des Postes »).
 */
const NOMS_PROPRES: ReadonlyArray<[RegExp, string]> = [
  ['parlement', 'Parlement'],
  ['gouvernement', 'Gouvernement'],
  ["l['’]état", "l'État"],
  ['états de la communauté', 'États de la Communauté'],
  ['assemblée nationale', 'Assemblée nationale'],
  ['sénat', 'Sénat'],
  ['sahara', 'Sahara'],
  ['algérie', 'Algérie'],
  ['oasis', 'Oasis'],
  ['saoura', 'Saoura'],
  ['pacifique', 'Pacifique'],
  ['nouvelle-calédonie', 'Nouvelle-Calédonie'],
  ['plan', 'Plan'],
  ['la poste', 'La Poste'],
  ["l['’]homme", "l'Homme"],
  ['europe', 'Europe'],
].map(([motif, forme]) => [new RegExp(`(?<!\\p{L})${motif}(?!\\p{L})`, 'gu'), forme] as [RegExp, string]);

/**
 * Portefeuilles que les règles lisent mal, d'après l'intitulé court qu'elles
 * en tirent : sigle (« P.T.T. ») ou tournure (« chargé d'exercer les fonctions
 * du ministre de la communication »).
 */
const PORTEFEUILLES_REECRITS: Record<string, string> = {
  'P.t.t': 'Postes, télégraphes et téléphones',
  'P.t.t.': 'Postes, télégraphes et téléphones',
  'Exercer les fonctions du ministre de la communication': 'Communication',
  'Éducation national': 'Éducation nationale',
};

/**
 * « de l'économie, des finances et de la privatisation » → « Économie,
 * finances et privatisation », comme les intitulés courts de l'AMO30 : les
 * articles qui ouvrent chaque thème tombent, la première lettre est capitale.
 */
export function intituleCourtDepuis(texte: string): string {
  let t = texte
    .trim()
    .replace(/\s+par int[ée]rim$/i, '')
    .replace(/outre-\s+mer/g, 'outre-mer')
    // « du Sahara, et des territoires… » : la virgule devant « et » tombe.
    .replace(/,\s+et\s+/g, ' et ')
    .replace(/\s+/g, ' ');
  // Sans `i` : « La Poste » n'est pas un article.
  t = t.replace(new RegExp(`(^|, | et )${ARTICLE}`, 'gu'), '$1');
  t = t.replace(/^[,\s]+|[,\s]+$/g, '').toLowerCase();
  for (const [motif, forme] of NOMS_PROPRES) t = t.replace(motif, forme);
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return PORTEFEUILLES_REECRITS[t] ?? t;
}

export interface Portefeuille {
  /** null : poste sans portefeuille (ministre d'État seul, ministre conseiller) */
  intituleCourt: string | null;
  /** Comment le portefeuille a été lu, pour la revue */
  regle:
    | 'charge'
    | 'titre'
    | 'second-titre'
    | 'porte-parole'
    | 'aupres-ministre'
    | 'aupres-premier-ministre'
    | 'sans'
    | 'premier-ministre'
    | 'garde-des-sceaux';
}

/** Le DERNIER « chargé de … » (ou « pour … ») du libellé : `.*` gourmand devant. */
const CHARGE = /^(?:.*(?:,\s*|\s))?(?:chargée?s?|pour)\s+((?:de |du |des |d['’]|l['’]|la |les ).*)$/iu;
const PORTE_PAROLE = /(?:,|\s+et)\s*porte-parole du gouvernement\s*$/i;
/** « auprès du Premier ministre, Ministre des droits de la femme » */
const SECOND_TITRE = new RegExp(String.raw`,\s*Ministre\s+(${ARTICLE}.*)$`, 'u');

/** Le portefeuille d'un poste, d'après ce qui suit sa qualité (`Qualite.reste`). */
export function portefeuilleDuPoste(qualite: Qualite): Portefeuille {
  if (qualite.qualite === 'Premier ministre') return { intituleCourt: 'Premier ministre', regle: 'premier-ministre' };
  const reste = qualite.reste.replace(/^par int[ée]rim$|\s+par int[ée]rim$/i, '').trim();
  if (/Garde des Sceaux/i.test(qualite.qualite) && !reste) return { intituleCourt: 'Justice', regle: 'garde-des-sceaux' };
  if (!reste) return { intituleCourt: null, regle: 'sans' };

  // « …, chargé de X » : le dernier « chargé » désigne le portefeuille, une
  // éventuelle qualité de porte-parole qui suit n'en est qu'un complément.
  const charge = CHARGE.exec(reste);
  if (charge) return { intituleCourt: intituleCourtDepuis(charge[1]!.replace(PORTE_PAROLE, '')), regle: 'charge' };
  // « de l'agriculture », « aux finances », « des affaires européennes, porte-parole du Gouvernement »
  if (new RegExp(`^${ARTICLE}`, 'iu').test(reste) && !/^aupr[èe]s\b/i.test(reste)) {
    return { intituleCourt: intituleCourtDepuis(reste.replace(PORTE_PAROLE, '')), regle: 'titre' };
  }
  const second = SECOND_TITRE.exec(reste);
  if (second) return { intituleCourt: intituleCourtDepuis(second[1]!.replace(PORTE_PAROLE, '')), regle: 'second-titre' };
  if (/porte-parole du gouvernement\s*$/i.test(reste)) return { intituleCourt: 'Porte-parole du Gouvernement', regle: 'porte-parole' };
  if (/^,?\s*aupr[èe]s du premier ministre\s*$/i.test(reste)) return { intituleCourt: 'Auprès du Premier ministre', regle: 'aupres-premier-ministre' };
  // « auprès du ministre de la défense » sans attribution : le portefeuille du ministre.
  const aupres = /^,?\s*aupr[èe]s (?:du|de la) (?:ministre d'[ÉE]tat,\s*)?(?:Garde des sceaux,\s*)?ministre\s+(.*)$/iu.exec(reste);
  if (aupres) return { intituleCourt: intituleCourtDepuis(aupres[1]!), regle: 'aupres-ministre' };
  return { intituleCourt: null, regle: 'sans' };
}

/** La qualité accordée au titulaire (« Ministre déléguée », « Première ministre »), « par intérim » compris. */
export function qualiteAccordee(qualite: string, feminin: boolean, interim: boolean): string {
  let q = qualite;
  if (feminin) {
    q = q.replace(/^Premier ministre$/, 'Première ministre').replace(/^Ministre délégué$/, 'Ministre déléguée');
  }
  return interim ? `${q} par intérim` : q;
}

// -----------------------------------------------------------------------------
// Gouvernements, présidences
// -----------------------------------------------------------------------------

export interface GouvernementConstruit {
  uid: string;
  /** Identifiant du relevé (51 = Debré) */
  id: number;
  libelleSource: string;
  dateDebut: string;
  dateFin: string;
  premierMinistre: { prenom: string; nom: string };
  /** Fin donnée par le relevé : la démission (D4 prolonge les postes qui finissent ce jour-là) */
  finRelevee: string;
}

/** « de Villepin » → VILLEPIN ; « Couve de Murville » → COUVE DE MURVILLE. */
function libelleDuPremierMinistre(nom: string): string {
  return nom
    .replace(/^(?:de\s+|d')/i, '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase();
}

/** Les gouvernements du relevé jusqu'à Villepin, aux dates de D3. */
export function construireGouvernements(pms: readonly LignePersonneDatee[]): GouvernementConstruit[] {
  const repris = [...pms].filter((p) => p.id <= DERNIER_GOUVERNEMENT_CSV).sort((a, b) => a.debut.localeCompare(b.debut));
  const parPM = new Map<string, number>();
  for (const p of repris) parPM.set(clePersonne(p.prenom, nomUsuel(p.nom)), (parPM.get(clePersonne(p.prenom, nomUsuel(p.nom))) ?? 0) + 1);
  const vus = new Map<string, number>();
  return repris.map((p, i) => {
    const cle = clePersonne(p.prenom, nomUsuel(p.nom));
    const n = (vus.get(cle) ?? 0) + 1;
    vus.set(cle, n);
    const libelle = libelleDuPremierMinistre(nomUsuel(p.nom));
    const suivant = repris[i + 1];
    if (!p.fin) throw new Error(`Gouvernement ${p.id} sans fin dans le relevé`);
    return {
      uid: `HIST-G-${p.debut}`,
      id: p.id,
      libelleSource: (parPM.get(cle) ?? 0) > 1 ? `${libelle} ${n}` : libelle,
      dateDebut: p.debut,
      dateFin: suivant ? suivant.debut : FIN_HISTORIQUE,
      premierMinistre: { prenom: p.prenom, nom: nomUsuel(p.nom) },
      finRelevee: p.fin,
    };
  });
}

export interface PresidenceConstruite {
  uid: string;
  prenom: string;
  nom: string;
  dateDebut: string;
  dateFin: string;
  interim: boolean;
  /** Lignes du relevé fusionnées (un mandat renouvelé reste une présidence) */
  ids: number[];
}

/**
 * Une présidence par président et par période continue (D6), comme l'AMO30
 * pour Emmanuel Macron : de Gaulle 1959-1969, Mitterrand 1981-1995, Chirac
 * 1995-2007. Les intérims d'Alain Poher (président du Sénat) sont gardés à part.
 */
export function construirePresidences(presidents: readonly LignePersonneDatee[], interims: ReadonlySet<number>): PresidenceConstruite[] {
  const avant = [...presidents].filter((p) => p.debut < DEBUT_AMO30 && p.debut < FIN_HISTORIQUE).sort((a, b) => a.debut.localeCompare(b.debut));
  const resultat: PresidenceConstruite[] = [];
  for (const p of avant) {
    const nom = nomUsuel(p.nom);
    const prec = resultat[resultat.length - 1];
    const interim = interims.has(p.id);
    if (prec && !interim && !prec.interim && clePersonne(prec.prenom, prec.nom) === clePersonne(p.prenom, nom) && prec.dateFin === p.debut) {
      prec.dateFin = p.fin ?? FIN_HISTORIQUE;
      prec.ids.push(p.id);
      continue;
    }
    resultat.push({ uid: `HIST-R-${p.debut}`, prenom: p.prenom.trim(), nom, dateDebut: p.debut, dateFin: p.fin ?? FIN_HISTORIQUE, interim, ids: [p.id] });
  }
  return resultat;
}

// -----------------------------------------------------------------------------
// Postes
// -----------------------------------------------------------------------------

export interface PosteConstruit {
  /** Clé stable du poste : ligne du relevé et rang du segment (`l350.1`) */
  cle: string;
  gouvernement: string;
  personne: string; // clé personne
  qualite: string;
  rang: number;
  interim: boolean;
  intitule: string;
  intituleCourt: string | null;
  intituleComplement: string | null;
  regle: Portefeuille['regle'];
  dateDebut: string;
  dateFin: string;
  /** Lignes du relevé d'où vient le poste */
  lignes: number[];
}

export interface AnomalieConstruction {
  ligne: number;
  motif: string;
}

/**
 * Les postes du relevé, aux règles D4 et D5. Le poste de Premier ministre est
 * reconstruit une fois par gouvernement, exactement à ses dates ; les lignes
 * « Premier ministre » du relevé ne servent qu'à en détacher les intérims.
 */
export function construirePostes(
  lignes: readonly LigneMembre[],
  gouvernements: readonly GouvernementConstruit[],
): { postes: PosteConstruit[]; anomalies: AnomalieConstruction[] } {
  const anomalies: AnomalieConstruction[] = [];
  const parId = new Map(gouvernements.map((g) => [g.id, g]));
  const bruts: PosteConstruit[] = [];

  for (const g of gouvernements) {
    bruts.push({
      cle: `pm-${g.id}`,
      gouvernement: g.uid,
      personne: clePersonne(g.premierMinistre.prenom, g.premierMinistre.nom),
      qualite: 'Premier ministre',
      rang: RANGS.premierMinistre,
      interim: false,
      intitule: 'Premier ministre',
      intituleCourt: 'Premier ministre',
      intituleComplement: null,
      regle: 'premier-ministre',
      dateDebut: g.dateDebut,
      dateFin: g.dateFin,
      lignes: [],
    });
  }

  for (const l of lignes) {
    const g = parId.get(l.gouvernement);
    if (!g) continue;
    const personne = clePersonne(l.prenom, l.nom);
    // D4 : quitté avec la démission du gouvernement = jusqu'à sa fin.
    let fin = l.fin ?? g.dateFin;
    if (fin === g.finRelevee) fin = g.dateFin;
    if (fin < l.debut) {
      anomalies.push({ ligne: l.ligne, motif: `fin ${fin} avant le début ${l.debut}` });
    }
    decouperFonction(l.fonction).forEach((segment, i) => {
      if (segment.texte === 'Premier ministre') {
        if (l.code !== 'PM') anomalies.push({ ligne: l.ligne, motif: `« Premier ministre » sous le code ${l.code}` });
        return;
      }
      const q = qualiteDuLibelle(segment.texte);
      if (!q) {
        anomalies.push({ ligne: l.ligne, motif: `qualité illisible : « ${segment.texte} »` });
        return;
      }
      const attendu = CODE_DE_LA_QUALITE[q.qualite] ?? [];
      // Un portefeuille ajouté au Premier ministre ou un intérim n'a pas son propre code.
      if (i === 0 && !segment.interim && !attendu.includes(l.code)) {
        anomalies.push({ ligne: l.ligne, motif: `qualité « ${q.qualite} » sous le code ${l.code}` });
      }
      const p = portefeuilleDuPoste(q);
      bruts.push({
        cle: `l${l.ligne}.${i}`,
        gouvernement: g.uid,
        personne,
        qualite: q.qualite,
        rang: q.rang,
        interim: segment.interim,
        intitule: segment.texte,
        intituleCourt: p.intituleCourt,
        intituleComplement: q.reste.replace(/\s+par int[ée]rim$/i, '').trim() || null,
        regle: p.regle,
        dateDebut: l.debut,
        dateFin: fin,
        lignes: [l.ligne],
      });
    });
  }

  return { postes: fusionnerPostesContigus(bruts), anomalies };
}

/**
 * Deux lignes du même poste (même personne, même gouvernement, même libellé)
 * qui se suivent ou se chevauchent ne font qu'un poste : c'est ce qui reste
 * d'une ligne qui répète un poste pour y ajouter un intérim.
 */
export function fusionnerPostesContigus(postes: readonly PosteConstruit[]): PosteConstruit[] {
  const tries = [...postes].sort(
    (a, b) =>
      a.gouvernement.localeCompare(b.gouvernement) ||
      a.personne.localeCompare(b.personne) ||
      a.intitule.localeCompare(b.intitule) ||
      a.dateDebut.localeCompare(b.dateDebut),
  );
  const resultat: PosteConstruit[] = [];
  for (const p of tries) {
    const prec = resultat[resultat.length - 1];
    if (
      prec &&
      prec.gouvernement === p.gouvernement &&
      prec.personne === p.personne &&
      prec.intitule === p.intitule &&
      prec.interim === p.interim &&
      p.dateDebut <= prec.dateFin
    ) {
      prec.dateFin = p.dateFin > prec.dateFin ? p.dateFin : prec.dateFin;
      prec.lignes.push(...p.lignes);
      continue;
    }
    resultat.push({ ...p, lignes: [...p.lignes] });
  }
  return resultat;
}

// -----------------------------------------------------------------------------
// Écriture : un objet par ligne, pour des diffs lisibles
// -----------------------------------------------------------------------------

export function jsonParLigne(objets: readonly unknown[]): string {
  return `[\n${objets.map((o) => JSON.stringify(o)).join(',\n')}\n]\n`;
}

// -----------------------------------------------------------------------------
// Personnes : rapprochement avec Wikidata (date de naissance, genre)
// -----------------------------------------------------------------------------

/** Écart toléré entre le début d'une fonction sur Wikidata et celui d'un poste (comme photos-gouvernement) */
const ECART_DEBUT_POSTE_JOURS = 31;
const JOUR_MS = 86_400_000;

export interface CandidatPersonne {
  qid: string;
  humain: boolean;
  /** Prénoms-noms normalisés (libellés et alias) */
  noms: string[];
  /** Naissances au jour près (YYYY-MM-DD) ou à l'année (YYYY) */
  naissances: string[];
  /** Q6581097 (homme), Q6581072 (femme)… */
  genres: string[];
  /** Débuts des fonctions (P39), au jour près */
  debutsFonctions: string[];
  /** Toutes les fonctions (P39) : poste occupé (QID) et début à la précision donnée (YYYY, YYYY-MM ou YYYY-MM-DD) */
  fonctions: Array<{ poste: string; debut: string | null }>;
  /** Décès (P570), au jour ou à l'année */
  deces: string[];
}

/** Un poste de Wikidata qui est une fonction politique (élu, membre d'un gouvernement), d'après son libellé. */
export const LIBELLE_POLITIQUE =
  /\b(?:d[ée]put[ée]|s[ée]nat(?:eur|rice)|ministre|maire|conseill[eè]re? (?:g[ée]n[ée]ral|r[ée]gional|municipal|de Paris)|secr[ée]taire d['’][ée]tat|garde des sceaux|pr[ée]sident de la R[ée]publique|member of the (?:French )?(?:National Assembly|Senate)|minister|mayor)/i;

/** Un poste de Wikidata qui est une fonction gouvernementale française, d'après son libellé. */
export const LIBELLE_MINISTERIEL = /\b(?:ministre|secr[ée]taire d['’][ée]tat|garde des sceaux|minister|secretary of state)\b/i;

export type PreuvePersonne = 'debut_poste' | 'fonction_ministerielle' | 'seul_politique';

export type RapprochementPersonne =
  | { qid: string; preuve: PreuvePersonne }
  | { qid: null; motif: 'aucun' | 'ambigu'; candidats: string[] };

/**
 * La personne de Wikidata d'un membre d'avant 2007, rapprochement sûr ou rien
 * (règle de photos-gouvernement). Un humain qui porte ce prénom et ce nom, et
 * le seul à avoir l'une de ces preuves :
 * - `debut_poste` : une fonction (P39) qui commence à un mois près d'un de ses
 *   postes ;
 * - `fonction_ministerielle` : une fonction de ministre ou de secrétaire d'État
 *   (d'après le libellé du poste sur Wikidata) qui commence le même mois, ou la
 *   même année si Wikidata ne donne que l'année, qu'un de ses postes.
 * Sans aucune de ces preuves, une preuve plus faible, `seul_politique` : le
 * seul homonyme exact qui a exercé une fonction politique (député, sénateur,
 * maire…), majeur et en vie au premier de ses postes. Wikidata ne date pas
 * toujours les fonctions ministérielles d'avant 2007 ; cette preuve-là sert à
 * l'état civil (naissance, civilité), jamais à la photo.
 * Pas d'identifiant de l'Assemblée pour ces anciens ministres : la date
 * d'entrée en fonction est la preuve.
 */
export function rapprocherPersonne(
  personne: { nomsNormalises: readonly string[]; debutsPostes: readonly string[] },
  candidats: readonly CandidatPersonne[],
  postes: { ministeriels: ReadonlySet<string>; politiques: ReadonlySet<string> } = { ministeriels: new Set(), politiques: new Set() },
): RapprochementPersonne {
  const debuts = personne.debutsPostes.map((d) => Date.parse(`${d}T00:00:00Z`));
  const premier = [...personne.debutsPostes].sort()[0] ?? '';
  const homonymes = candidats.filter((c) => c.humain && personne.nomsNormalises.some((n) => c.noms.includes(n)));
  const forts: Array<{ qid: string; preuve: PreuvePersonne }> = [];
  for (const c of homonymes) {
    const auJour = c.debutsFonctions.some((f) => {
      const t = Date.parse(`${f}T00:00:00Z`);
      return debuts.some((d) => Math.abs(t - d) <= ECART_DEBUT_POSTE_JOURS * JOUR_MS);
    });
    if (auJour) {
      forts.push({ qid: c.qid, preuve: 'debut_poste' });
      continue;
    }
    const ministerielle = (c.fonctions ?? []).some(
      (f) =>
        postes.ministeriels.has(f.poste) &&
        f.debut !== null &&
        f.debut.length <= 7 && // au mois ou à l'année : le jour près est traité plus haut
        personne.debutsPostes.some((d) => d.startsWith(f.debut!)),
    );
    if (ministerielle) forts.push({ qid: c.qid, preuve: 'fonction_ministerielle' });
  }
  if (forts.length === 1) return forts[0]!;
  if (forts.length > 1) return { qid: null, motif: 'ambigu', candidats: forts.map((r) => r.qid) };

  const annee = Number(premier.slice(0, 4));
  const politiques = homonymes.filter(
    (c) =>
      (c.fonctions ?? []).some((f) => postes.politiques.has(f.poste)) &&
      c.naissances.every((n) => Number(n.slice(0, 4)) <= annee - 18) &&
      (c.deces ?? []).every((d) => Number(d.slice(0, 4)) >= annee),
  );
  if (politiques.length === 1) return { qid: politiques[0]!.qid, preuve: 'seul_politique' };
  return { qid: null, motif: politiques.length > 1 ? 'ambigu' : 'aucun', candidats: politiques.map((c) => c.qid) };
}

export const GENRES: Record<string, 'M.' | 'Mme'> = { Q6581097: 'M.', Q6581072: 'Mme', Q2449503: 'M.', Q1052281: 'Mme' };

/** La date de naissance au jour près, si Wikidata n'en donne qu'une. */
export function naissanceUnique(naissances: readonly string[]): string | null {
  const auJour = [...new Set(naissances.filter((n) => n.length === 10))];
  return auJour.length === 1 ? auJour[0]! : null;
}
