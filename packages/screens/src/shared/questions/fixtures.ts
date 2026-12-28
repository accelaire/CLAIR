import type {
  AuteurQuestion,
  PageQuestions,
  PosteAvecQuestions,
  PosteQuestion,
  QuestionDetail,
  QuestionListee,
  QuestionRecue,
  QuestionsDuGouvernement,
  QuestionsDuMembre,
  StatsNatureQuestions,
  StatsQuestions,
} from "@clair/data";

/** Données FICTIVES : questions, personnes, ministères et chiffres inventés. */

const source = {
  nom: "Source fictive",
  licence: "Licence Ouverte",
  url: "https://example.org/questions",
};

export const statsNature = (patch: Partial<StatsNatureQuestions> = {}): StatsNatureQuestions => ({
  recues: 0,
  parChambre: { assemblee: 0, senat: 0 },
  repondues: 0,
  tauxReponse: null,
  tauxReponseCaduquesComprises: null,
  caduques: 0,
  enAttente: 0,
  enAttenteHorsDelai: 0,
  closesSansReponse: { retirees: 0, transformees: 0, finMandat: 0, annulees: 0 },
  delaiMedianJours: null,
  reponduesDansLesDelais: 0,
  partDansLesDelais: null,
  signalement: { signalees: 0, repondues: 0, reponduesDansLesDixJours: 0, delaiMedianJours: null },
  ...patch,
});

export const statsQuestions = (patch: Partial<StatsQuestions> = {}): StatsQuestions => ({
  ecrites: statsNature({
    recues: 1200,
    parChambre: { assemblee: 900, senat: 300 },
    repondues: 800,
    tauxReponse: 88.9,
    tauxReponseCaduquesComprises: 80,
    caduques: 100,
    enAttente: 300,
    enAttenteHorsDelai: 100,
    delaiMedianJours: 64,
    reponduesDansLesDelais: 400,
    partDansLesDelais: 50,
    signalement: {
      signalees: 12,
      repondues: 10,
      reponduesDansLesDixJours: 1,
      delaiMedianJours: 14,
    },
  }),
  orales: statsNature({
    recues: 3,
    parChambre: { assemblee: 0, senat: 3 },
    repondues: 2,
    tauxReponse: 100,
    tauxReponseCaduquesComprises: 100,
    enAttente: 1,
  }),
  gouvernement: { recues: 40, parChambre: { assemblee: 30, senat: 10 } },
  ...patch,
});

export const posteQuestion: PosteQuestion = {
  uid: "PM-EXEMPLE",
  qualite: "Ministre",
  intitule: "Ministère des exemples",
  intituleCourt: "Exemples",
  dateDebut: "2025-10-05",
  dateFin: null,
  membre: {
    slug: "camille-exemple",
    civilite: "Mme",
    prenom: "Camille",
    nom: "Exemple",
    parlementaireSlug: "camille-exemple",
  },
  gouvernement: { uid: "GOUV-EXEMPLE", slug: "exemple" },
};

export const question = (patch: Partial<QuestionListee> = {}): QuestionListee => ({
  uid: "QANR5L17QE1",
  chambre: "assemblee",
  nature: "ecrite",
  legislature: 17,
  numero: "1234",
  titre: "Entretien des ponts d'Exempleville",
  rubrique: "Transports",
  dateDepot: "2026-03-03",
  statut: "repondue",
  dateCloture: null,
  dateReponse: "2026-05-05",
  delaiJours: 63,
  dansLesDelais: false,
  ministere: "Ministère des exemples",
  groupeSource: "EXE",
  signalee: false,
  poste: posteQuestion,
  urlSource: "https://example.org/question/1234",
  ...patch,
});

const auteur: AuteurQuestion = {
  ref: "PA1",
  groupeSource: "EXE",
  parlementaire: {
    slug: "alix-fictif",
    sexe: "M",
    prenom: "Alix",
    nom: "Fictif",
    chambre: "assemblee",
  },
};

export const questionRecue = (patch: Partial<QuestionRecue> = {}): QuestionRecue => ({
  ...question(),
  auteur,
  ...patch,
});

export const pageQuestions = <Q extends QuestionListee>(
  data: Q[],
  meta: Partial<PageQuestions["meta"]> = {},
): PageQuestions<Q> => ({
  data,
  parNature: { ecrite: 12, orale: 3, gouvernement: 1 },
  meta: {
    total: data.length,
    page: 1,
    limit: 20,
    totalPages: 1,
    hasNext: false,
    hasPrev: false,
    ...meta,
  },
  source,
});

export const questionsPosees = pageQuestions([
  question(),
  question({
    uid: "QSN1",
    chambre: "senat",
    nature: "orale",
    legislature: null,
    numero: "0042S",
    titre: "Horaires de la gare fictive",
    rubrique: null,
    statut: "en_attente",
    dateReponse: null,
    delaiJours: null,
    dansLesDelais: null,
    signalee: true,
  }),
  question({
    uid: "QG1",
    nature: "gouvernement",
    numero: "7",
    titre: null,
    rubrique: "Énergie",
    dateReponse: "2026-03-03",
  }),
]);

export const questionDetail = (patch: Partial<QuestionDetail> = {}): QuestionDetail => ({
  uid: "QANR5L17QE1",
  chambre: "assemblee",
  nature: "ecrite",
  legislature: 17,
  numero: "1234",
  titre: "Entretien des ponts d'Exempleville",
  rubrique: "Transports",
  texte: "Texte fictif de la question.",
  dateDepot: "2026-03-03",
  statut: "repondue",
  codeCloture: null,
  dateCloture: null,
  auteur: {
    ref: "PA1",
    groupeSource: "EXE",
    parlementaire: null,
  },
  reponse: {
    date: "2026-05-05",
    texte: "Texte fictif de la réponse.",
    ministere: "Ministère des exemples",
    delaiJours: 63,
    dansLesDelais: false,
  },
  poste: posteQuestion,
  liaison: null,
  attributions: [],
  dateSignalement: null,
  renouvellements: [],
  questionRappelee: null,
  rappels: [],
  transformeeEn: null,
  issueDe: null,
  seance: null,
  interventions: [],
  urlSource: "https://example.org/question/1234",
  ...patch,
});

export const posteAvecQuestions = (
  patch: Partial<PosteAvecQuestions> = {},
): PosteAvecQuestions => ({
  uid: "PM-EXEMPLE",
  qualite: "Ministre",
  intitule: "Ministère des exemples",
  intituleCourt: "Exemples",
  domaine: "exemples",
  dateDebut: "2025-10-05",
  dateFin: null,
  questions: statsQuestions(),
  ...patch,
});

const camille = {
  acteurUid: "PA-CAMILLE",
  slug: "camille-exemple",
  civilite: "Mme",
  prenom: "Camille",
  nom: "Exemple",
  parlementaire: {
    slug: "camille-exemple",
    chambre: "assemblee" as const,
    photoUrl: null,
  },
};

export const questionsDuMembre: QuestionsDuMembre = {
  data: {
    membre: camille,
    couvertureQuestions: { etat: "complete", perimetre: null },
    total: statsQuestions(),
    postes: [posteAvecQuestions()],
  },
  dateCalcul: "2026-11-01",
  source,
};

export const questionsDuGouvernement: QuestionsDuGouvernement = {
  data: {
    gouvernement: {
      uid: "GOUV-EXEMPLE",
      slug: "exemple",
      nom: "Exemple",
      dateDebut: "2025-10-01",
      dateFin: null,
      enCours: true,
    },
    couverture: "depuis_2017",
    couvertureQuestions: { etat: "partielle", perimetre: "Sénat seulement" },
    total: statsQuestions({ deduites: { nombre: 4, comptees: true } }),
    domaines: [
      {
        cle: "exemples",
        libelle: "Exemples",
        questions: statsQuestions(),
        postes: ["PM-EXEMPLE", "PM-ALIX", "PM-VIDE", "PM-INCONNU"],
      },
      { cle: "seul", libelle: "Un seul poste", questions: null, postes: ["PM-SEUL"] },
      { cle: "vide", libelle: "Sans question", questions: null, postes: ["PM-VIDE"] },
    ],
    postes: [
      posteAvecQuestions({ membre: camille }),
      posteAvecQuestions({
        uid: "PM-ALIX",
        intituleCourt: "Modèles",
        membre: {
          ...camille,
          slug: "alix-fictif",
          prenom: "Alix",
          nom: "Fictif",
          parlementaire: null,
        },
        dateDebut: "2026-02-01",
      }),
      posteAvecQuestions({ uid: "PM-VIDE", questions: null }),
      posteAvecQuestions({ uid: "PM-SEUL", dateFin: "2026-03-01" }),
    ],
  },
  dateCalcul: "2026-11-01",
  source,
};
