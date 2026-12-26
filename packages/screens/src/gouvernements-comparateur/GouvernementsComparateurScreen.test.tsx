import { ApiError, type FixtureRoutes } from "@clair/api-client";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { gouvernementsFixture } from "../gouvernements-liste/fixtures.ts";
import {
  comparaisonExemple,
  gouvernementAncienExemple,
  gouvernementCompareExemple,
} from "../shared/comparaison/fixtures.ts";
import { renderScreen } from "../test-utils.tsx";
import { GouvernementsComparateurScreen } from "./GouvernementsComparateurScreen.tsx";
import { gouvernementsCompares, sansGouvernement } from "./params.ts";

const COMPARER = "/gouvernements/comparer";
const MAINTENANT = Date.parse("2026-11-01T11:00:00Z");
const comparaison = comparaisonExemple([gouvernementAncienExemple, gouvernementCompareExemple()]);
const afficher = (params = {}, routes: FixtureRoutes = { [COMPARER]: comparaison }) =>
  renderScreen(<GouvernementsComparateurScreen params={params} maintenant={MAINTENANT} />, {
    pathname: COMPARER,
    routes: { "/gouvernements": gouvernementsFixture, ...routes },
  });
/** Cases de la première ligne dont le libellé commence ainsi (lues dans le DOM : bien plus rapide). */
const cellules = (section: string, libelle: string) =>
  [...screen.getByRole("region", { name: section }).querySelectorAll("tbody tr")]
    .filter((tr) => tr.querySelector("th")?.textContent?.startsWith(libelle))
    .slice(0, 1)
    .flatMap((tr) => [...tr.querySelectorAll("td")])
    .map((td) => td.textContent?.replace(/[\u202f\u00a0]/g, " "));

describe("gouvernementsCompares", () => {
  const liste = [{ slug: "c" }, { slug: "b" }, { slug: "a" }];
  it("range les choix du plus ancien au plus récent, et complète un choix manquant", () => {
    expect(gouvernementsCompares({ slugs: "c,a" }, liste)).toEqual(["a", "c"]);
    expect(gouvernementsCompares({}, liste)).toEqual(["b", "c"]);
    expect(gouvernementsCompares({ slugs: "b,inconnu" }, liste)).toEqual(["a", "b"]);
    expect(gouvernementsCompares({ slugs: "a" }, liste)).toEqual(["a", "b"]);
    expect(gouvernementsCompares({ slugs: "x" }, [{ slug: "x" }])).toEqual(["x"]);
  });
  it("ramène à la liste sous deux gouvernements", () => {
    expect(sansGouvernement(["a", "b", "c"], "b")).toBe("/gouvernements/comparer?slugs=a,c");
    expect(sansGouvernement(["a", "b"], "b")).toBe("/gouvernements?compare=a");
  });
});

describe("GouvernementsComparateurScreen", () => {
  it("met les gouvernements côte à côte, sources comprises", async () => {
    afficher({ slugs: "fictif-ii,imaginaire" });
    const cartes = await screen.findByRole("list", { name: "Gouvernements comparés" });
    expect(
      within(cartes)
        .getAllByRole("heading")
        .map((h) => h.textContent),
    ).toEqual(["Gouvernement Imaginaire", "Gouvernement Fictif II"]);
    expect(within(cartes).getByText("Camille Fictif")).toBeInTheDocument();
    expect(within(cartes).getByText("En fonction : chiffres provisoires")).toBeInTheDocument();
    expect(within(cartes).getByRole("link", { name: "Ajouter un gouvernement" })).toHaveAttribute(
      "href",
      "/gouvernements?compare=imaginaire,fictif-ii",
    );
    expect(screen.getByRole("link", { name: /data\.gouv\.fr/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /LexImpact/ })).toBeInTheDocument();
  });

  it("signale une comparaison affichée, une seule fois", async () => {
    const signal = vi.fn();
    window.addEventListener("clair-fb-strong", signal);
    afficher();
    expect(signal).not.toHaveBeenCalled();
    await screen.findByRole("list", { name: "Gouvernements comparés" });
    expect(signal).toHaveBeenCalledTimes(1);
    window.removeEventListener("clair-fb-strong", signal);
  });

  it("distingue zéro, « pas de données », « partiel » et une part trop petite pour un taux", async () => {
    afficher();
    await screen.findByRole("list", { name: "Gouvernements comparés" });
    expect(cellules("Composition", "Membres")).toEqual(["28", "34 (valeur la plus haute)"]);
    expect(cellules("Composition", "Femmes")).toEqual(["9", "17 (50 %) (valeur la plus haute)"]);
    expect(cellules("49.3 et censure", "Recours")).toEqual(["pas de données", "2"]);
    expect(cellules("Textes portés", "Projets de loi")[0]).toMatch(/^12partiel/);
    expect(cellules("Questions écrites", "Au ministre déduit")).toEqual([
      "42 (valeur la plus haute)",
      "0",
    ]);
    expect(cellules("Application des lois", "Appliquées à son départ")).toEqual([
      "9 sur 80",
      "en fonction",
    ]);
  });

  it("ne propose plus d'ajout à quatre gouvernements", async () => {
    const data = [3, 2, 1, 0].map((i) => ({
      ...(gouvernementsFixture.data[0] ?? gouvernementAncienExemple.gouvernement),
      slug: `g${i}`,
    }));
    afficher(
      { slugs: "g0,g1,g2,g3" },
      { "/gouvernements": { ...gouvernementsFixture, data }, [COMPARER]: comparaison },
    );
    await screen.findByRole("list", { name: "Gouvernements comparés" });
    expect(screen.queryByRole("link", { name: "Ajouter un gouvernement" })).toBeNull();
  });

  it("annonce le chargement, puis une erreur à réessayer", async () => {
    afficher({}, { [COMPARER]: () => Promise.reject(new ApiError(500, COMPARER)) });
    expect(screen.getByRole("status")).toHaveTextContent("Chargement de la comparaison");
    fireEvent.click(await screen.findByRole("button", { name: /Réessayer/ }));
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("propose de recharger la liste si elle n'est pas venue", async () => {
    afficher({}, { "/gouvernements": () => Promise.reject(new ApiError(500, "/")) });
    fireEvent.click(await screen.findByRole("button", { name: /Réessayer/ }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Comparaison de gouvernements",
    );
  });
});
