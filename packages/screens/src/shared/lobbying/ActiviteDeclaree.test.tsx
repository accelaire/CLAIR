import { ApiError } from "@clair/api-client";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { activiteExemple, activiteExemple2 } from "../../lobbying-liste/fixtures.ts";
import { renderScreen } from "../../test-utils.tsx";
import { ActiviteDeclaree } from "./ActiviteDeclaree.tsx";

const CHEMIN = `/lobbying/activites/${activiteExemple.id}`;
const complets = { data: { tiers: ["A", "B", "C", "D", "E"].map((x) => `Client Exemple ${x}`) } };

const ligne = (terme: string) => screen.getByText(terme).closest("div");

describe("ActiviteDeclaree", () => {
  it("donne tout ce que l'organisation a déclaré, le texte libre entre guillemets", () => {
    renderScreen(<ActiviteDeclaree activite={activiteExemple} declarant="Fédération Exemple" />);
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(activiteExemple.objet);
    expect(screen.getByText("Publiée le 28 mars 2026, pour l’exercice 2025")).toBeInTheDocument();
    expect(ligne("Responsables publics visés")).toHaveTextContent("« Précision fictive");
    expect(ligne("Décisions visées")).toHaveTextContent(
      "Lois, y compris constitutionnelles ; Actes réglementaires",
    );
    expect(ligne("Actions menées")).toHaveTextContent(
      "Organiser des discussions informelles « Visite de jardin fictive »",
    );
    expect(ligne("Pour le compte de")).toHaveTextContent(
      "et de Fédération Exemple, en son nom propre",
    );
  });

  it("tait ce qui n'est pas déclaré", () => {
    renderScreen(<ActiviteDeclaree activite={activiteExemple2} declarant="Exemple" titleAs="h2" />);
    expect(screen.getByRole("heading", { level: 2 })).toBeInTheDocument();
    expect(screen.getAllByRole("term")).toHaveLength(1);
    expect(ligne("Responsables publics visés")).toHaveTextContent(
      "Administration : Directeur d'exemple",
    );
  });

  it("montre les ministères au-delà du sixième à la demande", () => {
    renderScreen(<ActiviteDeclaree activite={activiteExemple} declarant="Exemple" />);
    expect(screen.queryByText(/Ministère d'exemple H/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "et 2 autres" }));
    expect(screen.getByText(/Ministère d'exemple H/)).toBeInTheDocument();
  });

  it("laisse entière une liste qui ne dépasse que d'un", () => {
    renderScreen(
      <ActiviteDeclaree
        activite={{
          ...activiteExemple,
          cibles: activiteExemple.cibles.slice(0, 8),
          tiersCount: 2,
          enPropre: false,
          actionPrecision: null,
        }}
        declarant="Exemple"
      />,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/Ministère d'exemple G/)).toBeInTheDocument();
    expect(ligne("Pour le compte de")).not.toHaveTextContent("en son nom propre");
    expect(ligne("Actions menées")).toHaveTextContent("Autres : à préciser");
  });

  it("charge les autres clients à la demande, et réessaie après une panne", async () => {
    let enPanne = true;
    renderScreen(<ActiviteDeclaree activite={activiteExemple} declarant="Exemple" />, {
      routes: {
        [CHEMIN]: () => (enPanne ? Promise.reject(new ApiError(500, CHEMIN)) : complets),
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "et 3 autres" }));
    expect(screen.getByRole("button", { name: "chargement…" })).toBeDisabled();
    const bouton = await screen.findByRole("button", { name: "et 3 autres" });
    enPanne = false;
    fireEvent.click(bouton);
    expect(await screen.findByText(/Client Exemple E/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /et 3 autres/ })).toBeNull();
  });

  it("accorde « autre » au singulier", () => {
    renderScreen(
      <ActiviteDeclaree activite={{ ...activiteExemple, tiersCount: 3 }} declarant="Exemple" />,
    );
    expect(screen.getByRole("button", { name: "et 1 autre" })).toBeInTheDocument();
  });
});
