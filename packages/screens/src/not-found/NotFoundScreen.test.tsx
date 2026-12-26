import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { NotFoundScreen } from "./NotFoundScreen.tsx";

describe("NotFoundScreen", () => {
  it("annonce la page introuvable et propose l'accueil", () => {
    const { getByRole, getByText } = renderScreen(<NotFoundScreen />);
    expect(getByRole("heading", { level: 1, name: "Page introuvable" })).toBeInTheDocument();
    expect(getByText("404")).toBeInTheDocument();
    expect(getByRole("link", { name: "Retour à l'accueil" })).toHaveAttribute("href", "/");
  });
});
