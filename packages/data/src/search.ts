/**
 * Réponses de `/search` (recherche globale). Forme relevée sur
 * `apps/api/src/modules/search/search.controller.ts` le 2026-12-24.
 */

import type { Chambre } from "./common.ts";
import type { PersonneGouvernement } from "./gouvernements.ts";
import type { TypeEtapePetition } from "./petitions.ts";

/**
 * Catégories de la recherche, dans le vocabulaire du paramètre `type`. L'API garde aussi `deputes`
 * et `senateurs` pour ses anciens clients : une personne passée par plusieurs rôles n'y est qu'une
 * fois.
 */
export type SearchCategorie =
  | "personnes"
  | "gouvernements"
  | "groupes"
  | "commissions"
  | "scrutins"
  | "sujets"
  | "lobbyistes"
  | "dossiers"
  | "petitions";

/** Rôles d'une personne (`role`, avec `type=personnes`) ; une personne peut en avoir plusieurs. */
export type SearchRole = "deputes" | "senateurs" | "gouvernement";

export type SearchCounts = Record<SearchCategorie, number> & {
  total: number;
  /** Ces comptes se recoupent : ils ne s'additionnent pas. */
  personnesParRole?: Record<SearchRole, number>;
};

/**
 * Une personne : parlementaire et membre du Gouvernement ne font qu'un résultat, anciens compris
 * (classés après les personnes en fonction).
 */
export type SearchPersonne = {
  _type: "personne";
  cle: string;
  prenom: string;
  nom: string;
  sexe: string | null;
  photoUrl: string | null;
  /** Crédit d'une photo de Wikimedia Commons (membre du Gouvernement sans fiche). */
  photoCredit?: SearchPhotoCredit | null;
  enFonction: boolean;
  /** Pour un mandat clos, groupe et circonscription sont ceux du dernier mandat. */
  parlementaire: {
    slug: string;
    chambre: string;
    actif: boolean;
    groupe: { nom: string; couleur: string | null } | null;
    circonscription: { nom: string; departement: string } | null;
    dernierMandat: {
      chambre: string;
      legislature: number | null;
      mandature: number | null;
      dateFin: string | null;
    } | null;
  } | null;
  gouvernement: {
    membreSlug: string;
    civilite: string | null;
    dernierPoste: {
      qualite: string;
      intitule: string;
      intituleCourt: string | null;
      dateDebut: string;
      dateFin: string | null;
      gouvernement: { slug: string; nom: string } | null;
    } | null;
  } | null;
  roles: SearchRole[];
};

export type SearchPhotoCredit = { auteur: string | null; licence: string };

export type SearchGouvernement = {
  _type: "gouvernement";
  slug: string;
  /** « Valls II » : sans le mot « Gouvernement ». */
  nom: string;
  dateDebut: string;
  dateFin: string | null;
  enCours: boolean;
  premierMinistre:
    | (Pick<PersonneGouvernement, "prenom" | "nom" | "parlementaire"> & {
        /** Photo de Wikimedia Commons, à défaut de fiche. */
        photo?: (SearchPhotoCredit & { url: string }) | null;
      })
    | null;
};

export type SearchScrutin = {
  _type: "scrutin";
  id: string;
  numero: number;
  chambre: string;
  session: string | null;
  date: string;
  titre: string;
  sort: string;
  typeVote: string | null;
  importance: number | null;
  nombrePour: number;
  nombreContre: number;
};

export type SearchLobbyiste = {
  _type: "lobbyiste";
  id: string;
  nom: string;
  type: string | null;
  /** Intitulé de la HATVP (« Association ») ; `type` est le code de CLAIR. */
  categorieLibelle?: string | null;
  secteur: string | null;
  ville?: string | null;
};

export type SearchPetition = {
  _type: "petition";
  id: string;
  chambre: Chambre;
  numero: number;
  titre: string;
  /** `null` quand la source ne publie pas le compteur. */
  signatures: number | null;
  collecte: "ouverte" | "close";
  etape: TypeEtapePetition | null;
  etapeDate: string | null;
};

export type SearchDossier = {
  _type: "dossier";
  id: string;
  uid: string;
  titre: string;
  legislature: number;
  etat: string | null;
  procedureLibelle: string | null;
  loiNumero: string | null;
};

export type SearchGroupe = {
  _type: "groupe";
  id: string;
  slug: string;
  nom: string;
  nomComplet: string | null;
  couleur: string | null;
  chambre: string;
  actif: boolean;
  statsMembresActifs: number | null;
};

export type SearchCommission = {
  _type: "commission";
  id: string;
  slug: string;
  nom: string;
  nomCourt: string | null;
  chambre: string;
  type: string | null;
  actif: boolean;
};

export type SearchSujet = {
  _type: "sujet";
  id: string;
  slug: string;
  label: string;
  description: string | null;
  category: string | null;
  status: string | null;
  dossierCount: number;
  scrutinCount: number;
};

export type SearchResult =
  | SearchPersonne
  | SearchGouvernement
  | SearchScrutin
  | SearchLobbyiste
  | SearchDossier
  | SearchGroupe
  | SearchCommission
  | SearchSujet
  | SearchPetition;

type SearchMetaBase = {
  query: string;
  counts: SearchCounts;
  /** Aucune correspondance exacte : ce sont des noms approchants. */
  approximatif?: boolean;
  /** Résultat à mettre en tête : `cle` d'une personne, `slug` d'un gouvernement. */
  meilleurResultat?: { categorie: "personnes" | "gouvernements"; cle: string } | null;
};

/** `type=all` : cinq résultats au plus par catégorie, et le compte de chacune. */
export type SearchAllResponse = {
  sections: Record<SearchCategorie, SearchResult[]>;
  meta: SearchMetaBase;
};

/** Une seule catégorie, paginée. */
export type SearchPageResponse = {
  data: SearchResult[];
  meta: SearchMetaBase & {
    type: SearchCategorie;
    role?: SearchRole | null;
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
  };
};
