import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { MethodologieScreen } from "./MethodologieScreen.tsx";

describe("MethodologieScreen", () => {
  it("présente les sources, la synchronisation, l'IA, le modèle, la stack et les limites", () => {
    const { getByRole, getAllByRole, container } = renderScreen(<MethodologieScreen />);
    expect(getByRole("heading", { level: 1 })).toHaveTextContent("Méthodologie");
    expect(getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Sources de données",
      "Synchronisation des données",
      "Enrichissement par intelligence artificielle",
      "Modèle de données",
      "Stack technique",
      "Gouvernements et ministres",
      "Questions au Gouvernement",
      "Application des lois",
      "Comparer les gouvernements",
      "Déclarations HATVP",
      "Mandats locaux",
      "Agenda",
      "Liens vers le droit",
      "Limitations et transparence",
    ]);
    expect(getByRole("link", { name: /^Assemblée nationale - Open Data/ })).toHaveAttribute(
      "href",
      "https://data.assemblee-nationale.fr",
    );
    expect(getByRole("link", { name: /^Mistral AI/ })).toHaveAttribute("target", "_blank");
    expect(getByRole("heading", { level: 4, name: "Note sur le comptage" })).toBeInTheDocument();
    expect(container.querySelector("#hatvp")).not.toBeNull();
    expect(container.querySelector("#enrichissement-ia")).not.toBeNull();
  });

  it("garde les ancres citées par les autres pages", () => {
    const { container } = renderScreen(<MethodologieScreen />);
    for (const ancre of [
      "gouvernements",
      "questions",
      "application-des-lois",
      "declarations-hatvp",
      "mandats-locaux",
      "agenda",
      "liens-vers-le-droit",
    ]) {
      expect(container.querySelector(`#${ancre}`)).not.toBeNull();
    }
  });
});
