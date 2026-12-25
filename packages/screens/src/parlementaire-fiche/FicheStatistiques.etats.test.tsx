import type { FonctionGouvernementale, StatsParlementaireDetail } from "@clair/data";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { FicheStatistiques } from "./FicheStatistiques.tsx";
import { posteExemple } from "./fixtures.ts";

/** Statistiques FICTIVES. */
const stats = (patch: Partial<StatsParlementaireDetail> = {}): StatsParlementaireDetail => ({
  presence: 90,
  presenceSolennel: null,
  loyaute: 95,
  participation: 1200,
  interventions: 10,
  amendements: { proposes: 4, adoptes: 1 },
  questions: 2,
  scrutins: 1500,
  ...patch,
});

const carte = (container: HTMLElement) => container.querySelector("li")?.textContent ?? "";

/** Ouvre la bulle d'aide d'une carte et rend son texte. */
const aideDe = async (carteDe: string) => {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(carteDe) }));
  return (await screen.findByRole("dialog")).textContent ?? "";
};

describe("FicheStatistiques, variantes", () => {
  it("dit « Ne vote pas » pour la présidente de l'Assemblée, sans second chiffre", async () => {
    const { container } = renderScreen(
      <FicheStatistiques
        stats={stats({ presence: null })}
        titre="Statistiques"
        calculeLe="2026-10-26T00:00:00.000Z"
        chambre="assemblee"
        fonctions={[
          { typeOrgane: "BUREAU", qualite: "Présidente de l’Assemblée nationale", dateFin: null },
        ]}
      />,
    );
    expect(carte(container)).toMatch(/^PrésenceNe vote pas/);
    expect(await aideDe("Présence")).toContain("Par usage, le président de l'Assemblée");
    expect(carte(container)).not.toContain("hors présidence");
  });

  it("met la présence aux votes solennels d'un député en tête", () => {
    const { container } = renderScreen(
      <FicheStatistiques
        stats={stats({ presenceSolennel: 80 })}
        titre="Statistiques"
        calculeLe={null}
        chambre="assemblee"
      />,
    );
    expect(carte(container)).toMatch(/Présence80\s?%90\s?% tous scrutins/u);
  });

  it("accorde « scrutin » au singulier et omet le détail sans nombre de scrutins", () => {
    const un = renderScreen(
      <FicheStatistiques
        stats={stats({ scrutins: 1 })}
        titre="Statistiques"
        calculeLe={null}
        chambre="assemblee"
      />,
    );
    expect(carte(un.container)).toContain("sur 1 scrutin seulement");
    un.unmount();
    const inconnu = renderScreen(
      <FicheStatistiques
        stats={stats({ scrutins: undefined })}
        titre="Statistiques"
        calculeLe={null}
        chambre="assemblee"
      />,
    );
    expect(carte(inconnu.container)).toMatch(/^Présence90\s?%$/u);
  });

  it("écrit un tiret sans loyauté mesurable", () => {
    renderScreen(
      <FicheStatistiques
        stats={stats({ loyaute: null })}
        titre="Bilan de son mandat"
        calculeLe={null}
        chambre="senat"
      />,
    );
    expect(screen.getByText("aucun vote à comparer")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("date le calcul dans l'aide, et mène à l'onglet qui détaille une carte", async () => {
    renderScreen(
      <FicheStatistiques
        stats={stats({ interventionsGouvernement: 3 })}
        titre="Statistiques"
        calculeLe="2026-10-26T00:00:00.000Z"
        chambre="assemblee"
        listeHref={(onglet) => (onglet === "votes" ? "/deputes/x" : undefined)}
      />,
    );
    expect(screen.getByText("(+ 3 au Gouvernement)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Votes : voir la liste" })).toHaveAttribute(
      "href",
      "/deputes/x",
    );
    expect(screen.queryByRole("link", { name: /Interventions/ })).toBeNull();
    expect(await aideDe("Loyauté")).toContain("Calculé par CLAIR le 26 octobre 2026");
  });

  it("range le bilan au Gouvernement et l'activité au Parlement, la fonction en cours d'abord", () => {
    const rendre = (gouvernementEnCours: boolean) =>
      renderScreen(
        <FicheStatistiques
          stats={stats({ questions: 0 })}
          titre="Statistiques"
          calculeLe={null}
          chambre="assemblee"
          fonctionsGouvernementales={[posteExemple]}
          gouvernementEnCours={gouvernementEnCours}
        />,
      );
    const rangees = () =>
      screen.getAllByRole("heading", { level: 3 }).map((titre) => titre.textContent);
    const { unmount } = rendre(true);
    expect(rangees()).toEqual(["Au gouvernement", "Au Parlement"]);
    expect(screen.getByRole("region", { name: "Au gouvernement" })).toHaveTextContent(
      "Textes portés2dont 1 promulgué",
    );
    // Un ministre n'a pas de carte vide.
    expect(screen.queryByText("Questions posées")).toBeNull();
    unmount();
    rendre(false);
    expect(rangees()).toEqual(["Au Parlement", "Au gouvernement"]);
  });

  it("ne garde que ce qui dit quelque chose d'un ministre sans activité au Parlement", () => {
    const vides = stats({
      presence: null,
      loyaute: null,
      participation: 0,
      interventions: 0,
      questions: 0,
    });
    const rendre = (fonctionsGouvernementales: FonctionGouvernementale[]) =>
      renderScreen(
        <FicheStatistiques
          stats={vides}
          titre="Bilan de son mandat"
          calculeLe={null}
          chambre="senat"
          fonctionsGouvernementales={fonctionsGouvernementales}
        />,
      );
    const { unmount } = rendre([posteExemple]);
    expect(screen.getByRole("heading", { name: "Bilan au Gouvernement" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
    unmount();
    rendre([{ ...posteExemple, bilan: null }]);
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("mène aux questions posées et en détaille les natures", async () => {
    renderScreen(
      <FicheStatistiques
        stats={stats({
          questions: 5,
          questionsParNature: { ecrite: 3, orale: 0, gouvernement: 2 },
        })}
        titre="Statistiques"
        calculeLe={null}
        chambre="assemblee"
        listeHref={(onglet) => `#${onglet}`}
      />,
    );
    expect(screen.getByRole("link", { name: "Questions posées : voir la liste" })).toHaveAttribute(
      "href",
      "#questions",
    );
    expect(await aideDe("Questions posées")).toContain("Dont 3 écrites et 2 posées en séance.");
  });
});
