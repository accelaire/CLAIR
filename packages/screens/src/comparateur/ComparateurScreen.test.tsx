import { fireEvent, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { ComparateurScreen } from "./ComparateurScreen.tsx";
import { amendementsCamille, compareExemple, votesCamille, votesDominique } from "./fixtures.ts";

const pathname = "/deputes/comparer";
const routes = {
  "/deputes/compare": compareExemple,
  "/deputes/camille-exemple/votes": votesCamille,
  "/deputes/dominique-test/votes": votesDominique,
  "/deputes/camille-exemple/amendements": amendementsCamille,
};
const params = { slugs: "camille-exemple,dominique-test" };

describe("ComparateurScreen", () => {
  it("demande au moins deux élus", () => {
    const { getByText, getByRole } = renderScreen(
      <ComparateurScreen chambre="assemblee" params={{ slugs: "camille-exemple" }} />,
      { pathname, routes },
    );
    expect(getByText("Sélection insuffisante")).toBeInTheDocument();
    expect(getByRole("link", { name: /Retour à la liste/ })).toHaveAttribute(
      "href",
      "/deputes?compare=camille-exemple",
    );
  });

  it("annonce le chargement", () => {
    const { getByRole } = renderScreen(<ComparateurScreen chambre="assemblee" params={params} />, {
      pathname,
      routes: { ...routes, "/deputes/compare": () => new Promise(() => {}) },
    });
    expect(getByRole("status")).toHaveTextContent("Chargement de la comparaison");
  });

  it("compare les statistiques dans l'ordre de l'URL et les votes communs", async () => {
    const { findByRole, getAllByRole } = renderScreen(
      <ComparateurScreen chambre="assemblee" params={params} />,
      { pathname, routes },
    );
    const stats = await findByRole("table", { name: "Statistiques comparées" });
    const entetes = within(stats)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(entetes).toEqual(["Indicateur", "Camille Exemple", "Dominique Test"]);
    expect(
      within(stats).getByRole("row", {
        name: /^Présence 60% \(valeur la plus haute\) 40% \(valeur la plus basse\)$/,
      }),
    ).toBeInTheDocument();
    const votes = await findByRole("table", { name: /^Positions de vote par scrutin/ });
    // Deux scrutins communs (le troisième n'a été voté que par une élue).
    expect(within(votes).getAllByRole("row")).toHaveLength(3);
    expect(getAllByRole("heading", { level: 2 }).length).toBeGreaterThan(0);
  });

  it("filtre les scrutins divergents et retire un élu par l'URL", async () => {
    const { findByRole, visited } = renderScreen(
      <ComparateurScreen chambre="assemblee" params={params} />,
      { pathname, routes },
    );
    fireEvent.click(await findByRole("button", { name: "Retirer Camille Exemple" }));
    const divergents = await findByRole("button", { name: "Divergents seulement" });
    expect(divergents).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(divergents);
    expect(visited).toEqual([
      "/deputes?compare=dominique-test",
      "/deputes/comparer?slugs=camille-exemple%2Cdominique-test&divergents=1",
    ]);
  });

  it("compare les amendements et charge ceux d'un élu à la demande, dix par dix", async () => {
    const { findByRole, getByRole, queryByRole } = renderScreen(
      <ComparateurScreen chambre="assemblee" params={params} />,
      { pathname, routes },
    );
    const section = await findByRole("region", { name: "Amendements" });
    // 2 déposés, 1 adopté : 50 % d'adoption (fixtures).
    expect(section).toHaveTextContent("2 proposés");
    expect(section).toHaveTextContent("1 adopté");
    expect(section).toHaveTextContent("(50% adoption)");
    expect(section).toHaveTextContent("calculés par CLAIR");

    const bouton = getByRole("button", {
      name: "Amendements de Camille Exemple",
    });
    expect(bouton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(bouton);
    const liste = await findByRole("list", { name: "Amendements de Camille Exemple" });
    expect(await within(liste).findAllByRole("listitem")).toHaveLength(10);
    expect(getByRole("button", { name: "Amendements de Camille Exemple" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    fireEvent.click(getByRole("button", { name: "Voir plus" }));
    await within(liste).findByText("N° 12");
    expect(within(liste).getAllByRole("listitem")).toHaveLength(12);
    expect(queryByRole("button", { name: "Voir plus" })).toBeNull();
  });

  it("signale une erreur récupérable", async () => {
    const { findByRole } = renderScreen(<ComparateurScreen chambre="senat" params={params} />, {
      pathname: "/senateurs/comparer",
      routes: {},
    });
    expect(await findByRole("alert")).toHaveTextContent("Le chargement a échoué");
  });
});
