import { ApiError, type Query } from "@clair/api-client";
import { fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import {
  apercuExemple,
  countsDe,
  deputeExemple,
  gouvernementExemple,
  pagePersonnes,
  scrutinExemple,
} from "./fixtures.ts";
import { RechercheScreen } from "./RechercheScreen.tsx";

/** Rendu où la route `/search` reste en chargement : seules les données de la route s'affichent. */
const avecDonneesDeRoute = (
  params: Record<string, string>,
  initialData: Parameters<typeof RechercheScreen>[0]["initialData"],
) =>
  renderScreen(<RechercheScreen params={params} initialData={initialData} />, {
    routes: { "/search": () => new Promise(() => undefined) },
  });

describe("RechercheScreen, données de la route", () => {
  it("écarte des données d'une autre recherche, d'un autre rôle ou d'un autre type", () => {
    for (const [params, donnees] of [
      [{ q: "autre" }, apercuExemple()],
      [{ q: "exemple", type: "personnes", role: "senateurs" }, pagePersonnes([deputeExemple])],
      [{ q: "exemple", type: "scrutins" }, apercuExemple()],
      [{ q: "exemple", type: "personnes" }, pagePersonnes([deputeExemple], { page: 2 })],
    ] as const) {
      const { getByRole, unmount } = avecDonneesDeRoute(params, donnees);
      expect(getByRole("status")).toHaveTextContent("Recherche en cours");
      unmount();
    }
  });

  it("reprend la première page d'une catégorie", () => {
    const { getByRole } = avecDonneesDeRoute(
      { q: "exemple", type: "personnes" },
      pagePersonnes([deputeExemple]),
    );
    expect(getByRole("link", { name: "Camille Exemple" })).toBeInTheDocument();
  });
});

describe("RechercheScreen, cas limites", () => {
  it("met en tête le meilleur résultat, retiré de sa section", async () => {
    const apercu = apercuExemple();
    const { findByRole, getAllByRole, queryByRole } = renderScreen(
      <RechercheScreen params={{ q: "exemple" }} />,
      {
        routes: {
          "/search": {
            ...apercu,
            meta: {
              ...apercu.meta,
              meilleurResultat: { categorie: "personnes", cle: deputeExemple.cle },
            },
          },
        },
      },
    );
    expect(await findByRole("region", { name: "Meilleur résultat" })).toHaveTextContent(
      "Camille Exemple",
    );
    expect(getAllByRole("link", { name: "Camille Exemple" })).toHaveLength(1);
    expect(queryByRole("region", { name: /Personnes/ })).toBeNull();
  });

  it("dit que les noms sont approchants et compte les pétitions", async () => {
    const apercu = apercuExemple();
    const { findByText, getByRole } = renderScreen(<RechercheScreen params={{ q: "exemple" }} />, {
      routes: {
        "/search": {
          ...apercu,
          meta: {
            ...apercu.meta,
            approximatif: true,
            counts: { ...apercu.meta.counts, petitions: 4, total: 17 },
          },
        },
      },
    });
    expect(await findByText(/Aucun résultat exact pour « exemple »/)).toBeInTheDocument();
    expect(getByRole("button", { name: /Tout \(17\)/ })).toBeInTheDocument();
    expect(getByRole("button", { name: /Pétitions \(4\)/ })).toBeInTheDocument();
  });

  it("propose de réessayer quand les résultats suivants ne se chargent pas", async () => {
    const { findByRole, findByText } = renderScreen(
      <RechercheScreen params={{ q: "exemple", type: "personnes" }} />,
      {
        routes: {
          "/search": (query: Query) => {
            if (query.page === 1)
              return pagePersonnes([deputeExemple], { total: 2, hasNext: true });
            throw new ApiError(500, "/search");
          },
        },
      },
    );
    fireEvent.click(await findByRole("button", { name: "Afficher plus de résultats" }));
    expect(
      await findByText("Les résultats suivants n'ont pas pu être chargés."),
    ).toBeInTheDocument();
  });

  it("met un gouvernement en tête, et tolère une catégorie absente de la réponse", async () => {
    const { findByRole, getByRole, queryByRole } = renderScreen(
      <RechercheScreen params={{ q: "exemple" }} />,
      {
        routes: {
          "/search": {
            sections: { gouvernements: [gouvernementExemple], scrutins: [scrutinExemple] },
            meta: {
              query: "exemple",
              counts: countsDe({ gouvernements: 1, scrutins: 1 }),
              meilleurResultat: { categorie: "gouvernements", cle: gouvernementExemple.slug },
            },
          },
        },
      },
    );
    expect(await findByRole("region", { name: "Meilleur résultat" })).toHaveTextContent(
      "Gouvernement Exemple II",
    );
    expect(getByRole("region", { name: /Scrutins/ })).toBeInTheDocument();
    expect(queryByRole("region", { name: /Personnes/ })).toBeNull();
  });

  it("dit qu'une catégorie est vide", async () => {
    const { findByText } = renderScreen(
      <RechercheScreen params={{ q: "exemple", type: "personnes" }} />,
      { routes: { "/search": pagePersonnes([]) } },
    );
    expect(await findByText("Aucun résultat trouvé")).toBeInTheDocument();
  });

  it("compte une recherche et le résultat ouvert, sans les mots tapés", async () => {
    const plausible = vi.fn();
    window.plausible = plausible;
    const { findByRole } = renderScreen(<RechercheScreen params={{ q: "mots tapés" }} />, {
      routes: { "/search": apercuExemple("mots tapés") },
    });
    fireEvent.click(await findByRole("link", { name: "Camille Exemple" }));
    window.plausible = undefined;
    expect(plausible.mock.calls).toEqual([
      ["Recherche", { props: { resultat: "avec" }, interactive: false }],
      [
        "Résultat de recherche",
        { props: { categorie: "personnes", place: "liste" }, interactive: false },
      ],
    ]);
  });
});
