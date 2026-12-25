import type { Query } from "@clair/api-client";
import type { VoteDuParlementaire, VotesDuDossier } from "@clair/data";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { page, votesExemple } from "./fixtures.ts";
import { OngletVotes } from "./OngletVotes.tsx";
import { type ParlementaireFicheFiltres, parseParlementaireFicheParams } from "./params.ts";

// Votes FICTIFS dérivés du vote d'exemple.
const [base] = votesExemple.data;
if (!base) throw new Error("fixture sans vote");

const vote = (id: string, partiel: Partial<VoteDuParlementaire>, sort = base.scrutin.sort) => ({
  ...base,
  id,
  ...partiel,
  scrutin: { ...base.scrutin, id: `scrutin-${id}`, titre: `scrutin fictif ${id}`, sort },
});

const rendre = (
  reponse: unknown,
  vue = "chrono",
  parDossier: unknown = page([]),
  filtres: Partial<ParlementaireFicheFiltres> = {},
  changer: (changement: Partial<ParlementaireFicheFiltres>) => void = () => undefined,
) =>
  renderScreen(
    <OngletVotes
      chemin="/senateurs"
      slug="alex-fictif"
      filtres={{ ...parseParlementaireFicheParams({ vue }), dateFrom: "2026-01-01", ...filtres }}
      changer={changer}
      pageHref={(n) => `?page=${n}`}
    />,
    {
      routes: {
        "/senateurs/alex-fictif/votes": reponse,
        "/senateurs/alex-fictif/votes/dossiers": parDossier,
      },
    },
  );

describe("OngletVotes, variantes", () => {
  it("écrit une position inconnue, un sort inconnu et les deux premières thématiques", async () => {
    rendre(
      page([
        {
          ...vote("a", { position: "inconnue", groupePosition: null }, "en suspens"),
          scrutin: {
            ...base.scrutin,
            id: "scrutin-a",
            titre: "scrutin fictif a",
            sort: "en suspens",
            tags: ["santé", "budget", "école"],
          },
        },
      ]),
    );
    expect(await screen.findByText("inconnue")).toBeInTheDocument();
    expect(screen.getByText("en suspens")).toBeInTheDocument();
    expect(screen.getByText("santé")).toBeInTheDocument();
    expect(screen.getByText("budget")).toBeInTheDocument();
    expect(screen.queryByText("école")).toBeNull();
    expect(screen.queryByText(/^Groupe:/)).toBeNull();
  });

  it("ne signale pas un absent ni un vote conforme au groupe", async () => {
    rendre(
      page([
        vote("b", { position: "absent", groupePosition: "pour" }),
        vote("c", { position: "pour", groupePosition: "pour" }),
      ]),
    );
    expect(await screen.findByText("scrutin fictif b")).toBeInTheDocument();
    expect(screen.queryByText(/^Groupe:/)).toBeNull();
  });

  it("range les votes par dossier, et charge la liste d'un dossier à l'ouverture", async () => {
    const groupe: VotesDuDossier = {
      dossier: { uid: "DLR-FICTIF", titre: "Projet de loi fictif", titreCourt: "Loi fictive" },
      nbVotes: 40,
      positions: { pour: 30, contre: 5, abstention: 3, absent: 2 },
      dissidents: 1,
      parNature: { ensemble: 1, article: 9, amendement: 30, motion: 0, autre: 0 },
      dernierVote: "2026-02-04T00:00:00.000Z",
      ensemble: [
        { position: "contre", groupePosition: "pour", scrutin: base.scrutin },
        { position: "pour", groupePosition: "pour", scrutin: base.scrutin },
      ],
    };
    const requetes: unknown[] = [];
    rendre(
      (query: unknown) => {
        requetes.push(query);
        return {
          ...page([vote("d", { position: "contre", groupePosition: "pour" })], 2),
          meta: { total: 40, page: 1, limit: 30, totalPages: 2 },
        };
      },
      "dossier",
      {
        data: [groupe, { ...groupe, dossier: null, ensemble: [], dissidents: 0 }],
        meta: { total: 2, totalVotes: 80, totalDossiers: 1, page: 1, limit: 20, totalPages: 1 },
      },
    );
    expect(
      await screen.findByText("80 votes sur 1 dossier, et des votes hors dossier"),
    ).toBeInTheDocument();
    expect(screen.getByText("1 dissident")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sur l'ensemble du texte/ })).toHaveTextContent(
      /dernière de 2 lectures.*contre la majorité de son groupe/,
    );
    expect(requetes).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Loi fictive" }));
    expect(await screen.findByText(/contre son groupe/)).toBeInTheDocument();
    expect(requetes[0]).toMatchObject({ dossier: "DLR-FICTIF", dateFrom: "2026-01-01" });
    expect(
      screen.getByRole("button", { name: "Afficher les 30 suivants (39 restants)" }),
    ).toBeInTheDocument();
    const articles = screen.getByRole("button", { name: "Articles 9" });
    fireEvent.click(articles);
    expect(articles).toHaveAttribute("aria-pressed", "true");
    expect(requetes.at(-1)).toMatchObject({ nature: "article" });
    expect(screen.getByRole("link", { name: "Voir le dossier" })).toHaveAttribute(
      "href",
      "/dossiers/DLR-FICTIF",
    );
  });

  it("propose de réessayer quand la liste d'un dossier ne se charge pas", async () => {
    rendre(
      () => {
        throw new Error("panne fictive");
      },
      "dossier",
      {
        data: [
          {
            dossier: null,
            nbVotes: 1,
            positions: { pour: 1, contre: 0, abstention: 0, absent: 0 },
            dissidents: 0,
            parNature: { ensemble: 0, article: 0, amendement: 0, motion: 1, autre: 0 },
            dernierVote: "2026-02-04T00:00:00.000Z",
            ensemble: [],
          },
        ],
        meta: { total: 1, totalVotes: 1, totalDossiers: 0, page: 1, limit: 20, totalPages: 1 },
      },
    );
    fireEvent.click(await screen.findByRole("button", { name: /^Autres votes/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("La liste n'a pas pu être chargée");
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });

  it("montre le nombre de votes dissidents dans le bouton, en vue chronologique", async () => {
    rendre(page([vote("compte", {})]), "chrono", undefined, { dissidents: true });
    expect(await screen.findByRole("button", { name: "Votes dissidents 1" })).toBeInTheDocument();
  });

  it("compte le filtre des votes dissidents et le retire", () => {
    const changer = vi.fn();
    rendre(page([]), "chrono", undefined, { dissidents: true }, changer);
    // Avec la période, deux filtres.
    expect(screen.getByText(", 2 filtres actifs")).toBeInTheDocument();
    const filtre = screen.getByRole("button", { name: "Votes dissidents" });
    expect(filtre).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(filtre);
    expect(changer).toHaveBeenCalledWith({ dissidents: false });
  });

  it("n'alerte pas sur un vote conforme au groupe, dans un dossier au titre inconnu", async () => {
    const conforme = { position: "pour", groupePosition: "pour" };
    rendre(
      page([
        {
          ...vote("e", conforme),
          scrutin: { ...base.scrutin, titre: "scrutin fictif e", tags: [] },
        },
      ]),
      "dossier",
      {
        data: [
          {
            dossier: { uid: "DLR-SANS-TITRE", titre: null, titreCourt: null },
            nbVotes: 1,
            positions: { pour: 1, contre: 0, abstention: 0, absent: 0 },
            dissidents: 0,
            parNature: { ensemble: 1, article: 0, amendement: 0, motion: 0, autre: 0 },
            dernierVote: "2026-02-04T00:00:00.000Z",
            ensemble: [{ ...conforme, scrutin: base.scrutin }],
          },
        ],
        meta: { total: 1, totalVotes: 1, totalDossiers: 1, page: 1, limit: 20, totalPages: 1 },
      },
    );
    fireEvent.click(await screen.findByRole("button", { name: "DLR-SANS-TITRE" }));
    expect(await screen.findByText("Scrutin fictif e")).toBeInTheDocument();
    expect(screen.queryByText(/contre (la majorité de )?son groupe/)).toBeNull();
  });

  it("sans thématique, la carte s'arrête au sort du scrutin", async () => {
    rendre(
      page([
        { ...vote("f", {}), scrutin: { ...base.scrutin, titre: "scrutin fictif f", tags: [] } },
      ]),
    );
    const carte = await screen.findByRole("link", { name: /scrutin fictif f/ });
    expect(carte).toHaveTextContent(/scrutin fictif f1 oct\. 2026•Adopté/);
    expect(carte).not.toHaveTextContent(/Adopté•/);
  });

  it("charge la suite d'un dossier au bouton, et dit quand un dossier n'a aucun vote", async () => {
    const groupe: VotesDuDossier = {
      dossier: { uid: "DLR-FICTIF", titre: "Projet de loi fictif", titreCourt: "Loi fictive" },
      nbVotes: 31,
      positions: { pour: 31, contre: 0, abstention: 0, absent: 0 },
      dissidents: 0,
      parNature: { ensemble: 0, article: 31, amendement: 0, motion: 0, autre: 0 },
      dernierVote: "2026-02-04T00:00:00.000Z",
      ensemble: [],
    };
    let livrer: (reponse: unknown) => void = () => undefined;
    rendre(
      (query: Query) => {
        if (query.dossier === "aucun") return page([]);
        if (String(query.page) === "2") {
          return new Promise((resolve) => {
            livrer = resolve;
          });
        }
        return {
          data: [vote("g1", {})],
          meta: { total: 2, page: 1, limit: 30, totalPages: 2 },
        };
      },
      "dossier",
      {
        data: [groupe, { ...groupe, dossier: null }],
        meta: { total: 2, totalVotes: 62, totalDossiers: 1, page: 1, limit: 20, totalPages: 1 },
      },
    );
    fireEvent.click(await screen.findByRole("button", { name: "Loi fictive" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Afficher les 1 suivants (1 restants)" }),
    );
    expect(await screen.findByRole("button", { name: "Chargement…" })).toBeDisabled();
    livrer({ data: [vote("g2", {})], meta: { total: 2, page: 2, limit: 30, totalPages: 2 } });
    expect(await screen.findByText("Scrutin fictif g2")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Afficher les/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^Autres votes/ }));
    expect(await screen.findByText("Aucun vote.")).toBeInTheDocument();
  });
});
