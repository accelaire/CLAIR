import type {
  ApplicationDuDossier,
  ApplicationDuGouvernement,
  ApplicationDuMembre,
  LoiApplication,
  MesuresDuDossier,
  SourceApplication,
  StatsApplication,
} from "@clair/data";

/** Lois et mesures fictives, pour les tests et les stories. */

export const sourceApplicationExemple: SourceApplication = {
  nom: "Baromètre de l’application des lois (exemple)",
  url: "https://example.org/barometre",
  licence: "Licence Ouverte 2.0",
  miseAJour: "2026-12-01",
};

export const loiApplicationExemple = (champs: Partial<LoiApplication> = {}): LoiApplication => ({
  jorftext: "JORFTEXT000000000001",
  numero: "2026-9001",
  titre: "Loi n° 2026-9001 relative aux jardins publics (exemple)",
  dateLoi: "2026-02-10",
  urlLegifrance: "https://example.org/legifrance/1",
  statut: "mesures",
  nature: { ratificationAccord: false, habilitation: false, ratificationOrdonnances: false },
  dateLimite: "2026-08-10",
  delaiEcoule: true,
  dossiers: { assemblee: "EXEMPLE-DOSSIER-1", senat: null },
  gouvernement: "exemple-ii",
  mesuresAttendues: 10,
  mesuresAppliquees: 6,
  mesuresEnAttente: 4,
  enAttenteHorsDelai: 4,
  sixMois: { mesures: 10, appliquees: 5, part: 50 },
  delaiMedianJours: 152,
  ...champs,
});

export const applicationDuDossierExemple = (
  champs: Partial<ApplicationDuDossier> = {},
): ApplicationDuDossier => ({
  ...loiApplicationExemple(),
  dateCalcul: "2026-12-24",
  source: sourceApplicationExemple,
  ...champs,
});

export const statsApplicationExemple = (
  champs: Partial<StatsApplication> = {},
): StatsApplication => ({
  lois: 12,
  loisAvecMesures: 7,
  loisApplicationDirecte: 4,
  loisSansEcheancier: 1,
  mesuresAttendues: 80,
  mesuresAppliquees: 52,
  mesuresEnAttente: 28,
  enAttenteHorsDelai: 18,
  taux: 65,
  sixMois: { mesures: 60, appliquees: 30, part: 50 },
  delaiMedianJours: 143,
  auDepart: null,
  ...champs,
});

const loisExemple: LoiApplication[] = [
  loiApplicationExemple(),
  loiApplicationExemple({
    jorftext: "JORFTEXT000000000002",
    titre: "Loi n° 2026-9002 relative aux bancs publics (exemple)",
    dateLoi: "2026-11-02",
    dateLimite: "2027-05-02",
    delaiEcoule: false,
    dossiers: { assemblee: null, senat: "EXEMPLE-DOSSIER-2" },
    mesuresAttendues: 3,
    mesuresAppliquees: 1,
    mesuresEnAttente: 2,
    enAttenteHorsDelai: 0,
  }),
  loiApplicationExemple({
    jorftext: "JORFTEXT000000000003",
    titre: "Loi n° 2025-9003 relative aux fontaines (exemple)",
    dossiers: { assemblee: null, senat: null },
    mesuresAttendues: 2,
    mesuresAppliquees: 2,
    mesuresEnAttente: 0,
    enAttenteHorsDelai: 0,
  }),
  loiApplicationExemple({
    jorftext: "JORFTEXT000000000004",
    titre: "Loi n° 2025-9004 autorisant un accord (exemple)",
    statut: "application_directe",
    mesuresAttendues: 0,
    mesuresAppliquees: 0,
    mesuresEnAttente: 0,
    enAttenteHorsDelai: 0,
  }),
  loiApplicationExemple({
    jorftext: "JORFTEXT000000000005",
    titre: "Loi n° 2025-9005 relative aux kiosques (exemple)",
    statut: "sans_echeancier",
    mesuresAttendues: 0,
    mesuresAppliquees: 0,
    mesuresEnAttente: 0,
    enAttenteHorsDelai: 0,
  }),
];

export const applicationGouvernementExemple: ApplicationDuGouvernement = {
  data: {
    gouvernement: {
      uid: "EXEMPLE-GVT-2",
      slug: "exemple-ii",
      nom: "Exemple II",
      dateDebut: "2025-09-10",
      dateFin: null,
      enCours: true,
    },
    application: statsApplicationExemple(),
    lois: loisExemple,
  },
  dateCalcul: "2026-12-24",
  source: sourceApplicationExemple,
};

export const applicationMembreExemple: ApplicationDuMembre = {
  data: {
    chefDeFile: statsApplicationExemple({
      lois: 4,
      loisAvecMesures: 3,
      loisApplicationDirecte: 1,
      loisSansEcheancier: 0,
    }),
    cosignataire: statsApplicationExemple({ lois: 2 }),
    lois: loisExemple.map((loi, rang) => ({
      ...loi,
      role: rang % 2 === 0 ? "chef_de_file" : "cosignataire",
    })),
  },
  dateCalcul: "2026-12-24",
  source: sourceApplicationExemple,
};

const mesure = {
  articles: null,
  baseLegale: null,
  objet: null,
  observation: null,
  etat: "en_attente",
  datePrevue: null,
  datePrevueSource: null,
  delaiJours: null,
  dateParution: null,
  texte: null,
} as const;

export const mesuresDuDossierExemple: MesuresDuDossier = {
  loi: loiApplicationExemple(),
  mesures: [
    {
      ...mesure,
      ordre: 1,
      etat: "appliquee",
      statut: "appliquee",
      articles: "Article 1er",
      objet: "Hauteur des bancs publics (exemple)",
      baseLegale: "Article L. 1 du code des jardins (exemple)",
      delaiJours: 152,
      dateParution: "2026-07-12",
      texte: {
        cid: "JORFTEXT000000000101",
        titre: "Décret n° 2026-9101 relatif aux bancs (exemple)",
        nature: "DECRET",
        numero: "2026-9101",
        date: "2026-07-11",
        url: "https://example.org/legifrance/101",
      },
    },
    {
      ...mesure,
      ordre: 2,
      statut: "en_retard",
      articles: "Article 3",
      baseLegale: "Article L. 2 du code des jardins (exemple)",
      observation: "Publication envisagée en septembre 2026",
    },
    {
      ...mesure,
      ordre: 3,
      etat: "appliquee",
      statut: "appliquee",
      objet: "Liste des jardins (exemple)",
      observation: "Arrêté du 3 mars 2026",
      dateParution: "2026-03-04",
      texte: {
        cid: "JORFTEXT000000000102",
        titre: null,
        nature: null,
        numero: null,
        date: null,
        url: "https://example.org/legifrance/102",
      },
    },
    {
      ...mesure,
      ordre: 4,
      etat: "sans_objet",
      statut: "sans_objet",
      objet: "Mesure abandonnée (exemple)",
    },
    {
      ...mesure,
      ordre: 5,
      etat: "appliquee",
      statut: "appliquee",
      texte: {
        cid: "JORFTEXT000000000103",
        titre: null,
        nature: null,
        numero: null,
        date: null,
        url: "https://example.org/legifrance/103",
      },
    },
  ],
  dateCalcul: "2026-12-24",
  source: sourceApplicationExemple,
};
