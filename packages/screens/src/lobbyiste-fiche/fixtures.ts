import type { FixtureRoutes } from "@clair/api-client";
import type {
  ActiviteRetiree,
  AmendementCitant,
  AmendementConcordant,
  LobbyisteDetail,
  RelationLobbying,
} from "@clair/data";
import {
  activiteExemple,
  activiteExemple2,
  lobbyisteDetailExemple,
  pageDe,
} from "../lobbying-liste/fixtures.ts";
import { amendementCiteExemple, blocExemple } from "../shared/origine-texte/fixtures.ts";

/** Données FICTIVES : organisations, élus et déclarations inventés. */
export const lobbyisteComplet: LobbyisteDetail = {
  ...lobbyisteDetailExemple,
  amendementsCitantsCount: 2,
  concordancesCount: 1,
  clientsCount: 3,
  mandatsCount: 1,
  activitesRetireesCount: 1,
};

export const lobbyisteSorti: LobbyisteDetail = {
  ...lobbyisteComplet,
  dateCessation: "2020-12-31T00:00:00.000Z",
  motifCessation: "Cessation d'activité fictive",
  sortiDuRegistreLe: "2026-12-24T00:00:00.000Z",
  actionsCount: 0,
};

export const citantsExemple: AmendementCitant[] = [
  {
    relation: "source",
    phrase: "Cet amendement fictif a été travaillé avec la Fédération Exemple.",
    amendement: amendementCiteExemple,
  },
  {
    relation: "demande",
    phrase: "La Fédération Exemple l'a demandé.",
    amendement: {
      ...amendementCiteExemple,
      uid: "AMEXEMPLE2",
      numero: "7",
      chambre: "senat",
      auteurLibelle: null,
      articleVise: null,
      dateDepot: null,
      sort: null,
      dossier: null,
    },
  },
];

export const concordancesExemple: AmendementConcordant[] = [
  { amendement: amendementCiteExemple, concordances: [blocExemple] },
];

export const relationsExemple: RelationLobbying[] = [
  {
    id: "relation-1",
    nom: "Client Exemple A",
    ancien: false,
    dateAjout: "2024-04-01T00:00:00.000Z",
    dateCessation: null,
    lobbyiste: { id: "autre-exemple", nom: "Client Exemple A", categorieLibelle: null },
  },
  {
    id: "relation-2",
    nom: "Client Exemple B",
    ancien: true,
    dateAjout: "2023-01-02T00:00:00.000Z",
    dateCessation: "2025-05-03T00:00:00.000Z",
    lobbyiste: null,
  },
  {
    id: "relation-3",
    nom: "Client Exemple C",
    ancien: false,
    dateAjout: null,
    dateCessation: "2027-01-01T00:00:00.000Z",
    lobbyiste: null,
  },
];

export const retireesExemple: ActiviteRetiree[] = [
  {
    ...activiteExemple2,
    id: "retiree-exemple",
    retireeLe: "2026-12-24T00:00:00.000Z",
    dernierePresenceLe: "2026-08-26T00:00:00.000Z",
  },
];

/** Toutes les routes de la fiche d'une organisation. */
export const routesFiche = (lobbyiste: LobbyisteDetail = lobbyisteComplet): FixtureRoutes => {
  const chemin = `/lobbying/${lobbyiste.id}`;
  return {
    [chemin]: { data: lobbyiste },
    [`${chemin}/activites`]: ({ retirees }: { retirees?: unknown }) =>
      retirees ? pageDe(retireesExemple) : pageDe([activiteExemple, activiteExemple2]),
    [`${chemin}/amendements-citants`]: pageDe(citantsExemple),
    [`${chemin}/concordances`]: pageDe(concordancesExemple),
    [`${chemin}/clients`]: pageDe(relationsExemple),
    [`${chemin}/mandats`]: pageDe(relationsExemple.slice(1, 2)),
  };
};
