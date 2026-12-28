import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { Steps } from "./Steps.tsx";

describe("Steps", () => {
  const steps = [
    { title: "Dépôt", description: "Le texte est déposé." },
    { title: "Examen", description: [{ strong: "En commission" }, " puis en séance."] as const },
  ];

  it("numérote les étapes avec des titres de niveau 3 par défaut", () => {
    renderScreen(<Steps steps={steps} />);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(2);
    expect(screen.getByText("Le texte est déposé.")).toBeInTheDocument();
    expect(screen.getByText("En commission")).toBeInTheDocument();
  });

  it("suit la hiérarchie demandée", () => {
    renderScreen(<Steps steps={steps} headingLevel={2} />);
    expect(screen.getByRole("heading", { level: 2, name: "Dépôt" })).toBeInTheDocument();
  });
});
