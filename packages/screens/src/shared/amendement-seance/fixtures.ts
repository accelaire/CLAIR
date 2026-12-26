import type { AmendementDuDossier } from "@clair/data";
import type { AmendementEnSeance } from "./AmendementSeance.tsx";

/** Amendements FICTIFS discutés ensemble. */
export const enSeanceExemple: AmendementEnSeance = {
  id: "am-1",
  uid: "AMEXEMPLE1",
  chambre: "assemblee",
  sousAmendementsCount: 2,
  idDiscussionCommune: "commune-1",
  positionDiscussionCommune: "Premier",
  idDiscussionIdentique: "identique-1",
};

export const lieExemple = (champs: Partial<AmendementDuDossier> = {}): AmendementDuDossier => ({
  id: "am-2",
  uid: "AMEXEMPLE2",
  numero: "12",
  auteurLibelle: "Mme Camille Exemple, M. Alex Fictif",
  articleVise: "Article 3",
  alinea: "2",
  dispositif: null,
  exposeSommaire: null,
  texteRef: null,
  sort: "Rejeté",
  dateDepot: null,
  scrutins: [
    {
      id: "s-1",
      numero: 42,
      chambre: "assemblee",
      session: "17",
      sort: "rejete",
      date: "2026-03-10T00:00:00.000Z",
    },
  ],
  ...champs,
});
