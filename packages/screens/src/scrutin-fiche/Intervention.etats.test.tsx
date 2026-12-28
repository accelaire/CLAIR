import { fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { interventionExemple } from "./fixtures.ts";
import { Intervention, nomOrateur } from "./Intervention.tsx";

describe("Intervention", () => {
  it("nomme un orateur non relié par le compte rendu, ou le dit non identifié", () => {
    expect(nomOrateur({ ...interventionExemple, parlementaire: null })).toBe("Camille Exemple");
    expect(
      nomOrateur({
        ...interventionExemple,
        parlementaire: null,
        orateurPrenom: null,
        orateurNom: null,
      }),
    ).toBe("Orateur non identifié");
  });

  it("donne la qualité d'un orateur non relié, sans lien vers une fiche", () => {
    const { getByText, queryByRole } = renderScreen(
      <Intervention
        intervention={{
          ...interventionExemple,
          parlementaire: null,
          orateurPrenom: null,
          orateurNom: "Ministre d'exemple",
          orateurQualite: "Ministre",
        }}
        chambre="senat"
      />,
    );
    expect(getByText("Ministre d'exemple")).toBeInTheDocument();
    expect(getByText("Ministre")).toBeInTheDocument();
    expect(queryByRole("link")).toBeNull();
  });

  it("lie la fiche du sénateur, sans badge de groupe inconnu", () => {
    const parlementaire = interventionExemple.parlementaire;
    const { getByRole, queryByText } = renderScreen(
      <Intervention
        intervention={{ ...interventionExemple, parlementaire: { ...parlementaire, groupe: null } }}
        chambre="senat"
      />,
    );
    expect(getByRole("link", { name: "Camille Exemple" })).toHaveAttribute(
      "href",
      "/senateurs/camille-exemple",
    );
    expect(queryByText("GPA")).toBeNull();
  });

  it("nettoie le texte, le déplie, et renvoie alors au compte rendu", () => {
    const { getByRole, getByText } = renderScreen(
      <Intervention
        intervention={{
          ...interventionExemple,
          type: "explication_vote",
          contenu: "<p>Propos&nbsp;d'exemple &amp; suite<br/>fin</p>",
          hasMore: true,
          sourceUrl: "https://compte-rendu.exemple.test/1",
        }}
        chambre="assemblee"
      />,
      { routes: { "/scrutins/interventions/intervention-1": new Promise(() => undefined) } },
    );
    expect(getByText("Explication de vote")).toBeInTheDocument();
    expect(getByText(/Propos d'exemple & suite/)).toBeInTheDocument();
    fireEvent.click(getByRole("button", { name: "Voir plus" }));
    expect(getByRole("link", { name: /Voir sur assemblee-nationale\.fr/ })).toHaveAttribute(
      "href",
      "https://compte-rendu.exemple.test/1",
    );
  });

  it("la présidence tient sur une ligne nommée, sans bulle ni groupe", () => {
    const { getByText, queryByText } = renderScreen(
      <Intervention
        intervention={{ ...interventionExemple, estPresidence: true }}
        chambre="assemblee"
      />,
    );
    expect(getByText("Présidence")).toBeInTheDocument();
    expect(getByText(/cette prise de parole est inventée/)).toBeInTheDocument();
    expect(queryByText("GPA")).toBeNull();
  });

  it("une interruption garde le groupe écrit au compte rendu, sans qualité", () => {
    const { getByText, queryByText, container } = renderScreen(
      <Intervention
        intervention={{
          ...interventionExemple,
          type: "interruption",
          parlementaire: null,
          orateurGroupe: "Groupe d'exemple",
          orateurQualite: "Qualité d'exemple",
        }}
        chambre="assemblee"
      />,
    );
    expect(container.querySelector("article")).toHaveAttribute("data-genre", "interruption");
    expect(getByText("Groupe d'exemple")).toBeInTheDocument();
    expect(queryByText("Qualité d'exemple")).toBeNull();
  });
});
