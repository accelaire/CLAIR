import type { Chambre } from "./common.ts";
import type {
  CouvertureChiffres,
  PersonneGouvernement,
  SourceGouvernements,
} from "./gouvernements.ts";

/**
 * Questions des parlementaires au Gouvernement (`/deputes/:slug/questions`,
 * `/senateurs/:slug/questions`, `/questions`, `/questions/:uid`, `/gouvernements/:slug/questions`,
 * `/gouvernements/membres/:slug/questions`), écrits d'après le module `questions` de l'API. Les
 * taux et délais sont calculés par CLAIR. Les dates sont civiles (`YYYY-MM-DD`).
 */

export type NatureQuestion = "ecrite" | "orale" | "gouvernement";
export type StatutQuestion =
  "en_attente" | "repondue" | "retiree" | "caduque" | "fin_mandat" | "transformee" | "annulee";

/** Statistiques des questions écrites ou orales d'un poste, d'un membre ou d'un gouvernement. */
export type StatsNatureQuestions = {
  recues: number;
  parChambre: { assemblee: number; senat: number };
  repondues: number;
  tauxReponse: number | null;
  tauxReponseCaduquesComprises: number | null;
  caduques: number;
  enAttente: number;
  enAttenteHorsDelai: number;
  closesSansReponse: {
    retirees: number;
    transformees: number;
    finMandat: number;
    annulees: number;
  };
  /** Null pour un cumul de postes : une médiane ne s'additionne pas. */
  delaiMedianJours: number | null;
  reponduesDansLesDelais: number;
  partDansLesDelais: number | null;
  signalement: {
    signalees: number;
    repondues: number;
    reponduesDansLesDixJours: number;
    delaiMedianJours: number | null;
  };
};

export type StatsQuestions = {
  ecrites: StatsNatureQuestions;
  orales: StatsNatureQuestions;
  /** Posées et répondues en séance le même jour : ni taux ni délai, des comptes seulement. */
  gouvernement: { recues: number; parChambre: { assemblee: number; senat: number } };
  /**
   * Questions au ministre déduit du thème de la réponse et de la date (Sénat
   * avant 2017, surtout avant juin 2002) : comptées dans les chiffres d'un gouvernement ou d'un
   * domaine, à part pour une personne. Absent d'une réponse en cache plus ancienne.
   */
  deduites?: { nombre: number; comptees: boolean };
};

/** Le poste ministériel d'une question (celui qui a répondu, ou le dernier attributaire). */
export type PosteQuestion = {
  uid: string;
  qualite: string;
  intitule: string;
  intituleCourt: string | null;
  dateDebut: string;
  dateFin: string | null;
  membre: {
    slug: string;
    civilite: string | null;
    prenom: string;
    nom: string;
    parlementaireSlug: string | null;
  };
  gouvernement: { uid: string; slug: string };
};

/** Une ligne de la liste des questions d'un parlementaire. */
export type QuestionListee = {
  uid: string;
  chambre: Chambre;
  nature: NatureQuestion;
  legislature: number | null;
  numero: string;
  titre: string | null;
  rubrique: string | null;
  dateDepot: string;
  statut: StatutQuestion;
  dateCloture: string | null;
  dateReponse: string | null;
  delaiJours: number | null;
  dansLesDelais: boolean | null;
  ministere: string | null;
  groupeSource: string | null;
  signalee: boolean;
  poste: PosteQuestion | null;
  /** Ministre déduit du thème de la réponse et de la date (Sénat avant 2017) ; absent d'une réponse en cache plus ancienne. */
  ministreDeduit?: boolean;
  urlSource: string | null;
};

/** L'auteur d'une question reçue par un ministre. */
export type AuteurQuestion = {
  ref: string | null;
  groupeSource: string | null;
  /** Null si l'auteur n'a pas été rattaché à une fiche. */
  parlementaire: {
    slug: string;
    sexe: string | null;
    prenom: string;
    nom: string;
    chambre: string;
  } | null;
};

/** Une ligne de `GET /questions?membre=` : la question et son auteur. */
export type QuestionRecue = QuestionListee & {
  auteur: AuteurQuestion;
};

export type PageQuestions<Q extends QuestionListee = QuestionListee> = {
  data: Q[];
  parNature: Record<NatureQuestion, number>;
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
  source: SourceGouvernements;
};

export type RenvoiQuestion = {
  uid: string;
  dateDepot: string | null;
  enBase: boolean;
};

/** `GET /questions/:uid`. */
export type QuestionDetail = {
  uid: string;
  chambre: Chambre;
  nature: NatureQuestion;
  legislature: number | null;
  numero: string;
  titre: string | null;
  rubrique: string | null;
  /** Null pour une question au Gouvernement de l'Assemblée : l'échange est dans la réponse. */
  texte: string | null;
  dateDepot: string;
  statut: StatutQuestion;
  codeCloture: string | null;
  dateCloture: string | null;
  auteur: {
    ref: string | null;
    groupeSource: string | null;
    parlementaire: {
      slug: string;
      sexe: string | null;
      prenom: string;
      nom: string;
      chambre: string;
      photoUrl: string | null;
    } | null;
  };
  reponse: {
    date: string | null;
    texte: string | null;
    ministere: string | null;
    delaiJours: number | null;
    dansLesDelais: boolean | null;
  } | null;
  poste: PosteQuestion | null;
  liaison: string | null;
  attributions: Array<{
    rang: number;
    libelle: string;
    libelleCourt: string | null;
    nomMinistre: string | null;
    dateJo: string | null;
    poste: PosteQuestion | null;
  }>;
  dateSignalement: string | null;
  renouvellements: string[];
  questionRappelee: RenvoiQuestion | null;
  rappels: Array<{ uid: string; dateDepot: string; statut: StatutQuestion }>;
  transformeeEn: RenvoiQuestion | null;
  issueDe: { uid: string; dateDepot: string } | null;
  /**
   * QG : l'échange en séance. Assemblée : la séance à l'agenda
   * (`/reunions/:reunionUid`) et son compte rendu ; Sénat : ni l'un ni l'autre,
   * mais `url`, l'échange dans le compte rendu publié par senat.fr. `url` est
   * absent d'une réponse mise en cache avant son ajout.
   */
  seance: {
    reunionUid: string | null;
    uid: string | null;
    date: string;
    url?: string | null;
  } | null;
  interventions: Array<{ id: string; role: string }>;
  urlSource: string | null;
};

/** Un poste de `GET /gouvernements/:slug/questions` ou de `/gouvernements/membres/:slug/questions`. */
export type PosteAvecQuestions = {
  uid: string;
  qualite: string;
  rangProtocolaire?: number;
  intitule: string;
  intituleCourt: string | null;
  domaine: string | null;
  dateDebut: string;
  dateFin: string | null;
  /** Sur les postes d'un gouvernement ; absent sur ceux d'un membre. */
  membre?: PersonneGouvernement;
  /** Sur les postes d'un membre. */
  gouvernement?: { slug: string; nom: string } | null;
  /** Null avant juin 2017 : pas de données, et non zéro. */
  questions: StatsQuestions | null;
};

export type QuestionsDuGouvernement = {
  data: {
    gouvernement: {
      uid: string;
      slug: string;
      nom: string;
      dateDebut: string;
      dateFin: string | null;
      enCours: boolean;
    };
    couverture: "depuis_2017" | "avant_2017";
    /** Ce que couvrent ses questions ; absent d'une réponse ancienne. */
    couvertureQuestions?: CouvertureChiffres;
    total: StatsQuestions | null;
    /** Par domaine de portefeuille, dans l'ordre de présentation d'un gouvernement ; absent d'une réponse ancienne. */
    domaines?: Array<{
      cle: string;
      libelle: string;
      questions: StatsQuestions | null;
      postes: string[];
    }>;
    postes: PosteAvecQuestions[];
  };
  dateCalcul: string;
  source: SourceGouvernements;
};

export type QuestionsDuMembre = {
  data: {
    membre: PersonneGouvernement & { slug: string };
    /** Ce que couvrent ses questions, sur tous ses postes ; absent d'une réponse ancienne. */
    couvertureQuestions?: CouvertureChiffres;
    total: StatsQuestions | null;
    postes: PosteAvecQuestions[];
  };
  dateCalcul: string;
  source: SourceGouvernements;
};
