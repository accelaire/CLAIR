import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { personneFictive } from "../gouvernements-liste/fixtures.ts";
import { renderScreen } from "../test-utils.tsx";
import { ChiffresPartiels, LigneMotion, LigneProjet, LigneSources, Portrait } from "./Elements.tsx";
import { gouvernementFictif, motionFictive } from "./fixtures.ts";

const [projet] = gouvernementFictif.bilan?.textes?.liste ?? [];
if (!projet) throw new Error("fixture sans projet");
const personne = personneFictive("PA1", "Camille", "Fictif", "M.", "camille-fictif");

describe("Portrait", () => {
  const rendre = (surcharge: Partial<typeof personne>) =>
    renderScreen(<Portrait personne={{ ...personne, ...surcharge }} />).container.querySelector(
      "[data-taille]",
    );
  const commons = { url: "https://photo.exemple.test/commons", licence: "CC BY 4.0" };

  it("préfère la photo de la fiche, sans crédit", () => {
    const portrait = rendre({
      parlementaire: {
        slug: "camille-fictif",
        chambre: "assemblee",
        photoUrl: "https://photo.exemple.test/fiche",
      },
      photo: { ...commons, auteur: "Lou Exemple" },
    });
    expect(portrait?.querySelector("img")).toHaveAttribute(
      "src",
      "https://photo.exemple.test/fiche",
    );
    expect(portrait).not.toHaveAttribute("title");
  });

  it("crédite la photo de Wikimedia Commons, avec ou sans auteur", () => {
    expect(rendre({ photo: { ...commons, auteur: "Lou Exemple" } })).toHaveAttribute(
      "title",
      "Photo : Lou Exemple, CC BY 4.0, Wikimedia Commons",
    );
    const sansAuteur = rendre({ photo: { ...commons, auteur: null } });
    expect(sansAuteur).toHaveAttribute("title", "Photo : CC BY 4.0, Wikimedia Commons");
    expect(sansAuteur?.querySelector("img")).toHaveAttribute("src", commons.url);
  });

  it("montre les initiales sans photo", () => {
    const portrait = rendre({});
    expect(portrait).toHaveTextContent("CF");
    expect(portrait?.querySelector("img")).toBeNull();
  });
});

describe("LigneProjet", () => {
  it("écrit le numéro d'une loi sans adresse, sans lien", () => {
    renderScreen(
      <LigneProjet projet={{ ...projet, loi: { numero: "2026-9", urlLegifrance: null } }} />,
    );
    expect(screen.getByText("loi n° 2026-9")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /loi n°/ })).toBeNull();
  });
});

describe("LigneMotion", () => {
  it("dit ce que les archives d'une motion ancienne ne donnent pas", () => {
    renderScreen(
      <LigneMotion
        motion={{
          ...motionFictive,
          premierSignataire: null,
          pour: null,
          majoriteRequise: null,
          scrutin: null,
        }}
      />,
    );
    expect(screen.getByRole("listitem")).toHaveTextContent(
      "Motion de censure : voix non publiées, rejetée · vote du 15 janvier 2026",
    );
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("dit qu'une motion adoptée a renversé le gouvernement", () => {
    renderScreen(<LigneMotion motion={{ ...motionFictive, adoptee: true }} />);
    expect(screen.getByRole("listitem")).toHaveTextContent(
      /289 requises, adoptée, le gouvernement est renversé/,
    );
  });
});

describe("ChiffresPartiels", () => {
  it("ne dit rien de chiffres complets", () => {
    renderScreen(<ChiffresPartiels couverture={{ etat: "complete", perimetre: null }} />);
    expect(screen.queryByText("Chiffres partiels")).toBeNull();
  });

  it("explique des chiffres partiels même sans périmètre connu", async () => {
    renderScreen(<ChiffresPartiels couverture={{ etat: "partielle", perimetre: null }} />);
    fireEvent.click(screen.getByRole("button", { name: /chiffres partiels/i }));
    expect(
      await screen.findByText(/Chiffres partiels : une partie de la période seulement\./),
    ).toBeInTheDocument();
  });
});

describe("LigneSources", () => {
  it("accorde le mot au nombre de sources", () => {
    const [une, deux] = ["Une", "Deux"].map((libelle) => ({
      libelle,
      url: `https://example.org/${libelle}`,
    }));
    if (!une || !deux) throw new Error("sources manquantes");
    const seule = renderScreen(<LigneSources sources={[une]} />);
    expect(seule.container.querySelector("p")).toHaveTextContent(/^Source : Une/);
    seule.unmount();
    const plusieurs = renderScreen(<LigneSources sources={[une, deux]} />);
    expect(plusieurs.container.querySelector("p")).toHaveTextContent(/^Sources : Une.*, Deux/);
  });
});
