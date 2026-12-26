import { ApiError, type Query } from "@clair/api-client";
import { act, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import {
  ancienneDeputee,
  apercuExemple,
  apercuVide,
  commissionDissoute,
  deputeExemple,
  pagePersonnes,
} from "./fixtures.ts";
import { RechercheScreen } from "./RechercheScreen.tsx";

describe("RechercheScreen", () => {
  it("invite à saisir une recherche", () => {
    const { getByRole, getByText } = renderScreen(<RechercheScreen />, {
      routes: {},
    });
    expect(getByRole("heading", { level: 1 })).toHaveTextContent("Recherche");
    expect(getByText("Commencez à taper pour rechercher")).toBeInTheDocument();
  });

  it("exige deux caractères", () => {
    const { getByText } = renderScreen(<RechercheScreen params={{ q: "a" }} />, { routes: {} });
    expect(getByText("Minimum 2 caractères requis")).toBeInTheDocument();
  });

  it("annonce le chargement", () => {
    const { getByRole } = renderScreen(<RechercheScreen params={{ q: "exemple" }} />, {
      routes: { "/search": () => new Promise(() => undefined) },
    });
    expect(getByRole("status")).toHaveTextContent("Recherche en cours");
  });

  it("présente un aperçu par catégorie, avec les comptes", async () => {
    const { findByRole, getByRole, visited } = renderScreen(
      <RechercheScreen params={{ q: "exemple" }} />,
      { pathname: "/recherche", routes: { "/search": apercuExemple() } },
    );
    const personnes = await findByRole("region", { name: /Personnes/ });
    expect(within(personnes).getByRole("heading", { level: 2 })).toHaveTextContent("Personnes(12)");
    const fiche = within(personnes).getByRole("link", { name: "Camille Exemple" });
    expect(fiche).toHaveAttribute("href", "/deputes/camille-exemple");
    expect(fiche.closest("li")).toHaveTextContent("EX");
    const scrutin = getByRole("link", { name: /jardins partagés/ });
    expect(scrutin).toHaveAttribute("href", "/scrutins/42?chambre=senat&session=2025");
    expect(scrutin.closest("li")).toHaveTextContent("Adopté");
    expect(getByRole("button", { name: /Tout \(13\)/ })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(
      within(personnes).getByRole("button", { name: "Voir les 12 résultats : Personnes" }),
    );
    expect(visited).toContain("/recherche?q=exemple&type=personnes");
  });

  it("filtre les personnes par rôle", async () => {
    const page = pagePersonnes([deputeExemple]);
    const { findByRole, visited } = renderScreen(
      <RechercheScreen params={{ q: "exemple", type: "personnes" }} />,
      {
        pathname: "/recherche",
        routes: {
          "/search": {
            ...page,
            meta: {
              ...page.meta,
              counts: {
                ...page.meta.counts,
                personnesParRole: { deputes: 1, senateurs: 7, gouvernement: 0 },
              },
            },
          },
        },
      },
    );
    fireEvent.click(await findByRole("button", { name: /Sénateurs \(7\)/ }));
    expect(visited).toContain("/recherche?q=exemple&type=personnes&role=senateurs");
  });

  it("signale un mandat clos et une commission dissoute en texte", async () => {
    const { findByRole, getByRole } = renderScreen(
      <RechercheScreen params={{ q: "exemple", type: "personnes" }} />,
      {
        routes: {
          "/search": pagePersonnes([ancienneDeputee, commissionDissoute]),
        },
      },
    );
    expect(
      (await findByRole("link", { name: "Dominique Exemple" })).closest("li"),
    ).toHaveTextContent("Ancienne députée · XVIe législature");
    expect(
      getByRole("link", { name: "Commission d'enquête exemple" }).closest("li"),
    ).toHaveTextContent("Dissoute");
  });

  it("charge les résultats suivants d'une catégorie à la demande", async () => {
    const { findByRole, findByText } = renderScreen(
      <RechercheScreen params={{ q: "exemple", type: "personnes" }} />,
      {
        routes: {
          "/search": (query: Query) =>
            query.page === 1
              ? pagePersonnes([deputeExemple], { total: 2, hasNext: true })
              : pagePersonnes([ancienneDeputee], { page: 2, total: 2 }),
        },
      },
    );
    expect(await findByText("1 résultat affiché sur 2")).toBeInTheDocument();
    fireEvent.click(await findByRole("button", { name: "Afficher plus de résultats" }));
    expect(await findByRole("link", { name: "Dominique Exemple" })).toBeInTheDocument();
    expect(await findByText("Tous les résultats ont été chargés")).toBeInTheDocument();
    expect(await findByText("2 résultats affichés sur 2")).toBeInTheDocument();
  });

  it("charge la suite quand le bas de la liste approche", async () => {
    let atteindreLeBas: () => void = () => undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(rappel: (entrees: { isIntersecting: boolean }[]) => void) {
          atteindreLeBas = () => rappel([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {
          atteindreLeBas = () => undefined;
        }
      },
    );
    const { findByRole, findByText } = renderScreen(
      <RechercheScreen params={{ q: "exemple", type: "personnes" }} />,
      {
        routes: {
          "/search": (query: Query) =>
            query.page === 1
              ? pagePersonnes([deputeExemple], { total: 2, hasNext: true })
              : pagePersonnes([ancienneDeputee], { page: 2, total: 2 }),
        },
      },
    );
    await findByText("1 résultat affiché sur 2");
    act(() => atteindreLeBas());
    expect(await findByRole("link", { name: "Dominique Exemple" })).toBeInTheDocument();
    expect(await findByText("Tous les résultats ont été chargés")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("annonce l'absence de résultat", async () => {
    const { findByText } = renderScreen(<RechercheScreen params={{ q: "zzz" }} />, {
      routes: { "/search": apercuVide() },
    });
    expect(await findByText("Aucun résultat trouvé")).toBeInTheDocument();
  });

  it("signale une erreur récupérable", async () => {
    const { findByRole } = renderScreen(<RechercheScreen params={{ q: "exemple" }} />, {
      routes: {
        "/search": () => {
          throw new ApiError(500, "/search");
        },
      },
    });
    expect(await findByRole("alert")).toHaveTextContent("Une erreur est survenue");
    expect(await findByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });

  it("écrit le terme dans l'URL et reprend les données de la route", async () => {
    const { getByRole, visited } = renderScreen(
      <RechercheScreen params={{ q: "exemple" }} initialData={apercuExemple()} />,
      { pathname: "/recherche", routes: {} },
    );
    expect(getByRole("link", { name: "Camille Exemple" })).toBeInTheDocument();
    const champ = getByRole("searchbox", { name: "Rechercher sur CLAIR" });
    fireEvent.change(champ, { target: { value: "jardins" } });
    fireEvent.keyDown(champ, { key: "Enter" });
    await waitFor(() => expect(visited).toContain("/recherche?q=jardins"));
  });
});
