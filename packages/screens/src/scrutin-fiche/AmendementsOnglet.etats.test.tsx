import { fireEvent, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { AmendementsOnglet } from "./AmendementsOnglet.tsx";
import { scrutinDetailExemple } from "./fixtures.ts";

const [amendement] = scrutinDetailExemple().amendements;
if (!amendement) throw new Error("fixture sans amendement");

describe("AmendementsOnglet, cas limites", () => {
  it("n'offre aucun lien de dossier quand ni l'amendement ni le scrutin n'en ont", () => {
    const { getByRole, queryByRole, queryByText } = renderScreen(
      <AmendementsOnglet
        scrutin={scrutinDetailExemple({
          dossier: null,
          amendements: [{ ...amendement, dossier: null, defense: null }],
        })}
      />,
    );
    fireEvent.click(getByRole("button", { name: /Lire le texte/ }));
    expect(queryByRole("link", { name: /Voir l'amendement dans son dossier/ })).toBeNull();
    expect(queryByText("Défendu en séance")).toBeNull();
  });

  it("prend le dossier du scrutin et lie le sous-amendement à son parent", () => {
    const { getByRole } = renderScreen(
      <AmendementsOnglet
        scrutin={scrutinDetailExemple({
          amendements: [
            {
              ...amendement,
              dossier: null,
              amendementParent: {
                id: "amendement-parent",
                uid: "AMDT-PARENT",
                numero: "3",
                auteurLibelle: null,
              },
            },
          ],
        })}
        debatHref="/scrutins/101?onglet=debats"
      />,
    );
    expect(getByRole("link", { name: "l'amendement n°3" })).toHaveAttribute(
      "href",
      expect.stringContaining("AMDT-PARENT"),
    );
    fireEvent.click(getByRole("button", { name: /Lire le texte/ }));
    expect(getByRole("link", { name: /Voir l'amendement dans son dossier/ })).toHaveAttribute(
      "href",
      expect.stringContaining("DOSSIER-EXEMPLE"),
    );
    expect(getByRole("link", { name: "Lire le débat de ce vote" })).toBeInTheDocument();
  });

  it("nomme l'auteur de l'amendement parent, et le Gouvernement avec son article", () => {
    const parent = (auteurLibelle: string) => ({
      ...amendement,
      id: `sous-${auteurLibelle}`,
      amendementParent: { id: "p", uid: "AMDT-PARENT", numero: "3", auteurLibelle },
    });
    const { getByRole } = renderScreen(
      <AmendementsOnglet
        scrutin={scrutinDetailExemple({
          amendements: [parent("Alex Fictif, Camille Exemple"), parent("Le Gouvernement")],
        })}
      />,
    );
    expect(getByRole("link", { name: "l'amendement n°3 de Alex Fictif" })).toBeInTheDocument();
    expect(getByRole("link", { name: "l'amendement n°3 du Gouvernement" })).toBeInTheDocument();
  });

  it("cite l'amendement parent sans lien quand aucun dossier n'est connu", () => {
    const { getByText, queryByRole } = renderScreen(
      <AmendementsOnglet
        scrutin={scrutinDetailExemple({
          dossier: null,
          amendements: [
            {
              ...amendement,
              dossier: null,
              amendementParent: {
                id: "p",
                uid: "AMDT-PARENT",
                numero: "3",
                auteurLibelle: null,
              },
            },
          ],
        })}
      />,
    );
    expect(getByText(/Sous-amendement à l'amendement n°3/)).toBeInTheDocument();
    expect(queryByRole("link", { name: /l'amendement n°3/ })).toBeNull();
  });

  it("dit que le texte manque, sans article visé ni auteur", () => {
    const { getByRole, getByText, queryByText } = renderScreen(
      <AmendementsOnglet
        scrutin={scrutinDetailExemple({
          amendements: [
            {
              ...amendement,
              articleVise: null,
              auteurLibelle: null,
              dispositif: null,
              exposeSommaire: null,
            },
          ],
        })}
      />,
    );
    expect(queryByText("Article 1er")).toBeNull();
    expect(queryByText(/^par /)).toBeNull();
    fireEvent.click(getByRole("button", { name: /Lire le texte/ }));
    expect(getByText("Texte non disponible")).toBeInTheDocument();
    expect(queryByText("Exposé sommaire")).toBeNull();
    expect(queryByText("Texte de l'amendement")).toBeNull();
  });

  it("abrège trois signataires et donne leur liste dans le texte déplié", () => {
    const auteurLibelle = "Camille Exemple, Alex Fictif, Dominique Modèle";
    const { getByRole, getByText, queryByText } = renderScreen(
      <AmendementsOnglet
        scrutin={scrutinDetailExemple({
          amendements: [
            { ...amendement, auteurLibelle },
            {
              ...amendement,
              id: "deux",
              numero: "8",
              auteurLibelle: "Camille Exemple et Alex Fictif",
            },
          ],
        })}
      />,
    );
    expect(getByText("par Camille Exemple et 2 cosignataires")).toBeInTheDocument();
    expect(getByText("par Camille Exemple et Alex Fictif")).toBeInTheDocument();
    expect(queryByText(auteurLibelle)).toBeNull();
    fireEvent.click(getByRole("button", { name: /Lire le texte de l'amendement n°7/ }));
    expect(getByText(auteurLibelle)).toBeInTheDocument();
  });

  it("ne lie sous la défense que ce qui est sur le site : débat, séance", () => {
    const sans = renderScreen(<AmendementsOnglet scrutin={scrutinDetailExemple()} />);
    const defense = sans.getByRole("region", { name: /^Défense de l'amendement n° 7/ });
    expect(defense).toHaveTextContent("cette prise de parole est inventée");
    expect(
      within(defense).queryByRole("link", { name: /Lire le débat|Voir dans la séance/ }),
    ).toBeNull();
    sans.unmount();
    // La séance seule : son lien, sans celui du débat.
    const seance = renderScreen(
      <AmendementsOnglet
        scrutin={scrutinDetailExemple({ seance: { uid: "SEANCE1", rang: null } })}
      />,
    );
    expect(seance.getByRole("link", { name: "Voir dans la séance" })).toHaveAttribute(
      "href",
      "/reunions/SEANCE1?vote=scrutin-exemple-1",
    );
    expect(seance.queryByRole("link", { name: /Lire le débat/ })).toBeNull();
  });
});
