import type { FixtureRoutes } from "@clair/api-client";
import type { LobbyisteListItem } from "@clair/data";
import { fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import {
  activitesListees,
  lobbyisteExemple,
  lobbyisteExemple2,
  pageLobbyistes,
  secteursExemple,
  statsExemple,
} from "./fixtures.ts";
import { LobbyingListeScreen } from "./LobbyingListeScreen.tsx";

const routes = (lobbyistes: LobbyisteListItem[] = [lobbyisteExemple]): FixtureRoutes => ({
  "/lobbying": pageLobbyistes(lobbyistes),
  "/lobbying/secteurs": secteursExemple,
  "/lobbying/stats": statsExemple,
  "/lobbying/activites/recentes": { data: [] },
});

describe("LobbyingListeScreen : cas limites", () => {
  it("compte un seul représentant, filtré, et nomme les secteurs choisis", async () => {
    const { findByText, getByText } = renderScreen(
      <LobbyingListeScreen params={{ secteurs: "environnement,secteur-inconnu" }} />,
      { routes: routes(), pathname: "/lobbying" },
    );
    expect(await findByText(/correspondant aux filtres/)).toBeInTheDocument();
    expect(getByText(/^1 représentant d'intérêts/)).toBeInTheDocument();
    expect(getByText("Secteur : Environnement")).toBeInTheDocument();
    expect(getByText("Secteur : secteur-inconnu")).toBeInTheDocument();
  });

  it("retire un secteur et le type depuis les filtres actifs", async () => {
    const { findByRole, getByRole, visited } = renderScreen(
      <LobbyingListeScreen params={{ type: "cabinet", secteurs: "environnement,agriculture" }} />,
      { routes: routes(), pathname: "/lobbying" },
    );
    fireEvent.click(await findByRole("button", { name: /Retirer.*Secteur : Agriculture/ }));
    fireEvent.click(getByRole("button", { name: /Retirer.*Type : Cabinet de conseil/ }));
    expect(visited).toEqual([
      "/lobbying?type=cabinet&secteurs=environnement",
      "/lobbying?secteurs=environnement%2Cagriculture",
    ]);
  });

  it("remet les filtres à zéro", async () => {
    const { findAllByRole, visited } = renderScreen(
      <LobbyingListeScreen params={{ type: "cabinet", search: "fictif" }} />,
      { routes: routes(), pathname: "/lobbying" },
    );
    const [reinitialiser] = await findAllByRole("button", { name: "Effacer" });
    if (reinitialiser) fireEvent.click(reinitialiser);
    expect(visited).toEqual(["/lobbying?search=fictif"]);
  });

  it("revient à tous les types et lit un tri croissant", async () => {
    const { getByLabelText, visited } = renderScreen(
      <LobbyingListeScreen params={{ type: "cabinet" }} />,
      {
        routes: routes(),
        pathname: "/lobbying",
      },
    );
    fireEvent.change(getByLabelText("Type"), { target: { value: "" } });
    fireEvent.change(getByLabelText("Trier par"), { target: { value: "actions-asc" } });
    expect(visited).toEqual(["/lobbying", "/lobbying?type=cabinet&sort=actions&order=asc"]);
  });

  it("sans filtre ni données, annonce un répertoire indisponible sans bouton", async () => {
    const { findByText, queryByRole, queryByText } = renderScreen(<LobbyingListeScreen />, {
      routes: {
        ...routes([]),
        "/lobbying/stats": { data: { ...statsExemple.data, totalLobbyistes: 0 } },
      },
      pathname: "/lobbying",
    });
    expect(await findByText("Le répertoire n'est pas encore disponible.")).toBeInTheDocument();
    expect(queryByRole("button", { name: "Effacer les filtres" })).toBeNull();
    expect(queryByText("Chiffres clés")).toBeNull();
    expect(queryByText("Dernières activités publiées")).toBeNull();
  });

  it("résume une activité récente : deux domaines, publication, responsables visés", async () => {
    const [premiere, seconde] = activitesListees;
    if (!premiere || !seconde) throw new Error("fixture incomplète");
    const { findByRole, getByRole } = renderScreen(<LobbyingListeScreen />, {
      routes: { ...routes(), "/lobbying/activites/recentes": { data: [premiere, seconde] } },
      pathname: "/lobbying",
    });
    const carte = (await findByRole("link", { name: premiere.objet })).closest("li");
    expect(carte).toHaveTextContent("Vise : Parlement, Gouvernement");
    expect(carte).toHaveTextContent("Publiée le 28 mars 2026, pour l’exercice 2025");
    expect(carte).toHaveTextContent("Agriculture");
    expect(carte).not.toHaveTextContent("Urbanisme");
    const autre = getByRole("link", { name: seconde.objet }).closest("li");
    expect(autre).toHaveTextContent("Vise : Administration");
  });

  it("n'écrit que ce que l'organisation a déclaré", async () => {
    const { findByRole, getByRole } = renderScreen(<LobbyingListeScreen />, {
      routes: routes([
        lobbyisteExemple,
        lobbyisteExemple2,
        { ...lobbyisteExemple2, id: "3", nom: "Exemple muet", defautDeclaration: false },
        { ...lobbyisteExemple, id: "4", nom: "Exemple sans exercice", exerciceDebut: null },
      ]),
      pathname: "/lobbying",
    });
    const ligne = (nom: string) => getByRole("link", { name: nom }).closest("li");
    await findByRole("link", { name: lobbyisteExemple.nom });
    expect(ligne(lobbyisteExemple.nom)).toHaveTextContent("Jardins d'exemple");
    expect(ligne(lobbyisteExemple.nom)).toHaveTextContent(/entre 50.000.€ et 75.000.€/);
    expect(ligne(lobbyisteExemple.nom)).toHaveTextContent("Dépenses, exercice 2025");
    expect(ligne(lobbyisteExemple2.nom)).toHaveTextContent("Dépensesnon déclaréActivité0");
    expect(ligne("Exemple muet")).not.toHaveTextContent(/Dépenses|Effectif/);
    expect(ligne("Exemple sans exercice")).not.toHaveTextContent("exercice 2025");
  });
});
