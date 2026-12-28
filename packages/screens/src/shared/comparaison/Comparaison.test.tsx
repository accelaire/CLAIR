import { screen, within } from "@testing-library/react";
import { Users } from "lucide-react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { CarteComparee, CartesComparees } from "./Comparaison.tsx";
import type { Cellule } from "./comparer.ts";
import { TableauComparatif } from "./TableauComparatif.tsx";

const complet = (valeur: number | null, plus: Partial<Cellule> = {}): Cellule => ({
  valeur,
  couverture: { etat: "complete", perimetre: null },
  ...plus,
});

describe("TableauComparatif", () => {
  it("met en avant la plus grande valeur, et dit ce qu'une case ne couvre pas", () => {
    renderScreen(
      <TableauComparatif
        etiquette="Comparaison fictive"
        colonnes={[
          { cle: "a", nom: "Fictif A" },
          { cle: "b", nom: "Fictif B" },
        ]}
        sections={[
          {
            titre: "Chiffres",
            icone: Users,
            lignes: [
              {
                libelle: "Membres",
                aide: "Définition.",
                cellules: [complet(12, { lien: "/a" }), complet(30)],
              },
              {
                libelle: "Part",
                jauge: true,
                cellules: [complet(40, { texte: "40 %" }), complet(null)],
              },
              {
                libelle: "Questions",
                detail: true,
                cellules: [
                  { valeur: null, couverture: { etat: "aucune", perimetre: null } },
                  { valeur: 900, couverture: { etat: "partielle", perimetre: null } },
                ],
              },
            ],
          },
        ]}
      />,
    );
    expect(screen.getByRole("table", { name: "Comparaison fictive : Chiffres" })).toBeVisible();
    const cellules = (nom: RegExp) =>
      within(screen.getByRole("row", { name: nom })).getAllByRole("cell");
    const membres = cellules(/^Membres/);
    expect(within(membres[0] as HTMLElement).getByRole("link", { name: "12" })).toHaveAttribute(
      "href",
      "/a",
    );
    expect(membres[1]).toHaveTextContent("30 (valeur la plus haute)");
    // Une seule case comparable : rien n'est mis en avant.
    expect(cellules(/^Part/).map((c) => c.textContent)).toEqual(["40 %", "—"]);
    const questions = cellules(/^Questions/);
    expect(questions[0]).toHaveTextContent("pas de données");
    expect(questions[1]).toHaveTextContent("900partiel");
    expect(screen.getByRole("button", { name: /chiffre partiel, Questions/ })).toBeInTheDocument();
  });
});

describe("CartesComparees", () => {
  it("n'ajoute plus rien au maximum, et nomme sans lien qui n'a pas de page", () => {
    renderScreen(
      <CartesComparees label="Comparés">
        <CarteComparee
          portrait={null}
          nom="Camille Exemple"
          href={null}
          retirer={{ href: "/sans", libelle: "Retirer Camille Exemple" }}
        />
      </CartesComparees>,
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Camille Exemple" }).querySelector("a")).toBeNull();
    expect(screen.getByRole("link", { name: "Retirer Camille Exemple" })).toHaveAttribute(
      "href",
      "/sans",
    );
  });
});
