import { describe, expect, it } from "vitest";
import {
  aDesFiltresPetitions,
  parsePetitionsListeParams,
  petitionsListeParamsOf,
  petitionsQueryOf,
} from "./params.ts";

describe("params de la liste des pétitions", () => {
  it("lit les clés de apps/web", () => {
    expect(
      parsePetitionsListeParams({
        search: " bancs ",
        chambre: "senat",
        commission: "commission-exemple",
        collecte: "close",
        etape: "aucune",
        suivies: "true",
        sort: "etape",
        page: "3",
      }),
    ).toEqual({
      search: "bancs",
      chambre: "senat",
      commission: "commission-exemple",
      collecte: "close",
      etape: "aucune",
      suivies: true,
      sort: "etape",
      page: 3,
    });
  });

  it("ignore les valeurs inconnues", () => {
    const params = parsePetitionsListeParams({
      chambre: "congres",
      collecte: "x",
      etape: "x",
      sort: "x",
      suivies: "non",
      page: "-2",
    });
    expect(params).toMatchObject({ chambre: "", collecte: "", etape: "", sort: "", page: 1 });
    expect(aDesFiltresPetitions(params)).toBe(false);
    expect(parsePetitionsListeParams({ collecte: "ouverte", etape: "rapport" })).toMatchObject({
      collecte: "ouverte",
      etape: "rapport",
    });
  });

  it("omet de l'URL la page 1 et le filtre éteint, pas de la requête", () => {
    const params = parsePetitionsListeParams({});
    expect(petitionsListeParamsOf(params)).toMatchObject({ suivies: null, page: null });
    expect(petitionsQueryOf(params)).toMatchObject({ page: 1, limit: 20 });
    const suivies = parsePetitionsListeParams({ suivies: "true", page: "2" });
    expect(petitionsListeParamsOf(suivies)).toMatchObject({ suivies: "true", page: 2 });
    expect(aDesFiltresPetitions(suivies)).toBe(true);
  });
});
