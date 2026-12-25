import type { GouvernementsReponse } from "@clair/data";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { gouvernementsFixture } from "./fixtures.ts";
import { GouvernementsListeScreen } from "./GouvernementsListeScreen.tsx";

const PATH = "/gouvernements";
const afficher = (params = {}, reponse: GouvernementsReponse = gouvernementsFixture) =>
  renderScreen(
    <GouvernementsListeScreen
      params={params}
      initialData={reponse}
      maintenant={Date.parse("2026-11-01T11:00:00Z")}
    />,
    { routes: {}, pathname: PATH },
  );
const carte = (nom: string) =>
  screen.getByRole("button", { name: new RegExp(`Gouvernement ${nom} `) });

describe("GouvernementsListeScreen : comparaison", () => {
  it("coche des gouvernements, la sélection dans l'URL, jusqu'au comparateur", () => {
    const { visited } = afficher({ compare: "fictif-i,imaginaire,inconnu" });
    expect(carte("Fictif I")).toHaveAttribute("aria-pressed", "true");
    expect(carte("Fictif II")).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("link", { name: "Gouvernement Fictif I" })).toBeNull();
    expect(screen.getByRole("link", { name: /^Comparer/ })).toHaveAttribute(
      "href",
      "/gouvernements/comparer?slugs=fictif-i%2Cimaginaire",
    );
    fireEvent.click(carte("Fictif II"));
    fireEvent.click(carte("Fictif I"));
    expect(visited).toEqual([
      `${PATH}?compare=fictif-i%2Cimaginaire%2Cfictif-ii`,
      `${PATH}?compare=imaginaire`,
    ]);
  });

  it("vide la sélection sans quitter le mode, et refuse un cinquième choix", () => {
    const quatre = [1, 2, 3, 4, 5].map((i) => ({
      ...(gouvernementsFixture.data[2] as GouvernementsReponse["data"][number]),
      uid: `G${i}`,
      slug: `g${i}`,
      nom: `Fictif ${i}`,
    }));
    const { visited } = afficher(
      { compare: "g1,g2,g3,g4" },
      { ...gouvernementsFixture, data: quatre },
    );
    expect(carte("Fictif 5")).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(carte("Fictif 5"));
    expect(visited).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: /vider|effacer/i }));
    expect(visited).toEqual([PATH]);
    expect(screen.getByText(/Mode comparaison actif/)).toBeInTheDocument();
  });

  it("s'ouvre par ?compare=true et se quitte en nettoyant l'adresse", () => {
    const { visited } = afficher({ compare: "true" });
    expect(screen.getByText(/sélectionner 2 à 4 gouvernements/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quitter la comparaison" }));
    expect(visited).toEqual([PATH]);
    fireEvent.click(screen.getByRole("button", { name: "Comparer des gouvernements" }));
    expect(screen.getByText(/Mode comparaison actif/)).toBeInTheDocument();
  });

  it("mène aux ministres, à la page du président et de la Première ministre", () => {
    const data = gouvernementsFixture.data.map((g) => ({
      ...g,
      presidence: g.presidence && { ...g.presidence, slug: "ariane-exemple" },
      premierMinistre: g.premierMinistre && { ...g.premierMinistre, slug: "membre-fictif" },
    }));
    const { container } = afficher({}, { ...gouvernementsFixture, data });
    expect(screen.getByRole("link", { name: "Tous les ministres" })).toHaveAttribute(
      "href",
      "/gouvernements/membres",
    );
    expect(screen.getByRole("link", { name: "Ariane Exemple" })).toHaveAttribute(
      "href",
      "/gouvernements/membres/ariane-exemple",
    );
    expect(screen.getByRole("link", { name: "Dominique Imaginaire" })).toHaveAttribute(
      "href",
      "/gouvernements/membres/membre-fictif",
    );
    // Le fil d'Ariane de la page d'un président mène à cette ancre.
    expect(container.querySelector("#PO-PRES-A")).not.toBeNull();
  });
});
