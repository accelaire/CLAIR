import { ApiError } from "@clair/api-client";
import type { PriseDeParoleReunion } from "@clair/data";
import { fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { debatExemple } from "./fixtures.ts";
import { PriseDeParole } from "./PriseDeParole.tsx";

const [base] = debatExemple.data;
if (!base) throw new Error("fixture vide");

/** Prise FICTIVE sans parlementaire relié. */
const anonyme: PriseDeParoleReunion = {
  ...base,
  id: "anonyme",
  ordre: null,
  parlementaire: null,
  orateurPrenom: null,
  orateurNom: null,
  orateurGroupe: "GRP",
  orateurQualite: "Rapporteur",
  hasMore: false,
  sourceUrl: "https://compte-rendu.exemple.test/1",
};

describe("PriseDeParole", () => {
  it("présente un orateur non identifié, son groupe, sa qualité et la source", () => {
    const { getByRole, getByText, queryByRole } = renderScreen(<PriseDeParole prise={anonyme} />);
    expect(
      getByRole("article", { name: "Prise de parole de Orateur non identifié" }),
    ).toBeInTheDocument();
    expect(getByText("GRP")).toBeInTheDocument();
    expect(getByText("Rapporteur")).toBeInTheDocument();
    // Texte entier : rien à déplier.
    expect(queryByRole("button")).toBeNull();
    expect(getByRole("article")).not.toHaveTextContent("…");
  });

  it("nomme l'orateur écrit au compte rendu", () => {
    const { getByText } = renderScreen(
      <PriseDeParole prise={{ ...anonyme, orateurPrenom: "Alex", orateurNom: "Modèle" }} />,
    );
    expect(getByText("Alex Modèle")).toBeInTheDocument();
  });

  it("garde l'extrait et mène au compte rendu quand la suite n'a pas pu être chargée", async () => {
    const { getByRole, findByRole } = renderScreen(
      <PriseDeParole prise={{ ...anonyme, contenu: "Début du propos", hasMore: true }} />,
      {
        routes: {
          "/scrutins/interventions/anonyme": () => Promise.reject(new ApiError(500, "x")),
        },
      },
    );
    fireEvent.click(getByRole("button", { name: "Voir plus" }));
    expect(await findByRole("button", { name: "Voir moins" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(getByRole("article")).toHaveTextContent("Début du propos…");
    expect(getByRole("link", { name: /Voir sur/ })).toHaveAttribute(
      "href",
      "https://compte-rendu.exemple.test/1",
    );
  });

  it("nomme la présidence à son arrivée, puis la dit seulement aux lecteurs d'écran", () => {
    const presidence = { ...anonyme, estPresidence: true, orateurNom: "Modèle" };
    const arrivee = renderScreen(<PriseDeParole prise={presidence} />);
    expect(arrivee.getByText("Modèle")).toBeInTheDocument();
    arrivee.unmount();
    const suite = renderScreen(<PriseDeParole prise={presidence} nommer={false} />);
    expect(suite.queryByText("Modèle")).toBeNull();
    expect(suite.getByText("Présidence :")).toHaveClass("clair-visually-hidden");
  });
});
