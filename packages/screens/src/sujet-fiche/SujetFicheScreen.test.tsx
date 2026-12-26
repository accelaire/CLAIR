import { ApiError } from "@clair/api-client";
import { fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { contexteGouvernementalExemple } from "../shared/contexte-gouvernemental/fixtures.ts";
import { renderScreen } from "../test-utils.tsx";
import { routesSujetExemple, SLUG_EXEMPLE, sujetExemple } from "./fixtures.ts";
import { SujetFicheScreen } from "./SujetFicheScreen.tsx";

const pathname = `/sujets/${SLUG_EXEMPLE}`;

describe("SujetFicheScreen", () => {
  it("annonce le chargement", () => {
    const { getByRole } = renderScreen(<SujetFicheScreen slug={SLUG_EXEMPLE} />, {
      routes: { [pathname]: () => new Promise(() => undefined) },
    });
    expect(getByRole("status")).toHaveTextContent("Chargement du sujet");
  });

  it("présente le sujet et signale l'IA", async () => {
    const { findByText, findAllByText, getByRole, getAllByText } = renderScreen(
      <SujetFicheScreen slug={SLUG_EXEMPLE} />,
      { pathname, routes: routesSujetExemple },
    );
    // Attentes par le texte : une recherche par rôle relit tout l'écran à chaque essai.
    await findAllByText(sujetExemple.label);
    expect(getByRole("heading", { level: 1 })).toHaveTextContent(sujetExemple.label);
    expect(getAllByText("En cours").length).toBeGreaterThan(0);
    expect(getAllByText(/par IA/).length).toBeGreaterThan(0);
    expect(await findByText(/positions générées par IA/)).toBeInTheDocument();
    expect(getByRole("heading", { name: "Parcours parlementaire" })).toBeInTheDocument();
  });

  it("liste les scrutins, les dossiers et leurs amendements", async () => {
    const { findAllByText, getByRole, getAllByRole } = renderScreen(
      <SujetFicheScreen slug={SLUG_EXEMPLE} />,
      { pathname, routes: routesSujetExemple },
    );
    await findAllByText(/l'ensemble de la proposition de loi/);
    const scrutin = getByRole("link", { name: /l'ensemble de la proposition de loi/ });
    expect(scrutin).toHaveAttribute("href", "/scrutins/42?chambre=senat&session=2025");
    expect(
      getAllByRole("link", {
        name: /Proposition de loi relative aux jardins partagés \(exemple\)/,
      })[0],
    ).toHaveAttribute("href", "/dossiers/DLR5L17N00001");
    await findAllByText(/4 amendements/);
    expect(getByRole("link", { name: /4 amendements/ })).toHaveAttribute(
      "href",
      "/dossiers/DLR5L17N00001?groupe=exa&tab=amendements",
    );
  });

  it("présente le Gouvernement et ce texte quand l'API le renseigne", () => {
    const sujet = { ...sujetExemple, gouvernement: contexteGouvernementalExemple };
    const { getByRole } = renderScreen(
      <SujetFicheScreen slug={SLUG_EXEMPLE} initialData={{ sujet: { data: sujet } }} />,
      { pathname, routes: routesSujetExemple },
    );
    expect(getByRole("region", { name: "Le Gouvernement et ce texte" })).toBeInTheDocument();
  });

  it("reprend les données de la route sans attendre", () => {
    const { getByRole } = renderScreen(
      <SujetFicheScreen slug={SLUG_EXEMPLE} initialData={{ sujet: { data: sujetExemple } }} />,
      { pathname, routes: routesSujetExemple },
    );
    expect(getByRole("heading", { level: 1 })).toHaveTextContent(sujetExemple.label);
  });

  it("montre tous les groupes dans un cadre défilant", async () => {
    // Huit groupes fictifs.
    const groupes = Array.from({ length: 8 }, (_, i) => ({
      nom: `EX${i}`,
      slug: `ex${i}`,
      couleur: null,
      chambre: "assemblee" as const,
      votes: { pour: 1, contre: 0, abstention: 0, absent: 0 },
      amendements: 8 - i,
    }));
    const { getByRole } = renderScreen(
      <SujetFicheScreen slug={SLUG_EXEMPLE} initialData={{ sujet: { data: sujetExemple } }} />,
      {
        pathname,
        routes: {
          ...routesSujetExemple,
          [`${pathname}/stats`]: { data: groupes, groupeAmendementDescriptions: {} },
        },
      },
    );
    const panneau = getByRole("region", { name: "Stats par groupe politique" });
    await waitFor(() => expect(panneau).toHaveTextContent("EX7"));
    expect(panneau).toHaveTextContent("EX0");
  });

  it("affiche l'état vide des scrutins filtrés", async () => {
    const { findByText } = renderScreen(
      <SujetFicheScreen slug={SLUG_EXEMPLE} params={{ chambre: "assemblee" }} />,
      {
        pathname,
        routes: {
          ...routesSujetExemple,
          [`${pathname}/scrutins`]: {
            data: [],
            meta: { total: 0, page: 1, limit: 20, totalPages: 0, hasNext: false },
          },
        },
      },
    );
    expect(await findByText("Aucun scrutin ne correspond à ces filtres.")).toBeInTheDocument();
  });

  it("répond 404 pour un sujet inconnu", async () => {
    const { findByRole } = renderScreen(<SujetFicheScreen slug="inconnu" />, { routes: {} });
    expect(await findByRole("heading", { level: 1 })).toHaveTextContent("Page introuvable");
  });

  it("signale une erreur récupérable", async () => {
    const { findByRole } = renderScreen(<SujetFicheScreen slug={SLUG_EXEMPLE} />, {
      routes: {
        [pathname]: () => {
          throw new ApiError(500, pathname);
        },
      },
    });
    expect(await findByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });

  it("écrit les filtres dans l'URL", async () => {
    const { findByRole, visited } = renderScreen(<SujetFicheScreen slug={SLUG_EXEMPLE} />, {
      pathname,
      routes: routesSujetExemple,
    });
    fireEvent.change(await findByRole("combobox", { name: "Filtrer par chambre" }), {
      target: { value: "senat" },
    });
    await waitFor(() => expect(visited).toContain(`${pathname}?chambre=senat`));
    fireEvent.change(await findByRole("combobox", { name: "Trier les groupes" }), {
      target: { value: "votes" },
    });
    await waitFor(() => expect(visited).toContain(`${pathname}?tri=votes`));
  });
});
