// Données FICTIVES : listes, comparateur, lobbying, archives.
const page = (tous) => (sp) => {
  const l = Number(sp.get("limit") || 20),
    p = Number(sp.get("page") || 1);
  const q = (sp.get("search") || "").toLowerCase();
  let a = tous;
  if (q) a = a.filter((x) => JSON.stringify(x).toLowerCase().includes(q));
  if (sp.get("chambre")) a = a.filter((x) => x.chambre === sp.get("chambre"));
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
const T = [
  "les jardins partagés",
  "l'éclairage public des communes rurales",
  "les bibliothèques de quartier et l'accès à la lecture dans les territoires éloignés des centres urbains",
  "la signalisation des pistes cyclables",
  "les horaires des piscines municipales",
];
const ch = ["assemblee", "assemblee", "senat", "assemblee", "congres"];
const scrutins = Array.from({ length: 63 }, (_, i) => {
  const c = ch[i % 5];
  return {
    id: "s" + i,
    numero: 900 - i,
    chambre: c,
    session: c === "senat" ? "2025" : "17",
    legislature: c === "senat" ? null : 17,
    date: `2026-0${9 - Math.floor(i / 10)}-${String(28 - (i % 10) * 2).padStart(2, "0")}T00:00:00.000Z`,
    titre:
      (i % 3
        ? "l'ensemble de la proposition de loi d'exemple sur "
        : "l'amendement d'exemple n° " +
          (i + 3) +
          " à l'article 2 du projet de loi d'exemple sur ") + T[i % 5],
    typeVote: i % 4 === 0 ? "solennel" : "ordinaire",
    natureVote: i % 3 ? "ensemble" : "amendement",
    sort: i % 3 === 1 ? "rejete" : "adopte",
    nombreVotants: 300 - i,
    nombrePour: 200 - i * 2,
    nombreContre: 80 + i,
    nombreAbstention: 20,
    tags: i % 2 ? ["environnement", "culture"] : [],
    importance: i % 7 === 0 ? 5 : 2,
    objetLibelle: null,
    demandeurTexte: null,
    dossierId: null,
    resumeIA: null,
    sourceUrl: null,
    votesCount: 300 - i,
    _count: { votes: 300 - i },
  };
});
const etats = ["en_cours", "promulgue", "rejete", "adopte", "fusionne", null];
const dossiers = Array.from({ length: 45 }, (_, i) => ({
  id: "d" + i,
  uid: "DLEXEMPLE" + i,
  titre:
    (i % 2 ? "Projet de loi d'exemple sur " : "Proposition de loi d'exemple relative à ") +
    T[i % 5],
  titreCourt: null,
  legislature: 17,
  chambre: i % 3 === 2 ? "senat" : "assemblee",
  procedureCode: "2",
  procedureLibelle: i % 2 ? "Projet de loi ordinaire" : "Proposition de loi ordinaire",
  etat: etats[i % 6],
  dateDepot: `2026-01-${String(28 - (i % 27)).padStart(2, "0")}T00:00:00.000Z`,
  loiNumero: etats[i % 6] === "promulgue" ? "2026-" + i : null,
  lastScrutinDate: i % 5 === 4 ? null : "2026-03-10T00:00:00.000Z",
  sourceUrl: null,
  _count: { scrutins: i % 4, amendements: i * 3 },
}));
const G = [
  ["EXE", "Groupe Exemple", "#7E57C2"],
  ["TST", "Groupe Test", "#26A69A"],
  ["FIC", "Groupe Fictif", "#EF6C00"],
].map(([nom, nomComplet, couleur], i) => ({
  id: "lg" + i,
  slug: nom.toLowerCase(),
  nom,
  nomComplet,
  couleur,
  position: null,
  logoUrl: null,
  ordre: i,
  membresCount: 20,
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
const elus = (chambre) =>
  Array.from({ length: 58 }, (_, i) => ({
    id: chambre + i,
    slug: `${chambre}-exemple-${i}`,
    chambre,
    nom: N[i % 12] + (i > 11 ? " " + i : ""),
    prenom: P[i % 10],
    sexe: "F",
    photoUrl: null,
    actif: i !== 7,
    profession: null,
    groupe: i === 5 ? null : { ...G[i % 3], chambre },
    circonscription:
      i === 6
        ? null
        : chambre === "senat"
          ? {
              id: "c" + i,
              departement: "99",
              numero: 0,
              nom: "Exemple-sur-Mer",
              type: "senatoriale",
            }
          : {
              id: "c" + i,
              departement: "99",
              numero: i + 1,
              nom: i % 2 ? "Exemple-sur-Mer" : `Circonscription ${i + 1}`,
              type: "legislative",
            },
    serie: chambre === "senat" ? "1" : null,
    votesCount: 10,
    interventionsCount: 3,
    amendementsCount: 4,
    stats: null,
  }));
const AN = elus("assemblee"),
  SE = elus("senat");
const listeElus = (t) => (sp) => {
  const g = (sp.get("groupe") || "").toLowerCase();
  return page(g ? t.filter((e) => e.groupe?.slug === g) : t)(
    new URLSearchParams([...sp].filter(([k]) => k !== "chambre")),
  );
};
const compare = (t) => (sp) => ({
  data: (sp.get("slugs") || "")
    .split(",")
    .map((s) => t.find((e) => e.slug === s))
    .filter(Boolean)
    .map((e, i) => ({
      ...e,
      stats: {
        presence: [62, 41, 88, 70][i],
        presenceSolennel: e.chambre === "senat" ? [90, 75, 60, 80][i] : null,
        loyaute: [95, 88, 91, 79][i],
        participation: [1200, 800, 950, 400][i],
        interventions: [34, 120, 8, 60][i],
        amendements: { proposes: [40, 120, 10, 0][i], adoptes: [8, 12, 5, 0][i] },
        questions: 3,
      },
    })),
});
const pos = ["pour", "contre", "abstention", "pour", "absent"];
const routesElu = (t, base) =>
  Object.fromEntries(
    t.slice(0, 8).flatMap((e, k) => [
      [
        `/api/v1/${base}/${e.slug}/votes`,
        page(
          scrutins
            .slice(k, k + 12)
            .map((s, i) => ({
              id: `v${k}-${i}`,
              scrutinId: s.id,
              position: pos[(i * (k + 1) + k) % 5],
              groupePosition: null,
              scrutin: { ...s, chambre: e.chambre },
            })),
        ),
      ],
      [
        `/api/v1/${base}/${e.slug}/amendements`,
        page(
          Array.from({ length: 14 }, (_, i) => ({
            id: `a${k}-${i}`,
            uid: `AMFICTIF${k}${i}`,
            numero: String(i + 1),
            legislature: 17,
            chambre: e.chambre,
            texteRef: null,
            articleVise: "2",
            alinea: null,
            dispositif: "Texte fictif.",
            exposeSommaire: "Exposé fictif de l'amendement " + (i + 1) + ".",
            auteurLibelle: null,
            sort: i % 2 ? "Adopté" : "Rejeté",
            dateDepot: "2026-02-01T00:00:00.000Z",
            dateSort: null,
            amendementParent: null,
            scrutins: [],
            dossier: null,
          })),
        ),
      ],
    ]),
  );
const ty = ["permanente", "enquete", "speciale", "delegation", "groupe_etudes"];
const commissions = Array.from({ length: 17 }, (_, i) => ({
  id: "co" + i,
  uid: "POEX" + i,
  slug: "commission-exemple-" + i,
  chambre: i % 3 === 2 ? "senat" : "assemblee",
  type: ty[i % 5],
  nom:
    [
      "Commission d'exemple des jardins partagés",
      "Commission d'exemple sur la lecture publique et les bibliothèques de quartier",
      "Groupe d'exemple",
    ][i % 3] +
    " " +
    i,
  nomCourt: i % 2 ? null : "CION-EX" + i,
  dateDebut: "2024-07-18T00:00:00.000Z",
  dateFin: null,
  actif: true,
  nbMembres: 12 + i,
  nbReunions: 3 * i,
}));
const st = ["en_cours", "promulgue", "rejete", "en_cours", "adopte"];
const sujets = Array.from({ length: 22 }, (_, i) => ({
  id: "su" + i,
  slug: "exemple-sujet-" + i,
  label: "Exemple " + i + " : " + T[i % 5],
  description: i % 2 ? "Texte fictif servant d'exemple." : null,
  category: "Exemple",
  dossierCount: 1 + (i % 3),
  scrutinCount: i * 2,
  matchMethod: "cross_ref",
  status: st[i % 5],
  dateDebut: "2026-01-15T00:00:00.000Z",
  dateFin: st[i % 5] === "en_cours" ? null : "2026-09-01T00:00:00.000Z",
  dateDernierVote: `2026-0${1 + (i % 9)}-20T00:00:00.000Z`,
  featured: i < 2,
  featuredOrder: i,
  createdAt: "2026-01-16T00:00:00.000Z",
}));
const per = (u, prenom, nom, civilite = "M.") => ({
  acteurUid: u,
  uid: u,
  civilite,
  prenom,
  nom,
  parlementaire: null,
});
const g = (i, nom, numero, dateDebut, dateFin, pm, presidence, bilan) => ({
  uid: "PO-G" + i,
  slug: "fictif-" + i,
  nom,
  numero,
  dateDebut,
  dateFin,
  enCours: !dateFin,
  premierMinistre: pm,
  presidence,
  nbPostes: 36,
  nbMembres: 34,
  nbFemmes: i === 1 ? 0 : 17,
  couverture: bilan ? "depuis_2017" : "avant_2017",
  bilan,
});
const pa = per("PA-A", "Ariane", "Exemple", "Mme"),
  pb = per("PA-B", "Bruno", "Modèle");
const gouvernements = {
  data: [
    g(5, "Fictif III", 3, "2025-09-10", null, per("PA1", "Camille", "Fictif"), pa, {
      engagements: 2,
      motions: 3,
    }),
    g(4, "Fictif II", 2, "2024-01-09", "2025-09-09", per("PA1", "Camille", "Fictif"), pa, {
      engagements: 0,
      motions: 1,
    }),
    g(3, "Fictif I", 1, "2023-05-20", "2024-01-08", per("PA2", "Dominique", "Essai", "Mme"), pa, {
      engagements: 1,
      motions: 1,
    }),
    g(
      2,
      "Imaginaire",
      1,
      "2010-05-17",
      "2012-05-10",
      per("PA9", "Dominique", "Imaginaire", "Mme"),
      pb,
      null,
    ),
    g(1, "Ancien", 1, "2008-05-17", "2010-05-10", per("PA8", "Claude", "Ancien"), pb, null),
  ],
  source: { nom: "fixture", url: "https://example.org/source" },
  sourceHistorique: { nom: "fixture", url: "https://example.org/hist" },
};
const S = [
  ["environnement", "Environnement"],
  ["agriculture", "Agriculture"],
  ["culture", "Culture"],
  ["sante", "Santé"],
];
const lob = Array.from({ length: 47 }, (_, i) => ({
  id: `00000000-0000-4000-8000-0000000000${String(i).padStart(2, "0")}`,
  siren: null,
  nom:
    [
      "Fédération d'exemple des jardins partagés",
      "Cabinet Conseil Exemple",
      "Entreprise fictive de démonstration",
      "Syndicat d'exemple",
    ][i % 4] +
    " " +
    i,
  type: ["association", "cabinet", "entreprise", "syndicat"][i % 4],
  secteur: i % 4 === 1 ? null : S[i % 4][1],
  ville: "EXEMPLE",
  siteWeb: null,
  budgetAnnuel: i % 4 === 1 ? null : i % 3 ? 25000 * (i + 1) : 1250000,
  nbLobbyistes: i % 4 === 1 ? null : 3 + i,
  actionsCount: i * 4,
  secteursList:
    i % 4 === 1
      ? []
      : [
          { slug: S[i % 4][0], label: S[i % 4][1] },
          { slug: S[(i + 1) % 4][0], label: S[(i + 1) % 4][1] },
        ],
}));
const cib = ["parlementaire", "ministre", "collaborateur", null];
const actions = Array.from({ length: 44 }, (_, i) => ({
  id: "ac" + i,
  description:
    (i % 2 ? "[Environnement] " : "") + "Présenter des propositions d'exemple sur " + T[i % 5],
  cible: cib[i % 4],
  cibleNom: i % 2 ? null : "Député, sénateur ou collaborateur parlementaire",
  dateDebut: "2026-03-31T00:00:00.000Z",
  dateFin: null,
  texteVise: "Lois, y compris constitutionnelles",
  texteViseNom: i % 3 ? "Lois, y compris constitutionnelles" : null,
  secteursList: i % 2 ? [] : [{ slug: "agriculture", label: "Agriculture" }],
  parlementaire:
    i % 3 === 0
      ? {
          id: "p",
          slug: "assemblee-exemple-0",
          nom: "Exemple",
          prenom: "Camille",
          chambre: "assemblee",
          photoUrl: null,
          groupe: { nom: "EXE", couleur: "#7E57C2" },
        }
      : null,
  lobbyiste: {
    id: lob[i].id,
    nom: lob[i].nom,
    type: lob[i].type,
    secteur: lob[i].secteur,
    siteWeb: null,
  },
}));
export default {
  "/api/v1/scrutins": page(scrutins),
  "/api/v1/scrutins/tags": {
    data: [
      { name: "environnement", count: 30 },
      { name: "culture", count: 12 },
    ],
  },
  "/api/v1/scrutins/annees": {
    data: [
      { year: 2026, count: 1263 },
      { year: 2025, count: 900 },
      { year: 2024, count: 412 },
      { year: 2023, count: 1021 },
      { year: 2022, count: 300 },
      { year: 2021, count: 10 },
    ],
  },
  "/api/v1/scrutins/periodes": (sp) => ({
    data: [
      {
        chambre: "assemblee",
        legislature: 17,
        session: "17",
        dateDebut: "2024-07-18",
        dateFin: "2026-07-01",
        count: 40,
      },
      {
        chambre: "assemblee",
        legislature: 16,
        session: "16",
        dateDebut: "2022-07-18",
        dateFin: "2024-07-01",
        count: 40,
      },
      {
        chambre: "senat",
        legislature: null,
        session: "2025",
        dateDebut: "2025-10-01",
        dateFin: "2026-07-01",
        count: 10,
      },
      {
        chambre: "senat",
        legislature: null,
        session: "2024",
        dateDebut: "2024-10-01",
        dateFin: "2025-07-01",
        count: 10,
      },
    ].filter((p) => !sp.get("chambre") || p.chambre === sp.get("chambre")),
  }),
  "/api/v1/dossiers": page(dossiers),
  "/api/v1/dossiers/trending": { data: dossiers.slice(0, 6) },
  "/api/v1/dossiers/filters": {
    procedures: [
      { label: "Proposition de loi ordinaire", count: 30 },
      { label: "Projet de loi ordinaire", count: 15 },
    ],
  },
  "/api/v1/deputes": listeElus(AN),
  "/api/v1/senateurs": listeElus(SE),
  "/api/v1/deputes/groupes": {
    data: G.map((x) => ({ ...x, chambre: "assemblee", legislature: 17 })),
  },
  "/api/v1/senateurs/groupes": {
    data: G.map((x) => ({ ...x, chambre: "senat", legislature: null })),
  },
  "/api/v1/deputes/compare": compare(AN),
  "/api/v1/senateurs/compare": compare(SE),
  ...routesElu(AN, "deputes"),
  ...routesElu(SE, "senateurs"),
  "/api/v1/senateurs/sessions": {
    data: [
      { session: "2025", count: 348 },
      { session: "2024", count: 348 },
    ],
  },
  "/api/v1/commissions": page(commissions),
  "/api/v1/sujets": page(sujets),
  "/api/v1/gouvernements": gouvernements,
  "/api/v1/lobbying": page(lob),
  "/api/v1/lobbying/stats": {
    data: {
      totalLobbyistes: 3247,
      totalActions: 91234,
      budgetTotal: 412500000,
      totalSecteurs: 117,
    },
  },
  "/api/v1/lobbying/secteurs": {
    data: S.map(([slug, name], i) => ({ slug, name, lobbyistesCount: 10 - i, actionsCount: 9 })),
  },
  "/api/v1/lobbying/actions": page(actions),
  "/api/v1/lobbying/actions/recent": { data: actions.slice(0, 6) },
};
