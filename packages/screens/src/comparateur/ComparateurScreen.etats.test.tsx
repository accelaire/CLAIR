import { ApiError, type FixtureRoutes, type Query } from "@clair/api-client";
import type {
  AmendementParlementaire,
  PageAmendements,
  PageVotes,
  ParlementaireCompare,
  VoteDuParlementaire,
} from "@clair/data";
import { fireEvent, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { tauxAdoption } from "./AmendementsCompares.tsx";
import { ComparateurScreen } from "./ComparateurScreen.tsx";
import { amendementsCamille, compareExemple, votesCamille, votesDominique } from "./fixtures.ts";
import { comparateurParamsOf } from "./params.ts";

/** Élus FICTIFS dérivés des fixtures du comparateur. */
const premier = <T,>(liste: T[], quoi: string): T => {
  const element = liste[0];
  if (element === undefined) throw new Error(`fixture vide : ${quoi}`);
  return element;
};
const parSlug = (slug: string) =>
  premier(
    compareExemple.data.filter((elu) => elu.slug === slug),
    slug,
  );
const camille = parSlug("camille-exemple");
const dominique = parSlug("dominique-test");
const avecSlug = (base: ParlementaireCompare, slug: string, prenom: string, nom: string) => ({
  ...base,
  id: `id-${slug}`,
  slug,
  prenom,
  nom,
});
const alix = avecSlug(camille, "alix-fictif", "Alix", "Fictif");
const sacha = avecSlug(camille, "sacha-fictif", "Sacha", "Fictif");

const voteBase = premier(votesCamille.data, "votes");
const vote = (numero: number, position: string): VoteDuParlementaire => ({
  ...voteBase,
  id: `v-${numero}-${position}`,
  position,
  scrutin: { ...voteBase.scrutin, id: `scrutin-${numero}`, numero },
});
const pageVotes = (data: VoteDuParlementaire[]): PageVotes => ({
  data,
  meta: { total: data.length, page: 1, limit: 100, totalPages: 1 },
});

const pathname = "/deputes/comparer";
const params = { slugs: "camille-exemple,dominique-test" };
const routesBase: FixtureRoutes = {
  "/deputes/compare": compareExemple,
  "/deputes/camille-exemple/votes": votesCamille,
  "/deputes/dominique-test/votes": votesDominique,
  "/deputes/camille-exemple/amendements": amendementsCamille,
};

const erreur = () => Promise.reject(new ApiError(500, "/deputes"));

describe("taux d'adoption", () => {
  it("vaut 0 sans amendement déposé, comme dans apps/web", () => {
    expect(tauxAdoption(0, 0)).toBe(0);
    expect(tauxAdoption(3, 1)).toBe(33);
  });
});

describe("paramètres du comparateur", () => {
  it("omet les slugs vides et les divergents absents", () => {
    expect(comparateurParamsOf({ slugs: [], divergents: false })).toEqual({});
  });
});

describe("ComparateurScreen : cas limites", () => {
  it("indique des élus introuvables quand l'API en renvoie moins de deux", async () => {
    const { findByText, getByRole } = renderScreen(
      <ComparateurScreen chambre="assemblee" params={params} />,
      { pathname, routes: { ...routesBase, "/deputes/compare": { data: [camille] } } },
    );
    expect(await findByText("Députés introuvables")).toBeInTheDocument();
    expect(getByRole("link", { name: /Retour à la liste/ })).toHaveAttribute("href", "/deputes");
  });

  it("retire un élu sur trois en restant sur le comparateur, sans bouton d'ajout à quatre", async () => {
    const quatre = [camille, dominique, alix, sacha];
    const { findByRole, queryByRole, visited } = renderScreen(
      <ComparateurScreen
        chambre="assemblee"
        params={{ slugs: quatre.map((elu) => elu.slug).join(",") }}
      />,
      {
        pathname,
        routes: {
          ...routesBase,
          "/deputes/compare": { data: quatre },
          "/deputes/alix-fictif/votes": pageVotes([]),
          "/deputes/sacha-fictif/votes": pageVotes([]),
        },
      },
    );
    fireEvent.click(await findByRole("button", { name: "Retirer Alix Fictif" }));
    expect(visited).toEqual([
      "/deputes/comparer?slugs=camille-exemple%2Cdominique-test%2Csacha-fictif",
    ]);
    expect(queryByRole("link", { name: /Ajouter un député/ })).toBeNull();
  });
});

describe("ComparateurScreen : statistiques", () => {
  it("au Sénat, montre la présence solennelle, la participation et l'explication", async () => {
    const senat = (elu: ParlementaireCompare): ParlementaireCompare => ({
      ...elu,
      chambre: "senat",
      stats: elu.stats ? { ...elu.stats, presenceSolennel: null, loyaute: null } : null,
    });
    const { findByRole, getByRole, getByText } = renderScreen(
      <ComparateurScreen chambre="senat" params={params} />,
      {
        pathname: "/senateurs/comparer",
        routes: {
          "/senateurs/compare": { data: [senat(camille), { ...senat(dominique), stats: null }] },
          "/senateurs/camille-exemple/votes": votesCamille,
          "/senateurs/dominique-test/votes": votesDominique,
        },
      },
    );
    const stats = await findByRole("table", { name: "Statistiques comparées" });
    expect(within(stats).getByRole("row", { name: /^Participation / })).toHaveTextContent(/60%/);
    expect(within(stats).getAllByText("Non mesurable").length).toBeGreaterThan(0);
    expect(within(stats).getByRole("row", { name: /^Loyauté groupe/ })).toHaveTextContent(
      "Non mesurable",
    );
    expect(within(stats).getAllByText("Non disponible").length).toBeGreaterThan(0);
    expect(getByText("Statistiques non disponibles")).toBeInTheDocument();
    expect(getByRole("region", { name: "Statistiques" })).toHaveTextContent(
      /un scrutin ordinaire se vote par groupe/,
    );
  });

  it("à l'Assemblée, ajoute la présence aux solennels quand un élu en a une", async () => {
    const avecSolennel: ParlementaireCompare = {
      ...camille,
      stats: camille.stats ? { ...camille.stats, presence: null, presenceSolennel: 75 } : null,
    };
    const { findByRole } = renderScreen(<ComparateurScreen chambre="assemblee" params={params} />, {
      pathname,
      routes: { ...routesBase, "/deputes/compare": { data: [avecSolennel, dominique] } },
    });
    const stats = await findByRole("table", { name: "Statistiques comparées" });
    const ligne = within(stats).getByRole("row", { name: /^Présence solennelle/ });
    expect(ligne).toHaveTextContent(/75%/);
    expect(ligne).toHaveTextContent("Non mesurable");
    expect(
      within(stats).getByRole("row", {
        name: /^Présence — ?Non mesurable|^Présence Non mesurable/,
      }),
    ).toBeInTheDocument();
  });
});

describe("ComparateurScreen : votes comparés", () => {
  it("affiche les scrutins divergents seulement, et une position inconnue telle quelle", async () => {
    const { findByRole } = renderScreen(
      <ComparateurScreen chambre="assemblee" params={{ ...params, divergents: "1" }} />,
      {
        pathname,
        routes: {
          ...routesBase,
          "/deputes/camille-exemple/votes": pageVotes([vote(1, "pour"), vote(2, "procuration")]),
        },
      },
    );
    const votes = await findByRole("table", { name: /^Positions de vote par scrutin/ });
    expect(within(votes).getAllByRole("row")).toHaveLength(2);
    expect(within(votes).getByText("procuration")).toBeInTheDocument();
    expect(await findByRole("status", { name: "" })).toHaveTextContent(/^\(1 scrutin\)$/);
  });

  it("écrit un tiret pour l'élu qui n'a pas voté un scrutin commun aux deux autres", async () => {
    const trois = [camille, dominique, alix];
    const { findByRole } = renderScreen(
      <ComparateurScreen
        chambre="assemblee"
        params={{ slugs: trois.map((elu) => elu.slug).join(",") }}
      />,
      {
        pathname,
        routes: {
          ...routesBase,
          "/deputes/compare": { data: trois },
          "/deputes/alix-fictif/votes": pageVotes([vote(3, "contre")]),
        },
      },
    );
    const votes = await findByRole("table", { name: /^Positions de vote par scrutin/ });
    expect(within(votes).getAllByText("—").length).toBeGreaterThan(0);
  });

  it("annonce l'absence de scrutin commun, puis de scrutin divergent", async () => {
    const vide = { ...routesBase, "/deputes/camille-exemple/votes": pageVotes([]) };
    const tous = renderScreen(<ComparateurScreen chambre="assemblee" params={params} />, {
      pathname,
      routes: vide,
    });
    expect(await tous.findByText("Aucun vote commun trouvé")).toBeInTheDocument();
    tous.unmount();
    const divergents = renderScreen(
      <ComparateurScreen chambre="assemblee" params={{ ...params, divergents: "1" }} />,
      { pathname, routes: vide },
    );
    expect(
      await divergents.findByText("Aucun vote divergent trouvé entre ces parlementaires"),
    ).toBeInTheDocument();
  });

  it("limite l'affichage aux 50 scrutins les plus récents", async () => {
    const soixante = Array.from({ length: 60 }, (_, index) => vote(index + 1, "pour"));
    const { findByText } = renderScreen(<ComparateurScreen chambre="assemblee" params={params} />, {
      pathname,
      routes: {
        ...routesBase,
        "/deputes/camille-exemple/votes": pageVotes(soixante),
        "/deputes/dominique-test/votes": pageVotes(soixante),
      },
    });
    expect(await findByText("Affichage des 50 premiers scrutins sur 60")).toBeInTheDocument();
  });

  it("signale une erreur de chargement des votes", async () => {
    const { findByText, getAllByRole } = renderScreen(
      <ComparateurScreen chambre="assemblee" params={params} />,
      { pathname, routes: { ...routesBase, "/deputes/dominique-test/votes": erreur } },
    );
    expect(await findByText("Les votes n'ont pas pu être chargés.")).toBeInTheDocument();
    for (const bouton of getAllByRole("button", { name: "Réessayer" })) fireEvent.click(bouton);
  });
});

/** Amendement FICTIF rattaché à un dossier, avec ou sans titre court. */
const amendementBase = premier(amendementsCamille({ page: 1 }).data, "amendements");
const pageAmendements = (data: AmendementParlementaire[], hasNext?: boolean): PageAmendements => ({
  data,
  meta: { total: data.length, page: 1, limit: 10, totalPages: 2, hasNext },
});

describe("ComparateurScreen : amendements", () => {
  it("écrit les singuliers et les zéros", async () => {
    const un: ParlementaireCompare = {
      ...camille,
      stats: camille.stats ? { ...camille.stats, amendements: { proposes: 1, adoptes: 0 } } : null,
    };
    const zero: ParlementaireCompare = {
      ...dominique,
      stats: dominique.stats
        ? { ...dominique.stats, amendements: { proposes: 0, adoptes: 0 } }
        : null,
    };
    const { findByRole } = renderScreen(<ComparateurScreen chambre="assemblee" params={params} />, {
      pathname,
      routes: { ...routesBase, "/deputes/compare": { data: [un, zero] } },
    });
    const section = await findByRole("region", { name: "Amendements" });
    expect(section).toHaveTextContent("1 proposé");
    expect(section).toHaveTextContent("0 adopté");
    expect(section).toHaveTextContent("0 proposé0 adopté(0% adoption)");
  });

  it("écrit le pluriel des adoptés", async () => {
    const deux: ParlementaireCompare = {
      ...camille,
      stats: camille.stats ? { ...camille.stats, amendements: { proposes: 4, adoptes: 2 } } : null,
    };
    const { findByRole } = renderScreen(<ComparateurScreen chambre="assemblee" params={params} />, {
      pathname,
      routes: { ...routesBase, "/deputes/compare": { data: [deux, dominique] } },
    });
    expect(await findByRole("region", { name: "Amendements" })).toHaveTextContent("2 adoptés");
  });

  it("résume un amendement : numéro, article, exposé, date et sort", async () => {
    const page = pageAmendements([
      {
        ...amendementBase,
        id: "a1",
        numero: "7",
        articleVise: "2",
        exposeSommaire: "Exposé fictif.",
        dateDepot: "2026-03-02T00:00:00.000Z",
        sort: "Adopté",
      },
      { ...amendementBase, id: "a2", numero: "8", articleVise: null, sort: "Sort fictif" },
    ]);
    const { findByRole, getByRole, queryByRole } = renderScreen(
      <ComparateurScreen chambre="assemblee" params={params} />,
      { pathname, routes: { ...routesBase, "/deputes/camille-exemple/amendements": page } },
    );
    const bouton = await findByRole("button", { name: "Amendements de Camille Exemple" });
    fireEvent.click(bouton);
    const liste = await findByRole("list", { name: "Amendements de Camille Exemple" });
    const [premierAmendement, second] = within(liste).getAllByRole("listitem");
    expect(premierAmendement).toHaveTextContent("N° 7Art. 2Exposé fictif.02/03/2026Adopté");
    expect(second).toHaveTextContent("Sort fictif");
    // Sans `hasNext`, la page 1 sur 2 propose la suite.
    expect(getByRole("button", { name: "Voir plus" })).toBeInTheDocument();

    fireEvent.click(bouton);
    expect(bouton).toHaveAttribute("aria-expanded", "false");
    expect(queryByRole("list", { name: "Amendements de Camille Exemple" })).toBeNull();
  });

  it("indique l'absence d'amendement, puis une erreur de chargement", async () => {
    const vide = renderScreen(<ComparateurScreen chambre="assemblee" params={params} />, {
      pathname,
      routes: { ...routesBase, "/deputes/camille-exemple/amendements": pageAmendements([]) },
    });
    fireEvent.click(await vide.findByRole("button", { name: "Amendements de Camille Exemple" }));
    expect(await vide.findByText("Aucun amendement trouvé")).toBeInTheDocument();
    vide.unmount();

    const enErreur = renderScreen(<ComparateurScreen chambre="assemblee" params={params} />, {
      pathname,
      routes: { ...routesBase, "/deputes/camille-exemple/amendements": erreur },
    });
    fireEvent.click(
      await enErreur.findByRole("button", {
        name: "Amendements de Camille Exemple",
      }),
    );
    expect(
      await enErreur.findByText("Les amendements n'ont pas pu être chargés."),
    ).toBeInTheDocument();
  });

  it("n'écrit que le numéro d'un amendement sans exposé, date ni sort", async () => {
    const page = pageAmendements(
      [
        {
          ...amendementBase,
          numero: "9",
          articleVise: null,
          exposeSommaire: null,
          dateDepot: null,
          sort: null,
        },
      ],
      false,
    );
    const { findByRole } = renderScreen(<ComparateurScreen chambre="assemblee" params={params} />, {
      pathname,
      routes: { ...routesBase, "/deputes/camille-exemple/amendements": page },
    });
    fireEvent.click(await findByRole("button", { name: "Amendements de Camille Exemple" }));
    const liste = await findByRole("list", { name: "Amendements de Camille Exemple" });
    expect(within(liste).getByRole("listitem")).toHaveTextContent(/^N° 9$/);
  });

  it("reprend après un échec, au début puis à la page qui a manqué", async () => {
    const pages: number[] = [];
    const { findByRole, findByText } = renderScreen(
      <ComparateurScreen chambre="assemblee" params={params} />,
      {
        pathname,
        routes: {
          ...routesBase,
          "/deputes/camille-exemple/amendements": (query: Query) => {
            const page = Number(query.page ?? 1);
            pages.push(page);
            // La première demande de chaque page échoue.
            if (pages.filter((p) => p === page).length === 1) {
              return new Promise((_, rejeter) => {
                setTimeout(() => rejeter(new ApiError(500, "/deputes")), 50);
              });
            }
            return amendementsCamille({ page });
          },
        },
      },
    );
    fireEvent.click(await findByRole("button", { name: "Amendements de Camille Exemple" }));
    fireEvent.click(await findByRole("button", { name: "Réessayer" }));
    fireEvent.click(await findByRole("button", { name: "Voir plus" }));
    expect(await findByRole("button", { name: "Chargement..." })).toBeDisabled();
    fireEvent.click(await findByRole("button", { name: "Réessayer" }));
    expect(await findByText("N° 12")).toBeInTheDocument();
    expect(pages).toEqual([1, 1, 2, 2]);
    const liste = await findByRole("list", { name: "Amendements de Camille Exemple" });
    expect(within(liste).getAllByRole("listitem")).toHaveLength(12);
  });
});

describe("ComparateurScreen : profils", () => {
  const circonscription = (nom: string) => ({
    id: "c",
    departement: "99",
    numero: 2,
    nom,
    type: "legislative",
  });

  it("écrit le groupe, sa couleur et la circonscription d'un député", async () => {
    const elus: ParlementaireCompare[] = [
      {
        ...camille,
        circonscription: circonscription("Exemple-sur-Mer"),
        groupe: camille.groupe ? { ...camille.groupe, couleur: "#123456" } : null,
      },
      { ...dominique, circonscription: circonscription("99 - Circonscription 2"), groupe: null },
    ];
    const { findByRole } = renderScreen(<ComparateurScreen chambre="assemblee" params={params} />, {
      pathname,
      routes: { ...routesBase, "/deputes/compare": { data: elus } },
    });
    const profils = await findByRole("region", { name: "Députés comparés" });
    const [premierProfil, second] = within(profils).getAllByRole("listitem");
    expect(premierProfil).toHaveTextContent("EXEExemple-sur-Mer (99)");
    expect(within(profils).getByText("EXE").firstElementChild).toHaveStyle({
      backgroundColor: "#123456",
    });
    expect(second).not.toHaveTextContent("EXE");
    expect(second).toHaveTextContent("99 - Circonscription 2 (99)");
    expect(second).not.toHaveTextContent("()");
  });

  it("au Sénat, écrit le département, à défaut la série", async () => {
    const elus: ParlementaireCompare[] = [
      { ...camille, chambre: "senat", circonscription: circonscription("Exemple-sur-Mer") },
      { ...dominique, chambre: "senat", circonscription: null, serie: "2" },
    ];
    const { findByRole } = renderScreen(<ComparateurScreen chambre="senat" params={params} />, {
      pathname: "/senateurs/comparer",
      routes: { "/senateurs/compare": { data: elus } },
    });
    const profils = await findByRole("region", { name: "Sénateurs comparés" });
    const [premierProfil, second] = within(profils).getAllByRole("listitem");
    expect(premierProfil).toHaveTextContent(/Exemple-sur-Mer$/);
    expect(second).toHaveTextContent(/Série 2$/);
  });
});
