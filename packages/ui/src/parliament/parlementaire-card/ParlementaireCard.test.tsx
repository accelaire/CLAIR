import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test-utils.tsx";
import { ancienDeputeExemple, deputeExemple, senateurExemple } from "../fixtures.ts";
import { ParlementaireCard } from "./ParlementaireCard.tsx";

describe("ParlementaireCard", () => {
  it("mène à la fiche par un seul lien, le nom", () => {
    const { getAllByRole, getByRole } = renderWithProviders(
      <ParlementaireCard parlementaire={deputeExemple} chambre="assemblee" href="/fiche" />,
    );
    expect(getAllByRole("link")).toHaveLength(1);
    expect(getByRole("link", { name: "Camille Exemple" })).toHaveAttribute("href", "/fiche");
    expect(getByRole("heading", { name: "Camille Exemple" })).toBeInTheDocument();
  });

  it("affiche le groupe et la circonscription d'un député", () => {
    const { getByText } = renderWithProviders(
      <ParlementaireCard parlementaire={deputeExemple} chambre="assemblee" href="/fiche" />,
    );
    expect(getByText("ECO")).toBeInTheDocument();
    expect(getByText("Exemple-sur-Mer (99)")).toBeInTheDocument();
  });

  it("donne le département d'un sénateur, sans numéro de circonscription", () => {
    const { getByText } = renderWithProviders(
      <ParlementaireCard parlementaire={senateurExemple} chambre="senat" href="/fiche" />,
    );
    expect(getByText("Département-Modèle (98)")).toBeInTheDocument();
  });

  it("signale un ancien élu", () => {
    const { getByText } = renderWithProviders(
      <ParlementaireCard parlementaire={ancienDeputeExemple} chambre="assemblee" href="/fiche" />,
    );
    expect(getByText("Ancien député")).toBeInTheDocument();
  });

  it("écrit la fonction dans un organe à côté du nom, dans le lien", () => {
    const { getByRole } = renderWithProviders(
      <ParlementaireCard
        parlementaire={deputeExemple}
        chambre="assemblee"
        href="/fiche"
        fonction="Présidente"
        compact
      />,
    );
    expect(getByRole("heading", { name: "Camille Exemple Présidente" })).toBeInTheDocument();
    expect(getByRole("link", { name: "Camille Exemple Présidente" })).toHaveAttribute(
      "href",
      "/fiche",
    );
  });

  it("devient une case à cocher nommée en mode comparateur", async () => {
    const onSelectedChange = vi.fn();
    const { getByRole, queryByRole } = renderWithProviders(
      <ParlementaireCard
        parlementaire={deputeExemple}
        chambre="assemblee"
        href="/fiche"
        selectable
        onSelectedChange={onSelectedChange}
      />,
    );
    const caseComparer = getByRole("checkbox", { name: "Comparer Camille Exemple" });
    expect(getByRole("heading", { name: "Camille Exemple" })).toBeInTheDocument();
    // Toute la carte sélectionne : aucun lien ne se glisse sous la case.
    expect(queryByRole("link")).toBeNull();
    await userEvent.click(caseComparer);
    expect(onSelectedChange).toHaveBeenCalledWith(true);
  });

  it("montre la sélection autrement que par la couleur, et refuse au-delà du maximum", () => {
    const { getByRole, container, unmount } = renderWithProviders(
      <ParlementaireCard
        parlementaire={deputeExemple}
        chambre="assemblee"
        href="/fiche"
        selectable
        selected
      />,
    );
    expect(getByRole("checkbox")).toBeChecked();
    expect(container.querySelector(".lucide-check")).not.toBeNull();
    unmount();
    const maximum = renderWithProviders(
      <ParlementaireCard
        parlementaire={deputeExemple}
        chambre="assemblee"
        href="/fiche"
        selectable
        selectionDisabled
      />,
    );
    expect(maximum.getByRole("checkbox")).toBeDisabled();
  });
});
