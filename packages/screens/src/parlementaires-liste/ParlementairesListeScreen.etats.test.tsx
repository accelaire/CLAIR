import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { eluExemple, groupesExemple, listeExemple, pageListe } from "./fixtures.ts";
import { ParlementairesListeScreen } from "./ParlementairesListeScreen.tsx";

// Sessions et élus FICTIFS.
const sessions = {
  data: [
    { session: "2025", count: 348 },
    { session: "2024", count: 348 },
  ],
};
const routesSenat = {
  "/senateurs": pageListe(
    [eluExemple("alex-fictif", "Alex", "Fictif"), eluExemple("sam-fictif", "Sam", "Fictif")],
    { total: 2, totalPages: 1 },
  ),
  "/senateurs/groupes": groupesExemple,
  "/senateurs/sessions": sessions,
};

describe("ParlementairesListeScreen, variantes", () => {
  it("présente le Sénat, ses sièges, sa session et le lien vers les archives", async () => {
    renderScreen(<ParlementairesListeScreen chambre="senat" />, {
      pathname: "/senateurs",
      routes: routesSenat,
    });
    expect(await screen.findByText(/2 sénateurs sur 348 sièges — Session 2025/)).toBeVisible();
    expect(screen.queryByRole("link", { name: "Guide" })).toBeNull();
    expect(screen.getByRole("link", { name: /Voir les archives/ })).toHaveAttribute(
      "href",
      "/senateurs?session=2024",
    );
  });

  it("situe un sénateur par son département, à défaut par sa série", async () => {
    renderScreen(<ParlementairesListeScreen chambre="senat" />, {
      pathname: "/senateurs",
      routes: {
        ...routesSenat,
        "/senateurs": pageListe([
          eluExemple("alex-fictif", "Alex", "Fictif"),
          { ...eluExemple("sam-fictif", "Sam", "Fictif"), circonscription: null, serie: "1" },
        ]),
      },
    });
    expect(await screen.findByText("Exemple-sur-Mer")).toBeVisible();
    expect(screen.getByText("Série 1")).toBeVisible();
  });

  it("dit « ont siégé » pour une période passée, sans lien vers les archives", async () => {
    renderScreen(<ParlementairesListeScreen chambre="senat" params={{ session: "2024" }} />, {
      pathname: "/senateurs",
      routes: routesSenat,
    });
    expect(await screen.findByText(/2 sénateurs ont siégé — Session 2024/)).toBeVisible();
    expect(screen.queryByRole("link", { name: /Voir les archives/ })).toBeNull();
  });

  it("donne l'effectif filtré, sur le nombre de sièges, pendant la période en cours", async () => {
    renderScreen(<ParlementairesListeScreen chambre="senat" params={{ groupe: "exemple" }} />, {
      pathname: "/senateurs",
      routes: routesSenat,
    });
    expect(await screen.findByText(/^2 sénateurs sur 348 sièges — Session 2025$/)).toBeVisible();
  });

  it("accorde l'effectif au singulier pour un seul élu", async () => {
    renderScreen(<ParlementairesListeScreen chambre="senat" params={{ groupe: "exemple" }} />, {
      pathname: "/senateurs",
      routes: {
        ...routesSenat,
        "/senateurs": pageListe([eluExemple("alex-fictif", "Alex", "Fictif")], {
          total: 1,
          totalPages: 1,
        }),
      },
    });
    expect(await screen.findByText(/^1 sénateur sur 348 sièges — Session 2025$/)).toBeVisible();
  });

  it("ouvre le mode comparaison par l'adresse ?compare=true", async () => {
    renderScreen(<ParlementairesListeScreen chambre="assemblee" params={{ compare: "true" }} />, {
      pathname: "/deputes",
      routes: { "/deputes": listeExemple, "/deputes/groupes": groupesExemple },
    });
    expect(await screen.findByRole("checkbox", { name: /Camille Exemple/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitter la comparaison" })).toBeInTheDocument();
  });

  it("décoche un élu du comparateur et bloque au-delà du maximum", async () => {
    const { visited } = renderScreen(
      <ParlementairesListeScreen
        chambre="assemblee"
        params={{ compare: "camille-exemple,dominique-test,a-b,c-d" }}
      />,
      {
        pathname: "/deputes",
        routes: { "/deputes": listeExemple, "/deputes/groupes": groupesExemple },
      },
    );
    fireEvent.click(await screen.findByRole("checkbox", { name: /Comparer Camille Exemple/ }));
    expect(visited[0]).toBe("/deputes?compare=dominique-test%2Ca-b%2Cc-d");
  });
});
