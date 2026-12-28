import { ApiError, type FixtureRoutes } from "@clair/api-client";
import type { MembreGouvernement } from "@clair/data";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { bilanExemple, ministreExemple, ministreFixture, routesMinistre } from "./fixtures.ts";
import { MinistreFicheScreen } from "./MinistreFicheScreen.tsx";
import { metaDuMinistre } from "./ministre.ts";

const PATH = "/gouvernements/membres/camille-exemple";
const afficher = (params = {}, routes: FixtureRoutes = {}) =>
  renderScreen(<MinistreFicheScreen slug="camille-exemple" params={params} />, {
    pathname: PATH,
    routes: { ...routesMinistre, ...routes },
  });
const avec = (champs: Partial<MembreGouvernement>) => ({
  [PATH]: { data: { ...ministreExemple, ...champs }, source: ministreFixture.source },
});
const absent = () => Promise.reject(new ApiError(500, PATH));
/** Seule la fiche répond : ses blocs annexes sont en panne. */
const pannes = Object.fromEntries(
  ["questions", "application-lois", "declarations", "auditions"].map((nom) => [
    `${PATH}/${nom}`,
    absent,
  ]),
);

afterEach(() => {
  window.location.hash = "";
  vi.unstubAllGlobals();
});

describe("metaDuMinistre", () => {
  it("dit la fonction en cours, les postes et les gouvernements", () => {
    const { title, description } = metaDuMinistre(ministreExemple);
    expect(title).toBe("Camille Exemple, ministre (Jardins) — parcours et bilan au Gouvernement");
    expect(description).toContain("4 postes ministériels dans 3 gouvernements depuis 1974");
  });
  it("reste juste sans fonction en cours, ou sans aucun poste", () => {
    const ancien = ministreExemple.postes.slice(3);
    expect(metaDuMinistre({ ...ministreExemple, postes: ancien }).description).toContain(
      "ancienne membre du Gouvernement : 1 poste ministériel depuis 1974,",
    );
    expect(metaDuMinistre({ ...ministreExemple, civilite: "M.", postes: [] }).title).toContain(
      "ancien membre du Gouvernement",
    );
  });
});

describe("MinistreFicheScreen", () => {
  it("présente la personne, sa fonction en cours et ses sources", async () => {
    afficher();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Camille Exemple");
    const titres = within(screen.getByRole("list", { name: "Fonctions en cours" }));
    expect(titres.getByText("Ministre · Jardins")).toBeInTheDocument();
    expect(titres.getByText("depuis le 10 septembre 2025")).toBeInTheDocument();
    expect(titres.getByRole("link")).toHaveAttribute("href", "/gouvernements/fictif-ii");
    expect(screen.getByText("4 postes ministériels, 3 gouvernements")).toBeInTheDocument();
    expect(screen.getByText("12 avril 1960")).toBeInTheDocument();
    const fil = within(screen.getByRole("navigation", { name: "Fil d'Ariane" }));
    expect(fil.getAllByRole("link").map((lien) => lien.getAttribute("href"))).toEqual([
      "/gouvernements",
      "/gouvernements/fictif-ii",
    ]);
    expect(await screen.findByRole("link", { name: /LexImpact/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Comparer avec un autre ministre/ })).toHaveAttribute(
      "href",
      "/gouvernements/membres?compare=camille-exemple",
    );
  });

  it("regroupe les postes reconduits et donne le bilan de chaque entrée", async () => {
    afficher();
    await screen.findByRole("heading", { level: 1 });
    const parcours = within(screen.getByRole("region", { name: "Parcours" }));
    const entrees = parcours.getByRole("list", { name: "Parcours" }).children;
    expect(entrees).toHaveLength(3);
    expect(entrees[0]).toHaveTextContent("Gouvernements Fictif I et Fictif II");
    expect(entrees[0]).toHaveTextContent("6 textes portés, dont 2 promulgués");
    expect(entrees[0]).toHaveTextContent("chef de file · déposé le 5 mars 2024 · ");
    expect(entrees[1]).toHaveTextContent("1 recours au 49.3 · 1 motion de censure");
    expect(entrees[1]).toHaveTextContent("Motion de Dominique Modèle");
    expect(entrees[2]).toHaveTextContent("Pas de données de bilan avant octobre 1977.");
  });

  it("ouvre l'onglet de l'URL, et mesure un changement d'onglet", async () => {
    const plausible = vi.fn();
    vi.stubGlobal("plausible", plausible);
    const { visited } = afficher({ onglet: "auditions" });
    const onglet = await screen.findByRole("tab", { name: "Auditions" });
    expect(onglet).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Questions reçues",
      "Auditions",
      "Ses lois",
      "Déclarations HATVP",
    ]);
    fireEvent.click(onglet);
    expect(visited).toEqual([]);
    fireEvent.click(screen.getByRole("tab", { name: "Ses lois" }));
    expect(visited).toEqual([`${PATH}?onglet=application`]);
    expect(plausible).toHaveBeenCalledWith(
      "Onglet de fiche",
      expect.objectContaining({ props: { onglet: "application" } }),
    );
  });

  it.each([
    ["application", "Projet"],
    ["declarations", "Ses déclarations"],
    ["questions-recues", "question"],
  ])("rend le contenu de l'onglet %s", async (onglet, texte) => {
    afficher({ onglet });
    const panneau = await screen.findByRole("tabpanel");
    expect(panneau.textContent?.toLowerCase()).toContain(
      onglet === "application" ? "loi" : texte.toLowerCase(),
    );
  });

  it("traduit une ancienne ancre en onglet", async () => {
    window.location.hash = "#declarations";
    const { visited } = afficher();
    await screen.findByRole("heading", { level: 1 });
    expect(visited).toContain(`${PATH}?onglet=declarations`);
  });

  it("garde la page quand les blocs annexes sont en panne, sans onglet vide", async () => {
    afficher({}, { ...avec({ dateNaissance: null, presidences: undefined }), ...pannes });
    expect(await screen.findByRole("region", { name: "Parcours" })).toBeInTheDocument();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByRole("link", { name: /LexImpact|data\.gouv\.fr/ })).toBeNull();
  });

  it("présente un ancien ministre et crédite sa photo", async () => {
    const photo = {
      url: "https://example.org/p.jpg",
      auteur: "Auteur Fictif",
      licence: "CC BY 4.0",
      licenceUrl: "https://example.org/licence",
      source: "https://example.org/commons",
    };
    afficher(
      {},
      {
        ...pannes,
        ...avec({
          civilite: "M.",
          photo,
          postes: ministreExemple.postes.slice(3).map((p) => ({ ...p, bilan: null })),
        }),
      },
    );
    expect(await screen.findByText("Ancien membre du Gouvernement")).toBeInTheDocument();
    expect(screen.getByText("1 poste ministériel")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /CC BY 4\.0/ })).toHaveAttribute(
      "href",
      "https://example.org/licence",
    );
    expect(screen.getByRole("link", { name: /Wikimedia Commons/ })).toHaveAttribute(
      "href",
      "https://example.org/commons",
    );
    expect(screen.queryByRole("link", { name: /data\.senat\.fr/ })).toBeNull();
  });

  it("crédite une photo sans auteur, licence ni page connus", async () => {
    const photo = { url: "https://example.org/p.jpg", auteur: null, licence: "CC0" };
    afficher({}, { ...pannes, ...avec({ photo: { licenceUrl: null, source: "", ...photo } }) });
    expect(await screen.findByText(/Photo : CC0, via Wikimedia Commons\./)).toBeInTheDocument();
  });

  it("range un président sous la présidence, sans bilan ministériel", async () => {
    afficher(
      {},
      {
        ...pannes,
        ...avec({
          postes: [],
          presidences: [{ uid: "PO-PRES-A", dateDebut: "2022-05-14", dateFin: null }],
        }),
      },
    );
    expect(
      await screen.findByRole("link", { name: "Présidence de la République" }),
    ).toHaveAttribute("href", "/gouvernements#PO-PRES-A");
    const parcours = screen.getByRole("region", { name: "Parcours" });
    expect(parcours).toHaveTextContent("Présidente de la République");
    expect(parcours).not.toHaveTextContent("Pas de données");
  });

  it("n'ajoute rien sous un poste au bilan vide, et compte au singulier", async () => {
    const compte = bilanExemple().textes;
    if (!compte) throw new Error("fixture sans textes");
    const vide = { textes: null, reponses: null, premierMinistre: null };
    const un = {
      ...vide,
      textes: {
        ...compte,
        liste: undefined,
        cosignataire: 0,
        chefDeFile: {
          ...compte.chefDeFile,
          portes: 1,
          parNature: { ...compte.chefDeFile.parNature, ratification_ordonnance: 0, convention: 0 },
          parStadePortes: { promulgue: 0, adopte: 0, examine: 0, depose: 1 },
        },
        couverture: { etat: "partielle" as const, perimetre: null },
      },
    };
    const [a, , b] = ministreExemple.postes;
    if (!a || !b) throw new Error("fixture sans postes");
    afficher(
      {},
      {
        ...pannes,
        ...avec({
          postes: [
            { ...a, bilan: un },
            { ...b, bilan: vide },
          ],
        }),
      },
    );
    await screen.findByRole("heading", { level: 1 });
    const entrees = within(screen.getByRole("region", { name: "Parcours" })).getByRole(
      "list",
    ).children;
    expect(entrees[0]).toHaveTextContent("1 texte porté, aucun promulgué");
    expect(entrees[0]).toHaveTextContent("Chiffres partiels");
    expect(entrees[0]).not.toHaveTextContent("Voir le détail");
    expect(entrees[1]?.textContent).toMatch(/Gouvernement Imaginaire$/);
  });

  it("annonce une adresse inconnue", async () => {
    afficher({}, { [PATH]: () => Promise.reject(new ApiError(404, PATH)) });
    expect(await screen.findByText("Membre du Gouvernement introuvable")).toBeInTheDocument();
  });

  it("propose de réessayer en cas de panne", async () => {
    afficher({}, { [PATH]: absent });
    expect(screen.getByRole("status")).toHaveTextContent("Chargement de la fiche");
    fireEvent.click(await screen.findByRole("button", { name: /Réessayer/ }));
  });
});
