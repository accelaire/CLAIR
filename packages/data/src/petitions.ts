import type { Chambre } from "./common.ts";

/**
 * Pétitions citoyennes (`/petitions`, `/petitions/filtres`, `/petitions/dernieres-etapes`,
 * `/petitions/:chambre/:numero`, `petitionsVisant` d'un dossier ou d'un sujet), écrites d'après
 * `petitions.service.ts` de l'API. `statutSource` ne dit pas le sort d'une pétition (il vaut
 * « ouverte » par défaut à la source) : le site montre la collecte et les étapes datées.
 */

export type TypeEtapePetition =
  | "rapporteur"
  | "decision"
  | "examen"
  | "rapport"
  | "classement"
  | "seuil_atteint"
  | "decision_conference";

export type CommissionDePetition = {
  slug: string;
  nom: string;
};

export type PetitionResume = {
  chambre: Chambre;
  numero: number;
  titre: string;
  extrait: string;
  signatures: number | null;
  datePublication: string;
  dateLimite: string | null;
  statutSource: string;
  collecte: "ouverte" | "close";
  typeSource: string | null;
  etape: TypeEtapePetition | null;
  etapeDate: string | null;
  suivie: boolean;
  url: string;
  commission: CommissionDePetition | null;
};

export type EtapePetition = {
  type: TypeEtapePetition;
  date: string | null;
  source: "agenda_an" | "dossier_an" | "plateforme";
  rattachement: "numero" | "titre_exact" | "plateforme";
  libelle: string;
  reunion: {
    uid: string;
    dateDebut: string;
    etat: string;
    commission: CommissionDePetition | null;
  } | null;
  dossier: { uid: string; titre: string } | null;
};

export type PetitionDetail = PetitionResume & {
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
};

/**
 * Texte parlementaire d'une pétition (cf. `textes-vises` de l'API). `cite` est
 * un fait lu dans la pétition ; `designe` un rapprochement automatique, phrase
 * de la pétition à l'appui.
 */
export type TexteVise = {
  dossier: { uid: string; titre: string };
  sujet: { slug: string; label: string } | null;
  cite: string | null;
  designe: { extrait: string; provenance: "citation" | "auteur" | "similarite" } | null;
};

/** Pétition suivie qui cite ou désigne un texte (pages dossier et sujet). */
export type PetitionVisant = {
  chambre: Chambre;
  numero: number;
  titre: string;
  signatures: number | null;
  relation: "cite" | "designe";
};

export type ReleveSignatures = {
  /** Date du fichier data.gouv.fr où le compteur a pris cette valeur. */
  date: string;
  signatures: number;
};

/** Dates `YYYY-MM-DD` (cf. `couverture-releves` de l'API). */
export type CouvertureReleves = {
  premierFichier: string;
  dernierFichier: string;
  sansCompteur: { du: string; au: string; fichiers: number } | null;
};

/** Une personne citée, et sa fiche sur CLAIR (cf. `utils/renvois-personnes` de l'API). */
export type RenvoiPersonne = {
  type: "lien" | "nom";
  /** L'URL officielle, ou le nom tel qu'écrit. */
  cle: string;
  chemin: string;
};

export type PetitionsResponse = {
  data: PetitionResume[];
  meta: { total: number; page: number; limit: number; totalPages: number; hasNext: boolean };
};

export type PetitionsFiltres = {
  chambres: { chambre: Chambre; total: number }[];
  etapes: { etape: TypeEtapePetition | "aucune"; total: number }[];
  suivies: number;
  commissions: { slug: string; nom: string; total: number }[];
};
