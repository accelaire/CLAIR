import type { FixtureRoutes } from "@clair/api-client";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { enErreur } from "../story-utils.ts";
import { renderScreen } from "../test-utils.tsx";
import { filtresPetitions, pagePetitions, petitionsExemple } from "./fixtures.ts";
import { PetitionsListeScreen } from "./PetitionsListeScreen.tsx";

const MAINTENANT = Date.parse("2026-10-20T10:00:00Z");
const ROUTES: FixtureRoutes = {
  "/petitions": pagePetitions(petitionsExemple, { total: 42, totalPages: 3 }),
  "/petitions/filtres": filtresPetitions,
  "/petitions/dernieres-etapes": petitionsExemple.slice(0, 1),
};

const rendre = (params: Record<string, string> = {}, routes: FixtureRoutes = {}) =>
  renderScreen(<PetitionsListeScreen params={params} maintenant={MAINTENANT} />, {
    routes: { ...ROUTES, ...routes },
    pathname: "/petitions",
  });

describe("PetitionsListeScreen", () => {
  it("liste les pétitions, leurs signatures et leur étape", async () => {
    rendre();
    expect(await screen.findByText("42 pétitions")).toBeVisible();
    const liste = within(screen.getByRole("region", { name: "Résultats" }));
    expect(liste.getByRole("link", { name: /Pour des bancs/ })).toHaveAttribute(
      "href",
      "/petitions/assemblee/9001",
    );
    expect(liste.getByText("Demande de mission de contrôle")).toBeVisible();
    expect(liste.getByRole("navigation", { name: "Pages de pétitions" })).toBeInTheDocument();
  });

  it("met en avant les dernières étapes et mène à la liste triée", async () => {
    rendre({ chambre: "assemblee" });
    const bandeau = within(
      await screen.findByRole("region", { name: "Dernières étapes au Parlement" }),
    );
    expect(bandeau.getByRole("link", { name: /Toutes, par étape/ })).toHaveAttribute(
      "href",
      "/petitions?chambre=assemblee&sort=etape#liste-petitions",
    );
  });

  it("n'affiche pas le bandeau quand il ne charge pas", async () => {
    rendre({}, { "/petitions/dernieres-etapes": enErreur() });
    await screen.findByText("42 pétitions");
    expect(screen.queryByText("Dernières étapes au Parlement")).toBeNull();
  });

  it.each([
    ["Pétitions suivies", "true", "suivies=true"],
    ["Chambre", "senat", "chambre=senat"],
    ["Dernière étape", "aucune", "etape=aucune"],
    ["Commission", "commission-exemple", "commission=commission-exemple"],
    ["Collecte", "close", "collecte=close"],
    ["Tri", "date", "sort=date"],
  ])("écrit le choix « %s » dans l'URL", async (label, valeur, attendu) => {
    const { visited } = rendre();
    await screen.findByRole("option", { name: "Commission d'exemple (5)" });
    fireEvent.change(screen.getByLabelText(label), { target: { value: valeur } });
    expect(visited).toEqual([`/petitions?${attendu}`]);
  });

  it("compte chaque étape connue des filtres", async () => {
    rendre();
    expect(
      await screen.findByRole("option", { name: /^Suivies : 10.000 signatures.*\(7\)$/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Examen en commission \(4\)/ })).toBeInTheDocument();
  });

  it("recherche en revenant à la première page", async () => {
    const { visited } = rendre({ page: "2" });
    fireEvent.change(screen.getByLabelText("Rechercher un titre ou un numéro"), {
      target: { value: "bancs" },
    });
    await expect.poll(() => visited).toEqual(["/petitions?search=bancs"]);
  });

  it("retire un filtre ou tous, et cache les liens de pages d'une liste filtrée", async () => {
    const { visited } = rendre({
      suivies: "true",
      chambre: "assemblee",
      etape: "examen",
      commission: "commission-exemple",
      collecte: "ouverte",
    });
    await screen.findByRole("option", { name: "Commission d'exemple (5)" });
    expect(await screen.findByText("42 pétitions")).toBeVisible();
    expect(screen.queryByRole("navigation", { name: "Pages de pétitions" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Commission : Commission d'exemple/ }));
    expect(visited.at(-1)).not.toContain("commission=");
    fireEvent.click(screen.getByRole("button", { name: /Étape : / }));
    expect(visited.at(-1)).not.toContain("etape=");
    fireEvent.click(screen.getByRole("button", { name: /Effacer|Réinitialiser/ }));
    expect(visited.at(-1)).toBe("/petitions");
  });

  it("nomme la commission par son slug tant que les filtres manquent", async () => {
    rendre(
      { commission: "commission-inconnue", etape: "aucune" },
      { "/petitions/filtres": enErreur() },
    );
    expect(
      await screen.findByRole("button", { name: /Commission : commission-inconnue/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Étape : Aucune étape/ })).toBeInTheDocument();
    expect(screen.queryByLabelText("Commission")).toBeNull();
  });

  it("dit qu'aucune pétition ne correspond, et efface les filtres", async () => {
    const { visited } = rendre({ search: "zzz" }, { "/petitions": pagePetitions([]) });
    expect(await screen.findByText("Aucune pétition ne correspond à ces filtres.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Effacer les filtres" }));
    expect(visited).toEqual(["/petitions"]);
  });

  it("propose de réessayer après une erreur", async () => {
    let essais = 0;
    rendre(
      {},
      {
        "/petitions": () => {
          essais += 1;
          return essais === 1 ? enErreur()() : pagePetitions();
        },
      },
    );
    await screen.findByText(/Une erreur est survenue/);
    fireEvent.click(screen.getByRole("button", { name: /Réessayer/ }));
    expect(await screen.findByText("2 pétitions")).toBeVisible();
  });

  it("n'offre rien à effacer sur une base vide", async () => {
    rendre({}, { "/petitions": pagePetitions([]) });
    await screen.findByText("Aucune pétition ne correspond à ces filtres.");
    expect(screen.queryByRole("button", { name: "Effacer les filtres" })).toBeNull();
  });
});
