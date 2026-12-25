import type {
  AmendementCite,
  BlocDeConcordance,
  DeclarationConcordante,
  JumeauCitant,
  OrigineDuTexte,
  SourceCitee,
} from "@clair/data";

/** Données FICTIVES : organisations, élus et textes inventés, jamais présentés comme réels. */
export const sourceExemple: SourceCitee = {
  relation: "source",
  phrase: "Cet amendement fictif a été travaillé avec la Fédération Exemple et Antenne Exemple.",
  acteur: {
    slug: "federation-exemple",
    nom: "Fédération Exemple",
    lobbyisteId: "00000000-0000-4000-8000-000000000001",
    antenneLocale: false,
  },
};

export const sourcesExemple: SourceCitee[] = [
  sourceExemple,
  {
    ...sourceExemple,
    acteur: { slug: null, nom: "Antenne Exemple", lobbyisteId: null, antenneLocale: true },
  },
  {
    relation: "soutenu",
    phrase: "Il est soutenu par le Collectif Exemple.",
    acteur: {
      slug: "collectif-exemple",
      nom: "Collectif Exemple",
      lobbyisteId: null,
      antenneLocale: false,
    },
  },
];

export const declarationExemple: DeclarationConcordante = {
  fiche: "fiche-exemple-1",
  organisation: {
    id: "00000000-0000-4000-8000-000000000001",
    nom: "FEDERATION EXEMPLE",
    nomUsage: "Fédération Exemple",
  },
  champHatvp: "objet",
  passageHatvp: {
    avant: "Demander à ",
    passage: "exonérer les jardins partagés de la taxe d'exemple",
    apres: " dès l'an prochain.",
  },
  exerciceDebut: "2025-01-01T00:00:00.000Z",
  exerciceFin: "2025-12-31T00:00:00.000Z",
  enPropre: true,
  tiers: ["Client Exemple A"],
  tiersCount: 3,
  retireeLe: null,
  dernierePresenceLe: null,
};

export const blocExemple: BlocDeConcordance = {
  champAmendement: "expose",
  passageAmendement: {
    avant: "Il s'agit d'",
    passage: "exonérer les jardins partagés de la taxe d'exemple",
    apres: ".",
  },
  declarations: [declarationExemple],
};

export const amendementCiteExemple: AmendementCite = {
  id: "amendement-exemple-1",
  uid: "AMEXEMPLE1",
  numero: "42",
  chambre: "assemblee",
  auteurLibelle: "Mme Camille Exemple, M. Alex Fictif",
  articleVise: "Article 3",
  sort: "Adopté",
  dateDepot: "2026-02-01T00:00:00.000Z",
  dossier: { uid: "DLEXEMPLE1", titre: "Projet de loi d'exemple", titreCourt: "Jardins d'exemple" },
};

export const jumeauExemple: JumeauCitant = {
  ...amendementCiteExemple,
  niveau: "copie",
  memeAuteur: false,
  sources: sourcesExemple,
};

export const origineExemple: { data: OrigineDuTexte } = {
  data: {
    uid: "AMEXEMPLE0",
    sources: sourcesExemple,
    jumeauxCitants: [jumeauExemple],
    concordances: [blocExemple],
  },
};
