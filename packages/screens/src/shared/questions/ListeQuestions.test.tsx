import { ApiError } from "@clair/api-client";
import type { QuestionDetail, QuestionListee } from "@clair/data";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import {
  pageQuestions,
  question,
  questionDetail,
  questionRecue,
  questionsPosees,
} from "./fixtures.ts";
import { LigneQuestion } from "./LigneQuestion.tsx";
import { ListeQuestions } from "./ListeQuestions.tsx";
import { PastilleStatut } from "./PastilleStatut.tsx";
import { QuestionsFiche } from "./QuestionsFiche.tsx";

const ROUTE = "/deputes/camille-exemple/questions";

const ligne = (patch: Partial<QuestionListee> = {}) =>
  renderScreen(<LigneQuestion question={question(patch)} />).container.textContent ?? "";

/** Ouvre une question et rend la zone dépliée. */
const deplier = async (detail: Partial<QuestionDetail>) => {
  const { container } = renderScreen(<LigneQuestion question={question()} />, {
    routes: { "/questions/QANR5L17QE1": { data: questionDetail(detail) } },
  });
  fireEvent.click(screen.getByRole("button", { name: /Entretien des ponts/ }));
  await vi.waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  return container;
};

describe("ListeQuestions", () => {
  it("liste les questions d'une fiche, avec leurs natures et leurs comptes", async () => {
    renderScreen(<QuestionsFiche slug="camille-exemple" chambre="assemblee" />, {
      routes: { [ROUTE]: questionsPosees },
    });
    expect(await screen.findByRole("button", { name: /Horaires de la gare/ })).toBeInTheDocument();
    const natures = screen.getByRole("group", { name: "Nature des questions" });
    expect(within(natures).getByRole("button", { name: /Toutes 16/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByLabelText("Chambre")).toBeNull();
    expect(screen.getByRole("link", { name: "Méthodologie" })).toHaveAttribute(
      "href",
      "/methodologie#questions",
    );
  });

  it("filtre par nature, par sort et par chambre, puis remet à zéro", async () => {
    const recues: string[] = [];
    renderScreen(<QuestionsFiche slug="camille-exemple" chambre="senat" deuxChambres />, {
      routes: {
        "/senateurs/camille-exemple/questions": (params: Record<string, unknown>) => {
          recues.push(JSON.stringify(params));
          return questionsPosees;
        },
      },
    });
    await screen.findByRole("button", { name: /Horaires de la gare/ });
    fireEvent.click(screen.getByRole("button", { name: /^Écrites/ }));
    await vi.waitFor(() => expect(recues.at(-1)).toContain('"nature":"ecrite"'));
    fireEvent.change(screen.getByLabelText("Sort de la question"), {
      target: { value: "caduque" },
    });
    await vi.waitFor(() => expect(recues.at(-1)).toContain('"statut":"caduque"'));
    fireEvent.change(screen.getByLabelText("Chambre"), { target: { value: "senat" } });
    await vi.waitFor(() => expect(recues.at(-1)).toContain('"chambre":"senat"'));
    expect(await screen.findByText("3 questions")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Réinitialiser|Effacer/ }));
    expect(screen.getByLabelText("Sort de la question")).toHaveValue("");
  });

  it("propose le retard de plus de deux mois sur les questions reçues", async () => {
    const recues: string[] = [];
    renderScreen(
      <ListeQuestions
        chemin="/questions"
        params={{ membre: "x" }}
        sortInitial="hors_delai"
        avecHorsDelai
      />,
      {
        routes: {
          "/questions": (params: Record<string, unknown>) => {
            recues.push(JSON.stringify(params));
            return pageQuestions([questionRecue()], { total: 1 });
          },
        },
      },
    );
    expect(await screen.findByText("1 question")).toBeInTheDocument();
    expect(recues[0]).toContain('"horsDelai":"true"');
    expect(screen.getByRole("link", { name: "Alix Fictif" })).toHaveAttribute(
      "href",
      "/deputes/alix-fictif",
    );
  });

  it("dit une liste vide, sans pastille pour une seule nature", async () => {
    renderScreen(<ListeQuestions chemin="/questions" />, {
      routes: {
        "/questions": {
          ...pageQuestions([]),
          parNature: { ecrite: 2, orale: 0, gouvernement: 0 },
        },
      },
    });
    expect(await screen.findByText("Aucune question avec ces filtres.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Nature des questions" })).toBeNull();
  });

  it("propose de réessayer après une erreur", async () => {
    let panne = true;
    renderScreen(<ListeQuestions chemin="/questions" />, {
      routes: {
        "/questions": () => {
          if (panne) throw new ApiError(500, "/questions");
          return questionsPosees;
        },
      },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Les questions n’ont pas pu être chargées.",
    );
    panne = false;
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("button", { name: /Horaires de la gare/ })).toBeInTheDocument();
  });
});

describe("LigneQuestion", () => {
  it("dit le sort : réponse et délai, clôture, séance", () => {
    expect(ligne()).toContain(
      "Réponse publiée le 5 mai 2026, après 63 jours (hors du délai de deux mois)",
    );
    expect(ligne({ delaiJours: null, dansLesDelais: true })).toMatch(
      /Réponse publiée le 5 mai 2026(?!,)/,
    );
    expect(ligne({ statut: "caduque", dateReponse: null, dateCloture: "2026-06-09" })).toContain(
      "Close le 9 juin 2026",
    );
    expect(ligne({ nature: "gouvernement" })).toContain("Réponse en séance");
    expect(ligne({ nature: "gouvernement", dateReponse: null })).not.toContain("séance");
  });

  it("titre par la rubrique, à défaut par la référence, sans source ni ministère", () => {
    const { container } = renderScreen(
      <>
        <LigneQuestion question={question({ titre: null })} />
        <LigneQuestion
          question={question({
            uid: "Q2",
            titre: null,
            rubrique: null,
            ministere: null,
            urlSource: null,
            ministreDeduit: true,
            chambre: "senat",
          })}
        />
      </>,
    );
    const [premiere, seconde] = within(container).getAllByRole("heading", { level: 3 });
    expect(premiere).toHaveTextContent("Transports");
    expect(seconde).toHaveTextContent("1234");
    expect(screen.getByText("Ministre déduit")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Source/ })).toHaveLength(1);
  });

  it("nomme l'auteur, son groupe publié, ou dit qu'il n'est pas rattaché", () => {
    const recue = questionRecue();
    const { parlementaire } = recue.auteur;
    renderScreen(
      <>
        <LigneQuestion
          question={questionRecue({
            uid: "a",
            auteur: {
              ref: null,
              groupeSource: null,
              parlementaire: parlementaire && { ...parlementaire, chambre: "senat" },
            },
          })}
        />
        <LigneQuestion
          question={questionRecue({
            uid: "b",
            auteur: { ref: null, groupeSource: "EXE", parlementaire: null },
          })}
        />
      </>,
    );
    expect(screen.getByRole("link", { name: "Alix Fictif" })).toHaveAttribute(
      "href",
      "/senateurs/alix-fictif",
    );
    expect(screen.getByText("Auteur non rattaché (EXE)")).toBeInTheDocument();
  });

  it("déplie la question et sa réponse, puis se referme", async () => {
    const container = await deplier({});
    expect(container).toHaveTextContent("Texte fictif de la question.");
    expect(container).toHaveTextContent("Réponse : Ministère des exemples, publiée le 5 mai 2026");
    const bouton = screen.getByRole("button", { name: /Entretien des ponts/ });
    expect(bouton).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(bouton);
    expect(container).not.toHaveTextContent("Texte fictif de la question.");
  });

  it("titre l'échange en séance et y mène, à l'agenda ou au compte rendu", async () => {
    const reponse = {
      date: null,
      texte: "Échange fictif.",
      ministere: null,
      delaiJours: null,
      dansLesDelais: null,
    };
    const seance = { reunionUid: "RU1", uid: null, date: "2026-03-03" };
    const premier = await deplier({ nature: "gouvernement", texte: null, reponse, seance });
    expect(premier).toHaveTextContent("Échange en séance");
    expect(screen.getByRole("link", { name: /Voir la séance du 3 mars 2026/ })).toHaveAttribute(
      "href",
      "/reunions/RU1",
    );
  });

  it("mène au compte rendu du Sénat, et ne dit rien d'une séance sans adresse", async () => {
    const seance = { reunionUid: null, uid: null, date: "2026-03-03" };
    const avec = await deplier({
      reponse: { date: null, texte: "R", ministere: null, delaiJours: null, dansLesDelais: null },
      seance: { ...seance, url: "https://example.org/cr" },
    });
    expect(within(avec).getByRole("link", { name: /compte rendu de la séance/ })).toHaveAttribute(
      "href",
      "https://example.org/cr",
    );
    expect(avec).toHaveTextContent(/RéponseR/);
  });

  it("dit pourquoi un texte manque, selon la date et la chambre", async () => {
    const recente = await deplier({
      texte: null,
      reponse: null,
      seance: { reunionUid: null, uid: null, date: "2026-03-03" },
    });
    expect(recente).toHaveTextContent("La source ne publie pas de texte pour cette question.");
  });

  it("renvoie au site de la chambre pour une question ancienne", async () => {
    const an = await deplier({ texte: null, reponse: null, dateDepot: "2013-01-08" });
    expect(within(an).getByRole("link", { name: /assemblee-nationale.fr/ })).toBeInTheDocument();
  });

  it("renvoie au site du Sénat, sans lien si la source n'en donne pas", async () => {
    const senat = await deplier({
      chambre: "senat",
      texte: null,
      reponse: null,
      dateDepot: "1999-01-08",
      urlSource: "https://example.org/s",
    });
    expect(within(senat).getByRole("link", { name: /senat.fr/ })).toBeInTheDocument();
  });

  it("garde la phrase sans adresse connue", async () => {
    const sans = await deplier({
      texte: null,
      reponse: null,
      dateDepot: "1999-01-08",
      urlSource: null,
    });
    expect(sans).toHaveTextContent("se lit sur le site de l’Assemblée nationale.");
  });

  it("raconte le parcours de la question", async () => {
    const attribution = {
      rang: 1,
      libelle: "Ministère des exemples",
      libelleCourt: "Exemples",
      nomMinistre: null,
      dateJo: "2026-03-03",
      poste: null,
    };
    const renvoi = { uid: "Q0", dateDepot: "2026-01-06", enBase: true };
    const container = await deplier({
      attributions: [
        attribution,
        { ...attribution, rang: 2 },
        { ...attribution, rang: 3, libelle: "Modèles", libelleCourt: null, dateJo: null },
      ],
      liaison: "theme_date",
      dateSignalement: "2026-04-01",
      renouvellements: ["2026-06-02", "2026-08-04"],
      rappels: [{ uid: "Q9", dateDepot: "2026-09-01", statut: "en_attente" }],
      questionRappelee: renvoi,
      transformeeEn: renvoi,
      issueDe: { uid: "Q8", dateDepot: "2025-12-02" },
    });
    for (const fait of [
      "Attribuée successivement à : Exemples (3 mars 2026), Modèles",
      "CLAIR le déduit du thème",
      "Signalée le 1 avril 2026",
      "Renouvelée le 2 juin 2026, le 4 août 2026.",
      "Rappelée une fois par son auteur.",
      "Rappel d’une question publiée le 6 janvier 2026.",
      "Transformée en question orale le 6 janvier 2026.",
      "Issue d’une question écrite publiée le 2 décembre 2025.",
    ]) {
      expect(container).toHaveTextContent(fait);
    }
  });

  it("reste vrai quand les dates du parcours manquent", async () => {
    const renvoi = { uid: "Q0", dateDepot: null, enBase: false };
    const rappel = { uid: "Q9", dateDepot: "2026-09-01", statut: "en_attente" as const };
    const container = await deplier({
      rappels: [rappel, { ...rappel, uid: "Q10" }],
      questionRappelee: renvoi,
      transformeeEn: renvoi,
    });
    expect(container).toHaveTextContent("Rappelée 2 fois par son auteur.");
    expect(container).toHaveTextContent("Rappel d’une question antérieure à 1978.");
    expect(container).toHaveTextContent("Transformée en question orale.");
  });

  it("dit que la question n'a pas pu être chargée", async () => {
    renderScreen(<LigneQuestion question={question()} />, {
      routes: {
        "/questions/QANR5L17QE1": () => {
          throw new ApiError(500, "/questions");
        },
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /Entretien des ponts/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La question n’a pas pu être chargée.",
    );
  });
});

describe("PastilleStatut", () => {
  it("écrit le sort en toutes lettres", () => {
    renderScreen(<PastilleStatut statut="en_attente" />);
    expect(screen.getByText(/En attente/)).toBeInTheDocument();
  });
});
