import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { auditionsFixture } from "./fixtures.ts";
import { ListeAuditions, pointQuiNomme } from "./ListeAuditions.tsx";

describe("pointQuiNomme", () => {
  const camille = { prenom: "Camille", nom: "Exemple" };

  it("choisit le point qui nomme la personne en entier, à défaut le premier", () => {
    const odj = "Audition de Camille Exemplereau | Audition de Mme Camille EXEMPLE, ministre";
    expect(pointQuiNomme(odj, camille)).toBe("Audition de Mme Camille EXEMPLE, ministre");
    expect(pointQuiNomme("Budget fictif | Questions diverses", camille)).toBe("Budget fictif");
    expect(pointQuiNomme(null, camille)).toBeUndefined();
  });
});

describe("ListeAuditions", () => {
  it("lie chaque réunion, avec le point qui nomme la personne, le jour à Paris et le poste", () => {
    renderScreen(<ListeAuditions reponse={auditionsFixture} />);
    const [premiere] = screen.getAllByRole("listitem");
    expect(premiere).toHaveTextContent("Audition de Camille Éxemple, ministre des jardins");
    expect(premiere).toHaveTextContent("4 mars 2026 · Sénat · Jardins");
    expect(screen.getByRole("link", { name: "Commission fictive des jardins" })).toHaveAttribute(
      "href",
      "/reunions/RUFICTIF1",
    );
    expect(screen.getByText("3 auditions au Parlement")).toBeInTheDocument();
  });

  it("dit en toutes lettres qu'une audition est annulée", () => {
    renderScreen(<ListeAuditions reponse={auditionsFixture} />);
    const [, annulee, derniere] = screen.getAllByRole("listitem");
    expect(annulee).toHaveTextContent("Ministre · annulée");
    expect(derniere).not.toHaveTextContent("annulée");
    if (derniere) expect(within(derniere).getByRole("link")).not.toHaveAttribute("data-annulee");
  });

  it("explique la règle de repérage, et depuis quand l'agenda est connu", async () => {
    renderScreen(<ListeAuditions reponse={auditionsFixture} />);
    fireEvent.click(screen.getByRole("button", { name: "Aide : auditions au Parlement" }));
    expect(await screen.findByText(/ne remonte qu'au 7 janvier 2025/)).toBeInTheDocument();
  });

  it("n'invente pas de date quand l'agenda n'en donne pas", async () => {
    renderScreen(<ListeAuditions reponse={{ ...auditionsFixture, depuis: null }} />);
    fireEvent.click(screen.getByRole("button", { name: "Aide : auditions au Parlement" }));
    expect(await screen.findByText(/repérées par CLAIR/)).toBeInTheDocument();
    expect(screen.queryByText(/ne remonte/)).toBeNull();
  });
});
