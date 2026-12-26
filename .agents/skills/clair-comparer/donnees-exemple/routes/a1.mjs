// Données FICTIVES : classements, agenda, accueil, recherche.
const { petitionExemple } = await import("../../../../../packages/screens/src/shared/petitions/fixtures.ts");
const LF = await import("../../../../../packages/screens/src/lobbyiste-fiche/fixtures.ts");
const LL = await import("../../../../../packages/screens/src/lobbying-liste/fixtures.ts");
const PT = [
  petitionExemple(),
  petitionExemple({
    chambre: "senat",
    numero: 902,
    titre:
      "Des jardins ouverts le soir, avec un titre d'exemple plus long pour tenir sur deux lignes",
    etape: "rapport",
    etapeDate: "2026-10-02T00:00:00.000Z",
    collecte: "close",
    typeSource: "Exemple",
  }),
  petitionExemple({
    numero: 9003,
    titre: "Pétition d'exemple sans étape",
    etape: null,
    etapeDate: null,
    signatures: null,
    commission: null,
  }),
];
const fiche = (l) =>
  Object.fromEntries(
    Object.entries(LF.routesFiche(l)).map(([k, v]) => [
      "/api/v1" + k,
      typeof v === "function"
        ? (sp) => v({ retirees: sp?.get ? sp.get("retirees") : sp?.retirees })
        : v,
    ]),
  );
const G = [
  ["EXA", "Groupe Exemple", "#7E57C2"],
  ["TST", "Groupe Test", "#26A69A"],
  ["FIC", "Groupe Fictif", "#EF6C00"],
  ["MOD", "Groupe Modèle", "#1565C0"],
  ["DEM", "Groupe Démo", "#C62828"],
  ["ESS", "Groupe Essai", "#558B2F"],
].map(([nom, nomComplet, couleur], i) => ({
  id: "g" + i,
  slug: nom.toLowerCase(),
  chambre: i % 2 ? "senat" : "assemblee",
  legislature: 17,
  nom,
  nomComplet,
  couleur,
  logoUrl: null,
  position: null,
  ordre: i,
  actif: true,
  membresCount: 12 + i * 9,
  membresActifsCount: 12 + i * 9,
  statsPresenceMoyenne: 88 - i * 7,
  statsPresenceSolennelMoyenne: i % 2 ? 91 - i * 3 : null,
  statsLoyauteMoyenne: 96 - i * 2,
  statsCohesion: 90 - i * 4,
}));
const P = [
    "Camille",
    "Dominique",
    "Alex",
    "Sacha",
    "Claude",
    "Andrea",
    "Morgan",
    "Charlie",
    "Lou",
    "Eden",
  ],
  N = [
    "Exemple",
    "Test",
    "Fictif",
    "Modele",
    "Essai",
    "Specimen",
    "Maquette",
    "Gabarit",
    "Prototype",
    "Factice",
    "Temoin",
    "Echantillon",
  ];
const elus = Array.from({ length: 120 }, (_, i) => ({
  id: "p" + i,
  slug: `personne-exemple-${i}`,
  chambre: i % 7 === 3 ? "senat" : "assemblee",
  nom: N[i % 12] + (i > 11 ? " " + i : ""),
  prenom: P[i % 10],
  sexe: null,
  photoUrl: null,
  actif: true,
  profession: null,
  groupe: i === 9 ? null : G[i % 6],
  circonscription: null,
  serie: null,
  votesCount: 10,
  interventionsCount: 3,
  amendementsCount: 4,
  stats:
    i === 11
      ? null
      : {
          presence: Math.max(3, 99 - i),
          presenceSolennel: i % 7 === 3 ? Math.max(2, 97 - i) : null,
          loyaute: Math.max(5, 98 - ((i * 7) % 60)),
          participation: 40,
          amendements: 1500 - i * 12,
          interventions: 900 - i * 7,
          scrutins: i === 8 ? 20 : 400,
          classable: i !== 8,
        },
}));
const classement = (sp) => {
  const l = Number(sp.get("limit") || 24),
    p = Number(sp.get("page") || 1);
  let a = elus.filter(
    (e) =>
      (!sp.get("chambre") || e.chambre === sp.get("chambre")) &&
      (!sp.get("groupe") || e.groupe?.slug === sp.get("groupe")),
  );
  if (sp.get("order") === "asc") a = [...a].reverse();
  const meta = {
    total: a.length,
    page: p,
    limit: l,
    totalPages: Math.ceil(a.length / l),
    hasNext: p * l < a.length,
    hasPrev: p > 1,
  };
  return { data: a.slice((p - 1) * l, p * l), meta, pagination: meta };
};
const org = (i, nom, chambre, type) => ({
  id: "o" + i,
  slug: "organe-exemple-" + i,
  nom,
  nomCourt: null,
  chambre,
  type,
  organeRef: null,
});
const O = [
  org(0, "Commission exemple des jardins", "assemblee", "permanente"),
  org(1, "Commission exemple des finances fictives", "senat", "permanente"),
  org(2, "Commission d'enquête exemple sur les gabarits", "senat", "enquete"),
  org(3, "Groupe d'amitié exemple", "assemblee", "groupe_amitie"),
  org(4, "Mission d'information exemple sur les prototypes", "assemblee", "mission_info"),
];
let ri = 0;
const reu = (debut, o, x = {}) => ({
  id: "r" + ++ri,
  uid: "REUEXEMPLE" + ri,
  type:
    o === null ? "seance" : o.type === "groupe_amitie" ? "initiative_parlementaire" : "commission",
  dateDebut: debut,
  dateFin: null,
  lieu: "Salle d'exemple " + ri,
  etat: "confirme",
  odjResume: "Examen du rapport d'exemple sur un sujet fictif",
  captationVideo: false,
  compteRenduRef: null,
  urlVideo: null,
  commission: o,
  nbParticipants: 0,
  nbScrutins: 0,
  membresGouvernement: [],
  ...x,
});
const AN = org(9, "Assemblée nationale", "assemblee", "hemicycle"),
  SE = org(8, "Sénat", "senat", "hemicycle");
const J = (d, h) => `2026-12-${d}T${h}:00.000Z`;
const jourAg = (d) => [
  reu(J(d, "08:30"), O[0], {
    urlVideo: "https://videos.assemblee-nationale.fr/video.1_ab.exemple",
    odjResume: "Audition d'une personne fictive\nExamen d'un texte d'exemple\nQuestions diverses",
    nbParticipants: 32,
    compteRenduRef: "CRCANREXEMPLE",
    dateFin: J(d, "10:00"),
    membresGouvernement: [
      {
        acteurUid: "PAEXEMPLE1",
        civilite: "Mme",
        prenom: "Camille",
        nom: "Exemple",
        parlementaire: null,
        photo: null,
        poste: {
          qualite: "Ministre d'exemple",
          intitule: "Exemples",
          intituleCourt: "Exemples et gabarits",
        },
      },
    ],
  }),
  reu(J(d, "09:00"), O[1], {
    odjResume:
      "Examen en deuxième lecture du projet de loi d'exemple relatif aux gabarits, aux maquettes et aux prototypes, avec un intitulé volontairement long pour occuper plus de deux lignes dans la carte de la réunion et vérifier la coupe",
  }),
  reu(J(d, "10:00"), O[3]),
  reu(J(d, "14:00"), AN, {
    type: "seance",
    odjResume: "Questions au Gouvernement\nSuite de la discussion d'un texte d'exemple",
    nbScrutins: 4,
    nbParticipants: 0,
    compteRenduRef: "CRSANR5L17EXEMPLE",
  }),
  reu(J(d, "14:30"), SE, { type: "seance", odjResume: "Débat d'exemple" }),
  reu(J(d, "15:00"), O[2]),
  reu(J(d, "16:00"), O[4], { etat: "annule" }),
  reu(J(d, "20:30"), AN, { type: "seance", odjResume: null }),
];
const ag = {};
for (const d of ["01", "02", "03", "08", "09", "10", "15", "16", "17", "22"])
  ag["2026-12-" + d] = jourAg(d);
ag["2026-12-04"] = [reu(J("04", "09:00"), O[1])];
ag["2026-12-24"] = [reu(J("24", "08:30"), O[0]), reu(J("24", "22:30"), O[1])];
const evt = (id, type, titre, d, f, x = {}) => ({
  id,
  slug: id,
  type,
  titre,
  description: "Repère fictif qui sert à comparer l'aspect des cartes.",
  dateDebut: `2026-12-${d}T00:00:00.000Z`,
  dateFin: f ? `2026-12-${f}T00:00:00.000Z` : null,
  datePrecise: true,
  chambre: null,
  sources: [{ label: "Source d'exemple", url: "https://exemple.test" }],
  important: true,
  ...x,
});
const agenda = {
  dateFrom: "2026-11-24T00:00:00.000Z",
  dateTo: "2027-01-01T00:00:00.000Z",
  total: 90,
  pagination: { page: 1, limit: 1000, total: 90, totalPages: 1 },
  byDay: ag,
  evenements: [
    evt("e1", "budget", "Vote d'un budget d'exemple", "15", null, { chambre: "assemblee" }),
    evt("e2", "suspension", "Suspension d'exemple des travaux", "21", "31"),
  ],
  gouvernement: [
    {
      id: "a1",
      date: "2026-12-15",
      chambre: "assemblee",
      gouvernement: { slug: "exemple", nom: "Exemple" },
      type: "projet",
      nature: "ordinaire",
      dossier: {
        uid: "DLREXEMPLE",
        titre: "Projet de loi d'exemple relatif aux gabarits",
        titreCourt: null,
      },
    },
  ],
};
const D = ["en_cours", "adopte", "rejete", "promulgue", "caduc", "en_cours"];
const doss = D.map((etat, i) => ({
  id: "d" + i,
  uid: "DLREXEMPLE" + i,
  titre:
    i % 2
      ? "relatif aux gabarits d'exemple et à la mesure des maquettes fictives dans les collectivités numéro " +
        i
      : "Exemple court numéro " + i,
  titreCourt: null,
  chambre: i % 2 ? "senat" : "assemblee",
  etat,
  procedureLibelle: i === 4 ? null : i % 2 ? "Projet de loi" : "Proposition de loi",
  scrutinsCount: i + 1,
  amendementsCount: 10,
  lastScrutinDate: i === 2 ? null : "2026-12-1" + i + "T00:00:00.000Z",
  voteStats: { adopte: 1, rejete: 0 },
}));
const evs = [
  ["24", "08:30", 0],
  ["24", "22:30", 1],
  ["28", "08:30", 0],
  ["28", "09:00", 1],
  ["28", "10:00", 3],
  ["28", "14:00", 2],
  ["29", "09:00", 2],
  ["30", "09:00", 4],
  ["31", "09:00", 0],
].map(([d, h, o]) => reu(J(d, h), O[o]));
evs.splice(3, 0, reu(J("28", "08:45"), AN, { type: "seance", compteRenduRef: "CRSANR5EX" }));
const home = {
  stats: {
    petitions: 5012,
    deputes: 577,
    senateurs: 348,
    deputesTotal: 1234,
    senateursTotal: 987,
    gouvernements: 12,
    petitions: 5012,
    scrutins: 12345,
    dossiers: 2345,
    lobbyistes: 3456,
    actionsLobby: 45678,
    interventions: 1234567,
    amendements: 234567,
  },
  trendingDossiers: doss,
  petitionsAuParlement: PT,
  lastUpdate: "2026-12-24T05:12:00.000Z",
  upcoming: {
    events: evs,
    evenements: [evt("e2", "suspension", "Suspension d'exemple des travaux", "28", "31")],
    echeances: [
      evt("e3", "election", "Élection d'exemple", "30"),
      evt("e4", "budget", "Échéance budgétaire d'exemple", "31", null, { datePrecise: false }),
      evt("e5", "session", "Session d'exemple", "31"),
    ],
  },
};
const pers = (i, o = {}) => ({
  _type: "personne",
  cle: "p" + i,
  prenom: "Personne",
  nom: "Exemple " + i,
  sexe: i % 2 ? "F" : "M",
  photoUrl: null,
  enFonction: true,
  parlementaire: {
    slug: "personne-exemple-" + i,
    chambre: i % 2 ? "senat" : "assemblee",
    actif: i < 3,
    groupe: { nom: "GEX", couleur: "#336699" },
    circonscription: { nom: "1re circonscription d'exemple", departement: "01" },
    dernierMandat: {
      chambre: "assemblee",
      legislature: 16,
      mandature: null,
      dateFin: "2024-06-09",
    },
  },
  gouvernement: null,
  roles: ["deputes"],
  ...o,
});
const minis = pers(9, {
  parlementaire: null,
  gouvernement: {
    membreSlug: "x",
    civilite: null,
    dernierPoste: {
      qualite: "Ministre",
      intitule: "Exemples",
      intituleCourt: "Exemples",
      dateDebut: "2025-10-12",
      dateFin: null,
      gouvernement: { slug: "exemple-ii", nom: "Exemple II" },
    },
  },
});
const S0 = 0;
const S = {
  personnes: [pers(1), pers(2), pers(3), pers(4), minis],
  gouvernements: [
    {
      _type: "gouvernement",
      slug: "exemple-ii",
      nom: "Exemple II",
      dateDebut: "2025-10-12",
      dateFin: null,
      enCours: true,
      premierMinistre: { prenom: "Sacha", nom: "Exemple", parlementaire: null },
    },
  ],
  groupes: [
    {
      _type: "groupe",
      id: "g1",
      slug: "gex",
      nom: "GEX",
      nomComplet: "Groupe d'exemple",
      couleur: "#336699",
      chambre: "senat",
      actif: true,
      statsMembresActifs: 12,
    },
  ],
  commissions: [
    {
      _type: "commission",
      id: "c1",
      slug: "cex",
      nom: "Commission d'enquête exemple",
      nomCourt: null,
      chambre: "assemblee",
      type: "enquete",
      actif: false,
    },
  ],
  scrutins: [0, 1].map((i) => ({
    _type: "scrutin",
    id: "s" + i,
    numero: 42 + i,
    chambre: i ? "senat" : "assemblee",
    session: "17",
    date: "2026-02-10T00:00:00.000Z",
    titre:
      "l'ensemble du projet de loi d'exemple sur les gabarits fictifs et la mesure des maquettes, dans une rédaction assez longue pour occuper deux lignes de la carte de résultat, et même un peu plus que cela",
    sort: i ? "rejete" : "adopte",
  })),
  sujets: [
    {
      _type: "sujet",
      id: "j1",
      slug: "ex",
      label: "Sujet d'exemple",
      category: "environnement",
      dossierCount: 1,
      scrutinCount: 3,
    },
  ],
  lobbyistes: [
    {
      _type: "lobbyiste",
      id: "l1",
      nom: "Association d'exemple",
      type: "association",
      categorieLibelle: "Association",
      secteur: "Jardinage",
    },
  ],
  dossiers: ["en_cours", "adopte"].map((etat, i) => ({
    _type: "dossier",
    id: "d" + i,
    uid: "DLX" + i,
    titre: "Dossier d'exemple numéro " + i,
    etat,
    procedureLibelle: "Projet de loi",
    loiNumero: i ? "2026-1" : null,
  })),
  petitions: PT.map((p, i) => ({ _type: "petition", id: "pt" + i, ...p })),
};
const cnt = {
  personnes: 12,
  personnesParRole: { deputes: 8, senateurs: 5, gouvernement: 1 },
  gouvernements: 1,
  groupes: 1,
  commissions: 1,
  scrutins: 1234,
  sujets: 1,
  lobbyistes: 1,
  dossiers: 2,
  petitions: 3,
  deputes: 0,
  senateurs: 0,
  total: 1253,
};
const metaS = (q) => ({
  query: q,
  counts: cnt,
  approximatif: false,
  meilleurResultat: { categorie: "personnes", cle: "p2" },
  inclureAnciens: false,
  anciensDisponibles: 0,
});
const recherche = (q) => {
  const g = (k) => (q?.get ? q.get(k) : q?.[k]);
  const t = g("type") || "all";
  const m = metaS(g("q"));
  return t === "all"
    ? { sections: S, meta: m }
    : {
        data: S[t] ?? [],
        meta: {
          ...m,
          type: t,
          role: g("role") || null,
          page: 1,
          limit: 30,
          total: (S[t] ?? []).length,
          totalPages: 1,
          hasNext: false,
        },
      };
};
export default {
  "/api/v1/search": recherche,
  "/api/v1/homepage": home,
  "/api/v1/agenda": agenda,
  "/api/v1/parlementaires": classement,
  "/api/v1/parlementaires/groupes": { data: G },
  "/api/v1/parlementaires/historique-carriere": { data: { present: true } },
  "/api/v1/groupes": (sp) => ({
    data: G.filter((g) => !sp.get("chambre") || g.chambre === sp.get("chambre")),
  }),
  "/api/v1/lobbying": LL.pageLobbyistes([LL.lobbyisteExemple, LL.lobbyisteExemple2]),
  "/api/v1/lobbying/stats": LL.statsExemple,
  "/api/v1/lobbying/secteurs": LL.secteursExemple,
  "/api/v1/lobbying/activites/recentes": { data: LL.activitesListees },
  "/api/v1/lobbying/activites": LL.pageDe(LL.activitesListees),
  ...fiche(LF.lobbyisteComplet),
  ...fiche({ ...LF.lobbyisteSorti, id: "00000000-0000-4000-8000-000000000002" }),
};
