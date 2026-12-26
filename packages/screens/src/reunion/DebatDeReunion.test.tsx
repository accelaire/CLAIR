import { ApiError } from "@clair/api-client";
import type { DebatDeReunionPage, PriseDeParoleReunion } from "@clair/data";
import { fireEvent, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { DebatDeReunion } from "./DebatDeReunion.tsx";
import { debatExemple } from "./fixtures.ts";

const [base] = debatExemple.data;
if (!base) throw new Error("fixture incomplète");
const CHEMIN = "/agenda/R/debat";

/** Prises FICTIVES, sans passage nommé par défaut. */
const prise = (ordre: number | null, partiel: Partial<PriseDeParoleReunion> = {}) => ({
  ...base,
  id: `p${ordre ?? "x"}`,
  ordre,
  contenu: `Propos fictif ${ordre ?? "x"}`,
  hasMore: false,
  articleVise: null,
  amendementsVises: null,
  dossier: null,
  ...partiel,
});
const personne = (slug: string, nom: string) => ({
  id: slug,
  slug,
  nom,
  prenom: "Camille",
  photoUrl: null,
  chambre: "assemblee" as const,
  groupe: null,
});
const pageDe = (data: PriseDeParoleReunion[], meta = {}): DebatDeReunionPage => ({
  data,
  meta: { ...debatExemple.meta, total: data.length, ...meta },
});

const rendre = (reponse: unknown, props: Partial<ComponentProps<typeof DebatDeReunion>> = {}) =>
  renderScreen(
    <DebatDeReunion
      uid="R"
      total={3}
      scrutins={[]}
      page={1}
      hrefFor={(page) => `/reunions/R?debat=${page}`}
      voteSuivi={null}
      rangCible={null}
      {...props}
    />,
    { routes: { [CHEMIN]: reponse } },
  );

describe("DebatDeReunion", () => {
  /** Prises amenées sous les yeux, par leur ancre. */
  const atteintes: string[] = [];
  beforeEach(() => {
    atteintes.length = 0;
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
      atteintes.push(this.id);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.location.hash = "";
  });

  it("nomme la personne au fauteuil à son arrivée et à chaque relève seulement", async () => {
    const fauteuil = { estPresidence: true };
    const { findByText, getAllByText } = rendre(
      pageDe([
        prise(1, { ...fauteuil, parlementaire: personne("une", "Une") }),
        prise(2),
        prise(3, { ...fauteuil, parlementaire: personne("une", "Une") }),
        prise(4, { ...fauteuil, orateurPrenom: "Alix", orateurNom: "Relève" }),
        prise(5, { ...fauteuil, orateurPrenom: null, orateurNom: null }),
      ]),
    );
    await findByText("Propos fictif 1");
    const nommees = getAllByText("Présidence").map((mot) => mot.closest("article")?.id);
    expect(nommees).toEqual(["prise-1", "prise-4", "prise-5"]);
    // Les autres le disent aux lecteurs d'écran, sans répéter le nom.
    expect(getAllByText("Présidence :").map((mot) => mot.closest("article")?.id)).toEqual([
      "prise-3",
    ]);
  });

  it("amène à l'annonce de la présidence juste avant la prise visée", async () => {
    const { findByText } = rendre(pageDe([prise(1), prise(2, { estPresidence: true }), prise(3)]), {
      rangCible: 3,
    });
    await findByText("Propos fictif 3");
    await waitFor(() => expect(atteintes).toEqual(["prise-2"]));
  });

  it("préfère l'ancre de l'adresse au rang du vote suivi", async () => {
    window.location.hash = "#prise-2";
    const { findByText } = rendre(pageDe([prise(1), prise(2), prise(3)]), { rangCible: 3 });
    await findByText("Propos fictif 3");
    await waitFor(() => expect(atteintes).toEqual(["prise-2"]));
  });

  it("reste en place si le rang visé n'est pas chargé, ou si l'annonce n'a pas d'ancre", async () => {
    const absent = rendre(pageDe([prise(1)]), { rangCible: 9 });
    await absent.findByText("Propos fictif 1");
    absent.unmount();
    const sansAncre = rendre(pageDe([prise(null, { estPresidence: true }), prise(2)]), {
      rangCible: 2,
    });
    await sansAncre.findByText("Propos fictif 2");
    expect(atteintes).toEqual([]);
  });

  it("surligne le vote suivi avant l'élu, et jamais l'élu quand il préside", async () => {
    const parlementaire = personne("suivi", "Suivi");
    const { findByText, getByText } = rendre(
      pageDe([
        prise(1, { parlementaire, scrutinIds: ["vote-fictif"] }),
        prise(2, { parlementaire }),
        prise(3, { parlementaire, estPresidence: true }),
        prise(4),
      ]),
      { voteSuivi: "vote-fictif", eluSuivi: "suivi" },
    );
    await findByText("Propos fictif 1");
    const marques = [1, 2, 3, 4].map((rang) =>
      getByText(`Propos fictif ${rang}`).closest("[data-suivi]")?.getAttribute("data-suivi"),
    );
    expect(marques).toEqual(["vote", "elu", undefined, undefined]);
  });

  it("commencé au milieu, propose de reprendre au début et de lire la suite", async () => {
    const { findByRole, getByRole, getByText } = rendre(
      pageDe([prise(51)], { page: 2, total: 120, totalPages: 3, hasNext: true }),
      { page: 2, total: 120 },
    );
    expect(
      await findByRole("link", { name: "Reprendre le débat depuis le début" }),
    ).toHaveAttribute("href", "/reunions/R?debat=1");
    expect(getByRole("link", { name: "Page suivante" })).toHaveAttribute(
      "href",
      "/reunions/R?debat=3",
    );
    expect(getByText("1 prise de parole affichée sur 120")).toBeInTheDocument();
  });

  it("recharge le débat après un échec", async () => {
    let essais = 0;
    const { findByRole, findByText, queryByRole } = rendre(() => {
      essais += 1;
      if (essais === 1) throw new ApiError(500, CHEMIN);
      return pageDe([prise(1)]);
    });
    fireEvent.click(await findByRole("button", { name: "Réessayer" }));
    expect(await findByText("Propos fictif 1")).toBeInTheDocument();
    expect(queryByRole("alert")).toBeNull();
  });
});
