import { ApiError } from "@clair/api-client";
import type { AmendementParlementaire, AmendementsDuDossier } from "@clair/data";
import { fireEvent, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it } from "vitest";
import { amendementHref } from "../shared/origine-texte/origine-texte.ts";
import { renderScreen } from "../test-utils.tsx";
import { page } from "./fixtures.ts";
import { OngletAmendements } from "./OngletAmendements.tsx";
import { type ParlementaireFicheFiltres, parseParlementaireFicheParams } from "./params.ts";

// Amendements FICTIFS.
const amendement: AmendementParlementaire = {
  id: "amdt-1",
  uid: "AMANR5L17FICTIF1",
  numero: "12",
  legislature: 17,
  chambre: "assemblee",
  texteRef: null,
  articleVise: "Article 1er",
  alinea: null,
  dispositif: "Supprimer cet article.",
  exposeSommaire: null,
  auteurLibelle: "Camille Exemple",
  sort: "Adopté",
  dateDepot: "2026-01-10T00:00:00.000Z",
  dateSort: null,
  amendementParent: null,
  scrutins: [
    {
      id: "s1",
      numero: 77,
      chambre: "assemblee",
      session: "17",
      titre: "l'amendement n° 12",
      date: "2026-01-12T00:00:00.000Z",
      sort: "adopte",
    },
  ],
  dossier: { uid: "DLR-FICTIF", titre: "Projet de loi fictif long", titreCourt: "Loi fictive" },
};

const chemin = "/deputes";
const route = "/deputes/camille-exemple/amendements";

const groupe: AmendementsDuDossier = {
  dossier: { uid: "DLR-FICTIF", titre: "Projet de loi fictif long", titreCourt: "pjl_fictif" },
  nbAmendements: 3,
  sorts: { adopte: 1, rejete: 2, non_vote: 0, attente: 0 },
  dernierDepot: "2026-01-10T00:00:00.000Z",
};

const rendre = (
  reponse: unknown,
  filtres: Partial<ParlementaireFicheFiltres> = {},
  autres: Partial<ComponentProps<typeof OngletAmendements>> = {},
  parDossier: unknown = page([]),
) => {
  const changements: Partial<ParlementaireFicheFiltres>[] = [];
  const rendu = renderScreen(
    <OngletAmendements
      chemin={chemin}
      slug="camille-exemple"
      filtres={{
        ...parseParlementaireFicheParams({ onglet: "amendements", vue: "chrono" }),
        ...filtres,
      }}
      changer={(changement) => changements.push(changement)}
      pageHref={(n) => `/deputes/camille-exemple?onglet=amendements&page=${n}`}
      {...autres}
    />,
    { routes: { [route]: reponse, [`${route}/dossiers`]: parDossier } },
  );
  return { ...rendu, changements };
};

describe("OngletAmendements", () => {
  it("annonce le chargement", () => {
    rendre(() => new Promise(() => undefined));
    expect(screen.getByText("Chargement des amendements…")).toBeInTheDocument();
  });

  it("propose de réessayer après une erreur", async () => {
    rendre(() => {
      throw new ApiError(500, route);
    });
    expect(
      await screen.findByText(
        "Les amendements n'ont pas pu être chargés. Vérifiez votre connexion puis réessayez.",
      ),
    ).toBeInTheDocument();
  });

  it("liste les amendements, leur dossier et leurs scrutins, sur plusieurs pages", async () => {
    rendre(page([amendement, { ...amendement, id: "amdt-2", dossier: null, scrutins: [] }], 2));
    expect(await screen.findByText("2 amendements affichés sur 2")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Page suivante" })).toHaveAttribute(
      "href",
      "/deputes/camille-exemple?onglet=amendements&page=2",
    );
    // Le lien mène à l'amendement dans son dossier, comme l'actuel.
    expect(screen.getByRole("link", { name: /Loi fictive/ })).toHaveAttribute(
      "href",
      amendementHref("DLR-FICTIF", amendement.uid),
    );
    expect(screen.getByRole("link", { name: /77/ })).toHaveAttribute(
      "href",
      "/scrutins/77?chambre=assemblee&session=17",
    );
  });

  it("prend le titre long d'un dossier sans titre court", async () => {
    rendre(
      page([
        {
          ...amendement,
          dossier: { uid: "DLR-FICTIF", titre: "Projet de loi fictif long", titreCourt: null },
        },
      ]),
    );
    expect(await screen.findByRole("link", { name: /Projet de loi fictif long/ })).toBeVisible();
  });

  it("écrit le filtre des scrutins publics et propose la chambre à un élu des deux chambres", async () => {
    const { changements } = rendre(
      page([]),
      { votesPublics: true, chambre: "senat" },
      {
        deuxChambres: true,
      },
    );
    expect(await screen.findByText("Aucun amendement déposé pour cette période.")).toBeVisible();
    const filtre = screen.getByRole("button", { name: "Votes publics" });
    expect(filtre).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(filtre);
    fireEvent.change(screen.getByLabelText("Chambre"), { target: { value: "" } });
    expect(changements).toEqual([{ votesPublics: false }, { chambre: "" }]);
  });

  it("range les amendements par dossier, une ligne s'ouvrant sur la carte", async () => {
    rendre(
      page([amendement]),
      { vue: "dossier" },
      {},
      {
        data: [groupe, { ...groupe, dossier: null, nbAmendements: 1, dernierDepot: null }],
        meta: {
          total: 2,
          totalAmendements: 4,
          totalDossiers: 1,
          page: 1,
          limit: 20,
          totalPages: 1,
          hasNext: false,
        },
      },
    );
    expect(await screen.findByText("4 amendements déposés sur 1 dossier")).toBeInTheDocument();
    expect(screen.getAllByText("2 rejetés")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Sans dossier rattaché" })).toBeInTheDocument();
    const bloc = screen.getByRole("button", { name: "Projet de loi fictif long" });
    expect(bloc).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(bloc);
    expect(bloc).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("link", { name: "Voir le dossier et tous ses amendements" }),
    ).toHaveAttribute("href", "/dossiers/DLR-FICTIF");
    fireEvent.click(await screen.findByRole("button", { name: /^n°12 · Article 1er/ }));
    expect(screen.getByRole("heading", { name: /^Amendement n°\s?12$/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Replier/ }));
    expect(screen.queryByRole("heading", { name: /^Amendement/ })).toBeNull();
  });

  it("sépare les déposés des cosignés, et ouvre les cosignés de qui n'a rien déposé", async () => {
    const { changements } = rendre(
      page([]),
      {},
      {
        listes: { votes: 0, interventions: 0, amendements: 5, amendementsDeposes: 0 },
      },
    );
    expect(
      await screen.findByText("Aucun amendement cosigné pour cette période."),
    ).toBeInTheDocument();
    const role = screen.getByLabelText("Amendements déposés ou cosignés");
    expect(role).toHaveValue("cosigne");
    expect(screen.getByRole("option", { name: "Cosignés (5)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Déposés (0)" })).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Par dossier" }));
    expect(changements).toEqual([{ vue: "dossier" }]);
  });

  it("écrit une ligne sans article ni texte, avec un sort inconnu ou sans sort", async () => {
    rendre(
      page([
        { ...amendement, articleVise: null, dispositif: null, sort: "Sort fictif" },
        { ...amendement, id: "amdt-2", numero: "13", sort: null },
      ]),
      { vue: "dossier" },
      {},
      {
        data: [groupe],
        meta: {
          total: 1,
          totalAmendements: 3,
          totalDossiers: 1,
          page: 1,
          limit: 20,
          totalPages: 1,
        },
      },
    );
    fireEvent.click(await screen.findByRole("button", { name: "Projet de loi fictif long" }));
    const inconnu = await screen.findByRole("button", { name: /^n°12/ });
    expect(inconnu).toHaveTextContent(/^n°12Sort fictif$/);
    expect(screen.getByRole("button", { name: /^n°13/ })).toHaveTextContent(
      /^n°13 · Article 1erSupprimer cet article\.$/,
    );
  });

  it("écrit le rôle choisi dans l'URL, sauf celui par défaut, et le compte comme filtre", async () => {
    const { changements } = rendre(page([]), { role: "cosigne" });
    expect(await screen.findByText(/Aucun amendement cosigné/)).toBeInTheDocument();
    expect(screen.getByText(", 1 filtre actif")).toBeInTheDocument();
    const role = screen.getByLabelText("Amendements déposés ou cosignés");
    fireEvent.change(role, { target: { value: "depose" } });
    expect(changements).toEqual([{ role: "" }]);
  });

  it("met « cosigné » dans l'URL quand « déposé » est le rôle par défaut", () => {
    const { changements } = rendre(page([]));
    const role = screen.getByLabelText("Amendements déposés ou cosignés");
    expect(role).toHaveValue("depose");
    fireEvent.change(role, { target: { value: "cosigne" } });
    // Une valeur hors de la liste ne change rien.
    fireEvent.change(role, { target: { value: "valeur-inconnue" } });
    expect(changements).toEqual([{ role: "cosigne" }]);
  });
});
