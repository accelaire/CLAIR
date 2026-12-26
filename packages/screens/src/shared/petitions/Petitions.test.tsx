import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { petitionExemple, petitionsVisantExemple } from "./fixtures.ts";
import { PetitionCard } from "./PetitionCard.tsx";
import { PetitionsVisant } from "./PetitionsVisant.tsx";

const JOUR = "2026-10-20";
const texte = () => (screen.getByRole("link").textContent ?? "").replace(/\s/g, " ");

describe("PetitionCard", () => {
  it("annonce une étape à venir et dit la commission", () => {
    renderScreen(<PetitionCard petition={petitionExemple()} jour={JOUR} />);
    expect(texte()).toContain("Examen en commission prévu le 5 novembre 2026");
    expect(texte()).toContain("Commission d'exemple");
    expect(screen.getByTitle("Assemblée nationale")).toHaveTextContent("AN");
  });

  it("présente une pétition du Sénat close, sans compteur ni date d'étape", () => {
    renderScreen(
      <PetitionCard
        petition={petitionExemple({
          chambre: "senat",
          collecte: "close",
          signatures: null,
          etapeDate: null,
          typeSource: "Pétition",
        })}
        jour={JOUR}
        avecCommission={false}
        titreAs="h2"
      />,
    );
    expect(texte()).toContain("Sénat");
    expect(texte()).toContain("Collecte close");
    expect(texte()).not.toContain("Commission d'exemple");
    expect(screen.getByRole("heading", { level: 2 })).toBeVisible();
  });
});

describe("PetitionsVisant", () => {
  it("dit laquelle cite le texte et laquelle est rapprochée automatiquement", () => {
    renderScreen(<PetitionsVisant petitions={petitionsVisantExemple} />);
    expect(screen.getByRole("heading", { name: "Pétitions sur ce texte" })).toBeVisible();
    const [designe, cite] = screen.getAllByRole("listitem");
    expect(designe).toHaveTextContent("le désigne (rapprochement automatique)");
    expect(cite).toHaveTextContent("le cite");
  });

  it("s'accorde au singulier, et disparaît sans pétition", () => {
    const { unmount } = renderScreen(
      <PetitionsVisant petitions={petitionsVisantExemple.slice(0, 1)} />,
    );
    expect(screen.getByRole("heading", { name: "Pétition sur ce texte" })).toBeVisible();
    unmount();
    renderScreen(<PetitionsVisant petitions={undefined} />);
    expect(screen.queryByRole("heading")).toBeNull();
  });
});
