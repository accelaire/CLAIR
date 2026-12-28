import type { SourceApplication, StatsApplication } from "./application-lois.ts";
import type { Chambre } from "./common.ts";
import type {
  BilanPoste,
  ComptesProjets,
  CouvertureChiffres,
  DomaineMinisteriel,
  FonctionGouvernementale,
  GouvernementResume,
  IndicateurGouvernement,
  PersonneGouvernement,
  SourceGouvernements,
} from "./gouvernements.ts";
import type { StatsNatureQuestions } from "./questions.ts";

/**
 * Membres du Gouvernement (`/gouvernements/membres`, `/gouvernements/membres/:slug` et ses
 * auditions) et comparateurs (`/gouvernements/comparer`, `/gouvernements/membres/comparer`),
 * écrits d'après le module `gouvernements` de l'API. Un membre est une personne qui a tenu au
 * moins un poste depuis janvier 1959, avec ou sans fiche de parlementaire. Tous les chiffres des
 * bilans et des comparaisons sont calculés par CLAIR.
 */

/** Un membre dans la liste, par ordre alphabétique. */
export type MembreListe = PersonneGouvernement & {
  slug: string;
  nbPostes: number;
  enFonction: boolean;
  dateDebut: string | null;
  /** `null` tant qu'un poste est en cours. */
  dateFin: string | null;
  /** Le plus récent d'abord. */
  postes: Array<{
    qualite: string;
    intitule: string;
    intituleCourt: string | null;
    domaine: string | null;
    gouvernement: { uid?: string; slug: string; nom: string } | null;
    dateDebut: string;
    dateFin: string | null;
  }>;
};

/** Réponse de `/gouvernements/membres`. */
export type MembresReponse = {
  data: MembreListe[];
  domaines: DomaineMinisteriel[];
  source: SourceGouvernements;
  sourceHistorique?: SourceGouvernements;
};

/** Un membre, ses présidences de la République et ses postes, avec le bilan de chacun. */
export type MembreGouvernement = PersonneGouvernement & {
  slug: string;
  dateNaissance?: string | null;
  presidences?: Array<{ uid: string; dateDebut: string; dateFin: string | null }>;
  postes: Array<
    Pick<
      FonctionGouvernementale,
      "uid" | "qualite" | "intitule" | "intituleCourt" | "dateDebut" | "dateFin" | "gouvernement"
    > & {
      rangProtocolaire: number;
      domaine: string | null;
      /** `null` pour un poste sans données de bilan. */
      bilan: BilanPoste | null;
    }
  >;
};

/** Réponse de `/gouvernements/membres/:slug`. */
export type MembreGouvernementDetailReponse = {
  data: MembreGouvernement;
  source: SourceGouvernements;
  /** `null` pour un membre sans poste d'avant 2007. */
  sourceHistorique?: SourceGouvernements | null;
  sourceBilan?: SourceGouvernements;
};

/** Réponse de `/gouvernements/membres/:slug/auditions`. */
export type AuditionsDuMembre = {
  data: {
    membre: PersonneGouvernement;
    total: number;
    /** Repérées par CLAIR dans l'ordre du jour, les plus récentes d'abord. */
    auditions: Array<{
      reunion: {
        uid: string;
        type: string;
        dateDebut: string;
        dateFin: string | null;
        etat: string;
        odjResume: string | null;
        chambre: Chambre;
        organe: {
          slug: string;
          nom: string;
          nomCourt: string | null;
          chambre: string;
          type: string;
        } | null;
      };
      /** Le poste tenu ce jour-là. */
      poste: { qualite: string; intitule: string; intituleCourt: string | null };
    }>;
  };
  /** La plus ancienne réunion connue : avant, aucune audition ne peut l'être. */
  depuis: string | null;
};

/** Un bloc comparé : `valeurs` vaut `null` sans couverture (pas de données, et non zéro). */
export type BlocCompare<T> = { couverture: CouvertureChiffres; valeurs: T | null };

/** Une nature de questions, avec celles déposées avant la nomination. */
export type NatureComparee = StatsNatureQuestions & {
  heritees: { recues: number; caduques: number };
};

export type QuestionsComparees = {
  ecrites: NatureComparee;
  orales: NatureComparee;
  gouvernement: {
    recues: number;
    parChambre: { assemblee: number; senat: number };
    parMois: number | null;
  };
  deposeesPendantParMois: number | null;
  /** Comptées dans les chiffres d'un gouvernement, à part de ceux d'une personne. */
  deduites?: { nombre: number; comptees: boolean };
};

export type GouvernementCompare = {
  gouvernement: Pick<
    GouvernementResume,
    "uid" | "slug" | "nom" | "dateDebut" | "dateFin" | "enCours" | "premierMinistre" | "presidence"
  >;
  jours: number;
  composition: BlocCompare<{
    membres: number;
    femmes: number;
    partFemmes: number | null;
    postes: number;
    changements: number;
    membresAvecFiche: number;
  }>;
  textes: BlocCompare<ComptesProjets & { portesParMois: number | null }>;
  censure: BlocCompare<{
    engagements: number;
    motions: number;
    motionsAdoptees: number;
    engagementsParMois: number | null;
  }>;
  questions: BlocCompare<QuestionsComparees>;
  reponsesSeance: BlocCompare<{ total: number; parMois: number | null }>;
  application: BlocCompare<StatsApplication>;
};

export type MembreCompare = {
  membre: PersonneGouvernement & { slug: string };
  jours: number;
  /** Du plus récent au plus ancien. */
  postes: Array<{
    uid: string;
    qualite: string;
    rangProtocolaire: number;
    intitule: string;
    intituleCourt: string | null;
    domaine: string | null;
    dateDebut: string;
    dateFin: string | null;
    gouvernement: { slug: string; nom: string } | null;
    questions: QuestionsComparees | null;
  }>;
  textes: BlocCompare<{
    chefDeFile: ComptesProjets;
    cosignataire: number;
    portesParMois: number | null;
  }>;
  reponsesSeance: BlocCompare<{ total: number; parMois: number | null }>;
  questions: BlocCompare<QuestionsComparees>;
  application: BlocCompare<{
    chefDeFile: StatsApplication | null;
    cosignataire: StatsApplication | null;
  }>;
  /** `null` pour qui n'a jamais été Premier ministre. */
  premierMinistre: BlocCompare<{
    engagements: number;
    motions: number;
    motionsAdoptees: number;
  }> | null;
};

/** Réponse des deux comparateurs, dans l'ordre demandé. */
export type Comparaison<T> = {
  data: T[];
  dateCalcul: string;
  couvertures: Array<{
    indicateur: IndicateurGouvernement;
    periodes: Array<{
      debut: string;
      fin: string | null;
      etat: "complete" | "partielle";
      perimetre: string | null;
      source: string;
    }>;
  }>;
  sources: {
    composition: SourceGouvernements;
    bilan: SourceGouvernements;
    questions: SourceGouvernements;
    application: SourceApplication;
  };
};

export type ComparaisonGouvernements = Comparaison<GouvernementCompare>;
export type ComparaisonMembres = Comparaison<MembreCompare>;
