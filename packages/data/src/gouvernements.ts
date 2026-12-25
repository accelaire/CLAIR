import type { Chambre } from "./common.ts";
import type { StatsQuestions } from "./questions.ts";

/**
 * Gouvernements, postes ministériels et présidences de la République (`/gouvernements`,
 * `/gouvernements/:slug`, `/gouvernements/membres/:slug`), et leur trace sur la fiche d'un
 * parlementaire (`fonctionsGouvernementales`). Écrits d'après le service de l'API
 * (apps/api, module gouvernements) et les types relevés par l'ancien front le 2026-11-14.
 *
 * Les dates sont des dates civiles de la source (`YYYY-MM-DD`), sans heure ni fuseau. La source
 * est l'open data de l'Assemblée nationale (fichier AMO30). Le bilan se lit indicateur par
 * indicateur : la censure depuis 1959, les projets de loi depuis octobre 1977 (`null` avant).
 */

/** Une personne membre d'un gouvernement : son nom, et sa fiche CLAIR quand elle en a une. */
export type PersonneGouvernement = {
  /** Slug de membre (`/gouvernements/membres/:slug`) ; absent d'une réponse ancienne. */
  slug?: string;
  acteurUid: string;
  /** « Mme » ou « M. », telle que publiée. */
  civilite: string | null;
  prenom: string;
  nom: string;
  parlementaire: { slug: string; chambre: Chambre | string; photoUrl: string | null } | null;
  /** Sans fiche : photo de Wikimedia Commons, montrée avec son crédit. Absente d'une réponse ancienne. */
  photo?: PhotoCommons | null;
};

/** Photo de Wikimedia Commons, toujours affichée avec son crédit. */
export type PhotoCommons = {
  url: string;
  auteur: string | null;
  licence: string;
  licenceUrl?: string | null;
  /** Page du fichier sur Commons. */
  source?: string;
};

/** « depuis_2017 » : bilan disponible ; « avant_2017 » : pas de données (et non zéro). */
export type CouvertureBilan = "depuis_2017" | "avant_2017";

/** Un gouvernement dans la liste (`/gouvernements`), du plus récent au plus ancien. */
export type GouvernementResume = {
  uid: string;
  slug: string;
  /** « Valls II », « Borne » : sans le mot « Gouvernement ». */
  nom: string;
  numero: number;
  dateDebut: string;
  dateFin: string | null;
  enCours: boolean;
  premierMinistre: PersonneGouvernement | null;
  /** Présidence de la République au début du gouvernement. */
  presidence:
    | (Pick<PersonneGouvernement, "civilite" | "prenom" | "nom"> & {
        uid: string;
        /** Sa page de membre du Gouvernement ; null sans page, absent d'une réponse ancienne. */
        slug?: string | null;
        parlementaire?: PersonneGouvernement["parlementaire"];
        photo?: PhotoCommons | null;
      })
    | null;
  nbPostes: number;
  nbMembres: number;
  /** Membres dont la civilité publiée est « Mme ». Absent d'une réponse ancienne en cache. */
  nbFemmes?: number;
  couverture?: CouvertureBilan;
  /** Recours au 49.3 et motions de censure ; null avant juin 2017. Calculé par CLAIR. */
  bilan?: { engagements: number; motions: number } | null;
};

/** Source citée par les réponses (`source`, `sourceBilan`). */
export type SourceGouvernements = { nom: string; url: string };

/** Réponse de `/gouvernements`. */
export type GouvernementsReponse = {
  data: GouvernementResume[];
  source: SourceGouvernements;
  /** Source des gouvernements d'avant 2007 ; absente d'une réponse plus ancienne. */
  sourceHistorique?: SourceGouvernements;
};

export type NatureProjet =
  | "ordinaire"
  | "ratification_ordonnance"
  | "convention"
  | "finances"
  | "constitutionnelle"
  | "organique";

export type StadeProjet = "promulgue" | "adopte" | "examine" | "depose";

/** Un projet de loi déposé par un gouvernement. */
export type ProjetLoi = {
  dossier: { uid: string; titre: string };
  nature: NatureProjet;
  stade: StadeProjet;
  chambreDepot: Chambre;
  dateDepot: string;
  loi: { numero: string; urlLegifrance: string | null } | null;
};

/** Comptes des projets de loi d'un gouvernement ou d'un poste. */
export type ComptesProjets = {
  total: number;
  /** Hors ratifications d'ordonnances et conventions, comptées à part. */
  portes: number;
  parNature: Record<NatureProjet, number>;
  parStadePortes: Record<StadeProjet, number>;
};

/** Une motion de censure et son scrutin. */
export type MotionCensure = {
  date: string;
  /** 2 : motion spontanée (49.2) ; 3 : en réponse à un 49.3. */
  alinea: number;
  premierSignataire: string | null;
  pour: number;
  majoriteRequise: number | null;
  adoptee: boolean;
  scrutin: { numero: number; chambre: Chambre | string; session: string };
  engagementDossierUid: string | null;
};

/** Un recours à l'article 49, alinéa 3. */
export type Engagement = {
  date: string;
  dossier: { uid: string; titre: string };
  texte: { uid: string; titre: string } | null;
};

/** Chef de file d'un projet de loi (le premier ministre signataire après le Premier ministre). */
export type ChefDeFile = {
  posteUid: string;
  intitule: string;
  intituleCourt: string | null;
  domaine: string | null;
  membre: PersonneGouvernement;
};

/** Une motion de censure dans le bilan d'un gouvernement, d'avant juin 2017 compris. */
export type MotionDuBilan = Omit<MotionCensure, "pour" | "scrutin"> & {
  pour: number | null;
  /** `null` avant juin 2017 : la motion vient de la liste de l'Assemblée, sans scrutin. */
  scrutin: MotionCensure["scrutin"] | null;
  /** Reliée à un recours au 49.3 ; absent d'une réponse plus ancienne. */
  engagementIdentifie?: boolean;
};

/** Un recours au 49.3 dans le bilan d'un gouvernement, d'avant juin 2017 compris. */
export type EngagementDuBilan = {
  date: string;
  /** `null` avant juin 2017 : la liste de l'Assemblée ne donne pas le dossier. */
  dossier: Engagement["dossier"] | null;
  /** `uid` `null` avant 2012 : le titre tel que publié, sans dossier dans CLAIR. */
  texte: { uid: string | null; titre: string } | null;
  motions: MotionDuBilan[];
};

/**
 * Bilan d'un gouvernement. Comptes calculés par CLAIR ; chaque bloc vaut `null` hors de sa
 * couverture : pas de données, et non zéro.
 */
export type BilanGouvernement = {
  /** `null` avant octobre 1977. */
  textes:
    | (ComptesProjets & {
        liste: Array<
          ProjetLoi & {
            chefDeFile: ChefDeFile | null;
            /** Faux quand la source ne nomme aucun ministre (avant 1997). */
            signatairesConnus?: boolean;
          }
        >;
      })
    | null;
  engagements: EngagementDuBilan[] | null;
  motions: {
    total: number;
    alinea2: number;
    alinea3: number;
    adoptees: number;
    liste: MotionDuBilan[];
  } | null;
};

/** Les indicateurs qui portent chacun leur couverture. */
export type IndicateurGouvernement =
  "composition" | "textes" | "censure" | "questions" | "reponsesSeance" | "application";

/** Ce que couvrent des chiffres (`couverture.ts` de l'API). */
export type CouvertureChiffres = {
  etat: "complete" | "partielle" | "aucune";
  perimetre: string | null;
};

/** Un poste ministériel tenu par une personne, avec ses dates. */
export type PosteMinisteriel = {
  /** Identifiant du mandat dans la source (`PM…`). */
  uid: string;
  organeUid: string;
  qualite: string;
  rangProtocolaire: number;
  intitule: string;
  intituleCourt: string | null;
  intituleComplement: string | null;
  /** Clé du domaine (« economie », « sante »), null pour un intitulé nouveau. */
  domaine: string | null;
  dateDebut: string;
  dateFin: string | null;
  datePublication: string | null;
  membre: PersonneGouvernement;
};

/** Un domaine de portefeuille ; le classement est celui de CLAIR (la source n'en donne pas). */
export type DomaineMinisteriel = { cle: string; libelle: string };

/** Un gouvernement en détail (`/gouvernements/:slug`). */
export type GouvernementDetail = Omit<GouvernementResume, "bilan"> & {
  precedent: { slug: string; nom: string } | null;
  suivant: { slug: string; nom: string } | null;
  postes: PosteMinisteriel[];
  bilan?: BilanGouvernement | null;
  /** Couverture de chaque indicateur sur les jours du gouvernement ; absente d'une réponse ancienne. */
  couvertures?: Partial<Record<IndicateurGouvernement, CouvertureChiffres>>;
};

/** Réponse de `/gouvernements/:slug`. */
export type GouvernementDetailReponse = {
  data: GouvernementDetail;
  domaines?: DomaineMinisteriel[];
  source: SourceGouvernements;
  sourceBilan?: SourceGouvernements;
};

/** Un gouvernement désigné depuis une autre page (dossier, sujet, scrutin). */
export type RepereGouvernement = { slug: string; nom: string };

/**
 * Contexte gouvernemental d'un dossier ou d'un sujet (`gouvernement` de `/dossiers/:uid` et
 * `/sujets/:slug`) : le projet de loi et ses signataires, les recours au 49.3 sur ce texte et
 * leurs motions de censure.
 */
export type ContexteGouvernemental = {
  projets: Array<
    ProjetLoi & {
      gouvernement: RepereGouvernement | null;
      signataires: Array<{
        role: "premier_ministre" | "chef_de_file" | "cosignataire";
        qualite: string;
        intitule: string;
        intituleCourt: string | null;
        membre: PersonneGouvernement & { slug: string };
      }>;
    }
  >;
  /** Avant juin 2017, un recours n'a ni dossier ni scrutins (`null`). */
  engagements: Array<
    EngagementDuBilan & {
      gouvernement: RepereGouvernement | null;
      premierMinistre: PersonneGouvernement & { slug: string };
    }
  >;
};

/** Une motion de censure vue depuis son scrutin (`motionCensure` de `/scrutins/:numero`). */
export type MotionDuScrutin = MotionCensure & {
  gouvernement: RepereGouvernement | null;
  engagement: {
    date: string;
    dossierUid: string;
    texte: { uid: string; titre: string } | null;
  } | null;
};

/** Bilan d'un poste : comptes sur la fiche, listes dans `/gouvernements/membres/:slug`. */
export type BilanPoste = {
  textes: {
    chefDeFile: ComptesProjets;
    cosignataire: number;
    liste?: Array<ProjetLoi & { role: string }>;
    /** Partielle avant juin 2012 ; absente d'une réponse ancienne. */
    couverture?: CouvertureChiffres;
  } | null;
  /** Réponses en séance, par chambre ; `null` avant juin 2017 : pas de données, et non zéro. */
  reponses: { assemblee: number; senat: number } | null;
  premierMinistre: {
    engagements: number;
    motions: number;
    motionsAdoptees: number;
    listeEngagements?: Engagement[];
    listeMotions?: MotionCensure[];
  } | null;
};

/** Une fonction gouvernementale ou présidentielle sur la fiche d'un parlementaire. */
export type FonctionGouvernementale = {
  type: "poste_ministeriel" | "presidence";
  uid: string;
  qualite: string;
  intitule: string;
  intituleCourt: string | null;
  /** Rang et domaine du portefeuille ; null pour une présidence, absents d'une réponse ancienne. */
  rangProtocolaire?: number | null;
  domaine?: string | null;
  dateDebut: string;
  dateFin: string | null;
  gouvernement: { uid: string; slug: string; nom: string } | null;
  /** Slug du membre (`/gouvernements/membres/:slug`). */
  membreSlug?: string | null;
  /** Comptes du poste ; null avant juin 2017 ou pour une présidence. */
  bilan?: BilanPoste | null;
  /** Questions reçues à ce poste ; null hors de la couverture des données. */
  questions?: StatsQuestions | null;
};

/** Les bilans de `/gouvernements/membres/:slug`, pour la fiche d'un parlementaire. */
export type MembreGouvernementReponse = {
  data: {
    slug: string;
    postes: Array<{ uid: string; bilan: BilanPoste | null }>;
  };
};
