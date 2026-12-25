/**
 * Application des lois (`/dossiers/:uid/application`, `/gouvernements/:slug/application-lois`,
 * `/gouvernements/membres/:slug/application-lois`, bloc `application` d'un dossier ou d'un sujet),
 * écrite d'après `application-lois.service.ts` de l'API. Source : le baromètre LexImpact, d'après les
 * échéanciers de Légifrance ; les taux et délais sont calculés par CLAIR. Dates civiles (`AAAA-MM-JJ`).
 */

export type SourceApplication = {
  nom: string;
  url: string;
  licence: string;
  /** Date du fichier lu par la dernière synchronisation, null avant la première */
  miseAJour: string | null;
};

export type StatsApplication = {
  lois: number;
  loisAvecMesures: number;
  loisApplicationDirecte: number;
  loisSansEcheancier: number;
  mesuresAttendues: number;
  mesuresAppliquees: number;
  mesuresEnAttente: number;
  enAttenteHorsDelai: number;
  taux: number | null;
  sixMois: { mesures: number; appliquees: number; part: number | null };
  delaiMedianJours: number | null;
  auDepart: { appliquees: number; taux: number | null } | null;
};

/** Rôle d'un membre du Gouvernement sur une loi issue d'un projet. */
export type RoleLoi = "chef_de_file" | "cosignataire";

export type StatutLoi = "mesures" | "application_directe" | "sans_echeancier";
export type StatutMesure = "appliquee" | "sans_objet" | "dans_le_delai" | "en_retard" | "inconnu";

export type LoiApplication = {
  jorftext: string;
  numero: string | null;
  titre: string;
  dateLoi: string;
  urlLegifrance: string;
  statut: StatutLoi;
  nature: { ratificationAccord: boolean; habilitation: boolean; ratificationOrdonnances: boolean };
  dateLimite: string;
  delaiEcoule: boolean;
  dossiers: { assemblee: string | null; senat: string | null };
  gouvernement: string | null;
  mesuresAttendues: number;
  mesuresAppliquees: number;
  mesuresEnAttente: number;
  enAttenteHorsDelai: number;
  sixMois: StatsApplication["sixMois"] | null;
  delaiMedianJours: number | null;
};

/** Le bloc `application` du détail d'un dossier */
export type ApplicationDuDossier = LoiApplication & {
  dateCalcul: string;
  source: SourceApplication;
};

export type MesureApplication = {
  ordre: number;
  articles: string | null;
  baseLegale: string | null;
  objet: string | null;
  observation: string | null;
  etat: string;
  statut: StatutMesure;
  datePrevue: string | null;
  datePrevueSource: string | null;
  delaiJours: number | null;
  dateParution: string | null;
  texte: {
    cid: string;
    titre: string | null;
    nature: string | null;
    numero: string | null;
    date: string | null;
    url: string;
  } | null;
};

export type MesuresDuDossier = {
  loi: LoiApplication;
  mesures: MesureApplication[];
  dateCalcul: string;
  source: SourceApplication;
};

export type GouvernementRepere = {
  uid: string;
  slug: string;
  nom: string;
  dateDebut: string;
  dateFin: string | null;
  enCours: boolean;
};

export type ApplicationDuGouvernement = {
  data: { gouvernement: GouvernementRepere; application: StatsApplication; lois: LoiApplication[] };
  dateCalcul: string;
  source: SourceApplication;
};

export type ApplicationDuMembre = {
  data: {
    chefDeFile: StatsApplication | null;
    cosignataire: StatsApplication | null;
    lois: Array<LoiApplication & { role: RoleLoi }>;
  };
  dateCalcul: string;
  source: SourceApplication;
};
