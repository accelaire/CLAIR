import { fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { renvoisMotionExemple, titreMotionExemple } from "./fixtures.ts";
import { TitreScrutin } from "./TitreScrutin.tsx";

const rendre = () =>
  renderScreen(<TitreScrutin titre={titreMotionExemple} renvois={renvoisMotionExemple} />);
const ARTICLE = "article 49, alinéa 3, de la Constitution";
const FICHE = "Référence citée dans le titre";

describe("TitreScrutin", () => {
  it("sans renvoi, n'est qu'un titre", () => {
    const { getByRole, queryByRole } = renderScreen(<TitreScrutin titre="un titre d'exemple" />);
    expect(getByRole("heading", { level: 1 })).toHaveTextContent("un titre d'exemple");
    expect(queryByRole("button")).toBeNull();
  });

  it("ouvre la fiche d'un article au clic, avec son explication et Légifrance", () => {
    const { getByRole, queryByRole, getByText } = rendre();
    expect(getByRole("heading", { level: 1 })).toHaveTextContent(titreMotionExemple);
    const reference = getByRole("button", { name: ARTICLE, expanded: false });
    fireEvent.click(reference);
    expect(getByRole("button", { name: ARTICLE, expanded: true })).toBeInTheDocument();
    expect(getByText("Le « 49.3 »")).toBeInTheDocument();
    expect(getByRole("link", { name: /Lire l’article sur Légifrance/ })).toHaveAttribute(
      "href",
      "https://example.org/legifrance/49",
    );
    expect(
      getByRole("link", { name: "Tous les articles de la Constitution expliqués" }),
    ).toHaveAttribute("href", "/comprendre/scrutin#constitution-49-alinea-3");
    fireEvent.click(reference);
    expect(queryByRole("region", { name: FICHE })).toBeNull();
  });

  it("s'ouvre au clavier ; Échap ferme et rend la main à la référence", () => {
    const { getByRole, queryByRole } = rendre();
    const loi = getByRole("button", { name: "loi n° 9999-1 fictive" });
    // Échap sans fiche ouverte, ou une autre touche : rien.
    fireEvent.keyDown(loi, { key: "Escape" });
    fireEvent.keyDown(loi, { key: "a" });
    expect(queryByRole("region", { name: FICHE })).toBeNull();
    fireEvent.keyDown(loi, { key: "Enter" });
    expect(getByRole("link", { name: /Lire le texte sur Légifrance/ })).toBeInTheDocument();
    expect(queryByRole("link", { name: /Tous les articles/ })).toBeNull();
    fireEvent.keyDown(getByRole("region", { name: FICHE }), { key: "Escape" });
    expect(queryByRole("region", { name: FICHE })).toBeNull();
    expect(loi).toHaveFocus();
  });

  it("le bouton « Fermer » rend aussi la main à la référence", () => {
    const { getByRole, queryByRole } = rendre();
    const article = getByRole("button", { name: ARTICLE });
    fireEvent.keyDown(article, { key: " " });
    fireEvent.click(getByRole("button", { name: "Fermer" }));
    expect(queryByRole("region", { name: FICHE })).toBeNull();
    expect(article).toHaveFocus();
  });
});
