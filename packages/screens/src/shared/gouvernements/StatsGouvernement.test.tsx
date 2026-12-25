import type { BilanPoste, FonctionGouvernementale } from "@clair/data";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { StatsGouvernement } from "./StatsGouvernement.tsx";

// Données FICTIVES : postes et comptes inventés.
const bilan = (portes: number, patch: Partial<BilanPoste> = {}): BilanPoste => ({
  textes: {
    chefDeFile: {
      total: portes,
      portes,
      parNature: {
        ordinaire: portes,
        ratification_ordonnance: 0,
        convention: 0,
        finances: 0,
        constitutionnelle: 0,
        organique: 0,
      },
      parStadePortes: { promulgue: 1, adopte: 0, examine: 0, depose: 0 },
    },
    cosignataire: 0,
  },
  reponses: { assemblee: 3, senat: 2 },
  premierMinistre: null,
  ...patch,
});

const poste = (b: BilanPoste | null): FonctionGouvernementale => ({
  type: "poste_ministeriel",
  uid: "P",
  qualite: "Ministre",
  intitule: "Exemples",
  intituleCourt: null,
  dateDebut: "2025-01-01",
  dateFin: null,
  gouvernement: null,
  bilan: b,
});

const cartes = () => screen.queryAllByRole("listitem").map((carte) => carte.textContent);

const aide = async (nom: RegExp) => {
  fireEvent.click(screen.getByRole("button", { name: nom }));
  return (await screen.findByRole("dialog")).textContent;
};

describe("StatsGouvernement", () => {
  it("donne les textes portés et les réponses en séance", async () => {
    renderScreen(<StatsGouvernement fonctions={[poste(bilan(4))]} />);
    expect(screen.getByRole("heading", { name: "Bilan au Gouvernement" })).toBeInTheDocument();
    expect(cartes()).toEqual(["Textes portés4dont 1 promulgué", "Réponses en séance5"]);
    expect(await aide(/Textes portés/)).toContain("Données depuis octobre 1977");
  });

  it("garde « 0 recours au 49.3 » d'un Premier ministre, et ses motions adoptées", () => {
    const vide = bilan(0, {
      reponses: null,
      premierMinistre: { engagements: 0, motions: 3, motionsAdoptees: 1 },
    });
    renderScreen(<StatsGouvernement fonctions={[poste(vide)]} />);
    expect(cartes()).toEqual(["Recours au 49.30", "Motions de censure3dont 1 adoptée"]);
  });

  it("dit ce que couvrent des chiffres partiels", async () => {
    const { textes } = bilan(2);
    if (!textes) throw new Error("fixture sans textes");
    const partiel = (perimetre: string | null) =>
      bilan(2, { textes: { ...textes, couverture: { etat: "partielle", perimetre } } });
    const { unmount } = renderScreen(
      <StatsGouvernement fonctions={[poste(partiel("projets de loi seulement"))]} />,
    );
    expect(await aide(/Textes portés/)).toContain("Chiffres partiels : projets de loi seulement.");
    unmount();
    renderScreen(<StatsGouvernement fonctions={[poste(partiel(null))]} />);
    expect(await aide(/Textes portés/)).toContain("une partie de la période seulement");
  });

  it("ne rend rien sans bilan, ou avec un bilan sans rien à dire", () => {
    renderScreen(
      <>
        <StatsGouvernement fonctions={[poste(null)]} />
        <StatsGouvernement
          fonctions={[
            poste({ textes: null, reponses: { assemblee: 0, senat: 0 }, premierMinistre: null }),
          ]}
        />
      </>,
    );
    expect(screen.queryByRole("heading")).toBeNull();
  });
});
