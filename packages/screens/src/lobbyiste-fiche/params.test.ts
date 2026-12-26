import { buildHref } from "@clair/ui";
import { describe, expect, it } from "vitest";
import {
  activitesLobbyisteQueryOf,
  lobbyisteFicheParamsOf,
  parseLobbyisteFicheParams,
} from "./params.ts";

describe("paramètres de la fiche d'un représentant d'intérêts", () => {
  it("lit l'onglet et les dates, et ignore une valeur mal formée", () => {
    expect(
      parseLobbyisteFicheParams({
        onglet: "clients",
        dateFrom: "2026-01-01",
        dateTo: "demain",
        page: "2",
      }),
    ).toEqual({ onglet: "clients", dateFrom: "2026-01-01", dateTo: "", page: 2 });
    expect(parseLobbyisteFicheParams({ onglet: "x", dateFrom: "x", dateTo: "2026-02-01" })).toEqual(
      { onglet: "activites", dateFrom: "", dateTo: "2026-02-01", page: 1 },
    );
  });

  it("réécrit l'URL sans les valeurs par défaut, et complète la requête", () => {
    const params = parseLobbyisteFicheParams({ dateTo: "2026-02-01" });
    expect(buildHref("/lobbying/x", lobbyisteFicheParamsOf(params))).toBe(
      "/lobbying/x?dateTo=2026-02-01",
    );
    expect(
      buildHref("/lobbying/x", lobbyisteFicheParamsOf({ ...params, onglet: "mandats", page: 3 })),
    ).toBe("/lobbying/x?onglet=mandats&dateTo=2026-02-01&page=3");
    expect(activitesLobbyisteQueryOf(params)).toEqual({
      dateFrom: "",
      dateTo: "2026-02-01",
      page: 1,
      limit: 20,
    });
  });
});
