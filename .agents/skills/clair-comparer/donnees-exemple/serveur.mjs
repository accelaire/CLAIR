// API de données FICTIVES pour les captures : jamais l'API de production, aucun élu ni texte réel.
//
//   node .agents/skills/clair-comparer/donnees-exemple/serveur.mjs 4399
//
// Les réponses sont dans `routes/` (chaque fichier exporte { chemin: réponse }, le dernier par ordre
// alphabétique l'emporte) ; une liste absente répond une page vide, une fiche absente un 404.
// `--beta1` : mêmes données, à la forme qu'attend la première bêta (voir `formeBeta1`).
// `exemples.json` donne à `capture.mjs` (variable EXEMPLES) les pages qui existent dans ces données.
import { createServer } from "node:http";

const port = Number(process.argv[2] ?? process.env.PORT ?? 4312);

const meta = { total: 0, page: 1, limit: 20, totalPages: 0, hasNext: false, hasPrev: false };
const pageVide = { data: [], meta, pagination: meta };

/** Réponses des routes dont la forme n'est pas une liste paginée. */
const groupes = [
  ["EXE", "Groupe Exemple", "#7E57C2"],
  ["TST", "Groupe Test", "#26A69A"],
].map(([nom, nomComplet, couleur], i) => ({
  id: "g" + i,
  slug: nom.toLowerCase(),
  chambre: "assemblee",
  nom,
  nomComplet,
  couleur,
  position: null,
  membresCount: 6,
}));
const elus = [
  "Camille Exemple",
  "Dominique Test",
  "Alex Fictif",
  "Sacha Modele",
  "Claude Essai",
  "Andrea Specimen",
  "Morgan Maquette",
  "Charlie Gabarit",
  "Lou Prototype",
  "Eden Factice",
  "Noa Temoin",
  "Sam Echantillon",
].map((n, i) => ({
  id: "e" + i,
  slug: n.toLowerCase().replace(" ", "-"),
  chambre: "assemblee",
  prenom: n.split(" ")[0],
  nom: n.split(" ")[1],
  sexe: "F",
  photoUrl: null,
  actif: true,
  profession: null,
  groupe: groupes[i % 2],
  circonscription: {
    id: "c" + i,
    departement: "99",
    numero: 1,
    nom: "Exemple-sur-Mer",
    type: "legislative",
  },
  serie: null,
  votesCount: 10,
  interventionsCount: 0,
  amendementsCount: 0,
  stats: null,
}));
const m12 = { total: 12, page: 1, limit: 24, totalPages: 1, hasNext: false, hasPrev: false };
const liste = { data: elus, meta: m12, pagination: m12 };
const ROUTES = {
  "/api/v1/deputes": liste,
  "/api/v1/senateurs": liste,
  "/api/v1/deputes/groupes": { data: groupes },
  "/api/v1/senateurs/groupes": { data: groupes },
  "/api/v1/deputes/legislatures": {
    data: [
      { legislature: 17, count: 12 },
      { legislature: 16, count: 12 },
    ],
  },
  "/api/v1/sitemap": {
    deputes: [],
    senateurs: [],
    scrutins: [],
    dossiers: [],
    sujets: [],
    groupes: [],
    commissions: [],
    lobbyistes: [],
    reunions: [],
    gouvernements: [],
    membres: [],
    ministres: [],
    petitions: [],
    anciens: [],
    data: {},
  },
  "/health": { status: "ok" },
  "/api/v1/agenda": {
    ...pageVide,
    dateFrom: "2026-01-05",
    dateTo: "2026-01-11",
    total: 0,
    byDay: {},
    evenements: [],
  },
  "/api/v1/lobbying/stats": {
    data: { totalLobbyistes: 0, totalActions: 0, budgetTotal: 0, totalSecteurs: 0 },
  },
  "/api/v1/parlementaires/historique-carriere": { data: { present: false } },
  "/api/v1/dossiers/filters": { procedures: [] },
  // Sénatoriales 2026 (packages/data/src/senatoriales.ts) : base vide, aucun sortant ni candidat.
  // Les dates du scrutin et le nombre de sièges sont ceux du décret de convocation.
  "/api/v1/senatoriales/2026": {
    scrutin: {
      date: "2026-09-27",
      priseDeFonction: "2026-10-01",
      serie: "2",
      mandatureSortante: 2020,
      mandatureEntrante: 2026,
      nbSieges: 178,
      nbCirconscriptions: 64,
      sources: [],
    },
    sortants: { total: 0, mandatComplet: 0, arriveesEnCours: 0, parGroupe: [] },
    circonscriptions: [],
    candidatures: {
      listes: 0,
      candidats: 0,
      circonscriptions: 0,
      sortantsCandidats: 0,
      sortantsNonCandidats: 0,
      anciensParlementaires: 0,
    },
  },
  "/api/v1/senatoriales/2026/sortants": { data: [], meta: { total: 0 } },
  "/api/v1/senatoriales/2026/candidats": { data: [], meta: { total: 0, candidats: 0 } },
  // Accueil (packages/data/src/homepage.ts) : base vide, aucun dossier ni réunion.
  "/api/v1/homepage": {
    stats: {
      deputes: 0,
      senateurs: 0,
      scrutins: 0,
      dossiers: 0,
      lobbyistes: 0,
      actionsLobby: 0,
      interventions: 0,
      amendements: 0,
    },
    trendingDossiers: [],
    lastUpdate: null,
    upcoming: null,
  },
};

/** Sous-routes qui sont des listes ; toute autre sous-route est une fiche, en 404. */
const LISTES =
  /\/(groupes|annees|periodes|secteurs|legislatures|sessions|actions|votes|compare|tags|trending|recent)$/;
const RACINES = new Set([
  "agenda",
  "classements",
  "commissions",
  "deputes",
  "dossiers",
  "groupes",
  "lobbying",
  "parlementaires",
  "scrutins",
  "senateurs",
  "sujets",
]);

const reponse = (chemin) => {
  if (chemin in ROUTES) return [200, ROUTES[chemin]];
  if (!chemin.startsWith("/api/v1/")) return [404, { error: "Not Found" }];
  const segments = chemin.slice("/api/v1/".length).split("/").filter(Boolean);
  if (segments.length === 1 && RACINES.has(segments[0])) return [200, pageVide];
  if (segments.length > 1 && LISTES.test(chemin)) return [200, pageVide];
  if (segments[0] === "classements") return [200, pageVide];
  return [404, { error: "Not Found", code: "NOT_FOUND" }];
};

import { readdirSync, statSync } from "node:fs";
// routes/*.mjs : export default { "/api/v1/chemin": reponse | (searchParams, chemin) => reponse } ; relu à chaque changement.
const dossier = new URL("./routes/", import.meta.url);
const routesExternes = async () => {
  const tout = {};
  for (const f of readdirSync(dossier)
    .filter((f) => f.endsWith(".mjs"))
    .sort()) {
    const u = new URL(f, dossier);
    try {
      Object.assign(tout, (await import(`${u.href}?v=${statSync(u).mtimeMs}`)).default);
    } catch (e) {
      console.log("ROUTE KO", f, String(e));
    }
  }
  return tout;
};
/**
 * L'API a changé depuis la première bêta : elle ne connaît ni les scrutins du Congrès ni le
 * répertoire refondu du lobbying. Sans cette traduction, ses pages tomberaient en erreur à cause
 * des données d'exemple, pas de son code.
 */
const BETA1 = process.argv.includes("--beta1");
const formeBeta1 = (corps, chemin, ext) => {
  const traduit = JSON.parse(
    JSON.stringify(corps).replaceAll('"chambre":"congres"', '"chambre":"assemblee"'),
  );
  if (traduit?.data && /^\/api\/v1\/lobbying\/[0-9a-f-]{36}$/.test(chemin)) {
    const { data } = ext["/api/v1/lobbying/actions"](new URLSearchParams());
    Object.assign(traduit.data, {
      budgetAnnuel: 50000,
      nbLobbyistes: 3,
      codePostal: null,
      actions: data,
    });
  }
  return traduit;
};

const serveur = createServer(async (requete, res) => {
  const { pathname } = new URL(requete.url ?? "/", "http://localhost");
  const url = new URL(requete.url ?? "/", "http://localhost");
  const chemin = decodeURIComponent(pathname.replace(/\/+$/, "") || "/");
  const ext = await routesExternes();
  let [statut, corps] = reponse(chemin);
  if (chemin in ext) {
    statut = 200;
    corps = typeof ext[chemin] === "function" ? ext[chemin](url.searchParams, chemin) : ext[chemin];
  }
  if (BETA1) corps = formeBeta1(corps, chemin, ext);
  if (process.env.FAKE_API_LOG) console.log(`${requete.method} ${requete.url} → ${statut}`);
  res.writeHead(statut, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(corps));
});

serveur.listen(port, "127.0.0.1", () => {
  console.log(`Faux serveur d'API sur http://127.0.0.1:${port}`);
});
