import type { DeclarationHatvp } from "@clair/data";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { DeclarationsHatvp } from "./DeclarationsHatvp.tsx";
import { estModification, etatDeclaration } from "./declarations.ts";
import { contenuInterets, declaration, reponseDeclarations } from "./fixtures.ts";

const CHEMIN = "/deputes/camille-exemple/declarations";

const rendre = (declarations: DeclarationHatvp[], reponse: unknown = reponseDeclarations) =>
  renderScreen(<DeclarationsHatvp declarations={declarations} cheminApi={CHEMIN} />, {
    routes: { [CHEMIN]: reponse },
  });

describe("etatDeclaration", () => {
  it("dit où en est chaque publication", () => {
    const etat = (patch: Partial<DeclarationHatvp>) => etatDeclaration(declaration(patch));
    expect(etat({})).toBe("Publiée le 2 décembre 2024");
    expect(etat({ datePublication: null })).toBe("Publiée");
    expect(etat({ publication: "prefecture" })).toBe(
      "Déposée le 10 septembre 2024 · consultable en préfecture",
    );
    expect(etat({ publication: "prefecture_a_venir", dateDepot: null })).toBe(
      "Déposée · bientôt consultable en préfecture",
    );
    expect(etat({ publication: "a_venir", dateDepot: null })).toBe("Déposée · publication à venir");
    expect(etat({ publication: "en_cours" })).toBe("En cours d’examen par la HATVP");
    expect(etat({ publication: "autre" })).toBe("Livrée");
    expect(etat({ publication: "autre", statut: "", dateDepot: null })).toBe("Déposée");
  });

  it("reconnaît une déclaration modificative", () => {
    expect(estModification("diam")).toBe(true);
    expect(estModification("dia")).toBe(false);
  });
});

describe("DeclarationsHatvp", () => {
  it("affiche le contenu de la plus récente, tel que saisi", () => {
    const { container } = rendre([declaration()]);
    expect(screen.getByRole("heading", { name: "Ses intérêts déclarés" })).toBeInTheDocument();
    expect(screen.getByText("Déclaration du 10 septembre 2024")).toBeInTheDocument();
    expect(container).toHaveTextContent("Société Fictive non publié par la HATVP");
    expect(container).toHaveTextContent("01/2019 – en cours · non conservée");
    expect(container).toHaveTextContent("? – 03/2018 · conservée");
    expect(container).toHaveTextContent(
      "Rémunération (net) : 2023 : 44 571 € · 2024 : variable · 2025 : ?",
    );
    expect(container).toHaveTextContent("Rémunération : Aucune");
    expect(container).toHaveTextContent("Sans intitulé");
    expect(container).toHaveTextContent(
      "Néant : activités de consultant des cinq dernières années ; collaborateurs parlementaires",
    );
    expect(screen.getByRole("link", { name: /^Document officiel/ })).toHaveAttribute(
      "href",
      "https://example.org/declaration-1.pdf",
    );
  });

  it("charge une version précédente à la demande, et liste les documents", async () => {
    const { declarations } = reponseDeclarations.data;
    const autre = {
      ...contenuInterets,
      sections: {
        mandatsElectifs: {
          neant: false,
          elements: [
            {
              champs: { mandat: "Mandat fictif" },
              remuneration: null,
              conservee: null,
              commentaire: null,
            },
          ],
        },
      },
    };
    rendre(declarations, {
      ...reponseDeclarations,
      data: { declarations: declarations.map((d) => ({ ...d, contenu: autre })) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Modification du 28 mars 2023" }));
    expect(screen.getByRole("status")).toHaveTextContent("Chargement de la déclaration…");
    expect(await screen.findByText("Mandat fictif")).toBeInTheDocument();
    expect(screen.getByText(/consultable en préfecture$/)).toBeInTheDocument();
    expect(screen.getByText(/la loi le rend seulement consultable/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /patrimoniale : page sur hatvp.fr/ })).toHaveAttribute(
      "href",
      "https://example.org/fiche",
    );
  });

  it("dit qu'un contenu n'a pas pu être chargé", async () => {
    rendre([declaration({ contenu: null, document: null })], {
      ...reponseDeclarations,
      data: { declarations: [] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Le contenu de cette version n’a pas pu être chargé.",
    );
    expect(screen.queryByRole("link", { name: /^Document officiel/ })).toBeNull();
  });

  it("nomme la fonction des versions quand la personne en a plusieurs", () => {
    renderScreen(
      <DeclarationsHatvp
        declarations={[
          declaration({ typeMandat: "gouvernement", qualite: "Ministre des exemples" }),
          declaration({ id: "b", dateDepot: null }),
          declaration({ id: "c", typeMandat: "autre" }),
        ]}
        source={reponseDeclarations.source}
        cheminApi={CHEMIN}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Gouvernement, déclaration du 10 septembre 2024" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Assemblée, déclaration" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Autre, déclaration du/ })).toBeInTheDocument();
    // Un membre du Gouvernement n'a pas de collaborateurs « parlementaires ».
    expect(screen.getByText(/Néant :.*collaborateurs et leurs autres activités/)).toBeVisible();
    expect(screen.getByText(/Ministre des exemples · Publiée/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /open data de la HATVP/ })).toHaveAttribute(
      "href",
      "https://example.org/open-data",
    );
  });

  it("ne liste que les documents sans contenu publié", () => {
    rendre([declaration({ contenuDisponible: false, contenu: null })]);
    expect(screen.queryByRole("heading", { name: "Ses intérêts déclarés" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Ses déclarations" })).toBeInTheDocument();
  });
});
