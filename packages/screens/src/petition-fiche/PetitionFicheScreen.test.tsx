import type { PetitionDetail } from "@clair/data";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { enErreur } from "../story-utils.ts";
import { renderScreen } from "../test-utils.tsx";
import { petitionDetailExemple, petitionMinimaleExemple } from "./fixtures.ts";
import { PetitionFicheScreen } from "./PetitionFicheScreen.tsx";

const MAINTENANT = Date.parse("2026-10-20T10:00:00Z");

const rendre = (petition: PetitionDetail) =>
  renderScreen(
    <PetitionFicheScreen
      chambre={petition.chambre}
      numero={String(petition.numero)}
      initialData={{ data: petition }}
      maintenant={MAINTENANT}
    />,
  );
const bloc = (nom: string | RegExp) => within(screen.getByRole("region", { name: nom }));
/** Espaces insécables ramenées à des espaces simples. */
const texteDe = (element: Element) => (element.textContent ?? "").replace(/\s/g, " ");

describe("PetitionFicheScreen", () => {
  it("présente la pétition, ses chiffres et où la signer", () => {
    rendre(petitionDetailExemple());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Pour des bancs");
    expect(screen.getByText(/Publiée le 2 mars 2026 · 17e législature/)).toBeVisible();
    expect(screen.getAllByRole("link", { name: "Commission d'exemple" })[0]).toHaveAttribute(
      "href",
      "/commissions/commission-exemple#petitions",
    );
    expect(
      screen.getByRole("link", { name: /Signer sur la plateforme officielle/ }),
    ).toHaveAttribute("href", "https://example.org/petitions/9001");
    expect(screen.getByText("Collecte jusqu'au 2 mars 2027")).toBeVisible();
    expect(screen.getByText("Étapes du parcours")).toBeVisible();
    expect(screen.getByText(/jeu « Pétitions de l'Assemblée nationale »/)).toBeVisible();
  });

  it("donne chaque étape avec sa source, et mène à la fiche des personnes citées", () => {
    rendre(petitionDetailExemple());
    const parcours = bloc("Le parcours de la pétition");
    const [examen, rapporteur, decision, seuil] = parcours.getAllByRole("listitem");
    if (!examen || !rapporteur || !decision || !seuil) throw new Error("étapes manquantes");
    expect(examen).toHaveTextContent("Examen en commission");
    expect(within(rapporteur).getByRole("link", { name: "Mme Camille Exemple" })).toHaveAttribute(
      "href",
      "/deputes/camille-exemple",
    );
    expect(rapporteur).toHaveTextContent("rattachée par son titre exact");
    expect(
      within(decision).getByRole("link", { name: /https:\/\/example\.org\/decision/ }),
    ).toHaveAttribute("target", "_blank");
    expect(seuil).toHaveTextContent("Date non publiée");
    expect(within(seuil).getByRole("link", { name: /nouvelle fenêtre/ })).toHaveAttribute(
      "href",
      "https://example.org/petitions/9001",
    );
    expect(
      bloc("Le dossier parlementaire").getByRole("link", { name: "Pétition n° 9001 (exemple)" }),
    ).toHaveAttribute("href", "/dossiers/DLEXEMPLE1");
  });

  it("distingue le texte cité du rapprochement automatique", () => {
    rendre(petitionDetailExemple());
    const textes = bloc("Les textes visés au Parlement");
    expect(textes.getByRole("link", { name: "Réforme des jardins (exemple)" })).toHaveAttribute(
      "href",
      "/sujets/jardins-exemple",
    );
    expect(textes.getByText("Rapprochement automatique")).toBeVisible();
    expect(textes.getByText(/modèle de langue \(Mistral\)/)).toBeVisible();
    expect(
      textes.getByRole("link", { name: "Proposition de loi sur les bancs (exemple)" }),
    ).toHaveAttribute("href", "/dossiers/DLEXEMPLE3");
  });

  it.each([
    [0, "Le texte visé au Parlement"],
    [1, "Le texte cité"],
  ])("accorde le titre à un seul texte (%s)", (rang, titre) => {
    const { textes = [] } = petitionDetailExemple();
    rendre(petitionDetailExemple({ textes: textes.slice(rang, rang + 1) }));
    expect(screen.getByRole("heading", { name: titre })).toBeVisible();
  });

  it("met au pluriel plusieurs textes seulement cités, sans note sur l'IA", () => {
    const [, cite] = petitionDetailExemple().textes ?? [];
    if (!cite) throw new Error("fixture sans texte cité");
    rendre(
      petitionDetailExemple({
        textes: [cite, { ...cite, dossier: { uid: "DLEXEMPLE4", titre: "Autre texte (exemple)" } }],
      }),
    );
    expect(screen.getByRole("heading", { name: "Les textes cités" })).toBeVisible();
    expect(screen.queryByText(/Mistral/)).toBeNull();
  });

  it("dit ce qui manque : compteur, étapes, courbe", () => {
    rendre(petitionMinimaleExemple());
    expect(screen.getByText("Compteur non publié")).toBeVisible();
    expect(screen.getByText("Demande de mission de contrôle")).toBeVisible();
    expect(screen.getByText("Collecte")).toBeVisible();
    expect(screen.getByText("Aucune étape publiée pour cette pétition.")).toBeVisible();
    expect(screen.queryByText("L'évolution des signatures")).toBeNull();
    expect(screen.queryByRole("link", { name: /Signer/ })).toBeNull();
    expect(screen.getByText(/publié par le Sénat après examen/)).toBeVisible();
    // La plateforme dit encore « ouverte » : la fiche le relève.
    expect(screen.getByText(/La plateforme affiche encore cette pétition/)).toBeVisible();
  });

  it("nomme la commission saisie quand elle n'a rien publié, ou celle que donne la source", () => {
    const { unmount } = rendre(
      petitionMinimaleExemple({
        signatures: 1,
        dateLimite: "2026-06-30T00:00:00.000Z",
        statutSource: "close",
        commission: { slug: "commission-exemple", nom: "Commission d'exemple" },
      }),
    );
    expect(screen.getByText(/La pétition est renvoyée à la/)).toHaveTextContent(
      "commission d'exemple, qui n'a publié aucune étape",
    );
    expect(screen.getByText("Signature")).toBeVisible();
    expect(screen.getByText("Collecte close le 30 juin 2026")).toBeVisible();
    expect(screen.queryByText(/La plateforme affiche encore/)).toBeNull();
    unmount();
    rendre(petitionMinimaleExemple({ commissionSource: "Commission non reconnue" }));
    expect(screen.getByText("Commission non reconnue")).toBeVisible();
  });

  it("replie un texte long, entier dans la page, et le déplie", () => {
    rendre(
      petitionDetailExemple({
        texte: `${"Phrase fictive. ".repeat(120)}\n\nFin du texte.`,
        texteIncomplet: true,
      }),
    );
    expect(screen.getByText("Fin du texte.")).toBeInTheDocument();
    const bouton = screen.getByRole("button", { name: "Lire tout le texte" });
    expect(bouton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(bouton);
    expect(screen.getByRole("button", { name: "Réduire le texte" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByText(/vers 10 000 caractères/)).toBeVisible();
  });

  it("retombe sur l'extrait quand la réponse n'a pas le texte", () => {
    rendre(petitionDetailExemple({ texte: "", extrait: "Extrait fictif." }));
    expect(screen.getByText("Extrait fictif.")).toBeVisible();
  });

  it("charge la pétition, puis dit qu'elle est introuvable ou en erreur", async () => {
    const chemin = "/petitions/senat/902";
    const ecran = <PetitionFicheScreen chambre="senat" numero="902" />;
    const chargee = renderScreen(ecran, {
      routes: { [chemin]: { data: petitionMinimaleExemple() } },
    });
    expect(screen.getByRole("status")).toHaveTextContent("Chargement de la pétition");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Des jardins");
    chargee.unmount();
    const absente = renderScreen(ecran, { routes: { [chemin]: enErreur(404, chemin) } });
    expect(await screen.findByText("Pétition introuvable")).toBeVisible();
    absente.unmount();
    let essais = 0;
    renderScreen(ecran, {
      routes: {
        [chemin]: () => {
          essais += 1;
          return essais === 1 ? enErreur()() : { data: petitionMinimaleExemple() };
        },
      },
    });
    fireEvent.click(await screen.findByRole("button", { name: /Réessayer/ }));
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Des jardins");
  });
});

describe("L'évolution des signatures", () => {
  const evolution = () => screen.getByRole("region", { name: "L'évolution des signatures" });
  const releves = (...lignes: [string, number][]) =>
    lignes.map(([date, signatures]) => ({ date, signatures }));

  it("résume la courbe, son rythme et tous les relevés", () => {
    rendre(petitionDetailExemple());
    const texte = texteDe(evolution());
    expect(texte).toContain("Dernier fichier lu : 19 octobre 2026.");
    expect(texte).toContain("sur les trois derniers mois.");
    expect(texteDe(bloc("Relevés du compteur").getAllByRole("row")[1] as Element)).toBe(
      "12 octobre 202612 345+1 145",
    );
    expect(texte).toContain("premier relevé");
  });

  it("dit la fin de la collecte et les corrections tardives", () => {
    rendre(
      petitionDetailExemple({
        collecte: "close",
        dateLimite: "2026-06-30T00:00:00.000Z",
        releves: releves(
          ["2026-03-09", 100],
          ["2026-06-01", 900],
          ["2026-07-06", 880],
          ["2026-07-20", 870],
        ),
      }),
    );
    const texte = texteDe(evolution());
    expect(texte).toContain("La collecte a pris fin le 30 juin 2026");
    expect(texte).toMatch(/a encore corrigé le compteur/);
  });

  it("dit les limites des archives et les baisses du compteur", () => {
    rendre(
      petitionDetailExemple({
        datePublication: "2025-01-10T00:00:00.000Z",
        releves: releves(
          ["2026-01-05", 100],
          ["2026-02-02", 90],
          ["2026-03-02", 95],
          ["2026-04-06", 80],
        ),
      }),
    );
    const texte = texteDe(evolution());
    expect(texte).toContain("plus ancienne que les archives de data.gouv.fr");
    expect(texte).toContain("a baissé d'un fichier à l'autre 2 fois");
  });

  it("dit un compteur qui n'a plus bougé depuis trois mois", () => {
    rendre(
      petitionDetailExemple({
        signatures: 200,
        releves: releves(["2026-03-09", 100], ["2026-04-06", 200]),
      }),
    );
    expect(texteDe(evolution())).toContain("Compteur inchangé depuis le fichier du 6 avril 2026.");
  });

  it.each([
    [1, "Le fichier du 9 mars 2026 ne donnait aucun compteur"],
    [3, "Les 3 fichiers publiés du 9 mars 2026 au 23 mars 2026 ne donnaient aucun compteur"],
  ])("dit les fichiers sans compteur (%s)", (fichiers, attendu) => {
    rendre(
      petitionDetailExemple({
        releves: releves(["2026-03-30", 100], ["2026-04-06", 90]),
        fichiers: {
          premierFichier: "2026-01-05",
          dernierFichier: "2026-10-19",
          sansCompteur: { du: "2026-03-09", au: "2026-03-23", fichiers },
        },
      }),
    );
    expect(texteDe(evolution())).toContain(attendu);
    expect(texteDe(evolution())).toContain("a baissé d'un fichier à l'autre une fois");
  });

  it("dit un compteur retiré du dernier fichier, et un gain nul", () => {
    const { unmount } = rendre(petitionDetailExemple({ signatures: null }));
    expect(texteDe(evolution())).toContain("Le dernier fichier lu ne donne plus de compteur");
    unmount();
    rendre(
      petitionDetailExemple({
        signatures: 200,
        releves: releves(["2026-03-09", 200], ["2026-09-07", 210], ["2026-10-12", 200]),
      }),
    );
    expect(texteDe(evolution())).toContain("Aucun gain net sur les trois derniers mois.");
  });

  it("donne le détail du point survolé sur la courbe", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(240);
    rendre(petitionDetailExemple());
    const courbe = await waitFor(() => {
      const surface = evolution().querySelector(".recharts-wrapper");
      if (!surface) throw new Error("aucune courbe");
      return surface;
    });
    fireEvent.mouseMove(courbe, { clientX: 400, clientY: 100 });
    await waitFor(() =>
      expect(texteDe(courbe)).toMatch(/Fichier du .* depuis le relevé précédent/),
    );
    vi.restoreAllMocks();
  });
});
