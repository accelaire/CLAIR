import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { apercuAvecCandidatures, apercuExemple } from "../fixtures.ts";
import { IndexCirconscriptions } from "./IndexCirconscriptions.tsx";

describe("IndexCirconscriptions", () => {
  it("ne rend rien sans circonscription", () => {
    renderScreen(<IndexCirconscriptions circonscriptions={[]} />);
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("annonce le mode de scrutin seul tant que les candidats ne sont pas connus", () => {
    renderScreen(
      <IndexCirconscriptions
        circonscriptions={[
          ...apercuExemple.circonscriptions,
          { departement: "000", nom: "Circonscription fictive (Série 2)", nbSieges: 1 },
        ]}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Les 3 circonscriptions concernées" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Le mode de scrutin et le bilan/)).toBeInTheDocument();
    expect(screen.getByText("1 siège")).toBeInTheDocument();
    // Code inconnu : lien vers la rubrique, libellé sans rappel de série.
    expect(screen.getByRole("link", { name: /Circonscription fictive/ })).toHaveAttribute(
      "href",
      "/senatoriales-2026/",
    );
  });

  it("donne le nombre de candidats une fois publiés", () => {
    renderScreen(
      <IndexCirconscriptions circonscriptions={apercuAvecCandidatures.circonscriptions} />,
    );
    expect(screen.getByText(/^Les candidats, le mode de scrutin/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Gironde/ })).toHaveTextContent("16 cand. · 6 sièges");
  });

  it("montre toutes les circonscriptions d'emblée, sans bouton pour les déplier", () => {
    renderScreen(<IndexCirconscriptions circonscriptions={apercuExemple.circonscriptions} />);
    expect(screen.getAllByRole("link")).toHaveLength(apercuExemple.circonscriptions.length);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
