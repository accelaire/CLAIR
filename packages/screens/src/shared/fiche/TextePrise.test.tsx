import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { TextePrise } from "./TextePrise.tsx";

// Prises de parole FICTIVES.
const prise = {
  id: "prise-1",
  contenu: "Début du propos fictif",
  hasMore: true,
  sourceUrl: "https://www.senat.fr/exemple",
};

describe("TextePrise", () => {
  it("charge la fin du texte à la demande, avec le lien vers le compte rendu", async () => {
    renderScreen(<TextePrise prise={prise} />, {
      routes: {
        "/scrutins/interventions/prise-1": {
          data: { contenu: "Début du propos fictif, et sa fin." },
        },
      },
    });
    const bouton = screen.getByRole("button", { name: "Voir plus" });
    expect(bouton).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(bouton);
    expect(await screen.findByText("Début du propos fictif, et sa fin.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Voir moins" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByRole("link", { name: /senat\.fr.*nouvelle fenêtre/ })).toHaveAttribute(
      "href",
      prise.sourceUrl,
    );
  });

  it("n'a pas de bouton pour un texte servi en entier", () => {
    renderScreen(<TextePrise prise={{ id: "p2", contenu: "Très bien !" }} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
