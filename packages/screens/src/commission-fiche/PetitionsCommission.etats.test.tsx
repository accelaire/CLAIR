import type { FixtureRoutes } from "@clair/api-client";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { pagePetitions, petitionsExemple } from "../petitions-liste/fixtures.ts";
import { enErreur } from "../story-utils.ts";
import { renderScreen } from "../test-utils.tsx";
import { CommissionFicheScreen } from "./CommissionFicheScreen.tsx";
import { commissionDetailExemple, detail } from "./fixtures.ts";

const PATH = "/commissions/jardins";

const rendre = (params: Record<string, string>, petitions: FixtureRoutes[string]) =>
  renderScreen(
    <CommissionFicheScreen
      slug="jardins"
      params={{ tab: "petitions", ...params }}
      initialData={detail({ ...commissionDetailExemple, nbPetitions: 2 })}
      maintenant={Date.parse("2026-10-20T10:00:00Z")}
    />,
    { routes: { "/petitions": petitions }, pathname: PATH },
  );

describe("Pétitions d'une commission", () => {
  it("les liste sans répéter la commission, et les filtre par l'URL", async () => {
    const { visited } = rendre({}, pagePetitions());
    const lien = await screen.findByRole("link", { name: /Pour des bancs/ });
    expect(lien).toHaveAttribute("href", "/petitions/assemblee/9001");
    expect(lien).not.toHaveTextContent("Commission d'exemple");
    fireEvent.change(screen.getByLabelText("Pétitions suivies"), { target: { value: "true" } });
    fireEvent.change(screen.getByLabelText("Tri"), { target: { value: "etape" } });
    expect(visited).toEqual([
      `${PATH}?tab=petitions&suivies=true`,
      `${PATH}?tab=petitions&sort=etape`,
    ]);
  });

  it("retire le filtre et mène à la page suivante", async () => {
    const { visited } = rendre(
      { suivies: "true" },
      pagePetitions(petitionsExemple, { total: 40, totalPages: 2 }),
    );
    expect(await screen.findByRole("link", { name: /suivante/i })).toHaveAttribute(
      "href",
      `${PATH}?tab=petitions&suivies=true&page=2`,
    );
    fireEvent.click(screen.getByRole("button", { name: /Pétitions suivies/ }));
    fireEvent.click(screen.getByRole("button", { name: /Effacer|Réinitialiser/ }));
    expect(visited).toEqual([`${PATH}?tab=petitions`, `${PATH}?tab=petitions`]);
  });

  it("dit qu'aucune pétition ne correspond", async () => {
    rendre({}, pagePetitions([]));
    expect(await screen.findByText("Aucune pétition ne correspond.")).toBeVisible();
  });

  it("signale une panne", async () => {
    rendre({}, enErreur());
    expect(await screen.findByText("Erreur lors du chargement des pétitions.")).toBeVisible();
  });
});
