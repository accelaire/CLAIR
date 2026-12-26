import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { FilFiche } from "./FilFiche.tsx";

afterEach(() => vi.restoreAllMocks());

describe("FilFiche", () => {
  const rendre = () =>
    renderScreen(
      <FilFiche parents={[{ label: "Députés", href: "/deputes" }]} courant="Camille Exemple" />,
    );

  it("lie les pages parentes et désigne la page courante", () => {
    rendre();
    expect(screen.getByRole("link", { name: "Députés" })).toHaveAttribute("href", "/deputes");
    expect(screen.getByText("Camille Exemple")).toHaveAttribute("aria-current", "page");
  });

  it("revient à la page précédente, ou à la page parente sans historique", () => {
    const { visited } = rendre();
    const longueur = vi.spyOn(window.history, "length", "get").mockReturnValue(1);
    fireEvent.click(screen.getByRole("button", { name: "Retour" }));
    expect(visited).toEqual(["/deputes"]);
    longueur.mockReturnValue(2);
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole("button", { name: "Retour" }));
    expect(back).toHaveBeenCalledOnce();
  });
});
