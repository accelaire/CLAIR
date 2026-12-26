import type { FixtureRoutes } from "@clair/api-client";
import type { ActiviteListee } from "@clair/data";
import { fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { activitesListees, pageDe, secteursExemple } from "../lobbying-liste/fixtures.ts";
import { renderScreen } from "../test-utils.tsx";
import { LobbyingActionsScreen } from "./LobbyingActionsScreen.tsx";

const pathname = "/lobbying/actions";
const routes = (actions: ActiviteListee[] = activitesListees.slice(0, 1)): FixtureRoutes => ({
  "/lobbying/activites": pageDe(actions),
  "/lobbying/secteurs": secteursExemple,
});

describe("LobbyingActionsScreen : cas limites", () => {
  it("compte une seule activité filtrée et nomme chaque filtre actif", async () => {
    const { findByText, getByText } = renderScreen(
      <LobbyingActionsScreen
        params={{
          cible: "ministre",
          texteVise: "Actes réglementaires",
          secteurs: "agriculture,secteur-inconnu",
          dateFrom: "2026-01-01",
          dateTo: "2026-03-31",
        }}
      />,
      { routes: routes(), pathname },
    );
    expect(await findByText(/correspondant aux filtres/)).toBeInTheDocument();
    expect(getByText(/^1 activité déclarée/)).toBeInTheDocument();
    expect(getByText("Responsables visés : Gouvernement")).toBeInTheDocument();
    expect(getByText("Décision visée : Actes réglementaires")).toBeInTheDocument();
    expect(getByText("Domaine : Agriculture")).toBeInTheDocument();
    expect(getByText("Domaine : secteur-inconnu")).toBeInTheDocument();
    expect(getByText(/^Publication du 1 janv\. 2026 au 31 mars 2026$/)).toBeInTheDocument();
  });

  it("écrit une période ouverte d'un seul côté", async () => {
    const debut = renderScreen(<LobbyingActionsScreen params={{ dateFrom: "2026-01-01" }} />, {
      routes: routes(),
      pathname,
    });
    expect(await debut.findByText(/^Publication du 1 janv\. 2026$/)).toBeInTheDocument();
    debut.unmount();
    const fin = renderScreen(<LobbyingActionsScreen params={{ dateTo: "2026-03-31" }} />, {
      routes: routes(),
      pathname,
    });
    expect(await fin.findByText(/^Publication au 31 mars 2026$/)).toBeInTheDocument();
  });

  it("retire chaque filtre actif depuis sa pastille", async () => {
    const { findByRole, getByRole, visited } = renderScreen(
      <LobbyingActionsScreen
        params={{
          cible: "ministre",
          texteVise: "Actes réglementaires",
          secteurs: "agriculture,environnement",
          dateFrom: "2026-01-01",
        }}
      />,
      { routes: routes(), pathname },
    );
    const secteur = await findByRole("button", { name: /Retirer le filtre Domaine : Agriculture/ });
    fireEvent.click(getByRole("button", { name: /Retirer le filtre Responsables visés/ }));
    fireEvent.click(getByRole("button", { name: /Retirer le filtre Décision visée/ }));
    fireEvent.click(secteur);
    fireEvent.click(getByRole("button", { name: /Retirer le filtre Publication/ }));
    expect(visited).toEqual([
      "/lobbying/actions?texteVise=Actes+r%C3%A9glementaires&secteurs=agriculture%2Cenvironnement&dateFrom=2026-01-01",
      "/lobbying/actions?cible=ministre&secteurs=agriculture%2Cenvironnement&dateFrom=2026-01-01",
      "/lobbying/actions?cible=ministre&texteVise=Actes+r%C3%A9glementaires&secteurs=environnement&dateFrom=2026-01-01",
      "/lobbying/actions?cible=ministre&texteVise=Actes+r%C3%A9glementaires&secteurs=agriculture%2Cenvironnement",
    ]);
  });

  it("réinitialise les filtres en gardant la recherche", async () => {
    const { findAllByRole, visited } = renderScreen(
      <LobbyingActionsScreen params={{ cible: "ministre", search: "fictif" }} />,
      { routes: routes(), pathname },
    );
    const [reinitialiser] = await findAllByRole("button", { name: "Effacer" });
    if (reinitialiser) fireEvent.click(reinitialiser);
    expect(visited).toEqual(["/lobbying/actions?search=fictif"]);
  });

  it("revient à tous les responsables et au tri par date décroissante", async () => {
    const { getByLabelText, visited } = renderScreen(
      <LobbyingActionsScreen params={{ cible: "ministre", sort: "lobbyiste", order: "asc" }} />,
      { routes: routes(), pathname },
    );
    fireEvent.change(getByLabelText("Responsables visés"), { target: { value: "" } });
    fireEvent.change(getByLabelText("Trier par"), { target: { value: "dateDebut-desc" } });
    expect(visited).toEqual([
      "/lobbying/actions?sort=lobbyiste&order=asc",
      "/lobbying/actions?cible=ministre",
    ]);
  });

  it("sans filtre ni activité, l'annonce sans bouton", async () => {
    const { findByText, queryByRole } = renderScreen(<LobbyingActionsScreen />, {
      routes: { ...routes([]), "/lobbying/secteurs": { data: [] } },
      pathname,
    });
    expect(await findByText("Aucune activité trouvée")).toBeInTheDocument();
    expect(queryByRole("button", { name: "Effacer les filtres" })).toBeNull();
  });

  it("filtre par période dans l'URL, puis l'efface", async () => {
    const annee = new Date().getFullYear() - 1;
    const choix = renderScreen(<LobbyingActionsScreen />, {
      routes: routes(),
      pathname: "/lobbying/actions",
    });
    fireEvent.click(choix.getByRole("button", { name: "Date de publication" }));
    fireEvent.click(await choix.findByRole("button", { name: `Année ${annee}`, hidden: true }));
    expect(choix.visited).toEqual([
      `/lobbying/actions?dateFrom=${annee}-01-01&dateTo=${annee}-12-31`,
    ]);
    choix.unmount();
    const effacement = renderScreen(
      <LobbyingActionsScreen params={{ dateFrom: "2026-01-01", dateTo: "2026-02-01" }} />,
      { routes: routes(), pathname: "/lobbying/actions" },
    );
    fireEvent.click(effacement.getByRole("button", { name: "Effacer la période" }));
    expect(effacement.visited).toEqual(["/lobbying/actions"]);
  });
});
