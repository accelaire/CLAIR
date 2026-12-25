import type {
  BlocCompare,
  Comparaison,
  ComptesProjets,
  GouvernementCompare,
  MembreCompare,
  NatureComparee,
  QuestionsComparees,
} from "@clair/data";
import { sourceApplicationExemple, statsApplicationExemple } from "../application-lois/fixtures.ts";

/** Données FICTIVES : gouvernements, personnes et chiffres inventés, pour les tests et les stories. */

export const comptesExemple = (portes: number, promulgue: number): ComptesProjets => ({
  total: portes + 3,
  portes,
  parNature: {
    ordinaire: portes,
    ratification_ordonnance: 2,
    convention: 1,
    finances: 0,
    constitutionnelle: 0,
    organique: 0,
  },
  parStadePortes: { promulgue, adopte: 1, examine: 1, depose: portes - promulgue - 2 },
});

export const natureExemple = (champs: Partial<NatureComparee> = {}): NatureComparee => ({
  recues: 1200,
  parChambre: { assemblee: 900, senat: 300 },
  repondues: 800,
  tauxReponse: 80,
  tauxReponseCaduquesComprises: 72.5,
  caduques: 100,
  enAttente: 300,
  enAttenteHorsDelai: 200,
  closesSansReponse: { retirees: 0, transformees: 0, finMandat: 0, annulees: 0 },
  delaiMedianJours: 84,
  reponduesDansLesDelais: 320,
  partDansLesDelais: 40,
  signalement: { signalees: 0, repondues: 0, reponduesDansLesDixJours: 0, delaiMedianJours: null },
  heritees: { recues: 30, caduques: 5 },
  ...champs,
});

export const questionsExemple = (champs: Partial<QuestionsComparees> = {}): QuestionsComparees => ({
  ecrites: natureExemple(),
  orales: natureExemple({ recues: 90, repondues: 60, delaiMedianJours: null }),
  gouvernement: { recues: 240, parChambre: { assemblee: 160, senat: 80 }, parMois: 12.4 },
  deposeesPendantParMois: 60.2,
  ...champs,
});

const complet = <T>(valeurs: T): BlocCompare<T> => ({
  couverture: { etat: "complete", perimetre: null },
  valeurs,
});
const sansDonnees = { couverture: { etat: "aucune", perimetre: null }, valeurs: null } as const;

/** Un gouvernement en fonction, aux chiffres complets. */
export const gouvernementCompareExemple = (
  champs: Partial<GouvernementCompare> = {},
): GouvernementCompare => ({
  gouvernement: {
    uid: "PO-G3",
    slug: "fictif-ii",
    nom: "Fictif II",
    dateDebut: "2025-09-10",
    dateFin: null,
    enCours: true,
    premierMinistre: {
      acteurUid: "PA1",
      civilite: "M.",
      prenom: "Camille",
      nom: "Fictif",
      parlementaire: { slug: "camille-fictif", chambre: "assemblee", photoUrl: null },
    },
    presidence: null,
  },
  jours: 417,
  composition: complet({
    membres: 34,
    femmes: 17,
    partFemmes: 50,
    postes: 36,
    changements: 2,
    membresAvecFiche: 21,
  }),
  textes: complet({ ...comptesExemple(24, 9), portesParMois: 1.8 }),
  censure: complet({ engagements: 2, motions: 3, motionsAdoptees: 0, engagementsParMois: 0.1 }),
  questions: complet(questionsExemple()),
  reponsesSeance: complet({ total: 610, parMois: 44.5 }),
  application: complet(statsApplicationExemple({ auDepart: null })),
  ...champs,
});

/** Un gouvernement d'avant 2007 : chiffres partiels ou absents, sans Premier ministre connu. */
export const gouvernementAncienExemple: GouvernementCompare = gouvernementCompareExemple({
  gouvernement: {
    uid: "HIST-1",
    slug: "imaginaire",
    nom: "Imaginaire",
    dateDebut: "1998-06-02",
    dateFin: "2002-05-06",
    enCours: false,
    premierMinistre: null,
    presidence: null,
  },
  jours: 1434,
  composition: complet({
    membres: 28,
    femmes: 9,
    partFemmes: null,
    postes: 30,
    changements: 1,
    membresAvecFiche: 4,
  }),
  textes: {
    couverture: { etat: "partielle", perimetre: "les textes passés par le Sénat (exemple)" },
    valeurs: { ...comptesExemple(12, 10), portesParMois: null },
  },
  censure: sansDonnees,
  questions: complet(questionsExemple({ deduites: { nombre: 42, comptees: true } })),
  reponsesSeance: sansDonnees,
  application: complet(
    statsApplicationExemple({
      auDepart: { appliquees: 9, taux: null },
      sixMois: { mesures: 19, appliquees: 9, part: null },
    }),
  ),
});

/** Une ministre en fonction, députée. */
export const membreCompareExemple = (champs: Partial<MembreCompare> = {}): MembreCompare => ({
  membre: {
    slug: "camille-exemple",
    acteurUid: "PA-FICTIF-1",
    civilite: "Mme",
    prenom: "Camille",
    nom: "Exemple",
    parlementaire: { slug: "camille-exemple", chambre: "assemblee", photoUrl: null },
  },
  jours: 900,
  postes: [
    {
      uid: "PM-1",
      qualite: "Ministre",
      rangProtocolaire: 3,
      intitule: "Ministre des jardins partagés",
      intituleCourt: "Jardins",
      domaine: "ecologie",
      dateDebut: "2025-09-10",
      dateFin: null,
      gouvernement: { slug: "fictif-ii", nom: "Fictif II" },
      questions: null,
    },
    {
      uid: "PM-0",
      qualite: "Ministre déléguée",
      rangProtocolaire: 4,
      intitule: "Ministre déléguée aux potagers",
      intituleCourt: "Potagers",
      domaine: "ecologie",
      dateDebut: "2024-01-09",
      dateFin: "2025-09-09",
      gouvernement: null,
      questions: null,
    },
  ],
  textes: complet({ chefDeFile: comptesExemple(6, 2), cosignataire: 4, portesParMois: 0.2 }),
  reponsesSeance: complet({ total: 88, parMois: 3.1 }),
  questions: complet(questionsExemple()),
  application: complet({ chefDeFile: statsApplicationExemple(), cosignataire: null }),
  premierMinistre: null,
  ...champs,
});

/** Un ancien Premier ministre sans fiche d'élu. */
export const membreAncienExemple: MembreCompare = membreCompareExemple({
  membre: {
    slug: "dominique-modele",
    acteurUid: "HIST-PA-2",
    civilite: "M.",
    prenom: "Dominique",
    nom: "Modèle",
    parlementaire: null,
  },
  jours: 1434,
  postes: [
    {
      uid: "PM-9",
      qualite: "Premier ministre",
      rangProtocolaire: 1,
      intitule: "Premier ministre",
      intituleCourt: "Premier ministre",
      domaine: null,
      dateDebut: "1998-06-02",
      dateFin: "2002-05-06",
      gouvernement: { slug: "imaginaire", nom: "Imaginaire" },
      questions: null,
    },
  ],
  reponsesSeance: sansDonnees,
  questions: complet(questionsExemple({ deduites: { nombre: 12, comptees: false } })),
  application: complet({ chefDeFile: null, cosignataire: null }),
  premierMinistre: complet({ engagements: 1, motions: 4, motionsAdoptees: 0 }),
});

const source = { nom: "source fictive", url: "https://example.org/source" };

export const comparaisonExemple = <T>(data: T[]): Comparaison<T> => ({
  data,
  dateCalcul: "2026-11-01",
  couvertures: [],
  sources: {
    composition: source,
    bilan: source,
    questions: source,
    application: sourceApplicationExemple,
  },
});
