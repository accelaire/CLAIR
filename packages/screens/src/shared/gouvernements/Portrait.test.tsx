import { describe, expect, it } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { Portrait } from "./Portrait.tsx";

// Personne et photos FICTIVES.
const photo = {
  url: "https://example.org/commons.jpg",
  auteur: "Auteur Fictif",
  licence: "CC BY 4.0",
  licenceUrl: null,
  source: "https://example.org/commons",
};
const personne = { prenom: "Camille", nom: "Exemple", parlementaire: null };

describe("Portrait", () => {
  it("montre les initiales sans photo, sans crédit", () => {
    const { container, getByText } = renderScreen(<Portrait personne={personne} />);
    expect(getByText("CE")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("[title]")).toBeNull();
  });

  it("crédite une photo de Wikimedia Commons, chargée tout de suite en grand", () => {
    const { container } = renderScreen(<Portrait personne={{ ...personne, photo }} taille="xl" />);
    expect(container.querySelector("[title*='Auteur Fictif, CC BY 4.0']")).not.toBeNull();
    const image = container.querySelector("img");
    expect(image).toHaveAttribute("src", photo.url);
    expect(image).toHaveAttribute("alt", "");
    expect(image).toHaveAttribute("loading", "eager");
  });

  it("préfère la photo de la fiche d'élu, sans crédit", () => {
    const { container } = renderScreen(
      <Portrait
        personne={{
          ...personne,
          photo,
          parlementaire: {
            slug: "camille-exemple",
            chambre: "senat",
            photoUrl: "https://example.org/fiche.jpg",
          },
        }}
      />,
    );
    expect(container.querySelector("img")).toHaveAttribute("src", "https://example.org/fiche.jpg");
    expect(container.querySelector("[title]")).toBeNull();
  });
});
