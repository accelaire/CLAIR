import { ApiError, type FixtureRoutes } from "@clair/api-client";
import type { ParlementaireDetail } from "@clair/data";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { applicationMembreExemple } from "../shared/application-lois/fixtures.ts";
import { auditionsFixture } from "../shared/auditions/fixtures.ts";
import { reponseDeclarations } from "../shared/declarations/fixtures.ts";
import {
  pageQuestions,
  questionRecue,
  questionsDuMembre,
  questionsPosees,
} from "../shared/questions/fixtures.ts";
import { renderScreen } from "../test-utils.tsx";
import {
  ficheExemple,
  ficheMinistre,
  page,
  votesExemple,
  votesParDossierExemple,
} from "./fixtures.ts";
import { ParlementaireFicheScreen } from "./ParlementaireFicheScreen.tsx";

const [mandat] = ficheExemple.mandatsParlementaires;
if (!mandat) throw new Error("fixture sans mandat");

// Variantes FICTIVES : un ancien député passé aussi par le Sénat, sans statistiques ni déclaration.
const ancien: ParlementaireDetail = {
  ...ficheExemple,
  actif: false,
  declarations: [],
  mandatsParlementaires: [
    mandat,
    {
      ...mandat,
      id: "m-senat",
      chambre: "senat",
      legislature: null,
      mandature: 2017,
      dateDebut: "2017-10-01T00:00:00.000Z",
    },
  ],
};

const rendre = (fiche: unknown, params: Record<string, string> = {}, autres: FixtureRoutes = {}) =>
  renderScreen(
    <ParlementaireFicheScreen chambre="assemblee" slug="camille-exemple" params={params} />,
    {
      pathname: "/deputes/camille-exemple",
      routes: {
        "/deputes/camille-exemple": fiche,
        "/deputes/camille-exemple/votes": votesExemple,
        "/deputes/camille-exemple/votes/dossiers": votesParDossierExemple,
        "/deputes/camille-exemple/amendements": page([]),
        "/deputes/camille-exemple/amendements/dossiers": page([]),
        ...autres,
      },
    },
  );

describe("ParlementaireFicheScreen, variantes", () => {
  it("propose de réessayer quand la fiche n'a pas pu être chargée", async () => {
    rendre(() => {
      throw new ApiError(500, "/deputes/camille-exemple");
    });
    expect(
      await screen.findByText(
        "La fiche n'a pas pu être chargée. Vérifiez votre connexion puis réessayez.",
      ),
    ).toBeInTheDocument();
  });

  it("écrit le sigle du groupe quand l'API n'en donne pas le nom complet", async () => {
    rendre({ data: { ...ficheExemple, groupe: { ...ficheExemple.groupe, nomComplet: null } } });
    expect(await screen.findByRole("link", { name: "EXE" })).toHaveAttribute(
      "href",
      "/groupes/assemblee/exemple",
    );
  });

  it("titre le bilan d'un ancien élu et revient aux votes pour un onglet sans contenu", async () => {
    rendre({ data: ancien }, { onglet: "declarations", chambre: "senat", dateFrom: "2025-01-01" });
    expect(await screen.findByRole("heading", { name: "Bilan de son mandat" })).toBeVisible();
    expect(screen.getByRole("tab", { name: "Votes récents", selected: true })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Déclarations HATVP/ })).toBeNull();
    // Élu des deux chambres : le filtre de chambre est proposé.
    expect(await screen.findByLabelText("Chambre")).toBeInTheDocument();
  });

  it("n'affiche pas de statistiques sans calcul et montre les mandats hors des onglets", async () => {
    const { visited } = rendre({ data: { ...ficheExemple, stats: null } }, { onglet: "mandats" });
    expect(await screen.findByRole("heading", { name: "Mandats" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Statistiques" })).toBeNull();
    // Ancien lien vers l'onglet des mandats : il retombe sur les votes.
    expect(screen.getByRole("tab", { name: "Votes récents", selected: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Amendements/ }));
    expect(visited).toEqual(["/deputes/camille-exemple?onglet=amendements"]);
  });

  it("titre le bilan de plusieurs mandats", async () => {
    rendre({
      data: {
        ...ficheExemple,
        actif: false,
        mandatsParlementaires: [mandat, { ...mandat, id: "m16", legislature: 16 }],
      },
    });
    expect(await screen.findByRole("heading", { name: "Bilan de ses mandats" })).toBeVisible();
  });

  it("n'a pas d'onglet pour une liste vide, ni de barre sans aucune liste", async () => {
    const listes = {
      votes: 0,
      interventions: 2,
      amendements: 0,
      amendementsDeposes: 0,
      questions: 0,
    };
    const { unmount } = rendre({ data: { ...ficheExemple, declarations: [], listes } });
    expect(await screen.findByRole("tab", { selected: true })).toHaveTextContent("Interventions");
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    unmount();
    rendre({
      data: { ...ficheExemple, declarations: [], listes: { ...listes, interventions: 0 } },
    });
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).toBeNull();
  });
});

describe("ParlementaireFicheScreen, membre du Gouvernement", () => {
  const mesure = vi.fn<(nom: string, options?: object) => void>();
  const rendreMinistre = (onglet: string, fiche: ParlementaireDetail = ficheMinistre) => {
    window.plausible = mesure;
    return renderScreen(
      <ParlementaireFicheScreen
        chambre="assemblee"
        slug="camille-exemple"
        params={{ onglet }}
        initialData={{
          fiche: { data: fiche },
          questionsRecues: questionsDuMembre,
          applicationLois: applicationMembreExemple,
          auditions: auditionsFixture,
          declarationsHatvp: reponseDeclarations,
        }}
      />,
      {
        pathname: "/deputes/camille-exemple",
        routes: {
          "/deputes/camille-exemple/questions": questionsPosees,
          "/questions": pageQuestions([questionRecue()]),
        },
      },
    );
  };

  it("met les blocs du Gouvernement avant les mandats, et tous les onglets", () => {
    const { visited } = rendreMinistre("declarations");
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((titre) => titre.textContent)
        .slice(0, 5),
    ).toEqual([
      "Statistiques",
      "Questions reçues au Gouvernement",
      "Application de ses lois",
      "Mandats",
      "Aller plus loin",
    ]);
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Votes récents",
      "Interventions",
      "Amendements",
      "Questions posées",
      "Questions reçues",
      "Auditions",
      "Ses lois",
      "Déclarations HATVP",
    ]);
    expect(screen.getByRole("link", { name: /Comparer avec un autre ministre/ })).toHaveAttribute(
      "href",
      "/gouvernements/membres?compare=camille-exemple",
    );
    expect(screen.getByRole("heading", { name: "Ses intérêts déclarés" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Auditions" }));
    expect(visited).toEqual(["/deputes/camille-exemple?onglet=auditions"]);
    expect(mesure).toHaveBeenCalledWith("Onglet de fiche", {
      props: { onglet: "auditions" },
      interactive: false,
    });
  });

  it("ouvre les questions posées, puis reçues", async () => {
    const { unmount } = rendreMinistre("questions");
    expect(await screen.findByRole("button", { name: /Horaires de la gare/ })).toBeVisible();
    unmount();
    rendreMinistre("questions-recues");
    expect(await screen.findByRole("link", { name: "Alix Fictif" })).toBeInTheDocument();
  });

  it("ouvre les auditions et ses lois", () => {
    const { unmount } = rendreMinistre("auditions");
    expect(screen.getByRole("tabpanel")).not.toBeEmptyDOMElement();
    unmount();
    rendreMinistre("application");
    expect(screen.getByRole("tabpanel")).not.toBeEmptyDOMElement();
  });

  it("garde « Statistiques » pour un ministre qui ne siège plus", () => {
    rendreMinistre("votes", { ...ficheMinistre, actif: false });
    expect(screen.getByRole("heading", { name: "Statistiques" })).toBeInTheDocument();
  });
});
