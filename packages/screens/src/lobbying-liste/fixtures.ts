import type {
  ActiviteListee,
  ActiviteLobbying,
  LobbyingSecteur,
  LobbyingStats,
  LobbyisteDetail,
  LobbyisteListItem,
  LobbyistesPage,
  PageMeta,
} from "@clair/data";

/**
 * Données FICTIVES pour les tests et les stories : organisations et activités inventées,
 * jamais présentées comme réelles.
 */
export const lobbyisteExemple: LobbyisteListItem = {
  id: "00000000-0000-4000-8000-000000000001",
  siren: "000000001",
  nom: "FEDERATION D'EXEMPLE DES JARDINS PARTAGES",
  nomUsage: "Jardins d'exemple",
  sigle: "FEJP",
  type: "association",
  categorieLibelle: "Association fictive",
  secteur: "Environnement, Agriculture",
  ville: "EXEMPLE-SUR-MER",
  siteWeb: "https://exemple.invalid",
  budgetLibelle: ">= 50 000 euros et < 75 000 euros",
  exerciceDebut: "2025-01-01T00:00:00.000Z",
  exerciceFin: "2025-12-31T00:00:00.000Z",
  effectifDeclare: 3,
  defautDeclaration: false,
  actionsCount: 12,
  secteursList: [
    { slug: "environnement", label: "Environnement" },
    { slug: "agriculture", label: "Agriculture" },
  ],
};

export const lobbyisteExemple2: LobbyisteListItem = {
  id: "00000000-0000-4000-8000-000000000002",
  siren: null,
  nom: "Cabinet Conseil Exemple",
  nomUsage: null,
  sigle: null,
  type: "cabinet",
  categorieLibelle: null,
  secteur: null,
  ville: null,
  siteWeb: null,
  budgetLibelle: null,
  exerciceDebut: null,
  exerciceFin: null,
  effectifDeclare: null,
  defautDeclaration: true,
  actionsCount: 0,
  secteursList: [],
};

/** Une page de résultats, quelle que soit la liste. */
export const pageDe = <T>(
  items: T[],
  { page = 1, totalPages = 1 }: { page?: number; totalPages?: number } = {},
): PageMeta<T> => ({
  data: items,
  meta: { total: items.length * totalPages, page, limit: 20, totalPages },
});

export const pageLobbyistes = (
  items: LobbyisteListItem[],
  options?: { page?: number; totalPages?: number },
): LobbyistesPage => pageDe(items, options);

export const secteursExemple: { data: LobbyingSecteur[] } = {
  data: [
    { slug: "environnement", name: "Environnement", lobbyistesCount: 4, actionsCount: 9 },
    { slug: "agriculture", name: "Agriculture", lobbyistesCount: 2, actionsCount: 3 },
    { slug: "secteur-vide", name: "Secteur vide", lobbyistesCount: 0, actionsCount: 0 },
  ],
};

export const statsExemple: { data: LobbyingStats } = {
  data: { totalLobbyistes: 2, totalActions: 12, totalSecteurs: 2 },
};

export const activiteExemple: ActiviteLobbying = {
  id: "activite-exemple-1",
  objet: "Présenter nos propositions sur les jardins partagés",
  observation: "Observation fictive,\nsur deux lignes.",
  datePublication: "2026-03-28T00:00:00.000Z",
  exerciceDebut: "2025-01-01T00:00:00.000Z",
  exerciceFin: "2025-12-31T00:00:00.000Z",
  domaines: ["Environnement", "Agriculture", "Urbanisme"],
  cibles: [
    { type: "parlementaire", responsable: "Député, sénateur (exemple)", organisme: null },
    ...["A", "B", "C", "D", "E", "F", "G", "H"].map((lettre) => ({
      type: "ministre",
      responsable: "Membre du Gouvernement",
      organisme: `Ministère d'exemple ${lettre}`,
    })),
  ],
  ciblePrecision: "Précision fictive sur les responsables",
  decisions: ["Lois, y compris constitutionnelles", "Actes réglementaires"],
  actionsMenees: ["Organiser des discussions informelles", "Autres : à préciser"],
  actionPrecision: "Visite de jardin fictive",
  enPropre: true,
  tiers: ["Client Exemple A", "Client Exemple B"],
  tiersCount: 5,
};

export const activiteExemple2: ActiviteLobbying = {
  id: "activite-exemple-2",
  objet: "Échanger sur un projet de décret d'exemple",
  observation: null,
  datePublication: "2026-03-01T00:00:00.000Z",
  exerciceDebut: "2025-04-01T00:00:00.000Z",
  exerciceFin: "2026-03-31T00:00:00.000Z",
  domaines: ["Agriculture"],
  cibles: [{ type: "administration", responsable: "Directeur d'exemple", organisme: null }],
  ciblePrecision: null,
  decisions: [],
  actionsMenees: [],
  actionPrecision: null,
  enPropre: true,
  tiers: [],
  tiersCount: 0,
};

const auteurDe = (o: LobbyisteListItem): ActiviteListee["lobbyiste"] => ({
  id: o.id,
  nom: o.nom,
  type: o.type,
  categorieLibelle: o.categorieLibelle,
  secteur: o.secteur,
  siteWeb: o.siteWeb,
});

export const activitesListees: ActiviteListee[] = [
  { ...activiteExemple, lobbyiste: auteurDe(lobbyisteExemple) },
  { ...activiteExemple2, lobbyiste: auteurDe(lobbyisteExemple2) },
];

export const lobbyisteDetailExemple: LobbyisteDetail = {
  ...lobbyisteExemple,
  identifiantNational: "H000000001",
  adresse: "1 rue de l'Exemple, 99000 EXEMPLE-SUR-MER",
  dateCessation: null,
  motifCessation: null,
  sortiDuRegistreLe: null,
  exercices: [
    {
      id: 2,
      debut: "2025-01-01T00:00:00.000Z",
      fin: "2025-12-31T00:00:00.000Z",
      montantLibelle: ">= 50 000 euros et < 75 000 euros",
      effectif: 3,
      sansActivite: false,
      defautDeclaration: false,
      activitesCount: 8,
    },
    {
      id: 1,
      debut: "2024-04-01T00:00:00.000Z",
      fin: "2024-12-31T00:00:00.000Z",
      montantLibelle: null,
      effectif: null,
      sansActivite: false,
      defautDeclaration: true,
      activitesCount: 0,
    },
  ],
  clientsCount: 0,
  mandatsCount: 0,
  activitesRetireesCount: 0,
  amendementsCitantsCount: 0,
  concordancesCount: 0,
};
