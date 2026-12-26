// Données FICTIVES (textes, personnes, organismes inventés) des fiches sujet, groupe, commission, réunion, gouvernement, lobbyiste.
const { contexteGouvernementalExemple: CTX } = await import("../../../../../packages/screens/src/shared/contexte-gouvernemental/fixtures.ts");
const L =
  "Texte fictif écrit pour comparer deux mises en page : il ne reprend aucun propos réel et ne désigne personne.";
const LL =
  L +
  " Les jardins partagés d'Exemple-sur-Mer y servent de prétexte, avec des longueurs de phrases vraisemblables pour remplir les blocs.";
const pg = (data, total = data.length, limit = 20, page = 1) => {
  const m = {
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    hasNext: page * limit < total,
    hasPrev: page > 1,
  };
  return { data, meta: m, pagination: m };
};
const R = {};
// ---- Sujet
const lien = (i, fam, titre, src) => ({
  id: fam + i,
  famille: fam,
  titre,
  url: "https://example.org/" + fam + i,
  source: "exemple",
  sourceLabel: src,
  datePublication: null,
  ordre: i,
});
const pas = (code, label, chambre, status, outcome, date, detail = null) => ({
  code,
  label,
  chambre,
  status,
  outcome,
  date,
  detail,
});
const sujet = (slug, x) => ({
  id: slug,
  slug,
  label: "Réforme des jardins partagés (exemple)",
  description: "Sujet fictif : ouvrir les jardins partagés au public chaque samedi.",
  category: "Environnement",
  dossierCount: 2,
  scrutinCount: 46,
  matchMethod: "cross_ref",
  status: "promulgue",
  dateDebut: "2026-01-15T00:00:00.000Z",
  dateFin: "2026-07-02T00:00:00.000Z",
  dateDernierVote: "2026-05-20T00:00:00.000Z",
  featured: false,
  featuredOrder: 0,
  createdAt: "2026-01-16T00:00:00.000Z",
  resume: LL + " " + L,
  enjeux: LL,
  liens: {
    construction: [
      "Étude d'impact (exemple)",
      "Rapport de la commission des affaires fictives sur le projet de loi relatif aux jardins partagés",
      "Avis d'exemple",
      "Texte déposé",
      "Texte de la commission",
      "Texte adopté n° 42",
      "Rapport d'exemple n° 2",
    ].map((t, i) => lien(i, "construction", t, i % 2 ? "Sénat" : "Assemblée nationale")),
    contexte: ["Les jardins partagés en France (exemple)", "Dossier de référence fictif"].map(
      (t, i) => lien(i, "contexte", t, "Vie publique"),
    ),
  },
  gouvernement: CTX,
  ...x,
});
const dos = (slug) => [
  {
    id: "a4d1",
    uid: "DLR5L17NA4EX1",
    titre: "relatif aux jardins partagés d'Exemple-sur-Mer",
    titreCourt: null,
    chambre: "assemblee",
    procedureCode: null,
    procedureLibelle: "Projet de loi",
    urlAN: "https://example.org/an",
    urlSenat: null,
    etat: slug.endsWith("en-cours") ? "en_cours" : "promulgue",
    dateDepot: "2026-01-15T00:00:00.000Z",
    dateAdoption: "2026-05-20T00:00:00.000Z",
    loiNumero: slug.endsWith("en-cours") ? null : "2026-999",
    loiTitre: slug.endsWith("en-cours") ? null : "relative aux jardins partagés d'Exemple-sur-Mer",
    loiDateJO: slug.endsWith("en-cours") ? null : "2026-07-02T00:00:00.000Z",
    urlLegifrance: slug.endsWith("en-cours") ? null : "https://example.org/legifrance",
    urlJournalOfficiel: slug.endsWith("en-cours") ? null : "https://example.org/jo",
    scrutinCount: 30,
    legislativeSteps: [
      pas("DEPOT", "Dépôt", "assemblee", "done", null, "2026-01-15T00:00:00.000Z"),
      pas(
        "AN1",
        "1re lecture",
        "assemblee",
        "done",
        "adopted_modified",
        "2026-03-12T00:00:00.000Z",
        "Texte adopté n° 42",
      ),
      pas("SN1", "1re lecture", "senat", "done", "rejected", "2026-04-14T00:00:00.000Z"),
      pas(
        "CMP",
        "CMP",
        "both",
        slug.endsWith("en-cours") ? "active" : "done",
        slug.endsWith("en-cours") ? null : "cmp_accord",
        "2026-05-05T00:00:00.000Z",
      ),
      pas(
        "ADOPT_DEF",
        "Adoption définitive",
        "both",
        slug.endsWith("en-cours") ? "pending" : "done",
        slug.endsWith("en-cours") ? null : "adopted_definitive",
        slug.endsWith("en-cours") ? null : "2026-05-20T00:00:00.000Z",
      ),
      pas(
        "PROMULGATION",
        "Promulgation",
        "both",
        slug.endsWith("en-cours") ? "pending" : "done",
        slug.endsWith("en-cours") ? null : "adopted",
        slug.endsWith("en-cours") ? null : "2026-07-02T00:00:00.000Z",
      ),
    ],
  },
  {
    id: "a4d2",
    uid: "SENAT-A4EX2",
    titre:
      "Projet de loi relatif aux jardins partagés, texte transmis au Sénat par l'Assemblée nationale en première lecture",
    titreCourt: null,
    chambre: "senat",
    procedureCode: null,
    procedureLibelle: "Projet de loi",
    urlAN: null,
    urlSenat: "https://example.org/senat",
    etat: "adopte",
    dateDepot: "2026-03-15T00:00:00.000Z",
    dateAdoption: "2026-04-14T00:00:00.000Z",
    loiNumero: null,
    loiTitre: null,
    loiDateJO: null,
    urlLegifrance: null,
    urlJournalOfficiel: null,
    scrutinCount: 16,
    legislativeSteps: [],
  },
];
const scr = (i, x = {}) => ({
  id: "a4s" + i,
  numero: 5000 + i,
  chambre: i % 3 === 2 ? "senat" : "assemblee",
  session: i % 3 === 2 ? "2025" : "17",
  legislature: i % 3 === 2 ? null : 17,
  date: `2026-0${5 - (i > 9) * 1}-${String(20 - (i % 10)).padStart(2, "0")}T14:00:00.000Z`,
  titre: [
    "l'ensemble du projet de loi relatif aux jardins partagés d'Exemple-sur-Mer (première lecture)",
    "l'amendement n° " +
      (7 + i) +
      " de Mme Exemple à l'article 2 du projet de loi relatif aux jardins partagés",
    "l'article 3 du projet de loi relatif aux jardins partagés",
  ][i % 3],
  typeVote: i ? "ordinaire" : "solennel",
  natureVote: ["ensemble", "amendement", "article"][i % 3],
  sort: i % 2 ? "rejete" : "adopte",
  nombrePour: i % 2 ? 90 + i : 280 - i,
  nombreContre: i % 2 ? 160 : 140,
  nombreAbstention: 10 + i,
  nombreVotants: 310,
  tags: ["environnement"],
  importance: i ? 1 : 5,
  ...x,
});
const S = Array.from({ length: 46 }, (_, i) => scr(i));
const listeS = (p) => {
  let d = S;
  if (p.get("chambre")) d = d.filter((s) => s.chambre === p.get("chambre"));
  if (p.get("nature")) d = d.filter((s) => s.natureVote === p.get("nature"));
  const n = +(p.get("limit") ?? 20),
    k = +(p.get("page") ?? 1);
  return pg(d.slice((k - 1) * n, k * n), d.length, n, k);
};
const COUL = [
  ["EXE", "#7E57C2"],
  ["TST", "#26A69A"],
  ["FIC", "#0D378A"],
  ["MOD", "#FF8080"],
  ["ESS", "#00C000"],
  ["GAB", "#FF9900"],
  ["PRO", "#CC2443"],
];
const statsG = COUL.flatMap(([nom, couleur], i) => [
  {
    nom,
    slug: nom.toLowerCase(),
    couleur,
    chambre: "assemblee",
    votes: { pour: 30 - i, contre: 4 + i, abstention: 2, absent: 3 },
    amendements: [42, 31, 18, 9, 4, 1, 0][i],
  },
  ...(i < 3
    ? [
        {
          nom: nom + "-S",
          slug: nom.toLowerCase() + "-s",
          couleur,
          chambre: "senat",
          votes: { pour: 10, contre: 4, abstention: 2, absent: 3 },
          amendements: [12, 5, 0][i],
        },
      ]
    : []),
]);
for (const slug of ["a4-jardins", "a4-jardins-en-cours"]) {
  const b = "/api/v1/sujets/" + slug;
  const ec = slug.endsWith("en-cours");
  R[b] = { data: sujet(slug, ec ? { status: "en_cours", dateFin: null, gouvernement: null } : {}) };
  R[b + "/dossiers"] = pg(dos(slug), 2, 50);
  R[b + "/scrutins"] = listeS;
  R[b + "/stats"] = {
    data: statsG,
    groupeAmendementDescriptions: { "exe-assemblee": LL, "tst-assemblee": L, "exe-s-senat": L },
  };
  R[b + "/chronologie"] = {
    data: [
      ["2026-02-10T09:30:00.000Z", "commission"],
      ["2026-03-11T15:00:00.000Z", "seance"],
      ["2026-03-12T21:30:00.000Z", "seance"],
      ["2026-04-14T14:30:00.000Z", "seance"],
    ].map(([date, type], i) => ({
      uid: "A4ETAPE" + i,
      textes: [
        {
          uid: "DLR5L17NA4EX1",
          titre: "Projet de loi relatif aux jardins partagés d'Exemple-sur-Mer",
        },
      ],
      type,
      date,
      chambre: i === 3 ? "senat" : "assemblee",
      commission:
        type === "commission"
          ? { slug: "a4-commission", nom: "Commission des affaires fictives" }
          : null,
      nbPrises: 120 + i * 37,
      nbAvis: type === "commission" ? 18 : null,
      consultable: i !== 3,
      scrutins: i === 2 ? S.slice(0, 3) : [],
    })),
  };
  R[b + "/documents-lies"] = {
    data: [
      {
        uid: "DLR5L17NA4EX9",
        titre: "Rapport d'information sur l'application de la loi relative aux jardins partagés",
        procedureLibelle: "Rapport d'information",
        chambre: "assemblee",
        dateDepot: "2026-10-02T00:00:00.000Z",
        loiRef: "2026-999",
      },
    ],
  };
  R[b + "/presse"] = {
    data: Array.from({ length: 6 }, (_, i) => ({
      titre: [
        "Les jardins partagés ouvrent le samedi : ce qui change pour les visiteurs (article fictif)",
        "Un potager d'exemple au Parlement",
      ][i % 2],
      media: "Le Journal d'Exemple",
      url: "https://example.org/presse" + i,
      date: `2026-07-0${i + 1}T08:00:00.000Z`,
    })),
  };
}
// ---- Groupe
const PRE = [
    "Camille",
    "Dominique",
    "Alex",
    "Charlie",
    "Sasha",
    "Morgan",
    "Lou",
    "Eden",
    "Andréa",
    "Noa",
    "Maxence",
  ],
  NOMS = ["Exemple", "Modèle", "Fictif", "Specimen", "Démonstration", "Prototype", "Gabarit"];
const mem = (i, ch) => ({
  id: "a4m" + i,
  slug: "a4-membre-" + i,
  nom: NOMS[i % 7] + (i > 6 ? "-" + NOMS[(i * 3 + 1) % 7] : ""),
  prenom: PRE[i % 11],
  photoUrl: null,
  circonscription:
    i === 4
      ? null
      : {
          departement: ["Ain", "Exemple-Maritime", "Paris"][i % 3],
          numero: ch === "senat" ? 0 : (i % 9) + 1,
          nom: "Circonscription fictive",
        },
  statsPresence: i === 5 ? null : 35 + ((i * 7) % 60),
  statsPresenceSolennel: i === 5 ? null : 50 + ((i * 7) % 50),
  statsLoyaute: i === 3 ? null : 80 + ((i * 3) % 20),
});
const grp = (nom, couleur, ch = "assemblee") => ({
  id: "a4g" + nom,
  slug: nom.toLowerCase(),
  nom,
  nomComplet: "Groupe d'exemple " + nom,
  couleur,
  position: "centre",
  logoUrl: null,
});
const THEM = [
  ["budget", 98, 120],
  ["santé", 92, 80],
  ["environnement", 88, 64],
  ["justice", 81, 45],
  ["social", 74, 40],
  ["éducation", 95, 30],
  ["agriculture", 67, 22],
  ["culture", 90, 12],
  ["europe", 85, 9],
  ["travail", 79, 4],
  ["immigration", 50, 2],
];
for (const [ch, slug] of [
  ["assemblee", "a4exe"],
  ["senat", "a4exs"],
]) {
  const b = `/api/v1/groupes/${ch}/${slug}`;
  const sen = ch === "senat";
  R[b] = {
    data: {
      ...grp(sen ? "EXS" : "EXE", "#7E57C2"),
      slug,
      chambre: ch,
      legislature: sen ? null : 17,
      session: sen ? "2025" : null,
      sessionCourante: true,
      nomComplet: "Ensemble des exemples pour les jardins partagés",
      ordre: 1,
      actif: true,
      membresCount: 23,
      membresActifsCount: 23,
      rang: sen ? 2 : 1,
      totalGroupes: 8,
      totauxAmendements: 12345,
      membres: Array.from({ length: 23 }, (_, i) => mem(i, ch)),
      stats: {
        presenceMoyenne: 42,
        presenceSolennelMoyenne: 88,
        loyauteMoyenne: 94,
        participationMoyenne: 42,
      },
    },
  };
  R[b + "/votes"] = {
    data: {
      totalVotes: 9000,
      positions: { pour: 4120, contre: 2875, abstention: 310, absent: 1695 },
      tauxParticipation: 81,
      cohesionMoyenne: 93,
      scrutinsRecents: S.slice(0, 10).map((x, i) => ({
        id: x.id,
        numero: x.numero,
        titre: x.titre,
        date: x.date,
        sort: x.sort,
        typeVote: x.typeVote,
        session: x.session,
        nombrePour: x.nombrePour,
        nombreContre: x.nombreContre,
        nombreAbstention: x.nombreAbstention,
        groupeVotes: {
          pour: [20, 3, 1][i % 3],
          contre: [1, 18, 2][i % 3],
          abstention: [0, 1, 15][i % 3],
          absent: 2,
        },
        totalGroupeVotes: 23,
        positionMajoritaire: ["pour", "contre", "abstention"][i % 3],
        cohesion: 95 - i,
      })),
    },
  };
  R[b + "/alliances"] = {
    data: {
      groupeId: "a4gEXE",
      groupeNom: "EXE",
      groupeCouleur: "#7E57C2",
      allies: COUL.slice(1, 4).map(([n, c], i) => ({
        groupe: grp(n, c),
        tauxAccord: 88 - i * 9,
        votesCommuns: 880 - i * 90,
        votesTotaux: 1000,
      })),
      neutres: [],
      opposes: COUL.slice(4, 6).map(([n, c], i) => ({
        groupe: grp(n, c),
        tauxAccord: 35 - i * 9,
        votesCommuns: 350 - i * 90,
        votesTotaux: 1000,
      })),
      calculatedAt: null,
    },
  };
  R[b + "/thematiques"] = {
    data: {
      groupeId: "a4gEXE",
      groupeNom: "EXE",
      groupeCouleur: "#7E57C2",
      thematiques: THEM.map(([thematique, cohesion, n]) => ({
        thematique,
        position: 10,
        cohesion,
        votesTotaux: n,
        votesPour: n - 2,
        votesContre: 1,
        votesAbstention: 1,
      })),
      calculatedAt: null,
    },
  };
}
// ---- Commission
const parl = (i, ch = "assemblee") => ({
  id: "a4p" + i,
  slug: "a4-membre-" + i,
  nom: NOMS[i % 7] + (i > 6 ? "-" + NOMS[(i * 3 + 1) % 7] : ""),
  prenom: PRE[i % 11],
  photoUrl: null,
  chambre: ch,
  groupe:
    i === 5
      ? null
      : { nom: COUL[i % 7][0], couleur: COUL[i % 7][1], slug: COUL[i % 7][0].toLowerCase() },
});
const QUAL = [
  "Présidente",
  "Vice-président",
  "Vice-présidente",
  "Secrétaire",
  "Rapporteur général",
  "Membre",
  "Membre",
  null,
];
const mini = (s) => ({
  id: s.id,
  numero: s.numero,
  titre: s.titre,
  sort: s.sort,
  chambre: s.chambre,
  session: s.session,
  nombrePour: s.nombrePour,
  nombreContre: s.nombreContre,
  nombreAbstention: s.nombreAbstention,
  dossier: null,
});
const DOSR = {
  id: "a4d1",
  uid: "DLR5L17NA4EX1",
  titre: "relatif aux jardins partagés d'Exemple-sur-Mer",
  titreCourt: null,
  procedureLibelle: "Projet de loi",
};
const reu = (i, an, x = {}) => ({
  id: "a4r" + an + i,
  uid: "RUANRA4" + an + "N" + i,
  dateDebut: `${an}-0${1 + (i % 6)}-${String(10 + (i % 15))}T0${8 + (i % 2)}:30:00.000Z`,
  dateFin: i % 3 === 2 ? null : `${an}-0${1 + (i % 6)}-${String(10 + (i % 15))}T12:00:00.000Z`,
  lieu: i % 4 === 3 ? null : "Salle 6242 – Palais d'exemple, 2e étage",
  odjResume: null,
  odjComplet: [
    "- Audition d'une personne fictive sur l'entretien des jardins partagés d'Exemple-sur-Mer, puis débat\n- Examen du projet de loi d'exemple (première lecture) ;\n- Nomination d'un rapporteur\n- Questions diverses\n- Désignation d'une mission d'information",
    "- Suite de l'examen du projet de loi relatif aux jardins partagés",
    null,
  ][i % 3],
  etat: "confirme",
  captationVideo: i % 2 === 0,
  urlVideo: i % 2 === 0 ? "https://example.org/video" + i : null,
  compteRenduRef: i % 2 === 0 ? "CRCANRA4" + i : null,
  nbParticipants: i % 3 === 0 ? 42 : undefined,
  ...x,
});
const com = (slug, x) => ({
  id: slug,
  uid: slug,
  slug,
  chambre: "assemblee",
  type: "permanente",
  nom: "Commission des jardins partagés, de l'environnement et des potagers d'exemple",
  nomCourt: "Jardins partagés",
  dateDebut: "2024-07-18T00:00:00.000Z",
  dateFin: null,
  actif: true,
  nbMembres: 24,
  nbReunions: 45,
  nbDossiers: 23,
  nbPetitions: 0,
  membres: Array.from({ length: 24 }, (_, i) => ({
    qualite: QUAL[i] ?? "Membre",
    parlementaire: parl(i),
  })),
  anciensMembres: [30, 31, 32].map((i) => ({
    qualite: i === 30 ? "Vice-président" : "Membre",
    dateDebut: "2024-07-18T00:00:00.000Z",
    dateFin: "2025-01-10T00:00:00.000Z",
    parlementaire: parl(i),
  })),
  prochainesReunions: [reu(0, 2027), reu(1, 2027), reu(2, 2027)],
  ...x,
});
const SEANCE = {
  scrutins: [...S.slice(0, 5).map((s) => ({ ...mini(s), dossier: DOSR })), mini(S[6])],
};
for (const [slug, x] of [
  ["a4-commission", {}],
  [
    "a4-hemicycle",
    {
      type: "hemicycle",
      chambre: "senat",
      nom: "Séance publique d'exemple",
      membres: [],
      anciensMembres: [],
      nbDossiers: 0,
      nbMembres: 0,
    },
  ],
]) {
  const b = "/api/v1/commissions/" + slug;
  const h = slug.endsWith("cycle");
  R[b] = { data: com(slug, x) };
  const RR = Array.from({ length: 45 }, (_, i) => reu(i, 2026, h && i % 2 === 0 ? SEANCE : {}));
  R[b + "/reunions"] = (p) => {
    const n = +(p.get("limit") ?? 20),
      k = +(p.get("page") ?? 1);
    return pg(RR.slice((k - 1) * n, k * n), 45, n, k);
  };
  const DD = Array.from({ length: 23 }, (_, i) => ({
    uid: "DLR5L17NA4C" + i,
    titre: [
      "relatif aux jardins partagés d'Exemple-sur-Mer",
      "Proposition de loi visant à ouvrir les potagers d'exemple au public le samedi et à en simplifier l'entretien par les communes, texte fictif au titre long",
      "visant à protéger les haies",
    ][i % 3],
    titreCourt: null,
    etat: ["en_cours", "promulgue", "adopte", "rejete"][i % 4],
    dateDepot: "2026-01-15T00:00:00.000Z",
    urlAN: null,
    urlSenat: null,
    procedureLibelle: ["Projet de loi", "Proposition de loi ordinaire", "Proposition de loi"][
      i % 3
    ],
    loiNumero: i % 4 === 1 ? "2026-999" : null,
    nbScrutins: (i % 3) * 4,
    nbAmendements: (i % 5) * 31,
    role: i % 3 === 1 ? "avis" : "fond",
  }));
  R[b + "/dossiers"] = (p) => {
    let d = DD;
    if (p.get("role")) d = d.filter((z) => z.role === p.get("role"));
    if (p.get("etat")) d = d.filter((z) => z.etat === p.get("etat"));
    const n = +(p.get("limit") ?? 20),
      k = +(p.get("page") ?? 1);
    return pg(d.slice((k - 1) * n, k * n), d.length, n, k);
  };
}
// ---- Réunion et séance
const VT = [
  "l'amendement n° I-200 de Mme Exemple à l'article 3 du projet de loi relatif aux jardins partagés (première lecture).",
  "les amendements identiques n° 12, n° 48 et n° 51 à l'article 4 du projet de loi relatif aux jardins partagés (première lecture).",
  "la motion de rejet préalable, déposée par Mme Exemple, du projet de loi relatif aux jardins partagés.",
  "l'ensemble du projet de loi relatif aux jardins partagés (première lecture).",
];
const VS = Array.from({ length: 6 }, (_, i) => ({
  id: "a4v" + i,
  numero: 7000 + i,
  titre: VT[i % 4],
  date: "2026-05-12T00:00:00.000Z",
  sort: i % 3 === 1 ? "adopte" : "rejete",
  chambre: "assemblee",
  session: "17",
  nombrePour: 98 + i * 31,
  nombreContre: 212 - i * 17,
  nombreAbstention: i * 3,
}));
const DOSD = {
  uid: "DLR5L17NA4EX1",
  titre: "Projet de loi relatif aux jardins partagés d'Exemple-sur-Mer",
};
const TYPES = [
  "intervention",
  "intervention",
  "interruption",
  "question",
  "intervention",
  "reponse_gouvernement",
  "interruption",
  "explication_vote",
  "intervention",
];
const DITS = [
  "La parole est à Mme Camille Exemple, pour soutenir l'amendement n° 200.",
  LL,
  "Très bien ! C'est tout le jardin qui parle.",
  LL + " " + LL + " " + LL,
  L,
  "L'avis est défavorable.",
];
const PRISES = Array.from({ length: 64 }, (_, i) => {
  const pres = i % 4 === 0;
  const t = pres ? "intervention" : TYPES[i % 9];
  const blocs = Math.floor(i / 8);
  return {
    id: "a4i" + i,
    type: t,
    contenu:
      i % 16 === 12
        ? "Voici le résultat du scrutin : l'amendement n'est pas adopté."
        : pres
          ? DITS[0]
          : t === "interruption"
            ? DITS[2]
            : DITS[1 + (i % 2) * 2],
    hasMore: i === 3,
    date: "2026-05-12T15:00:00.000Z",
    ordre: i + 1,
    sourceUrl: "https://example.org/cr#par_" + i,
    orateurNom: "Exemple",
    orateurPrenom: "Camille",
    orateurQualite: pres
      ? "présidente"
      : i % 9 === 5
        ? "ministre d'exemple chargé des jardins"
        : null,
    orateurGroupe: i % 10 === 7 ? "EXE" : null,
    estPresidence: pres,
    articleVise: blocs === 0 ? null : String(blocs),
    amendementsVises: blocs > 1 ? [String(100 + blocs)] : null,
    texteNumero: "512",
    dossier: blocs === 0 ? null : DOSD,
    scrutinIds: i % 16 === 11 ? ["a4v" + Math.floor(i / 16)] : [],
    parlementaire: i % 10 === 7 ? null : parl(pres ? Math.floor(i / 32) : i % 9),
  };
});
const reunionD = (uid, x) => ({
  id: uid,
  uid,
  type: "commission",
  dateDebut: "2026-05-12T15:00:00.000Z",
  dateFin: "2026-05-12T18:00:00.000Z",
  lieu: "Salle 6242 – Palais d'exemple",
  etat: "confirme",
  odjResume: null,
  odjComplet:
    "- Audition d'une personne fictive sur l'entretien des jardins partagés\n- Examen du projet de loi d'exemple\n- Questions diverses",
  captationVideo: true,
  urlVideo: "https://example.org/video",
  compteRenduRef: null,
  compteRenduUrl: "https://example.org/cr",
  commission: {
    id: "c1",
    slug: "a4-commission",
    nom: "Commission des jardins partagés, de l'environnement et des potagers d'exemple",
    nomCourt: "Jardins",
    chambre: "assemblee",
    type: "permanente",
  },
  participants: Array.from({ length: 14 }, (_, i) => ({
    presence: "present",
    parlementaire: parl(i),
  })),
  nbInterventions: 64,
  scrutins: [],
  sommaire: [],
  votesDuJour: false,
  seanceCanonique: null,
  avisCommission: Array.from({ length: 7 }, (_, i) => ({
    id: "av" + i,
    numero: String(12 + i),
    position: ["Avis favorable", "Avis défavorable", "Retiré"][i % 3],
    sens: ["favorable", "defavorable", "autre"][i % 3],
    place: i % 2 ? "Après l'article 4" : "Article " + (i + 1),
    auteur: i === 4 ? null : "Mme " + parl(i).nom,
    groupe: i === 5 ? null : "EXE",
    ordre: i,
    amendement: null,
  })),
  ...x,
});
const DOSS = (i) => ({
  id: "a4d" + i,
  uid: "DLR5L17NA4EX" + i,
  titre: [
    "Projet de loi relatif aux jardins partagés d'Exemple-sur-Mer",
    "Proposition de loi visant à protéger les haies d'exemple",
  ][i % 2],
  procedureLibelle: "Projet de loi",
});
for (const [uid, x] of [
  ["a4-reunion", {}],
  ["a4-reunion-simple", { nbInterventions: 0, avisCommission: [], compteRenduUrl: null }],
  [
    "a4-seance",
    {
      type: "seance",
      lieu: null,
      odjComplet: null,
      participants: [],
      avisCommission: [],
      scrutins: VS,
      sommaire: [
        {
          cle: "p0",
          source: "annonce",
          titre: "Questions d'exemple au Gouvernement",
          ordre: 1,
          dossiers: [],
          nbPrises: 8,
          scrutins: [],
        },
        {
          cle: "p1",
          source: "annonce",
          titre:
            "Suite de la discussion, après engagement de la procédure accélérée, du projet de loi relatif aux jardins partagés d'Exemple-sur-Mer",
          ordre: 9,
          dossiers: [DOSS(0)],
          nbPrises: 48,
          scrutins: VS.slice(0, 5),
        },
        {
          cle: "p2",
          source: "annonce",
          titre: "Discussion d'une proposition de loi visant à protéger les haies d'exemple",
          ordre: 57,
          dossiers: [DOSS(1)],
          nbPrises: 8,
          scrutins: VS.slice(5),
        },
      ],
    },
  ],
]) {
  const b = "/api/v1/agenda/" + uid;
  R[b] = { data: reunionD(uid, x) };
  R[b + "/debat"] = (p) => {
    let d = PRISES;
    if (p.get("parlementaire"))
      d = d.filter((z) => z.parlementaire?.slug === p.get("parlementaire"));
    const n = +(p.get("limit") ?? 50),
      k = +(p.get("page") ?? 1);
    return pg(d.slice((k - 1) * n, k * n), d.length, n, k);
  };
}
R["/api/v1/parlementaires/a4-membre-1/votes"] = (p) =>
  pg(
    VS.slice(0, 4).map((s, i) => ({
      id: "vo" + i,
      position: ["pour", "contre", "abstention", "absent"][i],
      groupePosition: i === 1 ? "pour" : ["pour", "contre", "abstention", "pour"][i],
      scrutin: { ...s, dossier: null },
    })),
    4,
    100,
    1,
  );
// ---- Gouvernement
const pers = (i, x = {}) => ({
  slug: "a4-ministre-" + i,
  acteurUid: "PA4" + i,
  civilite: i % 2 ? "M." : "Mme",
  prenom: PRE[i % 11],
  nom: NOMS[i % 7] + (i > 6 ? "-" + NOMS[(i * 3 + 1) % 7] : ""),
  parlementaire:
    i % 3 === 2
      ? null
      : { slug: "a4-membre-" + i, chambre: i % 5 === 4 ? "senat" : "assemblee", photoUrl: null },
  photo: null,
  ...x,
});
const DOM = [
  ["premier-ministre", "Premier ministre"],
  ["economie", "Économie, finances et entreprises"],
  ["defense", "Armées et anciens combattants"],
  ["interieur", "Intérieur et outre-mer"],
  ["justice", "Justice"],
  ["environnement", "Écologie, énergie et transports"],
  ["agriculture", "Agriculture et alimentation"],
].map(([cle, libelle]) => ({ cle, libelle }));
const POR = [
  [
    "Économie et finances",
    "economie",
    "Ministère de l'économie, des finances et des jardins d'exemple",
  ],
  ["Armées", "defense", "Ministère des armées et des anciens combattants"],
  ["Intérieur", "interieur", "Ministère de l'intérieur"],
  ["Justice (garde des sceaux)", "justice", "Ministère de la justice"],
  [
    "Transition écologique",
    "environnement",
    "Ministère de la transition écologique, de la biodiversité et des potagers",
  ],
  ["Agriculture", "agriculture", "Ministère de l'agriculture"],
  ["Comptes publics", "economie", "Ministère délégué chargé des comptes publics"],
  ["Outre-mer", "interieur", "Ministère des outre-mer"],
  ["Transports", "environnement", "Ministère délégué chargé des transports"],
  ["Relations avec le Parlement", null, "Ministère délégué chargé des relations avec le Parlement"],
  ["Mer et pêche", "environnement", "Secrétariat d'État chargé de la mer et de la pêche"],
];
const post = (uid, i, k, x = {}) => ({
  uid,
  organeUid: "PO" + uid,
  qualite:
    k < 6
      ? ["Ministre", "Ministre d'État"][+(k === 2)]
      : k === 10
        ? "Secrétaire d'État"
        : "Ministre déléguée",
  rangProtocolaire: k === 2 ? 10 : k < 6 ? 20 : k === 10 ? 50 : 40,
  intitule: POR[k][2],
  intituleCourt: POR[k][0],
  intituleComplement: null,
  domaine: POR[k][1],
  dateDebut: "2025-09-22",
  dateFin: null,
  datePublication: null,
  membre: pers(i),
  ...x,
});
const gouv = (fin) => [
  {
    ...post("PM800000", 0, 0),
    qualite: "Première ministre",
    rangProtocolaire: 1,
    intitule: "Première ministre",
    intituleCourt: "Première ministre",
    domaine: "premier-ministre",
    dateDebut: "2025-09-10",
    dateFin: fin,
    membre: pers(0),
  },
  ...POR.map((_, k) =>
    post("PM80001" + k, k + 1, k, {
      dateFin: k === 3 || k === 8 ? "2026-02-26" : k === 9 ? "2026-06-10" : fin,
    }),
  ),
  post("PM800030", 20, 3, { dateDebut: "2026-02-27", dateFin: fin }),
  post("PM800031", 9, 7, {
    dateDebut: "2026-02-27",
    dateFin: fin,
    intituleCourt: "Numérique",
    intitule: "Ministère délégué chargé du numérique et des serres connectées",
    domaine: "economie",
    rangProtocolaire: 40,
    qualite: "Ministre délégué",
  }),
  post("PM800032", 22, 8, { dateDebut: "2026-02-27", dateFin: fin }),
  post("PM800033", 23, 9, { dateDebut: "2026-06-11", dateFin: fin }),
];
const proj = (i, x = {}) => ({
  dossier: {
    uid: "DLR5L17NA4P" + i,
    titre: [
      "Projet de loi relatif aux jardins partagés d'Exemple-sur-Mer",
      "Projet de loi de finances des potagers pour 2027",
      "Projet de loi portant diverses dispositions d'adaptation des serres municipales au changement de saison et simplifiant l'entretien des haies d'exemple",
    ][i % 3],
  },
  nature: i % 4 === 1 ? "finances" : "ordinaire",
  stade: ["promulgue", "adopte", "examine", "depose"][i % 4],
  chambreDepot: i % 2 ? "senat" : "assemblee",
  dateDepot: `2026-0${1 + (i % 6)}-1${i % 9}`,
  loi:
    i % 4
      ? null
      : { numero: "2026-10" + i, urlLegifrance: i % 8 ? null : "https://example.org/loi" },
  application: null,
  chefDeFile:
    i === 7
      ? null
      : ((k) => ({
          posteUid: "PM80001" + k,
          intitule: POR[k][2],
          intituleCourt: POR[k][0],
          domaine: POR[k][1],
          membre: pers(k + 1),
        }))(i % 6 === 5 ? 9 : i % 4),
  signatairesConnus: true,
  ...x,
});
const mot = (i, x = {}) => ({
  date: `2026-0${1 + i}-1${i}`,
  alinea: 3,
  premierSignataire: ["Mme Lou Exemple", "M. Sasha Modèle", null][i % 3],
  pour: 250 + i * 7,
  majoriteRequise: 289,
  adoptee: false,
  scrutin: { numero: 5000 + i, chambre: "assemblee", session: "17" },
  engagementDossierUid: "DLR5L17NA4P1",
  engagementIdentifie: true,
  ...x,
});
const comptes = (liste) => {
  const ap = (p) => p.nature === "ratification_ordonnance" || p.nature === "convention";
  const po = liste.filter((p) => !ap(p));
  return {
    total: liste.length,
    portes: po.length,
    parNature: Object.fromEntries(
      [
        "ordinaire",
        "ratification_ordonnance",
        "convention",
        "finances",
        "constitutionnelle",
        "organique",
      ].map((n) => [n, liste.filter((p) => p.nature === n).length]),
    ),
    parStadePortes: Object.fromEntries(
      ["promulgue", "adopte", "examine", "depose"].map((n) => [
        n,
        po.filter((p) => p.stade === n).length,
      ]),
    ),
    liste,
  };
};
const PRJ = [
  ...Array.from({ length: 9 }, (_, i) => proj(i)),
  proj(20, {
    nature: "ratification_ordonnance",
    dossier: {
      uid: "DLR5L17NA4P20",
      titre: "Projet de loi ratifiant l'ordonnance fictive relative aux arrosoirs",
    },
    stade: "depose",
    loi: null,
  }),
  proj(21, {
    nature: "convention",
    dossier: {
      uid: "DLR5L17NA4P21",
      titre: "Projet de loi autorisant l'approbation de la convention fictive sur les graines",
    },
    stade: "promulgue",
  }),
];
const MOT = [
  mot(0),
  mot(1),
  mot(3, { alinea: 2, engagementDossierUid: null, engagementIdentifie: false }),
  mot(4, { engagementDossierUid: null, engagementIdentifie: false }),
  mot(5, {
    alinea: 2,
    adoptee: true,
    pour: 312,
    engagementDossierUid: null,
    engagementIdentifie: false,
  }),
];
const BIL = {
  textes: comptes(PRJ),
  engagements: [
    {
      date: "2026-05-10",
      dossier: { uid: "DLR5L17NA4P1", titre: "Projet de loi de finances des potagers pour 2027" },
      texte: null,
      motions: [],
    },
    {
      date: "2026-03-02",
      dossier: { uid: "DLR5L17NA4P2", titre: "Projet de loi portant diverses dispositions" },
      texte: {
        uid: "DLR5L17NA4P2",
        titre: "Projet de loi portant diverses dispositions d'adaptation des serres municipales",
      },
      motions: [],
    },
    {
      date: "2026-01-09",
      dossier: { uid: "DLR5L17NA4P1", titre: "Projet de loi de finances des potagers pour 2027" },
      texte: null,
      motions: MOT.slice(0, 2),
    },
  ],
  motions: { total: 5, alinea2: 2, alinea3: 3, adoptees: 1, liste: MOT },
};
for (const [slug, x] of [
  ["a4-exemple-ii", {}],
  [
    "a4-exemple-fini",
    {
      nom: "Modèle I",
      enCours: false,
      dateFin: "2026-07-01",
      suivant: { slug: "a4-exemple-ii", nom: "Exemple II" },
    },
  ],
  [
    "a4-exemple-ancien",
    {
      nom: "Ancien",
      dateDebut: "1962-04-14",
      dateFin: "1962-11-28",
      enCours: false,
      couverture: "avant_2017",
      precedent: null,
      suivant: { slug: "a4-exemple-fini", nom: "Modèle I" },
      postes: gouv("1962-11-28")
        .slice(0, 12)
        .map((p) => ({ ...p, dateDebut: "1962-04-14", dateFin: "1962-11-28" })),
      bilan: {
        textes: null,
        engagements: [
          {
            date: "1962-05-02",
            dossier: null,
            texte: { uid: null, titre: "Projet de loi fictif de programme des serres" },
            motions: [mot(0, { date: "1962-05-04", scrutin: null, pour: null })],
          },
        ],
        motions: { total: 1, alinea2: 0, alinea3: 1, adoptees: 0, liste: [] },
      },
    },
  ],
]) {
  const g = {
    uid: "PO" + slug,
    slug,
    nom: "Exemple II",
    numero: 2,
    dateDebut: "2025-09-10",
    dateFin: null,
    enCours: true,
    premierMinistre: pers(0),
    presidence: {
      uid: "POPR",
      civilite: "Mme",
      prenom: "Ariane",
      nom: "Exemple",
      slug: null,
      parlementaire: null,
      photo: null,
    },
    nbPostes: 16,
    nbMembres: 14,
    nbFemmes: 7,
    couverture: "depuis_2017",
    precedent: { slug: "a4-exemple-fini", nom: "Modèle I" },
    suivant: null,
    bilan: BIL,
    ...x,
  };
  g.postes ??= gouv(g.dateFin);
  R["/api/v1/gouvernements/" + slug] = {
    data: g,
    domaines: DOM,
    source: {
      nom: "open data de l’Assemblée nationale (exemple)",
      url: "https://example.org/amo30",
    },
    sourceBilan: { nom: "dossiers législatifs (exemple)", url: "https://example.org/bilan" },
  };
}
// ---- Pétitions, application des lois, questions reçues
const AP = await import("../../../../../packages/screens/src/shared/application-lois/fixtures.ts"),
  PF = await import("../../../../../packages/screens/src/shared/petitions/fixtures.ts");
const COMP = {
  slug: "a4-commission",
  nom: "Commission des jardins partagés, de l'environnement et des potagers d'exemple",
};
const TP = [
  "Pour des bancs à l'ombre dans tous les jardins publics d'Exemple-sur-Mer",
  "Ouverture des potagers municipaux le samedi",
  "Demande de protection des haies d'exemple contre la taille d'été, avec un titre volontairement long pour voir comment il passe à la ligne",
  "Contre la fermeture des serres fictives",
];
const ET = ["examen", "rapporteur", "decision", "rapport", "classement", "seuil_atteint", null];
const pet = (i, x = {}) => ({
  chambre: i % 5 === 4 ? "senat" : "assemblee",
  numero: 9001 + i,
  titre: TP[i % 4] + (i > 3 ? " (" + (i + 1) + ")" : ""),
  extrait: LL,
  signatures: i === 6 ? null : Math.round(480000 / (i * i + 1)),
  datePublication: `2026-0${1 + (i % 9)}-1${i % 9}T00:00:00.000Z`,
  dateLimite: i % 3 === 2 ? "2026-09-30T00:00:00.000Z" : "2027-06-30T00:00:00.000Z",
  statutSource: "ouverte",
  collecte: i % 3 === 2 ? "close" : "ouverte",
  typeSource: i % 5 === 4 ? "Demande de mission de contrôle" : null,
  etape: ET[i % 7],
  etapeDate: ET[i % 7] ? `2026-1${i % 2}-0${1 + (i % 8)}T00:00:00.000Z` : null,
  suivie: i < 9,
  url: "https://example.org/petitions/" + (9001 + i),
  commission: i % 5 === 4 || i === 3 ? null : COMP,
  ...x,
});
const PETS = [
  pet(0, { etape: "examen", etapeDate: "2027-02-10T00:00:00.000Z" }),
  ...Array.from({ length: 44 }, (_, i) => pet(i + 1)),
];
R["/api/v1/petitions"] = (p) => {
  let d = PETS;
  if (p.get("chambre")) d = d.filter((x) => x.chambre === p.get("chambre"));
  if (p.get("commission")) d = d.filter((x) => x.commission?.slug === p.get("commission"));
  if (p.get("collecte")) d = d.filter((x) => x.collecte === p.get("collecte"));
  if (p.get("etape")) d = d.filter((x) => (x.etape ?? "aucune") === p.get("etape"));
  if (p.get("suivies")) d = d.filter((x) => x.suivie);
  if (p.get("search")) d = d.filter((x) => x.titre.includes(p.get("search")));
  const n = +(p.get("limit") ?? 20),
    k = +(p.get("page") ?? 1);
  return pg(d.slice((k - 1) * n, k * n), d.length, n, k);
};
R["/api/v1/petitions/filtres"] = {
  chambres: ["assemblee", "senat"].map((chambre) => ({
    chambre,
    total: PETS.filter((x) => x.chambre === chambre).length,
  })),
  etapes: [...ET.slice(0, 6), "decision_conference", "aucune"].map((etape) => ({
    etape,
    total: PETS.filter((x) => (x.etape ?? "aucune") === etape).length,
  })),
  suivies: 9,
  commissions: [{ ...COMP, total: PETS.filter((x) => x.commission).length }],
};
R["/api/v1/petitions/dernieres-etapes"] = [PETS[0], PETS[2], PETS[4]];
const LONG = [
  LL,
  L + "\n- premier point fictif ;\n- second point fictif.",
  ...Array.from({ length: 7 }, () => LL + " " + L),
].join("\n\n");
const REL = [
  ["2026-03-02", 120],
  ["2026-03-09", 5400],
  ["2026-03-16", 61000],
  ["2026-03-30", 140000],
  ["2026-04-20", 230000],
  ["2026-05-18", 310000],
  ["2026-06-29", 389000],
  ["2026-08-31", 421000],
  ["2026-10-05", 452000],
  ["2026-11-16", 471000],
  ["2026-12-14", 480000],
].map(([date, signatures]) => ({ date, signatures }));
const detP = (p, x) => ({
  ...p,
  texte: LONG,
  texteIncomplet: false,
  legislature: 17,
  commissionSource: null,
  decision: null,
  decisionDate: null,
  updatedAt: "2026-12-20T06:00:00.000Z",
  etapes: [],
  releves: [],
  fichiers: null,
  renvois: [],
  textes: [],
  ...x,
});
const etaP = (type, date, x = {}) => ({
  type,
  date,
  source: "agenda_an",
  rattachement: "numero",
  libelle: "Examen de la pétition n° 9001 (exemple).",
  reunion: { uid: "a4-reunion", dateDebut: date, etat: "confirme", commission: COMP },
  dossier: null,
  ...x,
});
R["/api/v1/petitions/assemblee/9001"] = {
  data: detP(PETS[0], {
    texteIncomplet: true,
    fichiers: { premierFichier: "2026-03-02", dernierFichier: "2026-12-21", sansCompteur: null },
    releves: REL,
    renvois: [{ type: "nom", cle: "Mme Camille Exemple", chemin: "/deputes/a4-membre-0" }],
    textes: [
      {
        dossier: { uid: "DLR5L17NA4EX1", titre: "relatif aux jardins partagés d'Exemple-sur-Mer" },
        sujet: { slug: "a4-jardins", label: "Réforme des jardins partagés (exemple)" },
        cite: null,
        designe: {
          extrait: "nous demandons le retrait du projet de loi sur les jardins partagés",
          provenance: "citation",
        },
      },
      {
        dossier: {
          uid: "SENAT-A4EX2",
          titre: "Projet de loi relatif aux jardins partagés, transmis au Sénat",
        },
        sujet: null,
        cite: "PJL n° 42 (exemple)",
        designe: null,
      },
    ],
    etapes: [
      etaP("examen", "2027-02-10T00:00:00.000Z"),
      etaP("rapporteur", "2026-11-05T00:00:00.000Z", {
        libelle:
          "Nomination de Mme Camille Exemple, rapporteure sur la pétition n° 9001 (exemple).",
        rattachement: "titre_exact",
      }),
      etaP("decision", "2026-10-08T00:00:00.000Z", {
        source: "dossier_an",
        reunion: null,
        libelle:
          "La commission décide d'examiner la pétition (exemple).\n\nVoir https://example.org/dossier",
        dossier: {
          uid: "DLR5L17NA4EX1",
          titre: "Pétition n° 9001 sur les bancs publics (exemple)",
        },
      }),
      etaP("seuil_atteint", null, {
        source: "plateforme",
        rattachement: "plateforme",
        reunion: null,
        libelle: "Seuil de 100 000 signatures atteint (exemple).",
      }),
    ],
  }),
};
R["/api/v1/petitions/senat/9005"] = {
  data: detP(PETS[4], {
    collecte: "close",
    dateLimite: "2026-06-30T00:00:00.000Z",
    legislature: null,
    texte: L,
    fichiers: {
      premierFichier: "2026-01-05",
      dernierFichier: "2026-12-21",
      sansCompteur: { du: "2026-03-02", au: "2026-03-23", fichiers: 4 },
    },
    datePublication: "2026-03-01T00:00:00.000Z",
    releves: [
      ["2026-04-06", 9000],
      ["2026-04-20", 15000],
      ["2026-05-11", 22000],
      ["2026-06-15", 28100],
      ["2026-07-06", 28235],
    ].map(([date, signatures]) => ({ date, signatures })),
  }),
};
R["/api/v1/petitions/assemblee/9007"] = {
  data: detP(PETS[6], { texte: L, signatures: null, etape: null, etapeDate: null }),
};
for (const slug of ["a4-jardins"]) {
  R["/api/v1/sujets/" + slug].data.application = AP.applicationDuDossierExemple({
    dossiers: { assemblee: "DLR5L17NA4EX1", senat: null },
  });
  R["/api/v1/sujets/" + slug].data.petitionsVisant = PF.petitionsVisantExemple;
}
R["/api/v1/commissions/a4-commission"].data.nbPetitions = PETS.filter((x) => x.commission).length;
const natQ = (n, x = {}) => ({
  recues: n,
  parChambre: { assemblee: Math.round(n * 0.7), senat: n - Math.round(n * 0.7) },
  repondues: Math.round(n * 0.6),
  tauxReponse: 71.4,
  tauxReponseCaduquesComprises: 66.7,
  caduques: Math.round(n * 0.06),
  enAttente: Math.round(n * 0.3),
  enAttenteHorsDelai: Math.round(n * 0.24),
  closesSansReponse: { retirees: 2, transformees: 1, finMandat: 1, annulees: 0 },
  delaiMedianJours: n ? 74 : null,
  reponduesDansLesDelais: Math.round(n * 0.25),
  partDansLesDelais: 41.6,
  signalement: {
    signalees: Math.round(n * 0.05),
    repondues: Math.round(n * 0.04),
    reponduesDansLesDixJours: Math.round(n * 0.02),
    delaiMedianJours: n ? 12 : null,
  },
  ...x,
});
const stQ = (e, o, q) => ({
  ecrites: natQ(e),
  orales: natQ(o),
  gouvernement: { recues: q, parChambre: { assemblee: q, senat: 0 } },
  deduites: { nombre: 0, comptees: true },
});
const qst = (i) => ({
  uid: "a4q" + i,
  chambre: i % 3 === 2 ? "senat" : "assemblee",
  nature: ["ecrite", "orale", "gouvernement"][i % 7 === 6 ? 2 : i % 5 === 4 ? 1 : 0],
  legislature: i % 3 === 2 ? null : 17,
  numero: String(100 + i),
  titre: [
    "Entretien des haies d'exemple",
    "Horaires des jardins partagés",
    "Arrosage des serres municipales (question fictive au titre plus long que les autres)",
  ][i % 3],
  rubrique: "jardins",
  dateDepot: `2026-1${i % 2}-0${1 + (i % 9)}`,
  statut: ["en_attente", "repondue", "repondue", "caduque"][i % 4],
  dateCloture: null,
  dateReponse: i % 4 === 1 || i % 4 === 2 ? "2026-12-01" : null,
  delaiJours: i % 4 === 1 || i % 4 === 2 ? 45 + i : null,
  dansLesDelais: i % 4 === 1,
  ministere: "Agriculture",
  groupeSource: "EXE",
  signalee: i === 3,
  poste: null,
  urlSource: "https://example.org/q" + i,
  auteur: {
    ref: null,
    groupeSource: "EXE",
    parlementaire: {
      slug: "a4-membre-" + (i % 11),
      sexe: "F",
      prenom: PRE[i % 11],
      nom: NOMS[i % 7],
      chambre: i % 3 === 2 ? "senat" : "assemblee",
    },
  },
});
const QS = Array.from({ length: 43 }, (_, i) => qst(i)),
  autreQ = R["/api/v1/questions"];
R["/api/v1/questions"] = (p, c) => {
  if (!p.get("membre") && !p.get("poste") && !String(p.get("gouvernement")).startsWith("a4-"))
    return typeof autreQ === "function" ? autreQ(p, c) : (autreQ ?? pg([]));
  let d = QS;
  if (p.get("nature")) d = d.filter((q) => q.nature === p.get("nature"));
  const n = +(p.get("limit") ?? 20),
    k = +(p.get("page") ?? 1);
  return {
    ...pg(d.slice((k - 1) * n, k * n), d.length, n, k),
    parNature: Object.fromEntries(
      ["ecrite", "orale", "gouvernement"].map((x) => [x, QS.filter((q) => q.nature === x).length]),
    ),
    source: { nom: "exemple", url: "https://example.org/q" },
  };
};
for (const slug of ["a4-exemple-ii", "a4-exemple-fini", "a4-exemple-ancien"]) {
  const g = R["/api/v1/gouvernements/" + slug].data,
    anc = slug.endsWith("ancien");
  const ps = g.postes.map((p, k) => ({
    uid: p.uid,
    qualite: p.qualite,
    rangProtocolaire: p.rangProtocolaire,
    intitule: p.intitule,
    intituleCourt: p.intituleCourt,
    domaine: p.domaine,
    dateDebut: p.dateDebut,
    dateFin: p.dateFin,
    membre: p.membre,
    questions: anc ? null : k % 4 === 3 ? stQ(0, 0, 0) : stQ(320 - k * 17, k * 3, 40 - k),
  }));
  const doms = DOM.map((d) => ({
    ...d,
    questions: anc ? null : stQ(500, 40, 60),
    postes: ps.filter((p) => p.domaine === d.cle).map((p) => p.uid),
  }));
  R["/api/v1/gouvernements/" + slug + "/questions"] = {
    data: {
      gouvernement: {
        uid: g.uid,
        slug,
        nom: g.nom,
        dateDebut: g.dateDebut,
        dateFin: g.dateFin,
        enCours: g.enCours,
      },
      couverture: anc ? "avant_2017" : "depuis_2017",
      couvertureQuestions: anc
        ? null
        : {
            etat: slug.endsWith("fini") ? "partielle" : "complete",
            perimetre: slug.endsWith("fini")
              ? "les questions de l'Assemblée d'exemple seulement"
              : null,
          },
      total: anc ? null : stQ(2310, 184, 322),
      domaines: doms,
      postes: ps,
    },
    dateCalcul: "2026-12-24",
    source: { nom: "exemple", url: "https://example.org/q" },
  };
  R["/api/v1/gouvernements/" + slug + "/application-lois"] = anc
    ? {
        ...AP.applicationGouvernementExemple,
        data: {
          ...AP.applicationGouvernementExemple.data,
          application: AP.statsApplicationExemple({ lois: 0, mesuresAttendues: 0 }),
          lois: [],
        },
      }
    : {
        ...AP.applicationGouvernementExemple,
        data: {
          ...AP.applicationGouvernementExemple.data,
          gouvernement: {
            uid: g.uid,
            slug,
            nom: g.nom,
            dateDebut: g.dateDebut,
            dateFin: g.dateFin,
            enCours: g.enCours,
          },
        },
      };
}
// ---- Lobbyiste (l'API n'accepte qu'un UUID)
const ACT = (i) => ({
  id: "a4act" + i,
  description: [
    "[Environnement] Présenter nos propositions sur les jardins partagés et l'entretien des haies d'exemple",
    "Défendre un amendement fictif sur l'ouverture des potagers le samedi, avec une phrase assez longue pour passer à la ligne sur un ordinateur comme sur un téléphone",
    "",
  ][i % 3],
  cible: ["parlementaire", "ministre", "administration", "autorite"][i % 4],
  cibleNom: i % 3 === 2 ? null : "Député, sénateur ou collaborateur parlementaire",
  dateDebut: i === 4 ? null : `2026-0${1 + (i % 8)}-1${i % 9}T00:00:00.000Z`,
  dateFin: null,
  texteVise: null,
  texteViseNom: i % 2 ? null : "Lois, y compris constitutionnelles",
  secteursList:
    i % 3 === 1
      ? [
          { slug: "energie", label: "Énergie" },
          { slug: "agri", label: "Agriculture" },
        ]
      : [],
  ...((d) => ({ depute: d, parlementaire: d }))(
    i % 3 === 0
      ? {
          id: "a4m" + i,
          slug: "a4-membre-" + i,
          nom: NOMS[i % 7],
          prenom: PRE[i % 11],
          chambre: "assemblee",
          photoUrl: null,
          groupe: i === 6 ? null : { nom: "EXE", couleur: "#7E57C2", slug: "exe" },
        }
      : null,
  ),
});
for (const [k, x] of [
  ["01", {}],
  [
    "02",
    {
      nom: "Cabinet Exemple",
      type: "cabinet",
      secteursList: [],
      secteur: null,
      siren: null,
      siteWeb: null,
      adresse: null,
      ville: null,
      codePostal: null,
      budgetAnnuel: null,
      nbLobbyistes: null,
      actions: [],
    },
  ],
]) {
  const id = "a4a40000-0000-4000-8000-0000000000" + k;
  R["/api/v1/lobbying/" + id] = {
    data: {
      id,
      siren: "000000001",
      nom: "Fédération d'exemple des jardins partagés et des potagers municipaux",
      type: "association",
      secteur: "Environnement",
      budgetAnnuel: 1250000,
      nbLobbyistes: 12,
      adresse: "12 rue des Exemples",
      codePostal: "00000",
      ville: "EXEMPLE-SUR-MER",
      siteWeb: "https://exemple.invalid",
      secteursList: [
        { slug: "environnement", label: "Environnement" },
        { slug: "agriculture", label: "Agriculture" },
      ],
      actions: Array.from({ length: 14 }, (_, i) => ACT(i)),
      ...x,
    },
  };
}
// ---- Sénatoriales : tout est inventé (personnes, listes, voix), seuls les noms de départements sont réels
const SEN = "/api/v1/senatoriales/2026";
const CIR = [
  ["01", "Ain", 2, "pourvue"],
  ["03", "Allier", 2, "partielle"],
  ["06", "Alpes-Maritimes", 5, "resultats_attendus"],
  ["13", "Bouches-du-Rhône", 8, "pourvue"],
  ["15", "Cantal", 2, "pourvue"],
  ["2A", "Corse-du-Sud", 1, "second_tour"],
  ["33", "Gironde", 6, "pourvue"],
  ["35", "Ille-et-Vilaine", 4, "pourvue"],
  ["69", "Rhône", 7, "pourvue"],
  ["90", "Territoire de Belfort", 1, "pourvue"],
  ["973", "Guyane", 2, "vote_en_cours"],
  ["977", "Saint-Barthélemy", 1, "pas_ouvert"],
  ["986", "Îles Wallis-et-Futuna", 1, "pourvue"],
  ["987", "Polynésie française", 2, "pas_ouvert"],
  ["997", "Français établis hors de France (Série 2)", 6, "resultats_attendus"],
];
const FAM = [
  ["gauche", "LEXG", "Liste fictive de gauche"],
  ["centre", "LEXC", "Liste fictive du centre"],
  ["droite", "LEXD", "Liste fictive de droite"],
  ["droite_ou_extreme_droite", "LEXS", "Liste fictive de sensibilité d'exemple"],
  ["divers", "LDIV", "Liste fictive divers"],
  ["extreme_droite", "LEXE", "Liste fictive d'extrême droite"],
];
const PROF = [
  "Salariés (Cadres divers)",
  "Professions libérales (Avocats)",
  "Enseignants (Professeurs)",
  "Exploitants agricoles",
  null,
  "Salariés (Retraités)",
  "Fonctionnaires (Collectivités)",
];
const COMM = [
  "Commission fictive des jardins, de la législation et du règlement d'exemple",
  "Commission fictive des finances",
  "Commission fictive des affaires sociales",
  "Commission fictive de la culture",
  null,
];
const GS = COUL.map(([n, c], i) => ({
  slug: "a4-" + n.toLowerCase(),
  nom: [
    "Exemple",
    "Témoin",
    "Fictif et Républicains d'exemple",
    "Modèle",
    "Essai",
    "Gabarit",
    "Prototype",
  ][i],
  nomComplet: "Groupe fictif " + n,
  couleur: c,
  position: "centre",
}));
const cirO = ([d, n]) => ({ departement: d, nom: n });
const persS = (i) => ({
  nom: NOMS[i % 7] + (i > 6 ? "-" + NOMS[(i * 3 + 1) % 7] : ""),
  prenom: PRE[i % 11],
  sexe: i % 3 === 1 ? "F" : "M",
});
const SO = CIR.flatMap((c) => Array.from({ length: c[2] }, () => c)).map((c, i) => {
  const q = persS(i),
    g = i % 17 === 16 ? null : GS[[0, 2, 2, 4, 1, 2, 3, 0, 2, 5, 6][i % 11]],
    prop = c[2] > 2,
    f = FAM[i % 3];
  return {
    mandatId: "a4sm" + i,
    personne: {
      id: "a4sp" + i,
      slug: "a4-senateur-" + i,
      ...q,
      photoUrl: null,
      profession: PROF[i % 7],
      dateNaissance: i === 9 ? null : `${1944 + ((i * 7) % 42)}-0${1 + (i % 9)}-15`,
    },
    groupe: g,
    circonscription: cirO(c),
    commissionPermanente: COMM[i % 5],
    mandat: {
      dateDebut: i % 6 === 4 ? "2024-02-15" : "2020-10-01",
      dateFin: null,
      mandatComplet: i % 6 !== 4,
      dureeMois: i % 6 === 4 ? 31 : 72,
      segments: i % 13 === 7 ? 2 : 1,
      interrompu: i % 13 === 7,
    },
    candidature:
      i % 4 === 3
        ? null
        : {
            circonscription: cirO(c),
            modeScrutin: prop ? "proportionnel" : "majoritaire",
            libelle: prop ? "Liste d'exemple pour " + c[1] : null,
            nuance: f[1],
            nuanceLibelle: f[2],
            famille: f[0],
            ordre: 1 + (i % 4),
            role: "titulaire",
          },
    bilan: {
      presence: i === 5 ? null : [98, 100, 97, 45, 99, 88, 72, 96, 100, 93, 61][i % 11],
      loyaute: i % 17 === 16 ? null : [99, 97, 100, 88, 94, 99][i % 6],
      participation: 90,
      interventions: i === 5 ? null : 20 + ((i * 137) % 1900),
      amendements: (i * 211) % 1500,
      calculatedAt: "2026-09-20T00:00:00.000Z",
    },
  };
});
const triS = {
  groupe: (s) => s.groupe?.nom ?? "zzz",
  commission: (s) => s.commissionPermanente ?? "zzz",
  profession: (s) => s.personne.profession ?? "zzz",
  nom: (s) => s.personne.nom,
  age: (s) => s.personne.dateNaissance ?? "9999",
  presence: (s) => -(s.bilan.presence ?? -1),
  loyaute: (s) => -(s.bilan.loyaute ?? -1),
  amendements: (s) => -(s.bilan.amendements ?? -1),
  interventions: (s) => -(s.bilan.interventions ?? -1),
};
R[SEN + "/sortants"] = (p) => {
  let d = SO;
  if (p.get("departement"))
    d = d.filter((s) => s.circonscription.departement === p.get("departement"));
  if (p.get("groupe")) d = d.filter((s) => (s.groupe?.slug ?? "sans-groupe") === p.get("groupe"));
  const t = triS[p.get("tri")];
  if (t)
    d = [...d].sort((a, b) => {
      const x = t(a),
        y = t(b);
      return x < y ? -1 : x > y ? 1 : 0;
    });
  return { data: d, meta: { total: d.length } };
};
const PG = [
  ...GS,
  { slug: "sans-groupe", nom: "Sans groupe", nomComplet: null, couleur: null, position: null },
]
  .map((g) => ({
    ...g,
    sieges: SO.filter((s) => (s.groupe?.slug ?? "sans-groupe") === g.slug).length,
  }))
  .filter((g) => g.sieges)
  .sort((a, b) => b.sieges - a.sieges)
  .map((g, i) => ({ ...g, siegesSenat: g.sieges * 2 + i * 3 }));
const NC = { "01": 8, "03": 6, "06": 14, 33: 24 };
R[SEN] = {
  scrutin: {
    date: "2026-09-27",
    priseDeFonction: "2026-10-01",
    serie: "2",
    mandatureSortante: 2020,
    mandatureEntrante: 2026,
    nbSieges: 178,
    nbCirconscriptions: 64,
    sources: [
      { label: "Décret de convocation (exemple)", url: "https://example.org/decret" },
      { label: "Code électoral (exemple)", url: "https://example.org/code" },
      { label: "Source fictive sans lien" },
    ],
  },
  sortants: { total: SO.length, mandatComplet: 41, arriveesEnCours: 9, parGroupe: PG },
  circonscriptions: CIR.map((c) => ({
    ...cirO(c),
    nbSieges: c[2],
    nbListes: 4,
    nbCandidats: NC[c[0]] ?? c[2] * 4,
  })),
  candidatures: {
    listes: 60,
    candidats: 1234,
    circonscriptions: 15,
    sortantsCandidats: SO.filter((s) => s.candidature).length,
    sortantsNonCandidats: SO.filter((s) => !s.candidature).length,
    anciensParlementaires: 12,
  },
};
const candS = (i, ordre, x = {}) => ({
  id: "a4c" + i,
  ...persS(i),
  anneeNaissance: 1950 + ((i * 7) % 45),
  profession: [
    "Cadre",
    "Enseignante",
    "Agriculteur",
    "Maire d'Exemple-sur-Mer, ancien conseiller départemental",
    null,
  ][i % 5],
  ordre,
  role: "titulaire",
  sortant: i % 8 === 0,
  personne:
    i % 4 === 0
      ? { slug: "a4-senateur-" + i, chambre: i % 3 ? "senat" : "assemblee", photoUrl: null }
      : null,
  ...x,
});
const listeCS = (c, k) => {
  const f = FAM[k % 5],
    prop = c[2] > 2,
    n = prop ? c[2] + 2 : 1;
  return {
    id: "a4l" + c[0] + k,
    circonscription: cirO(c),
    modeScrutin: prop ? "proportionnel" : "majoritaire",
    libelle: prop
      ? [
          "Rassemblement d'exemple pour les jardins",
          "Ensemble pour les potagers",
          "Union fictive des territoires et des communes d'exemple",
          "Liste Témoin",
          "Les haies d'abord",
        ][k % 5]
      : null,
    nuance: f[1],
    nuanceLibelle: f[2],
    famille: f[0],
    candidats: [
      ...Array.from({ length: n }, (_, j) => candS(k * 9 + j, j + 1)),
      ...(prop ? [] : [candS(k * 9 + 5, 1, { role: "suppleant", sortant: false, personne: null })]),
    ],
  };
};
R[SEN + "/candidats"] = (p) => {
  const c = CIR.find((z) => z[0] === p.get("departement"));
  const d = c ? Array.from({ length: 4 }, (_, k) => listeCS(c, k)) : [];
  return {
    data: d,
    meta: { total: d.length, candidats: d.reduce((a, l) => a + l.candidats.length, 0) },
  };
};
const HO = {
    ouverture: "2026-09-27T08:30:00+02:00",
    cloture: "2026-09-27T11:00:00+02:00",
    ouvertureT2: "2026-09-27T15:30:00+02:00",
    clotureT2: "2026-09-27T17:30:00+02:00",
  },
  HP = {
    ouverture: "2026-09-27T09:00:00+02:00",
    cloture: "2026-09-27T17:30:00+02:00",
    ouvertureT2: null,
    clotureT2: null,
  };
const resume = (c) => ({
  ...cirO(c),
  nbSieges: c[2],
  modeScrutin: c[2] > 2 ? "proportionnel" : "majoritaire",
  statut: c[3],
  secondTour: c[3] === "second_tour" ? "en_cours" : c[3] === "partielle" ? "a_venir" : null,
  sieges: Array.from({ length: c[2] }, (_, k) =>
    c[3] === "pourvue" || (c[3] === "partielle" && k === 0)
      ? { famille: FAM[(k + c[2]) % 4][0], nuance: FAM[(k + c[2]) % 4][1] }
      : null,
  ),
  horaires: c[2] > 2 ? HP : HO,
});
const RES = CIR.map(resume),
  nS = (s) => CIR.filter((c) => c[3] === s).length,
  SA = RES.reduce((a, c) => a + c.sieges.filter(Boolean).length, 0);
R[SEN + "/resultats"] = {
  maintenant: "2026-09-27T19:00:00+02:00",
  verifieA: "2026-09-27T18:58:00+02:00",
  publieA: "2026-09-27T18:50:00+02:00",
  source: "https://example.org/resultats",
  compteurs: {
    ...Object.fromEntries(
      [
        "pas_ouvert",
        "vote_en_cours",
        "resultats_attendus",
        "second_tour",
        "partielle",
        "pourvue",
      ].map((s) => [s, nS(s)]),
    ),
    circonscriptions: 15,
    sieges: 50,
    siegesAttribues: SA,
  },
  circonscriptions: RES,
  hemicycle: {
    avant: {
      gauche: 98,
      centre: 60,
      droite: 160,
      droite_ou_extreme_droite: 6,
      extreme_droite: 4,
      regionaliste: 8,
      divers: 12,
    },
    apres: {
      gauche: 92,
      centre: 55,
      droite: 155,
      droite_ou_extreme_droite: 5,
      extreme_droite: 4,
      regionaliste: 7,
      divers: 11,
      non_attribue: 19,
    },
    total: 348,
    notes: [
      "Note fictive : la famille est celle de la nuance d'exemple attribuée lors de l'élection.",
    ],
  },
  elus: { total: SA, reelus: 12, parlementaires: 4, nouveaux: SA - 16, femmes: 13 },
};
const PA = (n) => ({
  inscrits: n,
  abstentions: Math.round(n * 0.015),
  votants: n - Math.round(n * 0.015),
  blancs: 12,
  nuls: 9,
  exprimes: n - Math.round(n * 0.015) - 21,
});
const tourS = (tour, h, n, lignes) => ({
  tour,
  publieA: `2026-09-27T${h}:00+02:00`,
  verifieA: `2026-09-27T${h}:30+02:00`,
  sourceUrl: "https://example.org/resultats/c",
  participation: PA(n),
  lignes: lignes.sort((a, b) => b.voix - a.voix),
});
const ligP = (c, k, voix, exp, sieges) => {
  const l = listeCS(c, k);
  return {
    sourceUid: "l" + k,
    libelle: l.libelle,
    nuance: l.nuance,
    nuanceLibelle: l.nuanceLibelle,
    famille: l.famille,
    voix,
    pctInscrits: voix / 30,
    pctExprimes: (100 * voix) / exp,
    sieges,
    elu: sieges > 0,
    candidats: l.candidats.map(({ id, ...q }) => ({
      ...q,
      elu: q.ordre <= sieges,
      personne: q.personne && { ...q.personne, actif: true },
    })),
  };
};
const ligM = (c, k, voix, exp, elu) => {
  const l = listeCS(c, k),
    t = l.candidats[0];
  return {
    sourceUid: "m" + k,
    libelle: t.prenom + " " + t.nom,
    nuance: l.nuance,
    nuanceLibelle: l.nuanceLibelle.replace("Liste fictive", "Nuance fictive"),
    famille: l.famille,
    voix,
    pctInscrits: voix / 12,
    pctExprimes: (100 * voix) / exp,
    sieges: null,
    elu,
    candidats: l.candidats.map(({ id, ...q }) => ({
      ...q,
      elu: elu && q.role === "titulaire",
      personne: q.personne && { ...q.personne, actif: true },
    })),
  };
};
const elusDe = (ts) =>
  ts.flatMap((t) =>
    t.lignes.flatMap((l) =>
      l.candidats
        .filter((q) => q.elu)
        .map((q) => ({
          nom: q.nom,
          prenom: q.prenom,
          sexe: q.sexe,
          anneeNaissance: q.anneeNaissance,
          profession: q.profession,
          tour: t.tour,
          liste: l.sieges === null ? null : l.libelle,
          nuance: l.nuance,
          nuanceLibelle: l.nuanceLibelle,
          famille: l.famille,
          parcours: q.sortant ? "reelu" : q.personne ? "parlementaire" : "nouveau",
          personne: q.personne,
          avant: q.personne ? { chambre: q.personne.chambre, enCours: q.sortant } : null,
          slug: q.personne ? null : "a4-elu-" + q.ordre,
          mandatsLocaux: q.personne
            ? null
            : {
                source: "exemple",
                mandats: [
                  { type: "maire", libelle: "Maire d'Exemple-sur-Mer", depuis: "2020-05-25" },
                ],
              },
        })),
    ),
  );
const V33 = [1290, 900, 480, 240],
  C = (d) => CIR.find((c) => c[0] === d);
const T33 = [
  tourS(1, "18:45", 3000, [
    ligP(C("33"), 0, 1290, 2934, 3),
    ligP(C("33"), 1, 900, 2934, 2),
    ligP(C("33"), 2, 480, 2934, 1),
    ligP(C("33"), 3, 240, 2934, 0),
  ]),
];
const T01 = [
  tourS(1, "12:05", 1200, [
    ligM(C("01"), 0, 640, 1161, true),
    ligM(C("01"), 1, 520, 1161, false),
    ligM(C("01"), 2, 410, 1161, false),
    ligM(C("01"), 3, 90, 1161, false),
  ]),
  tourS(2, "18:10", 1200, [ligM(C("01"), 1, 610, 1161, true), ligM(C("01"), 2, 470, 1161, false)]),
];
const T03 = [
  tourS(1, "12:15", 1100, [
    ligM(C("03"), 0, 590, 1062, true),
    ligM(C("03"), 1, 480, 1062, false),
    ligM(C("03"), 2, 300, 1062, false),
  ]),
];
const REP = {
  listes: T33[0].lignes.map((l) => ({
    sourceUid: l.sourceUid,
    libelle: l.libelle,
    famille: l.famille,
    voix: l.voix,
    moyennes: [1, 2, 3, 4, 5, 6].map((d) => Math.round(l.voix / d)),
    sieges: l.sieges,
  })),
  attributions: [
    ["l0", 1],
    ["l1", 1],
    ["l0", 2],
    ["l2", 1],
    ["l1", 2],
    ["l0", 3],
  ].map(([sourceUid, diviseur], i) => ({ sourceUid, diviseur, rang: i + 1 })),
};
for (const c of CIR) {
  const ts = c[0] === "33" ? T33 : c[0] === "01" ? T01 : c[0] === "03" ? T03 : [];
  const r = resume(c);
  if (!ts.length && (c[3] === "pourvue" || c[3] === "partielle")) r.statut = "resultats_attendus";
  R[SEN + "/resultats/" + c[0]] = {
    maintenant: "2026-09-27T19:00:00+02:00",
    source: "https://example.org/resultats",
    circonscription: { ...r, grandsElecteurs: c[2] > 2 ? 3000 : 1200 },
    tours: ts,
    elus: elusDe(ts),
    repartition: c[0] === "33" ? REP : null,
    sortants: SO.filter((s) => s.circonscription.departement === c[0]).map((s, i) => ({
      ...s,
      sort: ts.length ? ["reelu", "battu", "ne_se_representait_pas"][i % 3] : "en_attente",
    })),
  };
}
export default R;
