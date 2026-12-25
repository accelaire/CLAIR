import type {
  SearchAllResponse,
  SearchCategorie,
  SearchCounts,
  SearchGouvernement,
  SearchPageResponse,
  SearchPersonne,
  SearchPetition,
  SearchResult,
  SearchRole,
} from "@clair/data";

/**
 * Résultats FICTIFS pour les tests et les stories : noms et intitulés inventés, présentés comme
 * exemples.
 */

export const deputeExemple: SearchPersonne = {
  _type: "personne",
  cle: "parl-exemple-1",
  prenom: "Camille",
  nom: "Exemple",
  sexe: "F",
  photoUrl: null,
  enFonction: true,
  parlementaire: {
    slug: "camille-exemple",
    chambre: "assemblee",
    actif: true,
    groupe: { nom: "EX", couleur: "#336699" },
    circonscription: { nom: "1re circonscription", departement: "Exempleland" },
    dernierMandat: null,
  },
  gouvernement: null,
  roles: ["deputes"],
};

export const ancienneDeputee: SearchPersonne = {
  ...deputeExemple,
  cle: "parl-exemple-2",
  prenom: "Dominique",
  enFonction: false,
  parlementaire: {
    slug: "dominique-exemple",
    chambre: "assemblee",
    actif: false,
    groupe: null,
    circonscription: null,
    dernierMandat: {
      chambre: "assemblee",
      legislature: 16,
      mandature: null,
      dateFin: "2024-06-09T00:00:00.000Z",
    },
  },
};

/** Membre du Gouvernement sans fiche de parlementaire. */
export const ministreExemple: SearchPersonne = {
  _type: "personne",
  cle: "gouv-exemple-1",
  prenom: "Andrea",
  nom: "Exemple",
  sexe: null,
  photoUrl: null,
  enFonction: true,
  parlementaire: null,
  gouvernement: {
    membreSlug: "andrea-exemple",
    civilite: null,
    dernierPoste: {
      qualite: "Ministre",
      intitule: "Ministère des jardins partagés",
      intituleCourt: "Jardins partagés",
      dateDebut: "2025-10-12",
      dateFin: null,
      gouvernement: { slug: "exemple-ii", nom: "Exemple II" },
    },
  },
  roles: ["gouvernement"],
};

export const gouvernementExemple: SearchGouvernement = {
  _type: "gouvernement",
  slug: "exemple-ii",
  nom: "Exemple II",
  dateDebut: "2025-10-12",
  dateFin: null,
  enCours: true,
  premierMinistre: { prenom: "Sacha", nom: "Exemple", parlementaire: null },
};

export const scrutinExemple: SearchResult = {
  _type: "scrutin",
  id: "scrutin-exemple-1",
  numero: 42,
  chambre: "senat",
  session: "2025",
  date: "2026-02-10T00:00:00.000Z",
  titre: "Exemple : l'ensemble du projet de loi sur les jardins partagés",
  sort: "adopte",
  typeVote: "ordinaire",
  importance: 3,
  nombrePour: 200,
  nombreContre: 100,
};

export const commissionDissoute: SearchResult = {
  _type: "commission",
  id: "commission-exemple-1",
  slug: "commission-exemple",
  nom: "Commission d'enquête exemple",
  nomCourt: null,
  chambre: "assemblee",
  type: "enquete",
  actif: false,
};

export const petitionTrouvee: SearchPetition = {
  _type: "petition",
  id: "petition-exemple-1",
  chambre: "assemblee",
  numero: 9001,
  titre: "Exemple : des bancs dans tous les jardins publics",
  signatures: 12_345,
  collecte: "ouverte",
  etape: "examen",
  etapeDate: "2025-11-05T00:00:00.000Z",
};

const vides = (): Record<SearchCategorie, SearchResult[]> => ({
  personnes: [],
  gouvernements: [],
  groupes: [],
  commissions: [],
  scrutins: [],
  sujets: [],
  lobbyistes: [],
  dossiers: [],
  petitions: [],
});

export const countsDe = (partiel: Partial<Record<SearchCategorie, number>>): SearchCounts => {
  const counts = {
    personnes: 0,
    gouvernements: 0,
    groupes: 0,
    commissions: 0,
    scrutins: 0,
    sujets: 0,
    lobbyistes: 0,
    dossiers: 0,
    petitions: 0,
    ...partiel,
  };
  return { ...counts, total: Object.values(counts).reduce((somme, n) => somme + n, 0) };
};

export const apercuExemple = (q = "exemple"): SearchAllResponse => ({
  sections: { ...vides(), personnes: [deputeExemple], scrutins: [scrutinExemple] },
  meta: {
    query: q,
    counts: countsDe({ personnes: 12, scrutins: 1 }),
  },
});

/** Aperçu où une pétition répond aussi. */
export const apercuPetitions = (q = "exemple"): SearchAllResponse => {
  const apercu = apercuExemple(q);
  return {
    sections: { ...apercu.sections, petitions: [petitionTrouvee] },
    meta: { query: q, counts: countsDe({ personnes: 12, scrutins: 1, petitions: 1 }) },
  };
};

export const apercuVide = (q = "zzz"): SearchAllResponse => ({
  sections: vides(),
  meta: { query: q, counts: countsDe({}) },
});

type OptionsPage = {
  page?: number;
  total?: number;
  hasNext?: boolean;
  role?: SearchRole | null;
};

export const pagePersonnes = (
  data: SearchResult[],
  { page = 1, total = data.length, hasNext = false, role = null }: OptionsPage = {},
): SearchPageResponse => ({
  data,
  meta: {
    query: "exemple",
    counts: countsDe({ personnes: total }),
    type: "personnes",
    role,
    page,
    limit: 30,
    total,
    totalPages: Math.ceil(total / 30),
    hasNext,
  },
});
