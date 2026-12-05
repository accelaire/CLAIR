// Pétitions citoyennes : types de l'API (`/api/v1/petitions`) et règles
// d'affichage.
//
// Le statut de la plateforme (`statutSource`) ne dit pas le sort d'une
// pétition : il vaut « ouverte » par défaut à la source, y compris pour la
// n° 3014 dont la collecte est close et le rapport publié. La page montre donc
// la COLLECTE (ouverte ou close) et le PARCOURS (étapes datées et sourcées),
// jamais le statut brut comme un fait.

export type ChambrePetition = 'assemblee' | 'senat';

export type TypeEtapePetition =
  | 'rapporteur'
  | 'decision'
  | 'examen'
  | 'rapport'
  | 'classement'
  | 'seuil_atteint'
  | 'decision_conference';

export interface CommissionDePetition {
  slug: string;
  nom: string;
}

export interface PetitionResume {
  chambre: ChambrePetition;
  numero: number;
  titre: string;
  extrait: string;
  signatures: number | null;
  datePublication: string;
  dateLimite: string | null;
  statutSource: string;
  collecte: 'ouverte' | 'close';
  typeSource: string | null;
  etape: TypeEtapePetition | null;
  etapeDate: string | null;
  suivie: boolean;
  url: string;
  commission: CommissionDePetition | null;
}

export interface EtapePetition {
  type: TypeEtapePetition;
  date: string | null;
  source: 'agenda_an' | 'dossier_an' | 'plateforme';
  rattachement: 'numero' | 'titre_exact' | 'plateforme';
  libelle: string;
  reunion: { uid: string; dateDebut: string; etat: string; commission: CommissionDePetition | null } | null;
  dossier: { uid: string; titre: string } | null;
}

export interface PetitionDetail extends PetitionResume {
  /** Le texte entier : paragraphes séparés par une ligne vide, éléments de liste par un retour simple. */
  texte: string;
  /** Assez long pour que le jeu de données l'ait coupé. */
  texteIncomplet: boolean;
  legislature: number | null;
  commissionSource: string | null;
  decision: string | null;
  decisionDate: string | null;
  updatedAt: string;
  etapes: EtapePetition[];
  /** Une ligne par changement du compteur, dans l'ordre des fichiers. */
  releves: ReleveSignatures[];
  /** Ce que les relevés couvrent ; `null` si la chambre n'a aucun fichier. Absent d'une réponse ancienne. */
  fichiers?: CouvertureReleves | null;
  /** Personnes citées dans les libellés et la décision, reliées à leur fiche. Absent d'une réponse ancienne. */
  renvois?: RenvoiPersonne[];
  /** Textes parlementaires que la pétition cite ou désigne, un par dossier. Absent d'une réponse ancienne. */
  textes?: TexteVise[];
}

/**
 * Texte parlementaire d'une pétition (cf. `textes-vises` de l'API). `cite` est
 * un fait lu dans la pétition ; `designe` un rapprochement automatique, phrase
 * de la pétition à l'appui.
 */
export interface TexteVise {
  dossier: { uid: string; titre: string };
  sujet: { slug: string; label: string } | null;
  cite: string | null;
  designe: { extrait: string; provenance: 'citation' | 'auteur' | 'similarite' } | null;
}

/** Pétition suivie qui cite ou désigne un texte (pages dossier et sujet). */
export interface PetitionVisant {
  chambre: ChambrePetition;
  numero: number;
  titre: string;
  signatures: number | null;
  relation: 'cite' | 'designe';
}

export interface ReleveSignatures {
  /** Date du fichier data.gouv.fr où le compteur a pris cette valeur. */
  date: string;
  signatures: number;
}

/** Dates `YYYY-MM-DD` (cf. `couverture-releves` de l'API). */
export interface CouvertureReleves {
  premierFichier: string;
  dernierFichier: string;
  sansCompteur: { du: string; au: string; fichiers: number } | null;
}

/** Une personne citée, et sa fiche sur CLAIR (cf. `utils/renvois-personnes` de l'API). */
export interface RenvoiPersonne {
  type: 'lien' | 'nom';
  /** L'URL officielle, ou le nom tel qu'écrit. */
  cle: string;
  chemin: string;
}

export interface PetitionsResponse {
  data: PetitionResume[];
  meta: { total: number; page: number; limit: number; totalPages: number; hasNext: boolean };
}

export interface PetitionsFiltres {
  chambres: { chambre: ChambrePetition; total: number }[];
  etapes: { etape: TypeEtapePetition | 'aucune'; total: number }[];
  suivies: number;
  commissions: { slug: string; nom: string; total: number }[];
}

/** Seuil de signatures d'une pétition suivie (même règle que l'ingestion). */
export const SEUIL_SUIVIE = 10_000;

export const LIBELLE_CHAMBRE: Record<ChambrePetition, string> = {
  assemblee: 'Assemblée nationale',
  senat: 'Sénat',
};

/** Intitulé d'une étape, pour un badge ou un filtre. */
export const LIBELLE_ETAPE: Record<TypeEtapePetition, string> = {
  rapporteur: 'Rapporteur nommé',
  decision: 'Décision en commission',
  examen: 'Examen en commission',
  rapport: 'Rapport publié',
  classement: 'Classée',
  seuil_atteint: 'Seuil de 100 000 signatures atteint',
  decision_conference: 'Décision de la Conférence des Présidents',
};

/** Ce que dit une étape à venir (agenda d'une réunion qui n'a pas encore eu lieu). */
const LIBELLE_ETAPE_A_VENIR: Partial<Record<TypeEtapePetition, string>> = {
  rapporteur: 'Nomination du rapporteur prévue',
  decision: 'Décision en commission prévue',
  examen: 'Examen en commission prévu',
};

/** Couleur d'une étape : le parcours avance (bleu), aboutit (vert), s'arrête (gris). */
export const COULEUR_ETAPE: Record<TypeEtapePetition, string> = {
  rapporteur: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  decision: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  examen: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300',
  rapport: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  classement: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  seuil_atteint: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  decision_conference: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
};

/** Date civile `YYYY-MM-DD` d'une date ISO de l'API. */
export function jourIso(iso: string): string {
  return iso.slice(0, 10);
}

/** Date du jour à Paris, `YYYY-MM-DD`. */
export function aujourdhuiParis(maintenant: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(maintenant);
}

/** Une étape datée après aujourd'hui (Paris) est annoncée, pas accomplie. */
export function estAVenir(date: string | null, aujourdhui: string = aujourdhuiParis()): boolean {
  return date !== null && jourIso(date) > aujourdhui;
}

/** Intitulé d'une étape, au futur si elle est à venir. */
export function libelleEtape(type: TypeEtapePetition, date: string | null, aujourdhui: string = aujourdhuiParis()): string {
  return (estAVenir(date, aujourdhui) && LIBELLE_ETAPE_A_VENIR[type]) || LIBELLE_ETAPE[type];
}

/** « 15 avril 2026 », lu comme une date civile. */
export function dateLongue(iso: string): string {
  return new Date(`${jourIso(iso)}T00:00:00Z`).toLocaleDateString('fr-FR', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

/** « 2 131 368 signatures », « 1 signature », « compteur non publié ». */
export function signaturesEnClair(n: number | null): string {
  if (n === null) return 'compteur non publié';
  return `${n.toLocaleString('fr-FR')} signature${n > 1 ? 's' : ''}`;
}

export function cheminPetition(p: { chambre: ChambrePetition; numero: number }): string {
  return `/petitions/${p.chambre}/${p.numero}`;
}

/** D'où vient une étape, en clair, et le lien qui la prouve. */
export function sourceEtape(e: EtapePetition, urlPetition: string): { libelle: string; href: string; externe: boolean } {
  if (e.source === 'agenda_an' && e.reunion) {
    return { libelle: "Ordre du jour de la réunion de commission", href: `/reunions/${e.reunion.uid}`, externe: false };
  }
  if (e.source === 'dossier_an' && e.dossier) {
    return { libelle: 'Dossier de la procédure « Pétitions »', href: `/dossiers/${e.dossier.uid}`, externe: false };
  }
  return { libelle: 'Page officielle de la pétition', href: urlPetition, externe: true };
}

/** Un morceau de texte, lien ou non ; `interne` : une fiche de CLAIR. */
export interface MorceauDeTexte {
  texte: string;
  href?: string;
  interne?: boolean;
}

const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Pose les renvois de noms sur un morceau de texte sans lien. */
function avecNoms(texte: string, noms: Map<string, string>): MorceauDeTexte[] {
  if (noms.size === 0) return [{ texte }];
  const motif = new RegExp(
    `(?<![\\p{L}])(${[...noms.keys()].sort((a, b) => b.length - a.length).map(echapper).join('|')})(?![\\p{L}])`,
    'gu',
  );
  const morceaux: MorceauDeTexte[] = [];
  let fin = 0;
  for (const m of texte.matchAll(motif)) {
    if (m.index! > fin) morceaux.push({ texte: texte.slice(fin, m.index) });
    morceaux.push({ texte: m[0], href: noms.get(m[0]), interne: true });
    fin = m.index! + m[0].length;
  }
  if (fin < texte.length) morceaux.push({ texte: texte.slice(fin) });
  return morceaux;
}

/**
 * Découpe un texte de la source en morceaux : liens `[texte](url)` (réponse
 * officielle d'une pétition) et adresses nues (« Vidéo : https://… »). Seules
 * les adresses http(s) deviennent des liens.
 */
export function morceauxDeTexte(texte: string, renvois: readonly RenvoiPersonne[] = []): MorceauDeTexte[] {
  const liens = new Map(renvois.filter((r) => r.type === 'lien').map((r) => [r.cle, r.chemin]));
  const noms = new Map(renvois.filter((r) => r.type === 'nom').map((r) => [r.cle, r.chemin]));
  const lien = (libelle: string, url: string): MorceauDeTexte => {
    const chemin = liens.get(url);
    return chemin ? { texte: libelle, href: chemin, interne: true } : { texte: libelle, href: url };
  };
  const morceaux: MorceauDeTexte[] = [];
  let fin = 0;
  for (const m of texte.matchAll(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s)]+[^\s).,;:!?])/g)) {
    if (m.index! > fin) morceaux.push(...avecNoms(texte.slice(fin, m.index), noms));
    morceaux.push(m[1] ? lien(m[1], m[2]!) : lien(m[3]!, m[3]!));
    fin = m.index! + m[0].length;
  }
  if (fin < texte.length) morceaux.push(...avecNoms(texte.slice(fin), noms));
  return morceaux;
}

// =============================================================================
// Courbe des signatures
// =============================================================================
//
// Un relevé n'est écrit que lorsque le compteur change d'un fichier au
// suivant : la courbe est donc en marches (la valeur tient jusqu'au relevé
// suivant), jamais une ligne tirée d'un point à l'autre, qui inventerait une
// progression régulière entre deux fichiers.

export interface PointCourbe {
  /** Date du fichier, ou de la fin de la collecte, `YYYY-MM-DD`. */
  date: string;
  /** La même, en millisecondes : l'axe des temps. */
  t: number;
  signatures: number;
  /**
   * `releve` : le compteur a changé dans ce fichier ; `inchange` : dernier
   * fichier lu, même compteur ; `fin_collecte` : la date limite, même compteur.
   */
  type: 'releve' | 'inchange' | 'fin_collecte';
  /** Écart avec le relevé précédent, `null` pour le premier. */
  ecart: number | null;
}

export interface CourbeSignatures {
  points: PointCourbe[];
  /**
   * Pourquoi la courbe commence après la mise en ligne : `archives`, la
   * pétition est plus ancienne que le premier fichier archivé (sa date) ;
   * `sansCompteur`, des fichiers parus après sa mise en ligne ne lui donnaient
   * aucun compteur.
   */
  debut: { archives: string | null; sansCompteur: { du: string; au: string; fichiers: number } | null };
  /** Fin de la collecte, si elle est passée au dernier fichier lu : la courbe s'y arrête. */
  finCollecte: string | null;
  /**
   * Relevés parus plus de `DELAI_FICHIER_CLOTURE` jours après la fin de la
   * collecte : des corrections de la plateforme, hors de la courbe.
   */
  corrections: { nombre: number; ecart: number; derniere: string } | null;
  /** Nombre de relevés tracés où le compteur a baissé. */
  baisses: number;
  /** Le dernier fichier lu ne donne plus de compteur : la courbe s'arrête au dernier relevé. */
  compteurAbsent: boolean;
  /**
   * Rythme récent d'une collecte ouverte dont la courbe dépasse la fenêtre :
   * une pétition ouverte jusqu'à la fin de la législature finit en plateau,
   * qu'il faut dire en chiffres. `gain` : écart du compteur sur la fenêtre ;
   * `inchange` : aucun relevé depuis le début de la fenêtre, le compteur n'a
   * pas bougé depuis le fichier `depuis`.
   */
  rythme: { type: 'gain'; gain: number } | { type: 'inchange'; depuis: string } | null;
}

/** Fenêtre du rythme récent, en jours : trois mois. */
export const FENETRE_RYTHME = 91;

/**
 * Délai, en jours, dans lequel un fichier paru après la fin de la collecte en
 * donne encore le compteur final : les fichiers sont hebdomadaires, avec des
 * semaines sautées. Mesuré le 5 décembre 2026 sur la base : 603 relevés après
 * une date limite, dont 531 dans les 7 jours (les dernières signatures) ; les
 * 72 suivants, tous au-delà de 14 jours, sont des corrections de 20
 * signatures au plus, presque toutes du fichier du 22 décembre 2025.
 */
export const DELAI_FICHIER_CLOTURE = 14;

const tJour = (date: string) => Date.parse(`${jourIso(date)}T00:00:00Z`);
const plusJours = (date: string, jours: number) => new Date(tJour(date) + jours * 86_400_000).toISOString().slice(0, 10);

/**
 * La courbe d'une pétition, ou `null` si moins de deux relevés à tracer : une
 * marche seule ne montre rien.
 *
 * Une collecte close s'arrête à sa date limite : la courbe aussi. Prolongée
 * jusqu'au dernier fichier lu, elle s'aplatirait d'année en année sur une
 * marche qui ne dit plus rien. Les corrections tardives du compteur sont
 * signalées à part, et restent dans le tableau des relevés.
 */
export function courbeSignatures(
  p: Pick<PetitionDetail, 'releves' | 'signatures' | 'datePublication' | 'dateLimite' | 'collecte' | 'fichiers'>,
): CourbeSignatures | null {
  const f = p.fichiers ?? null;
  const releves = p.releves.map((r) => ({ date: jourIso(r.date), signatures: r.signatures }));
  const finCollecte =
    f && p.collecte === 'close' && p.dateLimite && jourIso(p.dateLimite) <= f.dernierFichier ? jourIso(p.dateLimite) : null;
  const borne = finCollecte ? plusJours(finCollecte, DELAI_FICHIER_CLOTURE) : null;
  const traces = borne ? releves.filter((r) => r.date <= borne) : releves;
  const tardifs = borne ? releves.filter((r) => r.date > borne) : [];
  if (traces.length < 2) return null;

  const points: PointCourbe[] = traces.map((r, i) => ({
    ...r,
    t: tJour(r.date),
    type: 'releve',
    ecart: i === 0 ? null : r.signatures - traces[i - 1]!.signatures,
  }));
  const dernier = points[points.length - 1]!;
  // Une marche n'est prolongée que si la pétition a encore un compteur : une
  // fois disparu du fichier (`signatures` nul), il ne valait plus rien de connu.
  if (finCollecte) {
    if (finCollecte > dernier.date && p.signatures !== null) {
      points.push({ date: finCollecte, t: tJour(finCollecte), signatures: dernier.signatures, type: 'fin_collecte', ecart: 0 });
    }
  } else if (f && f.dernierFichier > dernier.date && p.signatures === dernier.signatures) {
    points.push({ date: f.dernierFichier, t: tJour(f.dernierFichier), signatures: dernier.signatures, type: 'inchange', ecart: 0 });
  }

  const derniereCorrection = tardifs[tardifs.length - 1];
  return {
    points,
    debut: {
      archives: f && jourIso(p.datePublication) < f.premierFichier ? f.premierFichier : null,
      sansCompteur: f?.sansCompteur ?? null,
    },
    finCollecte,
    corrections: derniereCorrection
      ? { nombre: tardifs.length, ecart: derniereCorrection.signatures - dernier.signatures, derniere: derniereCorrection.date }
      : null,
    baisses: points.filter((pt) => pt.ecart !== null && pt.ecart < 0).length,
    compteurAbsent: !!f && f.dernierFichier > dernier.date && p.signatures === null,
    rythme: p.collecte === 'ouverte' && !finCollecte ? rythmeRecent(points) : null,
  };
}

/** Écart du compteur sur les `FENETRE_RYTHME` derniers jours de la courbe, si elle est plus longue. */
function rythmeRecent(points: readonly PointCourbe[]): CourbeSignatures['rythme'] {
  const fin = points[points.length - 1]!;
  const debutFenetre = fin.t - FENETRE_RYTHME * 86_400_000;
  if (points[0]!.t > debutFenetre) return null;
  // Le compteur en début de fenêtre : la marche alors en cours.
  const avant = points.filter((pt) => pt.type === 'releve' && pt.t <= debutFenetre);
  const reference = avant[avant.length - 1]!;
  const dernierReleve = points.filter((pt) => pt.type === 'releve').pop()!;
  if (dernierReleve.t <= debutFenetre) return { type: 'inchange', depuis: dernierReleve.date };
  return { type: 'gain', gain: fin.signatures - reference.signatures };
}

const JOUR_MS = 86_400_000;

/**
 * Graduations de l'axe des temps, au plus `max` : le 1er du mois sur une
 * longue période, les dates des points sur une courte.
 */
export function graduationsTemps(points: readonly PointCourbe[], max = 6): number[] {
  if (points.length === 0) return [];
  const debut = points[0]!.t;
  const fin = points[points.length - 1]!.t;
  if (fin - debut < 75 * JOUR_MS) {
    const pas = Math.ceil(points.length / max);
    return points.filter((_, i) => i % pas === 0).map((pt) => pt.t);
  }
  const mois: number[] = [];
  const d = new Date(debut);
  let m = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  while (m <= fin) {
    mois.push(m);
    const c = new Date(m);
    m = Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + 1, 1);
  }
  const pas = Math.ceil(mois.length / max);
  return mois.filter((_, i) => i % pas === 0);
}

/**
 * Graduations rondes de l'axe des signatures, de 0 au-dessus du maximum : le
 * plus petit pas de 1, 2, 2,5 ou 5 × 10^n (entier) qui tienne en `intervalles`
 * au plus, pour qu'une étiquette abrégée (« 1,5 M ») dise exactement la valeur
 * de sa ligne.
 */
export function graduationsSignatures(max: number, intervalles = 5): number[] {
  if (max <= 0) return [0, 1];
  const ordre = Math.floor(Math.log10(max));
  const pas = [ordre - 2, ordre - 1, ordre]
    .flatMap((k) => [1, 2, 2.5, 5].map((m) => m * 10 ** k))
    .filter((p) => Number.isInteger(p))
    .find((p) => Math.ceil(max / p) <= intervalles) ?? 10 ** (ordre + 1);
  const graduations: number[] = [];
  for (let v = 0; v < max + pas; v += pas) graduations.push(v);
  return graduations;
}
