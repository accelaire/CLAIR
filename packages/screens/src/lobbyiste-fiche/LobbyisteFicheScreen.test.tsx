import { ApiError, type FixtureRoutes } from "@clair/api-client";
import type { LobbyisteDetail } from "@clair/data";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activiteExemple,
  activiteExemple2,
  lobbyisteDetailExemple,
  pageDe,
} from "../lobbying-liste/fixtures.ts";
import { amendementCiteExemple } from "../shared/origine-texte/fixtures.ts";
import { renderScreen } from "../test-utils.tsx";
import { lobbyisteComplet, lobbyisteSorti, routesFiche } from "./fixtures.ts";
import { LobbyisteFicheScreen, siteWebHref } from "./LobbyisteFicheScreen.tsx";

const ID = lobbyisteDetailExemple.id;
const CHEMIN = `/lobbying/${ID}`;

const rendre = (
  lobbyiste: LobbyisteDetail,
  params: Record<string, string> = {},
  routes: FixtureRoutes = {},
) =>
  renderScreen(<LobbyisteFicheScreen id={ID} params={params} initialData={{ data: lobbyiste }} />, {
    routes: { ...routesFiche(lobbyiste), ...routes },
    pathname: CHEMIN,
  });

/** Organisation FICTIVE sans aucune information facultative. */
const minimale: LobbyisteDetail = {
  id: ID,
  nom: "Exemple muet",
  siren: null,
  type: null,
  secteur: null,
  ville: null,
  siteWeb: null,
  adresse: null,
};

const chiffre = (terme: string) => screen.getAllByText(terme)[0]?.closest("div");

afterEach(() => {
  vi.useRealTimers();
  window.location.hash = "";
});

describe("LobbyisteFicheScreen", () => {
  it("annonce le chargement", () => {
    renderScreen(<LobbyisteFicheScreen id={ID} />, {
      routes: { [CHEMIN]: () => new Promise(() => {}) },
      pathname: CHEMIN,
    });
    expect(screen.getByRole("status")).toHaveTextContent("Chargement du représentant");
  });

  it("affiche l'identité, l'inscription, ce qui est déclaré et les activités", async () => {
    renderScreen(<LobbyisteFicheScreen id={ID} />, {
      routes: routesFiche(lobbyisteDetailExemple),
      pathname: CHEMIN,
    });
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(
      lobbyisteDetailExemple.nom,
    );
    expect(screen.getByText("Jardins d'exemple · FEJP")).toBeInTheDocument();
    expect(screen.getByText("Association fictive")).toBeInTheDocument();
    expect(screen.getByText(/^Inscrite au répertoire/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sa page sur hatvp\.fr/ })).toHaveAttribute(
      "href",
      "https://www.hatvp.fr/fiche-organisation/?organisation=H000000001",
    );
    expect(chiffre("Dépenses de lobbying")).toHaveTextContent(
      /entre 50.000.€ et 75.000.€exercice 2025/,
    );
    expect(chiffre("Effectif déclaré")).toHaveTextContent(
      "3 personnesen équivalent temps plein, exercice 2025",
    );
    expect(chiffre("Activités déclarées")).toHaveTextContent("12");
    expect(chiffre("Ville")).toHaveTextContent("EXEMPLE-SUR-MER");
    // Rien d'autre que des activités : un titre, pas de barre d'onglets.
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(
      await screen.findByRole("heading", { level: 3, name: activiteExemple.objet }),
    ).toBeInTheDocument();
  });

  it("déplie tous les exercices, dépenses en toutes lettres", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T12:00:00Z") });
    rendre(lobbyisteDetailExemple);
    const tableau = screen.getByRole("table", { hidden: true });
    const [, premier, second] = within(tableau).getAllByRole("row", { hidden: true });
    expect(premier).toHaveTextContent(/^2025entre 50.000.€ et 75.000.€38$/);
    expect(second).toHaveTextContent("Du 1er avril 2024 au 31 décembre 2024non déclaré–0");
  });

  it("compte les activités filtrées par date de publication, et efface le filtre", async () => {
    const vues: unknown[] = [];
    const { visited } = rendre(
      lobbyisteDetailExemple,
      { dateFrom: "2026-03-15", dateTo: "2026-04-01" },
      {
        [`${CHEMIN}/activites`]: (query: unknown) => {
          vues.push(query);
          return pageDe([activiteExemple]);
        },
      },
    );
    expect(await screen.findByText("1 activité sur 12")).toBeInTheDocument();
    expect(vues[0]).toMatchObject({ dateFrom: "2026-03-15", dateTo: "2026-04-01", limit: 20 });
    fireEvent.click(screen.getByRole("button", { name: "Effacer la période" }));
    expect(visited).toEqual([CHEMIN]);
  });

  it("choisit une année de publication dans l'URL", async () => {
    const annee = new Date().getFullYear() - 1;
    const { visited } = rendre(lobbyisteDetailExemple);
    fireEvent.click(screen.getByRole("button", { name: "Date de publication" }));
    fireEvent.click(await screen.findByRole("button", { name: `Année ${annee}`, hidden: true }));
    expect(visited).toEqual([`${CHEMIN}?dateFrom=${annee}-01-01&dateTo=${annee}-12-31`]);
  });

  it("dit qu'aucune activité n'est publiée, et à ces dates ou à ce jour", async () => {
    const vide = { [`${CHEMIN}/activites`]: pageDe([]) };
    const dates = rendre({ ...minimale, actionsCount: undefined }, { dateTo: "2020-01-01" }, vide);
    expect(await screen.findByText("Aucune activité publiée à ces dates.")).toBeInTheDocument();
    expect(screen.getByText("0 activité sur 0")).toBeInTheDocument();
    dates.unmount();
    const exercice = rendre(lobbyisteDetailExemple, {}, vide);
    expect(
      await screen.findByText(
        "Aucune activité publiée à ce jour, dernière déclaration : exercice 2025.",
      ),
    ).toBeInTheDocument();
    exercice.unmount();
    rendre(minimale, {}, vide);
    expect(await screen.findByText("Aucune activité publiée à ce jour.")).toBeInTheDocument();
  });

  it("garde la fiche quand les activités ne se chargent pas", async () => {
    rendre(
      lobbyisteDetailExemple,
      {},
      { [`${CHEMIN}/activites`]: () => Promise.reject(new ApiError(500, CHEMIN)) },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Les activités n'ont pas pu être chargées.",
    );
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("reprend les activités du serveur et mène à la page suivante", () => {
    renderScreen(
      <LobbyisteFicheScreen
        id={ID}
        initialData={{ data: lobbyisteDetailExemple }}
        initialActivites={pageDe([activiteExemple, activiteExemple2], { totalPages: 2 })}
      />,
      { routes: {}, pathname: CHEMIN },
    );
    expect(screen.getByRole("heading", { name: activiteExemple2.objet })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Page suivante" })).toHaveAttribute(
      "href",
      `${CHEMIN}?page=2`,
    );
  });

  it("n'écrit que ce qui est connu", () => {
    rendre(minimale);
    expect(screen.queryByRole("heading", { name: "Informations" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Chiffres déclarés" })).toBeNull();
    expect(screen.queryByText(/SIREN|hatvp\.fr|Tous les exercices/)).toBeNull();
    expect(screen.getByText(/^Inscrite au répertoire/)).toBeInTheDocument();
  });

  it("signale un défaut de déclaration, et l'effectif sans exercice", () => {
    rendre({
      ...minimale,
      defautDeclaration: true,
      effectifDeclare: 1,
      siteWeb: "exemple.invalid",
    });
    expect(chiffre("Dépenses de lobbying")).toHaveTextContent("non déclaré");
    expect(chiffre("Effectif déclaré")).toHaveTextContent(/1 personne$/);
    expect(screen.queryByText("Adresse :")).toBeNull();
    expect(screen.getByRole("link", { name: /exemple\.invalid/ })).toHaveAttribute(
      "href",
      "https://exemple.invalid/",
    );
  });

  it("montre l'adresse sans site", () => {
    rendre({ ...minimale, adresse: "1 rue de l'Exemple", budgetLibelle: "< 10 000 euros" });
    expect(screen.getByText("Adresse :")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /nouvelle fenêtre/ })).toBeNull();
    expect(chiffre("Dépenses de lobbying")).toHaveTextContent(/moins de 10.000.€$/);
  });

  it("affiche la page introuvable sur un 404, et une autre erreur avec « Réessayer »", async () => {
    const absente = renderScreen(<LobbyisteFicheScreen id={ID} />, {
      routes: { [CHEMIN]: () => Promise.reject(new ApiError(404, CHEMIN)) },
      pathname: CHEMIN,
    });
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/introuvable/i);
    absente.unmount();
    let enPanne = true;
    renderScreen(<LobbyisteFicheScreen id={ID} />, {
      routes: {
        ...routesFiche(lobbyisteDetailExemple),
        [CHEMIN]: () =>
          enPanne ? Promise.reject(new ApiError(500, CHEMIN)) : { data: lobbyisteDetailExemple },
      },
      pathname: CHEMIN,
    });
    const reessayer = await screen.findByRole("button", { name: "Réessayer" });
    enPanne = false;
    fireEvent.click(reessayer);
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(
      lobbyisteDetailExemple.nom,
    );
  });

  it("n'accepte que des sites en http(s)", () => {
    expect(siteWebHref("www.exemple.invalid")).toBe("https://www.exemple.invalid/");
    expect(siteWebHref("HTTP://exemple.invalid")).toBe("http://exemple.invalid/");
    expect(siteWebHref("javascript:alert(1)")).toBeNull();
    expect(siteWebHref("https://")).toBeNull();
    expect(siteWebHref(null)).toBeNull();
  });
});

describe("LobbyisteFicheScreen : onglets", () => {
  const panneau = () => screen.getByRole("tabpanel");

  it("ouvre un onglet par l'URL, et lit les anciennes ancres", () => {
    window.location.hash = "#clients";
    const { visited } = rendre(lobbyisteComplet);
    expect(visited).toEqual([`${CHEMIN}?onglet=clients`]);
    expect(screen.getAllByRole("tab").map((onglet) => onglet.textContent)).toHaveLength(6);
    fireEvent.click(screen.getByRole("tab", { name: /^Mandats/ }));
    expect(visited[1]).toBe(`${CHEMIN}?onglet=mandats`);
  });

  it("retombe sur les activités quand l'onglet n'existe pas pour elle", () => {
    rendre({ ...lobbyisteDetailExemple, clientsCount: 2 }, { onglet: "retirees" });
    expect(screen.getByRole("tab", { name: /^Activités déclarées/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("liste les amendements qui la citent", async () => {
    rendre(lobbyisteComplet, { onglet: "citants" });
    const lien = await screen.findByRole("link", { name: "Amendement n°42" });
    expect(lien).toHaveAttribute(
      "href",
      "/dossiers/DLEXEMPLE1?tab=amendements&amendement=AMEXEMPLE1",
    );
    expect(panneau()).toHaveTextContent("la liste peut être incomplète");
    const [premier, second] = within(panneau()).getAllByRole("article");
    expect(premier).toHaveTextContent("Amendement n°42 de Mme Camille ExempleAdopté");
    expect(premier).toHaveTextContent(
      "Assemblée nationale · Jardins d'exemple · Article 3 · déposé le 1er février 2026",
    );
    expect(premier).toHaveTextContent("L’auteur la cite comme source de cet amendement.");
    expect(second).toHaveTextContent("Amendement n°7Sénat");
    expect(second).toHaveTextContent("L’auteur dit répondre à sa demande.");
  });

  it("écrit un sort inconnu tel quel, et un sort codé en français", async () => {
    const avecSort = (sort: string, uid: string) => ({
      relation: "soutenu" as const,
      phrase: "Phrase fictive.",
      amendement: {
        ...amendementCiteExemple,
        uid,
        sort,
      },
    });
    rendre(
      lobbyisteComplet,
      { onglet: "citants" },
      {
        [`${CHEMIN}/amendements-citants`]: pageDe([
          avecSort("Sort d'exemple", "A"),
          avecSort("rejete", "B"),
        ]),
      },
    );
    expect(await screen.findByRole("link", { name: "Sort d'exemple" })).toHaveAttribute(
      "href",
      "/comprendre/dossier-legislatif#amendements-sort",
    );
    expect(screen.getByRole("link", { name: "Rejeté" })).toBeInTheDocument();
  });

  it("met face à face les passages communs, avec la réserve une seule fois", async () => {
    rendre(lobbyisteComplet, { onglet: "mot-pour-mot" });
    expect(await screen.findByText("Déclaration à la HATVP")).toBeInTheDocument();
    expect(screen.getAllByText(/ne dit pas qui l’a écrit en premier/)).toHaveLength(1);
  });

  it("liste clients et mandats, avec leurs dates", async () => {
    const clients = rendre(lobbyisteComplet, { onglet: "clients" });
    expect(await screen.findByRole("link", { name: "Client Exemple A" })).toHaveAttribute(
      "href",
      "/lobbying/autre-exemple",
    );
    const [a, b, c] = within(panneau()).getAllByRole("listitem");
    expect(a).toHaveTextContent("Ajouté le 1er avril 2024");
    expect(b).toHaveTextContent("Ancien client, ajouté le 2 janvier 2023, terminé le 3 mai 2025");
    expect(c).toHaveTextContent("Se termine le 1er janvier 2027");
    clients.unmount();
    rendre(lobbyisteComplet, { onglet: "mandats" });
    expect(await screen.findByText(/^Ancien mandat, ajouté/)).toBeInTheDocument();
    expect(panneau()).toHaveTextContent("qui déclarent celle-ci comme cliente");
  });

  it("met à part les déclarations retirées", async () => {
    rendre(lobbyisteComplet, { onglet: "retirees" });
    expect(
      await screen.findByText("Au répertoire le 26 août 2026, absente le 24 décembre 2026"),
    ).toBeInTheDocument();
    expect(panneau()).toHaveTextContent("ce peut être une correction");
  });

  it("prolonge une liste à la demande, puis dit qu'une suite manque", async () => {
    const page = (numero: number) => ({
      data: [{ id: `r${numero}`, nom: `Client ${numero}`, ancien: false, dateAjout: null }].map(
        (relation) => ({ ...relation, dateCessation: null, lobbyiste: null }),
      ),
      meta: { total: 3, page: numero, limit: 50, totalPages: 3 },
    });
    rendre(
      lobbyisteComplet,
      { onglet: "clients" },
      {
        [`${CHEMIN}/clients`]: ({ page: numero }: { page?: unknown }) =>
          numero === 3 ? Promise.reject(new ApiError(500, CHEMIN)) : page(Number(numero)),
      },
    );
    fireEvent.click(await screen.findByRole("button", { name: "Voir la suite (2)" }));
    expect(await screen.findByText("Client 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voir la suite (1)" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("La suite n'a pas pu être chargée.");
    expect(screen.getByText("Client 1")).toBeInTheDocument();
  });

  it("dit qu'une liste n'a pas pu être chargée", async () => {
    rendre(
      lobbyisteComplet,
      { onglet: "clients" },
      { [`${CHEMIN}/clients`]: () => Promise.reject(new ApiError(500, CHEMIN)) },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cette liste n'a pas pu être chargée.",
    );
  });
});

describe("LobbyisteFicheScreen : organisation sortie du répertoire", () => {
  it("le dit, garde à part ce que CLAIR a relevé, sans compter d'activités", async () => {
    rendre(lobbyisteSorti);
    expect(
      screen.getByText(
        /^Désinscrite du répertoire le 31 décembre 2020 \(motif publié : cessation d'activité fictive\)$/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/ne figure plus au répertoire et la HATVP/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Sa page sur hatvp/ })).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByText("Activités déclarées")).toBeNull();
    for (const titre of [
      "Déclarations qui ne figurent plus au répertoire (1)",
      "Amendements qui la citent (2)",
      "Mot pour mot (1)",
    ]) {
      expect(screen.getByRole("heading", { level: 2, name: titre })).toBeInTheDocument();
    }
    expect(await screen.findByText(/environ cinq ans après sa désinscription/)).toBeInTheDocument();
  });

  it("n'affiche aucune section vide", () => {
    rendre({ ...minimale, sortiDuRegistreLe: "2026-12-24T00:00:00.000Z" });
    expect(screen.getByText(/^Absente du répertoire, constaté le/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });
});
