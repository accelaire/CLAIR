import { fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test-utils.tsx";
import { courbeExemple } from "./fixtures.ts";
import { StepChart } from "./StepChart.tsx";

/** happy-dom ne met rien en page : on annonce une taille au cadre pour que la courbe se dessine. */
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(240);
});
afterEach(() => vi.restoreAllMocks());

describe("StepChart", () => {
  it("est une image nommée, avec une marque par relevé", async () => {
    const { getByRole } = renderWithProviders(<StepChart {...courbeExemple} />);
    const image = getByRole("img", { name: /1 200 en janvier/ });
    await waitFor(() => expect(image.querySelectorAll("circle[r='4']")).toHaveLength(4));
    expect(image).toHaveTextContent("5 k");
  });

  it("marque une date de référence, même après le dernier point", async () => {
    const { getByRole } = renderWithProviders(
      <StepChart
        {...courbeExemple}
        formatValue={(value) => `${value} réponses`}
        reference={{ time: Date.parse("2026-05-20T00:00:00Z"), label: "Fin" }}
      />,
    );
    await waitFor(() => expect(getByRole("img")).toHaveTextContent("Fin"));
    expect(getByRole("img")).toHaveTextContent("5000 réponses");
  });

  it("donne la valeur du point survolé, et rien sans survol", async () => {
    const { container } = renderWithProviders(<StepChart {...courbeExemple} />);
    await waitFor(() => expect(container.querySelector(".recharts-wrapper")).not.toBeNull());
    expect(container).not.toHaveTextContent("1 200 réponses");
    const surface = container.querySelector(".recharts-wrapper");
    if (!surface) throw new Error("aucune courbe");
    fireEvent.mouseMove(surface, { clientX: 60, clientY: 100 });
    await waitFor(() => expect(container.textContent).toMatch(/1.200 réponses/));
  });
});
