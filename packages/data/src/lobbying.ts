import type { PageMeta } from "./common.ts";

/**
 * Lobbying (répertoire des représentants d'intérêts de la HATVP), tel que le renvoie l'API
 * (`apps/api/src/modules/lobbying`) : liste (`/lobbying`), secteurs, statistiques, fiche
 * (`/lobbying/:id`), activités, clients et mandats, amendements qui partagent une source ou un
 * passage. Relevé le 2026-12-24 ; seuls les champs utiles au site sont typés.
 *
 * La HATVP ne publie jamais un montant, seulement une tranche, ni la date d'une action,
 * seulement celle où la fiche d'activité a été publiée et l'exercice sur lequel elle porte.
 */

/** Types de représentants d'intérêts acceptés en filtre par l'API (`type` de `/lobbying`). */
export const LOBBYISTE_TYPES = [
  "entreprise",
  "association",
  "cabinet",
  "syndicat",
  "organisation_pro",
  "autre",
] as const;
export type LobbyisteType = (typeof LOBBYISTE_TYPES)[number];

/** Types du filtre. La fiche affiche la catégorie officielle, pas ce regroupement. */
export const LOBBYISTE_TYPE_LIBELLES: Record<LobbyisteType, string> = {
  entreprise: "Entreprise",
  association: "Association",
  cabinet: "Cabinet de conseil ou d’avocats",
  syndicat: "Syndicat",
  organisation_pro: "Organisation professionnelle",
  autre: "Autre organisation",
};

/** Types de responsables publics visés, dans l'ordre d'affichage. */
export const LOBBYING_CIBLES = [
  "parlementaire",
  "ministre",
  "presidence",
  "autorite",
  "administration",
  "collectivite",
  "autre",
] as const;
export type LobbyingCible = (typeof LOBBYING_CIBLES)[number];

export const LOBBYING_CIBLE_LIBELLES: Record<LobbyingCible, string> = {
  parlementaire: "Parlement",
  ministre: "Gouvernement",
  presidence: "Présidence de la République",
  autorite: "Autorités indépendantes",
  administration: "Administration",
  collectivite: "Collectivités",
  autre: "Autre",
};

/** Secteur d'activité normalisé (`secteursList`). */
export type SecteurRef = { slug: string; label: string };

/** Ce que l'organisation a déclaré pour son dernier exercice publié. */
export type DernierExercice = {
  /** Tranche de dépenses, telle que publiée : « >= 50 000 euros et < 75 000 euros ». */
  budgetLibelle?: string | null;
  exerciceDebut?: string | null;
  exerciceFin?: string | null;
  /** Effectif consacré au lobbying, en équivalent temps plein. */
  effectifDeclare?: number | null;
  /** La HATVP signale que l'organisation n'a pas déclaré. */
  defautDeclaration?: boolean;
};

/** Représentant d'intérêts dans une liste (`/lobbying`). */
export type LobbyisteListItem = DernierExercice & {
  id: string;
  siren: string | null;
  nom: string;
  nomUsage?: string | null;
  sigle?: string | null;
  /** Regroupement du filtre ; une valeur inconnue des libellés n'est pas affichée. */
  type: string | null;
  /** Catégorie officielle de la HATVP. */
  categorieLibelle?: string | null;
  /** Secteurs déclarés, en texte libre (repli quand `secteursList` est vide). */
  secteur: string | null;
  ville: string | null;
  siteWeb: string | null;
  /** Activités publiées. */
  actionsCount: number;
  secteursList?: SecteurRef[];
};

export type LobbyistesPage = PageMeta<LobbyisteListItem>;

/** Secteur proposé en filtre (`/lobbying/secteurs`, réponse `{ data }`). */
export type LobbyingSecteur = {
  slug: string;
  name: string;
  lobbyistesCount: number;
  actionsCount: number;
};

/** Chiffres globaux (`/lobbying/stats`, réponse `{ data }`). */
export type LobbyingStats = {
  totalLobbyistes: number;
  totalActions: number;
  totalSecteurs: number;
};

/** Responsable public visé par une activité. */
export type CibleLobbying = {
  type: string;
  /** Catégorie de responsables publics, telle que la HATVP la publie. */
  responsable: string;
  /** Ministère, autorité ou collectivité. */
  organisme: string | null;
};

/** Fiche d'activité du répertoire (`/lobbying/:id/activites`). */
export type ActiviteLobbying = {
  id: string;
  objet: string;
  observation: string | null;
  datePublication: string;
  exerciceDebut: string;
  exerciceFin: string;
  domaines: string[];
  cibles: CibleLobbying[];
  /** Précision en texte libre sur les responsables visés. */
  ciblePrecision: string | null;
  decisions: string[];
  actionsMenees: string[];
  actionPrecision: string | null;
  enPropre: boolean;
  /** Les premiers seulement : `tiersCount` est leur nombre. */
  tiers: string[];
  tiersCount: number;
};

export type ActivitesPage = PageMeta<ActiviteLobbying>;

/** Activité que la HATVP ne publie plus (`/lobbying/:id/activites?retirees=true`). */
export type ActiviteRetiree = ActiviteLobbying & {
  retireeLe: string;
  dernierePresenceLe: string | null;
};

export type ActivitesRetireesPage = PageMeta<ActiviteRetiree>;

/** Activité avec son auteur (`/lobbying/activites`, `/lobbying/activites/recentes`). */
export type ActiviteListee = ActiviteLobbying & {
  lobbyiste: {
    id: string;
    nom: string;
    type?: string | null;
    categorieLibelle?: string | null;
    secteur: string | null;
    siteWeb: string | null;
  };
};

export type ActivitesListeesPage = PageMeta<ActiviteListee>;

/** Un exercice déclaré (`exercices` de la fiche). */
export type ExerciceLobbying = {
  id: number;
  debut: string;
  fin: string;
  montantLibelle: string | null;
  effectif: number | null;
  sansActivite: boolean;
  defautDeclaration: boolean;
  activitesCount: number;
};

/** Fiche d'un représentant d'intérêts (`/lobbying/:id`, réponse `{ data }`). */
export type LobbyisteDetail = Omit<LobbyisteListItem, "actionsCount"> & {
  identifiantNational?: string | null;
  adresse: string | null;
  dateCessation?: string | null;
  motifCessation?: string | null;
  /** Constat de CLAIR : l'organisation ne figure plus au répertoire. */
  sortiDuRegistreLe?: string | null;
  exercices?: ExerciceLobbying[];
  actionsCount?: number;
  clientsCount?: number;
  mandatsCount?: number;
  activitesRetireesCount?: number;
  amendementsCitantsCount?: number;
  concordancesCount?: number;
};

/** Client déclaré, ou organisation qui déclare celle-ci comme cliente (`/clients`, `/mandats`). */
export type RelationLobbying = {
  id: string;
  nom: string;
  ancien: boolean;
  dateAjout: string | null;
  dateCessation: string | null;
  /** L'autre organisation, si elle est au répertoire. */
  lobbyiste: { id: string; nom: string; categorieLibelle: string | null } | null;
};

export type RelationsPage = PageMeta<RelationLobbying>;

/* « D'où vient ce texte ? » */

/** Ce que l'auteur d'un amendement écrit de l'organisation : source, soutien ou demande. */
export type RelationSource = "source" | "soutenu" | "demande";

export type ActeurCite = {
  /** Nul pour une antenne locale : son nom est donné tel qu'écrit, sans lien. */
  slug: string | null;
  nom: string;
  lobbyisteId: string | null;
  antenneLocale: boolean;
};

export type SourceCitee = {
  relation: RelationSource;
  /** La phrase de l'exposé, telle quelle. */
  phrase: string;
  acteur: ActeurCite;
};

export type PassageEnContexte = { avant: string; passage: string; apres: string };

/** Activité déclarée à la HATVP qui partage un passage avec un amendement. */
export type DeclarationConcordante = {
  fiche: string;
  organisation: { id: string; nom: string; nomUsage: string | null };
  champHatvp: "objet" | "observation";
  passageHatvp: PassageEnContexte;
  exerciceDebut: string;
  exerciceFin: string;
  enPropre: boolean;
  tiers: string[];
  tiersCount: number;
  retireeLe: string | null;
  dernierePresenceLe: string | null;
};

export type BlocDeConcordance = {
  champAmendement: "expose" | "dispositif";
  passageAmendement: PassageEnContexte;
  declarations: DeclarationConcordante[];
};

export type AmendementCite = {
  id: string;
  uid: string;
  numero: string;
  chambre: string;
  auteurLibelle: string | null;
  articleVise: string | null;
  sort: string | null;
  dateDepot: string | null;
  dossier: { uid: string; titre: string | null; titreCourt: string | null } | null;
};

/** Amendement de même texte dont l'auteur cite une source. */
export type JumeauCitant = AmendementCite & {
  niveau: "copie" | "mesure" | "officiel";
  memeAuteur: boolean;
  sources: SourceCitee[];
};

/** Preuves d'un amendement (`/lobbying/amendements/:uid`, réponse `{ data }`). */
export type OrigineDuTexte = {
  uid: string;
  sources: SourceCitee[];
  jumeauxCitants: JumeauCitant[];
  concordances: BlocDeConcordance[];
};

/** Ce qu'un amendement servi dans une liste dit déjà de son origine. */
export type OrigineAmendement = {
  sources?: SourceCitee[];
  jumeauxCitantsCount?: number;
  concordancesCount?: number;
};

/** Amendement qui nomme l'organisation (`/lobbying/:id/amendements-citants`). */
export type AmendementCitant = {
  relation: RelationSource;
  phrase: string;
  amendement: AmendementCite;
};

/** Amendement qui partage un passage avec ses déclarations (`/lobbying/:id/concordances`). */
export type AmendementConcordant = {
  amendement: AmendementCite;
  concordances: BlocDeConcordance[];
};
