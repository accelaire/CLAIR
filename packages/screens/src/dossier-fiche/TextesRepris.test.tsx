import { fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { dossierLoiExemple, texteReprisExemple } from "./fixtures.ts";
import { relationDuTexte, TextesRepris } from "./TextesRepris.tsx";

describe("relationDuTexte", () => {
  it("mesure toujours le texte ancien, dans les deux sens", () => {
    const tout = { relation: "reprend", partRetrouvee: 0.874 } as const;
    expect(relationDuTexte(tout, "reprend")).toBe("En reprend l’essentiel (87 % de ce texte)");
    expect(relationDuTexte(tout, "reprisPar")).toBe("Reprend l’essentiel de celui-ci (87 %)");
    const partie = { relation: "en_partie", partRetrouvee: 0.3 } as const;
    expect(relationDuTexte(partie, "reprend")).toBe("En reprend une partie");
    expect(relationDuTexte(partie, "reprisPar")).toBe("Reprend une partie de celui-ci");
  });
});

describe("TextesRepris", () => {
  it("ne montre rien sans rapprochement", () => {
    const { container } = renderScreen(<TextesRepris />);
    expect(container.querySelector("h2")).toBeNull();
  });

  it("dit d'où vient le rapprochement et montre cinq textes, puis tous", () => {
    const { getByRole, getAllByRole, getByText } = renderScreen(
      <TextesRepris reprend={dossierLoiExemple.reprend} reprisPar={dossierLoiExemple.reprisPar} />,
    );
    expect(getByText(/comparés mot pour mot, sans IA/)).toBeInTheDocument();
    expect(getByRole("heading", { name: "Ce texte reprend (7)" })).toBeInTheDocument();
    expect(getByRole("heading", { name: "Repris par (1)" })).toBeInTheDocument();
    expect(getAllByRole("link")).toHaveLength(6);
    const plus = getByRole("button", { name: "Voir les 2 autres", expanded: false });
    fireEvent.click(plus);
    expect(getAllByRole("link")).toHaveLength(8);
    fireEvent.click(getByRole("button", { name: "Voir moins", expanded: true }));
    expect(getAllByRole("link")).toHaveLength(6);
  });

  it("un seul texte de trop se nomme « le dernier » ; un auteur peut être sans groupe", () => {
    const { getByRole, getAllByRole, getByText } = renderScreen(
      <TextesRepris
        reprisPar={Array.from({ length: 6 }, (_, rang) =>
          texteReprisExemple({
            uid: `DL${rang}`,
            auteur: {
              slug: "sacha-modele",
              nom: rang === 0 ? "Sacha Modèle" : "Lou Prototype",
              groupe:
                rang === 1 ? { slug: "sans-couleur", nom: "Sans couleur", couleur: null } : null,
            },
          }),
        )}
      />,
    );
    expect(getByRole("button", { name: "Voir le dernier" })).toBeInTheDocument();
    expect(getByText(/Sacha Modèle/)).toBeInTheDocument();
    expect(getByText(/Sans couleur/)).toBeInTheDocument();
    expect(getAllByRole("link")[0]).toHaveAttribute("href", "/dossiers/DL0");
  });
});
