// Données FICTIVES (élus, groupes, textes inventés) pour les trois fiches.
const G = [
  ["EXE", "exe", "Groupe Exemple", "#7E57C2"],
  ["TST", "tst", "Groupe Test", "#26A69A"],
  ["FIC", "fic", "Groupe Fictif et Apparentés", "#0D378A"],
];
const grp = (i, ch = "assemblee") => ({
  id: "a3g" + i,
  slug: G[i][1],
  chambre: ch,
  nom: G[i][0],
  nomComplet: G[i][2],
  nomCourt: null,
  couleur: G[i][3],
  position: null,
  logoUrl: null,
  ordre: i,
  actif: true,
  legislature: 17,
  statsMembresActifs: null,
  statsPresenceMoyenne: null,
  statsLoyauteMoyenne: null,
  statsCohesion: null,
  statsParticipation: null,
  statsCalculatedAt: null,
});
const LOREM =
  "Texte fictif écrit pour comparer deux mises en page : il ne reprend aucun propos réel, ne désigne personne et ne sert qu'à remplir les blocs avec une longueur vraisemblable.";
const page = (data, total = data.length, limit = 20) => {
  const m = { total, page: 1, limit, totalPages: 1, hasNext: false, hasPrev: false };
  return { data, meta: m, pagination: m };
};
const D1 = {
  uid: "DLR5L17NEXEMPLE3",
  titre: "Projet de loi relatif aux jardins partagés d'Exemple-sur-Mer",
  titreCourt: "Jardins partagés",
};
const D2 = {
  uid: "DLR5L17NEXEMPLE4",
  titre:
    "Proposition de loi visant à encourager les potagers fictifs dans les communes imaginaires et leurs groupements",
  titreCourt: null,
};
const scr = (n, titre, sort, p, c, a, extra = {}) => ({
  id: "a3s" + n,
  numero: n,
  chambre: "assemblee",
  session: "17",
  legislature: 17,
  date: `2026-0${3 + (n % 4)}-1${n % 9}T14:00:00.000Z`,
  titre,
  typeVote: "ordinaire",
  natureVote: "amendement",
  sort,
  nombrePour: p,
  nombreContre: c,
  nombreAbstention: a,
  nombreVotants: p + c + a,
  tags: ["environnement", "agriculture", "budget"],
  importance: 1,
  objetLibelle: null,
  demandeurTexte: null,
  ...extra,
});
const S = [
  scr(
    4242,
    "l'ensemble du projet de loi relatif aux jardins partagés d'Exemple-sur-Mer (première lecture).",
    "adopte",
    280,
    140,
    31,
    { typeVote: "solennel", natureVote: "ensemble", importance: 5 },
  ),
  scr(
    4243,
    "l'amendement n° 7 de Mme Exemple à l'article 2 du projet de loi relatif aux jardins partagés",
    "rejete",
    90,
    160,
    12,
  ),
  scr(4244, "l'article 3 du projet de loi relatif aux jardins partagés", "adopte", 150, 60, 4, {
    natureVote: "article",
  }),
  scr(
    4245,
    "la motion de rejet préalable du projet de loi relatif aux jardins partagés",
    "rejete",
    70,
    190,
    0,
    { natureVote: "motion", typeVote: "motion" },
  ),
];
const votesBase = [
  ["contre", "pour", S[0]],
  ["pour", "pour", S[1]],
  ["abstention", "pour", S[2]],
  ["absent", "contre", S[3]],
].map(([position, groupePosition, scrutin], i) => ({
  id: "a3v" + i,
  position,
  groupePosition,
  scrutin,
}));
const amd = (n, sort, extra = {}) => ({
  id: "a3a" + n,
  uid: "AMANEXEMPLE" + n,
  numero: String(n),
  legislature: 17,
  chambre: "assemblee",
  texteRef: "PRJLANR5L17B0000",
  articleVise: "Article 2",
  alinea: null,
  alineaNumero: null,
  dispositif:
    "<p>Après l'alinéa 3, insérer un alinéa ainsi rédigé :</p><p>« Les jardins partagés fictifs sont ouverts au public chaque samedi. Leur règlement intérieur est affiché à l'entrée et tenu à la disposition de tous les visiteurs imaginaires. »</p>",
  renvois: [],
  renvoisExpose: [],
  exposeSommaire: "<p>" + LOREM + " " + LOREM + "</p>",
  auteurLibelle: "Robin Maquette, Camille Exemple, Dominique Test et Alex Fictif",
  sort,
  dateDepot: "2026-03-04T00:00:00.000Z",
  dateSort: "2026-03-12T00:00:00.000Z",
  amendementParent: null,
  amendementParentId: null,
  sousAmendementsCount: 0,
  scrutins: [],
  dossier: D1,
  ...extra,
});
const lienS = (s) => ({
  id: s.id,
  numero: s.numero,
  chambre: s.chambre,
  session: s.session,
  titre: s.titre,
  date: s.date,
  sort: s.sort,
});
const A = [
  amd(7, "Rejeté", { scrutins: [lienS(S[1])] }),
  amd(12, "Adopté", { articleVise: "Article 3" }),
  amd(31, "Retiré", { articleVise: "après l'article 4", auteurLibelle: "Camille Exemple" }),
  amd(44, null, { dossier: D2, auteurLibelle: "le Gouvernement" }),
];
const mandat = (ch, l, m, d, f, g, c) => ({
  id: `a3m${l ?? m}`,
  chambre: ch,
  legislature: l,
  mandature: m,
  serie: null,
  dateDebut: d,
  dateFin: f,
  commissionPermanente: null,
  groupe: { slug: G[g][1], nom: G[g][0], couleur: G[g][3], legislature: l },
  circonscription: c,
});
const circo = { nom: "Exemple-sur-Mer", departement: "99", numero: 2 };
const fct = (i, t, inst, q, d, f, com = null) => ({
  id: "a3f" + i,
  typeOrgane: t,
  institution: inst,
  qualite: q,
  dateDebut: d,
  dateFin: f,
  commission: com,
  sourceUid: null,
  organeRef: null,
});
const FCT = [
  fct(1, "COMPER", null, "Membre", "2024-07-20T00:00:00.000Z", null, {
    slug: "commission-exemple",
    nom: "Commission des affaires fictives",
    chambre: "assemblee",
  }),
  fct(
    2,
    "GE",
    "Groupe d'études fictif sur les potagers",
    "Vice-Président",
    "2024-10-02T00:00:00.000Z",
    null,
  ),
  fct(3, "GA", "Groupe d'amitié France-Imaginaire", "Secrétaire", "2024-11-12T00:00:00.000Z", null),
  fct(
    4,
    "MISINFO",
    "Mission d'information sur les jardins partagés",
    "Rapporteur",
    "2025-01-12T00:00:00.000Z",
    null,
  ),
  fct(5, "GE", "Groupe d'études fictif sur les serres", "Membre", "2025-02-12T00:00:00.000Z", null),
  fct(6, "COMPER", null, "Membre", "2022-07-01T00:00:00.000Z", "2024-06-09T00:00:00.000Z", {
    slug: "commission-exemple",
    nom: "Commission des affaires fictives",
    chambre: "assemblee",
  }),
];
const stats = {
  presence: 42,
  presenceSolennel: 88,
  loyaute: 93,
  participation: 1240,
  interventions: 37,
  interventionsGouvernement: 0,
  amendements: { proposes: 146, adoptes: 12 },
  questions: 9,
  questionsParNature: { ecrite: 7, orale: 1, gouvernement: 1 },
  scrutins: 2950,
};
const IA = {
  resumeIA: LOREM + " " + LOREM,
  parcoursIA: LOREM,
  positionsClesIA: LOREM + " " + LOREM,
  faitsNotablesIA: LOREM,
  iaGeneratedAt: "2026-10-20T00:00:00.000Z",
};
const decl = (i, t, d) => ({
  id: "a3d" + i,
  typeDocument: t,
  datePublication: d,
  dateDepot: d,
  urlDossier: "https://www.hatvp.fr/exemple",
  urlPdf: null,
  statut: "Livrée",
  mandat: null,
});
const listes = {
  votes: 1240,
  interventions: 37,
  amendements: 146,
  amendementsDeposes: 46,
  questions: 0,
};
const depute = {
  id: "a3dep",
  slug: "robin-maquette",
  chambre: "assemblee",
  nom: "Maquette",
  prenom: "Robin",
  sexe: "M",
  photoUrl: null,
  actif: true,
  profession: "Jardinier fictif",
  groupe: grp(0),
  circonscription: { id: "a3c", type: "legislative", ...circo },
  serie: null,
  dateNaissance: "1980-01-15T12:00:00.000Z",
  lieuNaissance: "Exemple-sur-Mer",
  email: "robin.maquette@example.org",
  twitter: "exemple",
  facebook: null,
  siteWeb: "https://example.org",
  commissionPermanente: null,
  statsPresence: 42,
  statsPresenceSolennel: 88,
  statsLoyaute: 93,
  statsParticipation: 1240,
  statsInterventions: 37,
  statsAmendements: 146,
  statsAmendementsAdoptes: 12,
  statsQuestions: 9,
  statsCalculatedAt: "2026-10-26T00:00:00.000Z",
  ...IA,
  mandatsParlementaires: [
    mandat("assemblee", 17, null, "2024-07-08T00:00:00.000Z", null, 0, circo),
    mandat("assemblee", 16, null, "2022-06-22T00:00:00.000Z", "2024-06-09T00:00:00.000Z", 1, circo),
  ],
  mandats: FCT,
  declarations: [
    decl(1, "dia", "2024-10-01T00:00:00.000Z"),
    decl(2, "diam", "2025-03-01T00:00:00.000Z"),
  ],
  fonctionsGouvernementales: [],
  mandatsLocaux: null,
  listes,
  stats,
};
const senateur = {
  ...depute,
  id: "a3sen",
  slug: "dominique-gabarit",
  chambre: "senat",
  prenom: "Dominique",
  nom: "Gabarit",
  sexe: "F",
  groupe: { ...grp(1, "senat"), legislature: null },
  circonscription: {
    id: "a3cs",
    departement: "99",
    numero: 0,
    nom: "Exemple-Maritime",
    type: "senatoriale",
  },
  serie: "1",
  facebook: "https://example.org/fb",
  twitter: null,
  commissionPermanente: "Commission des affaires fictives",
  mandatsParlementaires: [
    mandat("senat", null, 2023, "2023-10-02T00:00:00.000Z", null, 1, {
      nom: "Exemple-Maritime",
      departement: "99",
      numero: 0,
    }),
    mandat("senat", null, 2017, "2017-10-02T00:00:00.000Z", "2023-10-01T00:00:00.000Z", 1, {
      nom: "Exemple-Maritime",
      departement: "99",
      numero: 0,
    }),
  ],
  mandats: [{ ...FCT[0], commission: { ...FCT[0].commission, chambre: "senat" } }],
  declarations: [],
  listes: { ...listes, interventions: 37 },
};
const votesDossiers = {
  data: [
    {
      dossier: D1,
      nbVotes: 42,
      positions: { pour: 25, contre: 9, abstention: 3, absent: 5 },
      dissidents: 4,
      parNature: { ensemble: 1, article: 8, amendement: 32, motion: 1, autre: 0 },
      dernierVote: "2026-06-12T14:00:00.000Z",
      ensemble: [{ position: "contre", groupePosition: "pour", scrutin: S[0] }],
    },
    {
      dossier: D2,
      nbVotes: 18,
      positions: { pour: 6, contre: 12, abstention: 0, absent: 0 },
      dissidents: 0,
      parNature: { ensemble: 0, article: 4, amendement: 14, motion: 0, autre: 0 },
      dernierVote: "2026-05-02T14:00:00.000Z",
      ensemble: [],
    },
    {
      dossier: null,
      nbVotes: 3,
      positions: { pour: 0, contre: 2, abstention: 0, absent: 1 },
      dissidents: 0,
      parNature: { ensemble: 0, article: 0, amendement: 0, motion: 3, autre: 0 },
      dernierVote: "2026-04-02T14:00:00.000Z",
      ensemble: [],
    },
  ],
  meta: {
    total: 3,
    totalVotes: 63,
    totalDossiers: 2,
    page: 1,
    limit: 20,
    totalPages: 1,
    hasNext: false,
  },
};
const amdDossiers = {
  data: [
    {
      dossier: D1,
      nbAmendements: 30,
      sorts: { adopte: 4, rejete: 16, non_vote: 8, attente: 2 },
      dernierDepot: "2026-03-04T00:00:00.000Z",
    },
    {
      dossier: D2,
      nbAmendements: 16,
      sorts: { adopte: 0, rejete: 15, non_vote: 1, attente: 0 },
      dernierDepot: "2026-02-04T00:00:00.000Z",
    },
  ],
  meta: {
    total: 2,
    totalAmendements: 46,
    totalDossiers: 2,
    page: 1,
    limit: 20,
    totalPages: 1,
    hasNext: false,
  },
};
const inter = (i, type, contenu, extra = {}) => ({
  id: "a3i" + i,
  date: "2026-03-12T14:00:00.000Z",
  type,
  contenu,
  hasMore: false,
  motsCles: ["jardins", "communes"],
  sourceUrl: "https://www.assemblee-nationale.fr/exemple#par_" + i,
  ordre: i,
  articleVise: "Article 2",
  amendementsVises: null,
  texteNumero: null,
  dossier: { uid: D1.uid, titre: D1.titre },
  scrutinIds: [],
  ...extra,
});
const seances = [
  {
    seanceId: "SEANCEEXEMPLE1",
    date: "2026-03-12T14:00:00.000Z",
    interventions: [
      inter(1, "intervention", LOREM + " " + LOREM, { scrutinIds: ["a3s4243"] }),
      inter(2, "explication_vote", LOREM, { articleVise: null, motsCles: [] }),
    ],
    scrutins: [lienS(S[1]), lienS(S[2])],
    ordreDuJour: [],
  },
  {
    seanceId: "SEANCEEXEMPLE2",
    date: "2026-02-10T20:30:00.000Z",
    interventions: [inter(3, "question", LOREM, { dossier: null, articleVise: null })],
    scrutins: [],
    ordreDuJour: [],
  },
];
// Scrutin
const noms = [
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
  "Robin Maquette",
  "Jo Brouillon",
  "Max Ebauche",
  "Kim Esquisse",
  "Val Patron",
  "Ange Calque",
];
const par = (i) => {
  const [prenom, nom] = noms[i % noms.length].split(" ");
  return {
    id: "a3p" + i,
    slug: (prenom + "-" + nom).toLowerCase(),
    chambre: "assemblee",
    nom,
    prenom,
    photoUrl: null,
    groupe: { slug: G[i % 3][1], nom: G[i % 3][0], nomComplet: G[i % 3][2], couleur: G[i % 3][3] },
  };
};
const vt = (pos, d, n) =>
  Array.from({ length: n }, (_, k) => ({
    id: `a3vt${pos}${k}`,
    position: pos,
    parlementaire: par(d + k),
  }));
const debat = (i, extra = {}) => ({
  id: "a3deb" + i,
  type: "intervention",
  contenu: i % 2 ? LOREM : LOREM + " " + LOREM + " " + LOREM,
  hasMore: false,
  date: "2026-03-12T14:00:00.000Z",
  ordre: i,
  seanceId: "SEANCEEXEMPLE1",
  sourceUrl: "https://www.assemblee-nationale.fr/exemple#par_" + i,
  orateurNom: null,
  orateurPrenom: null,
  orateurQualite: null,
  articleVise: "Article 2",
  amendementsVises: ["7"],
  texteNumero: null,
  parlementaire: (({ id, slug, nom, prenom, photoUrl, groupe }) => ({
    id,
    slug,
    nom,
    prenom,
    photoUrl,
    groupe,
  }))(par(i)),
  ...extra,
});
const debats = [
  debat(0),
  debat(1),
  debat(2, {
    parlementaire: null,
    orateurNom: "Exemple",
    orateurPrenom: "Noor",
    orateurQualite: "ministre fictive des jardins",
    type: "reponse_gouvernement",
  }),
  debat(3),
];
const dosScrutin = {
  id: "a3dos",
  ...D1,
  procedureLibelle: "Projet de loi ordinaire",
  urlAN: "https://www.assemblee-nationale.fr/exemple",
  urlSenat: "https://www.senat.fr/exemple",
  etat: "en_cours",
  dateDepot: null,
  loiNumero: null,
  loiTitre: null,
  urlLegifrance: null,
  _count: { scrutins: 4, amendements: 146 },
};
const detail = (s, amendements, extra = {}) => ({
  ...s,
  resumeIA: LOREM + " " + LOREM,
  renvoisResume: [],
  renvoisTitre: [],
  iaGeneratedAt: "2026-03-13T00:00:00.000Z",
  sourceUrl: "https://www.assemblee-nationale.fr/exemple",
  texteNumero: null,
  texteTitre: null,
  seanceRef: null,
  demandeurTexte: 'Présidente du groupe "Groupe Exemple" Président du groupe "Groupe Test"',
  dossier: dosScrutin,
  amendements,
  interventions: [],
  votesByPosition: {
    pour: vt("pour", 0, 14),
    contre: vt("contre", 5, 8),
    abstention: vt("abstention", 2, 3),
    absent: vt("absent", 9, 5),
  },
  votesByGroupe: {
    EXE: { pour: 120, contre: 10, abstention: 11, absent: 4 },
    TST: { pour: 130, contre: 20, abstention: 0, absent: 12 },
    FIC: { pour: 30, contre: 110, abstention: 20, absent: 3 },
  },
  votesComplets: true,
  totalVotes: 30,
  totalInterventions: debats.length,
  seanceADesDebats: true,
  debatRattache: true,
  motionCensure: null,
  seance: { uid: "SEANCEEXEMPLE1", rang: 12 },
  ...extra,
});
const s4243 = detail(S[1], [
  { ...A[0], defense: debats[0] },
  {
    ...A[1],
    amendementParent: { id: "a3a7", uid: A[0].uid, numero: "7", auteurLibelle: "Robin Maquette" },
  },
]);
const s4242 = detail(S[0], []);
const interventions = (q) => {
  const t = q.get("type");
  const d = debats.filter((x) => !t || x.type === t);
  const r = page(d, d.length, 10);
  r.meta = {
    ...r.meta,
    rattachement: "scrutin",
    precision: "amendement",
    parType: { intervention: 3, reponse_gouvernement: 1 },
  };
  return r;
};
// Dossier
const vs = (s) => ({
  ...lienS(s),
  nombrePour: s.nombrePour,
  nombreContre: s.nombreContre,
  nombreAbstention: s.nombreAbstention,
});
const etapes = [
  {
    uid: "REUNIONEXEMPLE1",
    type: "commission",
    date: "2026-02-04T09:30:00.000Z",
    chambre: "assemblee",
    commission: { slug: "commission-exemple", nom: "Commission des affaires fictives" },
    nbPrises: 92,
    nbAvis: 14,
    consultable: true,
    scrutins: [],
    textes: [],
  },
  {
    uid: "SEANCEEXEMPLE1",
    type: "seance",
    date: "2026-03-12T14:00:00.000Z",
    chambre: "assemblee",
    commission: null,
    nbPrises: 351,
    nbAvis: null,
    consultable: true,
    scrutins: S.map(vs),
    textes: [],
  },
  {
    uid: "SEANCEEXEMPLE9",
    type: "seance",
    date: "2026-05-12T20:30:00.000Z",
    chambre: "senat",
    commission: null,
    nbPrises: 1,
    nbAvis: null,
    consultable: false,
    scrutins: [vs(S[0])],
    textes: [],
  },
];
const dossier = {
  id: "a3dos",
  ...D1,
  legislature: 17,
  chambre: "assemblee",
  procedureCode: "1",
  procedureLibelle: "Projet de loi ordinaire",
  urlAN: "https://www.assemblee-nationale.fr/exemple",
  urlSenat: "https://www.senat.fr/exemple",
  etat: "promulgue",
  dateDepot: "2026-01-15T12:00:00.000Z",
  dateAdoption: null,
  loiNumero: "2026-9999",
  loiTitre: "n° 2026-9999 du 1er juin 2026 relative aux jardins partagés fictifs",
  loiDateJO: "2026-06-02T12:00:00.000Z",
  urlLegifrance: "https://www.legifrance.gouv.fr/exemple",
  urlJournalOfficiel: "https://www.legifrance.gouv.fr/exemple-jo",
  resumeIA: LOREM + " " + LOREM,
  renvoisResume: [],
  gouvernement: null,
  petitions: [],
  petitionsVisant: [],
  application: null,
  reprend: [],
  reprisPar: [],
  sujet: { slug: "jardins", label: "Jardins partagés", status: "actif" },
  commissions: [
    {
      slug: "commission-exemple",
      nom: "Commission des affaires fictives",
      chambre: "assemblee",
      type: "permanente",
      role: "fond",
    },
    {
      slug: "commission-test",
      nom: "Commission d'essai et de l'aménagement imaginaire",
      chambre: "assemblee",
      type: "permanente",
      role: "avis",
    },
    {
      slug: "commission-senat",
      nom: "Commission des maquettes",
      chambre: "senat",
      type: "permanente",
      role: "fond",
    },
  ],
  scrutins: S.map((s, i) => ({
    ...s,
    amendements:
      i === 1
        ? [{ id: A[0].id, numero: "7", auteurLibelle: "Robin Maquette", sort: "Rejeté" }]
        : [],
  })),
  amendements: A,
  scrutinsCount: 4,
  amendementsCount: 4,
  votedAmendementsCount: 1,
  amendementsGroupes: G.map(([nom, slug, , couleur], i) => ({ slug, nom, couleur, count: 3 - i })),
  stats: { totalAdopte: 2, totalRejete: 2 },
  naturesCount: { ensemble: 1, article: 1, amendement: 1, motion: 1 },
  travauxApplication: [
    {
      uid: "DLR5L17NEXEMPLE5",
      titre:
        "Rapport d'information fictif sur l'application de la loi relative aux jardins partagés",
      procedureLibelle: "Rapport d'information sans mission",
      chambre: "assemblee",
      urlAN: null,
      urlSenat: null,
    },
  ],
  loiAppliquee: null,
};
const R = {};
for (const [b, f] of [
  ["deputes", depute],
  ["senateurs", senateur],
]) {
  const p = `/api/v1/${b}/${f.slug}`;
  R[p] = { data: f };
  R[p + "/votes"] = page(votesBase, 63);
  R[p + "/votes/dossiers"] = votesDossiers;
  R[p + "/amendements"] = page(A, 46);
  R[p + "/amendements/dossiers"] = amdDossiers;
  R[p + "/interventions"] = page(seances, 2, 10);
  R[p + "/declarations"] = { data: { declarations: f.declarations }, source: null };
  R[p + "/questions"] = page([]);
}
for (const d of [s4242, s4243]) {
  R[`/api/v1/scrutins/${d.numero}`] = { data: d };
  R[`/api/v1/scrutins/${d.numero}/interventions`] = interventions;
}
R[`/api/v1/dossiers/${D1.uid}`] = dossier;
R[`/api/v1/dossiers/${D1.uid}/chronologie`] = { data: etapes };
R[`/api/v1/dossiers/${D1.uid}/scrutins`] = (q) => {
  const d = S.filter((s) => !q.get("nature") || s.natureVote === q.get("nature"));
  return page(d);
};
R[`/api/v1/dossiers/${D1.uid}/amendements`] = (q) => {
  const d = A.filter(
    (a) =>
      (!q.get("amendement") || a.uid === q.get("amendement")) &&
      (!q.get("sort") || a.sort === q.get("sort")),
  );
  return page(d);
};
// Phase 2 : questions, auditions, lois, déclarations, mandats locaux, Légifrance, séance, pétitions, textes repris.
const { readFileSync } = await import("node:fs");
const J = JSON.parse(readFileSync(new URL("../fiches-elus.json", import.meta.url), "utf8"));
const rv = (t, p, x = {}) => {
  const debut = t.indexOf(p);
  return debut < 0
    ? []
    : [
        {
          debut,
          fin: debut + p.length,
          type: "article",
          article: "LEGIARTI000019241062",
          texte: "JORFTEXT000000571356",
          nature: "CONSTITUTION",
          url: "https://www.legifrance.gouv.fr/exemple",
          numero: "49",
          alinea: 3,
          intitule: "Constitution du 4 octobre 1958",
          ...x,
        },
      ];
};
Object.assign(depute, {
  listes: { ...listes, questions: 9 },
  mandatsLocaux: J.locaux,
  declarations: J.decl.data.declarations.map(({ contenu, ...d }) => d),
});
Object.assign(senateur, { listes: { ...senateur.listes, questions: 9 } });
for (const [b, f] of [
  ["deputes", depute],
  ["senateurs", senateur],
]) {
  const p = `/api/v1/${b}/${f.slug}`;
  R[p + "/questions"] = J.posees;
}
R["/api/v1/deputes/robin-maquette/declarations"] = J.decl;
for (const x of J.posees.data)
  R["/api/v1/questions/" + x.uid] = {
    data: { ...J.qDetail, uid: x.uid, nature: x.nature, titre: x.titre, numero: x.numero },
  };
const ministre = {
  ...depute,
  id: "a3min",
  slug: "camille-exemple",
  prenom: "Camille",
  nom: "Exemple",
  sexe: "F",
  fonctionsGouvernementales: [J.poste],
  stats: { ...stats, interventionsGouvernement: 214 },
};
R["/api/v1/deputes/camille-exemple"] = { data: ministre };
for (const k of [
  "/votes",
  "/votes/dossiers",
  "/amendements",
  "/amendements/dossiers",
  "/interventions",
  "/questions",
  "/declarations",
])
  R["/api/v1/deputes/camille-exemple" + k] = R["/api/v1/deputes/robin-maquette" + k];
R["/api/v1/questions"] = { ...J.posees, data: [J.recue] };
// Scrutin : motion citant la Constitution, amendement et sous-amendement en séance.
const T49 =
  "l'amendement n° 7 de Mme Exemple à l'article 2 du projet de loi relatif aux jardins partagés, présenté en application de l'article 49, alinéa 3, de la Constitution";
const res = s4243.resumeIA + " Le texte cite l'article 1er de la loi fictive des jardins.";
Object.assign(s4243, {
  titre: T49,
  renvoisTitre: rv(T49, "article 49, alinéa 3, de la Constitution"),
  resumeIA: res,
  renvoisResume: rv(res, "article 1er de la loi fictive des jardins"),
});
const seance7 = {
  sousAmendementsCount: 2,
  idDiscussionCommune: "DC1",
  positionDiscussionCommune: "Premier",
  idDiscussionIdentique: "DI1",
  alinea: "Après l'alinéa 3",
  alineaNumero: 3,
  sources: J.origine.data.sources,
  concordancesCount: 1,
};
const expo = A[0].exposeSommaire + "<p>Il applique l'article 4 du code fictif.</p>";
Object.assign(A[0], seance7, {
  exposeSommaire: expo,
  renvoisExpose: rv(expo, "article 4 du code fictif"),
});
const parent7 = {
  id: A[0].id,
  uid: A[0].uid,
  numero: "7",
  auteurLibelle: "Robin Maquette, Camille Exemple",
};
const sous = [
  amd(71, "Rejeté", {
    amendementParentId: A[0].id,
    amendementParent: parent7,
    auteurLibelle: "le Gouvernement",
  }),
  amd(72, "Adopté", {
    amendementParentId: A[0].id,
    amendementParent: parent7,
    auteurLibelle: "Alex Fictif",
  }),
];
s4243.amendements = [
  { ...A[0], defense: debats[0] },
  { ...A[1], amendementParentId: A[0].id, amendementParent: parent7 },
];
R["/api/v1/lobbying/amendements/" + A[0].uid] = { data: { ...J.origine.data, uid: A[0].uid } };
// Dossier : loi appliquée par des mesures, pétitions, textes repris.
const repris = (i, x = {}) => ({
  uid: "DLR5L16NEXEMPLE" + i,
  titre: "Proposition de loi fictive n° " + i + " en faveur des potagers",
  legislature: 16,
  dateDepot: "2023-04-0" + (1 + i),
  etat: i % 2 ? "depose" : "en_cours",
  relation: i < 2 ? "reprend" : "en_partie",
  partRetrouvee: 0.87 - i / 10,
  partReprise: 0.4,
  auteur: {
    slug: "alex-fictif",
    nom: "Alex Fictif",
    groupe: { slug: "exe", nom: "EXE", couleur: "#7E57C2" },
  },
  ...x,
});
const res2 = dossier.resumeIA + " Il modifie l'article 1er de la loi fictive des jardins.";
Object.assign(dossier, {
  resumeIA: res2,
  renvoisResume: rv(res2, "article 1er de la loi fictive des jardins"),
  application: { ...J.appDossier, numero: "2026-9999" },
  petitions: [
    {
      chambre: "assemblee",
      numero: 9001,
      titre: "Pour des bancs dans tous les jardins publics (exemple)",
      signatures: 12345,
    },
  ],
  petitionsVisant: J.visant,
  reprend: Array.from({ length: 7 }, (_, i) => repris(i)),
  reprisPar: [repris(8, { relation: "reprend", partRetrouvee: 0.92, auteur: null })],
  amendements: [A[0], sous[0], sous[1], ...A.slice(1)].map(({ dossier: _, ...a }) => a),
  amendementsCount: 6,
});
R[`/api/v1/dossiers/${D1.uid}/application`] = J.mesures;
R[`/api/v1/dossiers/${D1.uid}/amendements`] = (q) => {
  const T = dossier.amendements;
  const g = (k) => q.get(k);
  if (g("parentId")) return page(T.filter((a) => a.amendementParentId === g("parentId")));
  if (g("discussionCommune") || g("discussionIdentique")) return page([A[0], A[1], A[2]]);
  return page(
    T.filter(
      (a) =>
        (!g("amendement") || a.uid === g("amendement")) && (!g("sort") || a.sort === g("sort")),
    ),
  );
};
export default R;
