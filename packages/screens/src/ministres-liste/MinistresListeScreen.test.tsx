import { ApiError } from "@clair/api-client";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { gouvernementsFixture } from "../gouvernements-liste/fixtures.ts";
import { renderScreen } from "../test-utils.tsx";
import { beaucoupDeMembres, membresFixture } from "./fixtures.ts";
import { MinistresListeScreen } from "./MinistresListeScreen.tsx";
import { ministresDe, optionsGouvernements } from "./ministres.ts";

const PATH = "/gouvernements/membres";
const initialData = {
  ministres: ministresDe(membresFixture),
  gouvernements: optionsGouvernements(gouvernementsFixture),
};
const afficher = (params = {}, data: Partial<typeof initialData> = initialData) =>
  renderScreen(<MinistresListeScreen params={params} initialData={data} />, {
    pathname: PATH,
    routes: { [PATH]: membresFixture, "/gouvernements": gouvernementsFixture },
  });
const liste = () => within(screen.getByRole("region", { name: "Liste des ministres" }));

afterEach(() => vi.unstubAllGlobals());

describe("MinistresListeScreen", () => {
  it("montre chaque ministre, son dernier poste et sa page", () => {
    afficher();
    expect(screen.getByRole("heading", { level: 1, name: "Ministres" })).toBeInTheDocument();
    expect(screen.getByText(/^3 membres du Gouvernement depuis 2010 : ministres/)).toBeVisible();
    const camille = liste().getByRole("link", { name: /Camille Exemple/ });
    expect(camille).toHaveAttribute("href", "/gouvernements/membres/camille-exemple");
    expect(camille).toHaveTextContent("Ministre · Jardins");
    expect(camille).toHaveTextContent("Fictif II · en fonction depuis 2025");
    expect(liste().getByRole("link", { name: /Inès Fictive/ })).toHaveAttribute(
      "href",
      "/senateurs/ines-fictive",
    );
    expect(liste().getByText("Tous les membres ont été chargés")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tous les gouvernements" })).toHaveAttribute(
      "href",
      "/gouvernements",
    );
  });

  it("filtre depuis l'URL et montre le poste concerné", () => {
    const { visited } = afficher({ portefeuille: "culture", gouvernement: "imaginaire" });
    expect(screen.getByText(/^1 sur 3 membres du Gouvernement depuis 2010$/)).toBeVisible();
    expect(liste().getByRole("link")).toHaveTextContent("Imaginaire · 2010 → 2012");
    fireEvent.click(screen.getByRole("button", { name: /Portefeuille : Culture/ }));
    fireEvent.click(screen.getByRole("button", { name: /Gouvernement : Imaginaire/ }));
    fireEvent.change(screen.getByLabelText("Portefeuille"), { target: { value: "ecologie" } });
    fireEvent.change(screen.getByLabelText("Gouvernement"), { target: { value: "fictif-i" } });
    expect(visited).toEqual([
      `${PATH}?gouvernement=imaginaire`,
      `${PATH}?portefeuille=culture`,
      `${PATH}?portefeuille=ecologie&gouvernement=imaginaire`,
      `${PATH}?portefeuille=culture&gouvernement=fictif-i`,
    ]);
  });

  it("nomme un filtre inconnu par sa clé, et dit qu'aucun ministre ne correspond", () => {
    const { visited } = afficher({ portefeuille: "lune", gouvernement: "mars", page: "2" });
    expect(screen.getByRole("button", { name: /Portefeuille : lune/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Gouvernement : mars/ })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Aucun membre du Gouvernement");
    fireEvent.click(screen.getByRole("button", { name: /effacer/i }));
    expect(visited).toEqual([PATH]);
  });

  it("cherche par nom après la saisie", async () => {
    const { visited } = afficher();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: " inès " } });
    await waitFor(() => expect(visited).toEqual([`${PATH}?search=in%C3%A8s`]));
  });

  it("choisit des ministres à comparer, sélection gardée dans l'URL", () => {
    const { visited } = afficher({ compare: "camille-exemple,inconnu" });
    expect(screen.getByText(/Mode comparaison actif/)).toBeVisible();
    expect(liste().queryByRole("link", { name: /Camille/ })).toBeNull();
    expect(liste().getByRole("button", { name: /Camille/, pressed: true })).toBeInTheDocument();
    fireEvent.click(liste().getByRole("button", { name: /Dominique/ }));
    expect(visited).toEqual([`${PATH}?compare=camille-exemple%2Cdominique-modele`]);
    fireEvent.click(liste().getByRole("button", { name: /Camille/ }));
    fireEvent.click(screen.getByRole("button", { name: "Quitter la comparaison" }));
    expect(visited.slice(1)).toEqual([PATH, PATH]);
  });

  it("ouvre le mode comparaison par son bouton, puis le quitte sans changer d'adresse", () => {
    const { visited } = afficher();
    fireEvent.click(screen.getByRole("button", { name: "Comparer des ministres" }));
    expect(liste().getAllByRole("button")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Quitter la comparaison" }));
    expect(liste().getAllByRole("link")).toHaveLength(3);
    expect(visited).toEqual([]);
  });

  it("affiche les cartes par pages de 48, la suite quand le bas approche", () => {
    let approcher = (_visible: boolean) => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(rappel: (entrees: Array<{ isIntersecting: boolean }>) => void) {
          approcher = (isIntersecting) => rappel([{ isIntersecting }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    const { container } = afficher(
      {},
      { ...initialData, ministres: ministresDe(beaucoupDeMembres(100)) },
    );
    const cartes = () => container.querySelectorAll("a[href^='/gouvernements/membres/membre-']");
    expect(cartes()).toHaveLength(48);
    act(() => approcher(false));
    expect(cartes()).toHaveLength(48);
    act(() => approcher(true));
    expect(cartes()).toHaveLength(96);
    act(() => approcher(true));
    expect(cartes()).toHaveLength(100);
  });

  it("charge les données dans le navigateur sans rendu serveur", async () => {
    afficher({}, {});
    expect(screen.getByRole("status")).toHaveTextContent("Chargement des ministres");
    expect(await liste().findByRole("link", { name: /Camille Exemple/ })).toBeInTheDocument();
    expect(await screen.findByText(/^3 membres du Gouvernement depuis 2010/)).toBeVisible();
  });

  it("propose de réessayer en cas d'erreur", async () => {
    renderScreen(<MinistresListeScreen />, {
      pathname: PATH,
      routes: {
        [PATH]: () => Promise.reject(new ApiError(500, PATH)),
        "/gouvernements": gouvernementsFixture,
      },
    });
    fireEvent.click(await screen.findByRole("button", { name: /Réessayer/ }));
    expect(screen.queryByText(/membres du Gouvernement/)).toBeNull();
  });
});
