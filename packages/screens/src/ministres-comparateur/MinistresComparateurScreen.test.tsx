import { ApiError, type FixtureRoutes } from "@clair/api-client";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { membresFixture } from "../ministres-liste/fixtures.ts";
import {
  comparaisonExemple,
  membreAncienExemple,
  membreCompareExemple,
} from "../shared/comparaison/fixtures.ts";
import { renderScreen } from "../test-utils.tsx";
import {
  type MinistresComparateurInitialData,
  MinistresComparateurScreen,
} from "./MinistresComparateurScreen.tsx";
import { listeEnComparaison, sansMinistre } from "./params.ts";

const LISTE = "/gouvernements/membres";
const COMPARER = `${LISTE}/comparer`;
const MAINTENANT = Date.parse("2026-11-01T11:00:00Z");
const deux = { slugs: "camille-exemple,dominique-modele" };
const comparaison = comparaisonExemple([membreCompareExemple(), membreAncienExemple]);
const afficher = (
  params = {},
  routes: FixtureRoutes = { [COMPARER]: comparaison },
  initialData?: MinistresComparateurInitialData,
) =>
  renderScreen(
    <MinistresComparateurScreen
      params={params}
      maintenant={MAINTENANT}
      initialData={initialData}
    />,
    { pathname: COMPARER, routes: { [LISTE]: membresFixture, ...routes } },
  );

describe("params du comparateur de ministres", () => {
  it("garde la sélection en revenant à la liste", () => {
    expect(sansMinistre(["a", "b", "c"], "a")).toBe(`${COMPARER}?slugs=b,c`);
    expect(sansMinistre(["a", "b"], "a")).toBe(`${LISTE}?compare=b`);
    expect(listeEnComparaison([])).toBe(`${LISTE}?compare=true`);
  });
});

describe("MinistresComparateurScreen", () => {
  it("met les ministres côte à côte, avec leurs postes", async () => {
    afficher(deux);
    const cartes = await screen.findByRole("list", { name: "Ministres comparés" });
    expect(within(cartes).getByRole("link", { name: "Camille Exemple" })).toHaveAttribute(
      "href",
      "/deputes/camille-exemple",
    );
    expect(within(cartes).getByText("en fonction, depuis 2024")).toBeInTheDocument();
    expect(within(cartes).getByText("1998 → 2002")).toBeInTheDocument();
    expect(within(cartes).getByRole("link", { name: "Retirer Dominique Modèle" })).toHaveAttribute(
      "href",
      `${LISTE}?compare=camille-exemple`,
    );
    expect(screen.getByRole("region", { name: "Premier ministre" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: /Attribuées par déduction/ })).toBeInTheDocument();
    const postes = within(screen.getByRole("region", { name: "Leurs postes" }));
    expect(postes.getByRole("link", { name: "Fictif II" })).toHaveAttribute(
      "href",
      "/gouvernements/fictif-ii",
    );
    expect(postes.getByRole("link", { name: /Sa fiche de parlementaire/ })).toBeInTheDocument();
    expect(postes.getByText(/^10 septembre 2025 → en cours|10 septembre 2025/)).toBeInTheDocument();
    expect(postes.queryByRole("link", { name: /Comparer aussi/ })).toBeNull();
  });

  it("propose de comparer aussi les fiches de deux élus de la même chambre", async () => {
    const autre = membreCompareExemple();
    const second = {
      ...autre,
      membre: {
        ...autre.membre,
        slug: "ines-fictive",
        parlementaire: { slug: "ines-fictive", chambre: "assemblee" as const, photoUrl: null },
      },
    };
    afficher(deux, { [COMPARER]: comparaisonExemple([autre, second]) });
    expect(
      await screen.findByRole("link", { name: "Comparer aussi leurs fiches de députés" }),
    ).toHaveAttribute("href", "/deputes/comparer?slugs=camille-exemple,ines-fictive");
    expect(screen.queryByRole("region", { name: "Premier ministre" })).toBeNull();
    expect(screen.queryByRole("rowheader", { name: /Attribuées par déduction/ })).toBeNull();
  });

  it("nomme sans détail un ministre sans poste, et n'ajoute rien au-delà de quatre", async () => {
    afficher(
      { slugs: "a,b,c,d,e" },
      {
        [COMPARER]: comparaisonExemple([membreCompareExemple({ postes: [] }), membreAncienExemple]),
      },
      { connus: ["a", "b", "c", "d", "e"] },
    );
    const cartes = await screen.findByRole("list", { name: "Ministres comparés" });
    expect(within(cartes).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("link", { name: "Ajouter un ministre" })).toBeNull();
  });

  it("demande deux ministres au moins", async () => {
    afficher({ slugs: "camille-exemple,inconnu" });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sélection insuffisante" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour à la liste" })).toHaveAttribute(
      "href",
      `${LISTE}?compare=camille-exemple`,
    );
  });

  it("annonce le chargement, puis une erreur à réessayer", async () => {
    afficher(deux, { [COMPARER]: () => Promise.reject(new ApiError(500, COMPARER)) });
    expect(screen.getByRole("status")).toHaveTextContent("Chargement de la comparaison");
    fireEvent.click(await screen.findByRole("button", { name: /Réessayer/ }));
  });

  it("propose de recharger la liste si elle n'est pas venue", async () => {
    afficher(deux, { [LISTE]: () => Promise.reject(new ApiError(500, LISTE)) });
    fireEvent.click(await screen.findByRole("button", { name: /Réessayer/ }));
  });
});
