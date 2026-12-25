import { fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { AmendementsOnglet } from "./AmendementsOnglet.tsx";
import { scrutinDetailExemple } from "./fixtures.ts";
import { ScrutinInfos } from "./ScrutinInfos.tsx";

describe("AmendementsOnglet", () => {
  it("mène de la défense d'un amendement au débat du vote et à la séance", () => {
    const scrutin = scrutinDetailExemple({ seance: { uid: "SEANCE-EXEMPLE", rang: 2 } });
    const { getByRole } = renderScreen(
      <AmendementsOnglet scrutin={scrutin} debatHref="/scrutins/101?onglet=debats" />,
    );
    expect(getByRole("link", { name: "Lire le débat de ce vote" })).toHaveAttribute(
      "href",
      "/scrutins/101?onglet=debats",
    );
    expect(getByRole("link", { name: "Voir dans la séance" })).toHaveAttribute(
      "href",
      "/reunions/SEANCE-EXEMPLE?vote=scrutin-exemple-1&rang=2",
    );
  });

  it("n'affiche aucun lien sans débat ni séance", () => {
    const { queryByRole } = renderScreen(
      <AmendementsOnglet scrutin={scrutinDetailExemple()} debatHref={null} />,
    );
    expect(queryByRole("link", { name: "Lire le débat de ce vote" })).toBeNull();
    expect(queryByRole("link", { name: "Voir dans la séance" })).toBeNull();
  });
});

describe("AmendementsOnglet, séance", () => {
  it("dit le parent, les sous-amendements et l'alinéa visé", () => {
    const [amendement] = scrutinDetailExemple().amendements;
    if (!amendement) throw new Error("fixture sans amendement");
    const { getByRole, getByText } = renderScreen(
      <AmendementsOnglet
        scrutin={scrutinDetailExemple({
          amendements: [
            {
              ...amendement,
              alinea: "2",
              sousAmendementsCount: 1,
              amendementParent: {
                id: "parent",
                uid: "AMPARENT",
                numero: "3",
                auteurLibelle: "Mme Lou Prototype",
              },
            },
          ],
        })}
      />,
    );
    expect(getByText("Article 1er, alinéa 2")).toBeInTheDocument();
    expect(getByRole("link", { name: "l'amendement n°3 de Mme Lou Prototype" })).toHaveAttribute(
      "href",
      "/dossiers/DOSSIER-EXEMPLE?tab=amendements&amendement=AMPARENT",
    );
    expect(getByRole("button", { name: "1 sous-amendement" })).toBeInTheDocument();
  });
});

describe("AmendementsOnglet, texte", () => {
  it("déplie le texte, l'exposé et les signataires d'un amendement", () => {
    const [amendement] = scrutinDetailExemple().amendements;
    if (!amendement) throw new Error("fixture sans amendement");
    const { getByRole, getByText, queryByText } = renderScreen(
      <AmendementsOnglet
        scrutin={scrutinDetailExemple({
          amendements: [
            { ...amendement, auteurLibelle: "Camille Exemple, Alex Fictif et Sacha Modele" },
          ],
        })}
      />,
    );
    expect(getByText("par Camille Exemple et 2 cosignataires")).toBeInTheDocument();
    expect(queryByText("Texte d'exemple du dispositif.")).toBeNull();
    const bouton = getByRole("button", { name: "Lire le texte de l'amendement n°7" });
    fireEvent.click(bouton);
    expect(bouton).toHaveAttribute("aria-expanded", "true");
    expect(getByText("Texte d'exemple du dispositif.")).toBeInTheDocument();
    expect(getByText("Exposé d'exemple.")).toBeInTheDocument();
    expect(getByText("Camille Exemple, Alex Fictif et Sacha Modele")).toBeInTheDocument();
  });
});

describe("ScrutinInfos", () => {
  it("lie le groupe et l'élu cités dans « Vote demandé par »", async () => {
    // Groupe et élus fictifs ; le groupe vient de `/groupes` de la législature du scrutin.
    const scrutin = scrutinDetailExemple({
      demandeurTexte: 'M. Alex Fictif et les membres du groupe "Groupe parlementaire d\'exemple"',
    });
    const { findByRole, getByRole } = renderScreen(<ScrutinInfos scrutin={scrutin} />, {
      routes: {
        "/groupes": (query: Record<string, unknown>) =>
          query.legislature === "17"
            ? {
                data: [
                  {
                    slug: "gpa",
                    chambre: "assemblee",
                    nom: "GPA",
                    nomComplet: "Groupe parlementaire d'exemple",
                  },
                ],
              }
            : { data: [] },
      },
    });
    expect(await findByRole("link", { name: "Groupe parlementaire d'exemple" })).toHaveAttribute(
      "href",
      "/groupes/assemblee/gpa?legislature=17",
    );
    expect(getByRole("link", { name: "Alex Fictif" })).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/deputes\//),
    );
  });
});
