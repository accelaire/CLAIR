import { describe, expect, it } from "vitest";
import {
  parseRechercheParams,
  rechercheHref,
  rechercheParamsOf,
  rechercheValide,
  searchQueryOf,
} from "./params.ts";

describe("paramètres de la recherche", () => {
  it("lit le terme, la catégorie et le rôle dans l'URL", () => {
    expect(parseRechercheParams({ q: " Paris ", type: "personnes", role: "senateurs" })).toEqual({
      q: "Paris",
      type: "personnes",
      role: "senateurs",
    });
    const defaut = { q: "", type: "all", role: null };
    expect(parseRechercheParams()).toEqual(defaut);
    expect(parseRechercheParams({ type: "inconnu", role: "deputes" })).toEqual(defaut);
    expect(parseRechercheParams({ type: "personnes", role: "inconnu" }).role).toBeNull();
  });

  it("lit encore les catégories d'avant", () => {
    expect(parseRechercheParams({ q: "eau", type: "deputes" })).toEqual({
      q: "eau",
      type: "personnes",
      role: "deputes",
    });
  });

  it("omet les valeurs par défaut", () => {
    expect(rechercheParamsOf({ q: "", type: "all", role: null })).toEqual({});
    expect(rechercheParamsOf({ q: "eau", type: "sujets", role: "deputes" })).toEqual({
      q: "eau",
      type: "sujets",
    });
    expect(rechercheParamsOf({ q: "eau", type: "personnes", role: "deputes" })).toEqual({
      q: "eau",
      type: "personnes",
      role: "deputes",
    });
  });

  it("construit l'adresse de recherche de l'accueil", () => {
    expect(rechercheHref("  logement social ")).toBe("/recherche?q=logement+social");
    expect(rechercheHref("")).toBe("/recherche");
  });

  it("exige deux caractères", () => {
    expect(rechercheValide({ q: "a" })).toBe(false);
    expect(rechercheValide({ q: "ab" })).toBe(true);
  });

  it("interroge toutes les catégories, ou une seule paginée", () => {
    expect(searchQueryOf({ q: "eau", type: "all", role: null })).toEqual({ q: "eau", type: "all" });
    expect(searchQueryOf({ q: "eau", type: "dossiers", role: null }, 2)).toEqual({
      q: "eau",
      type: "dossiers",
      limit: 30,
      page: 2,
    });
    expect(searchQueryOf({ q: "eau", type: "personnes", role: "gouvernement" })).toMatchObject({
      role: "gouvernement",
    });
  });
});
