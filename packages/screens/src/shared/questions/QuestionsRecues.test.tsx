import type { StatsQuestions } from "@clair/data";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { demanderQuestionsRecues } from "./demande.ts";
import {
  pageQuestions,
  posteAvecQuestions,
  questionRecue,
  questionsDuGouvernement,
  questionsDuMembre,
  statsNature,
  statsQuestions,
} from "./fixtures.ts";
import { LienQuestionsRecues } from "./LienQuestionsRecues.tsx";
import { QuestionsGouvernement } from "./QuestionsGouvernement.tsx";
import { QuestionsMembre } from "./QuestionsMembre.tsx";
import {
  LigneQuestionsPoste,
  MarqueQuestionsPartielles,
  ResumePoste,
  ResumeQuestions,
} from "./QuestionsPostes.tsx";
import { QuestionsRecuesListe } from "./QuestionsRecuesListe.tsx";

/** Les paragraphes rendus, sans la feuille de style de Mantine. */
const texteDe = (container: HTMLElement) =>
  [...container.querySelectorAll("p")].map((p) => p.textContent).join(" ");

const AUCUNE: StatsQuestions = {
  ecrites: statsNature(),
  orales: statsNature(),
  gouvernement: { recues: 0, parChambre: { assemblee: 0, senat: 0 } },
};

/** Route `/questions` qui retient les paramètres reçus. */
const espion = () => {
  const recus: string[] = [];
  return {
    recus,
    routes: {
      "/questions": (params: Record<string, unknown>) => {
        recus.push(JSON.stringify(params));
        return pageQuestions([questionRecue()]);
      },
    },
  };
};

describe("QuestionsMembre", () => {
  it("résume les questions reçues et mène à la liste", () => {
    renderScreen(
      <QuestionsMembre reponse={questionsDuMembre} titre="Questions reçues au Gouvernement" />,
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Questions reçues au Gouvernement" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Voir les 1\s243 questions/ })).toHaveAttribute(
      "href",
      "#questions-recues",
    );
    expect(screen.getAllByText("Taux de réponse").length).toBeGreaterThan(0);
  });

  it("compte les questions déduites à part, et les caduques d'un poste terminé", () => {
    const { data } = questionsDuMembre;
    renderScreen(
      <QuestionsMembre
        reponse={{
          ...questionsDuMembre,
          data: {
            ...data,
            total: statsQuestions({ deduites: { nombre: 7, comptees: false } }),
            postes: [posteAvecQuestions({ dateFin: "2026-06-01" })],
          },
        }}
      />,
    );
    expect(screen.getByRole("link", { name: /Voir les 1\s250 questions/ })).toBeInTheDocument();
    expect(screen.getByText(/hors de ces chiffres/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Questions reçues" })).toBeInTheDocument();
  });

  it("ne rend rien sans question", () => {
    const { data } = questionsDuMembre;
    const { container } = renderScreen(
      <>
        <QuestionsMembre reponse={{ ...questionsDuMembre, data: { ...data, total: null } }} />
        <QuestionsMembre reponse={{ ...questionsDuMembre, data: { ...data, total: AUCUNE } }} />
      </>,
    );
    expect(container.querySelector("section")).toBeNull();
  });
});

describe("ResumeQuestions", () => {
  it("dit l'absence de question, et l'attente dans les délais", () => {
    const { container } = renderScreen(
      <ResumeQuestions
        stats={{
          ...AUCUNE,
          orales: statsNature({ recues: 2, enAttente: 2, parChambre: { assemblee: 2, senat: 0 } }),
          deduites: { nombre: 3, comptees: true },
        }}
        termine={false}
      />,
    );
    expect(container).toHaveTextContent("Aucune question reçue.");
    expect(container).toHaveTextContent("aucune depuis plus de deux mois");
    expect(container).toHaveTextContent("3 comptées ci-dessus");
    expect(container).toHaveTextContent("0 (0 à l’Assemblée, 0 au Sénat)");
  });

  it("explique le signalement dans l'aide de l'attente", async () => {
    const signalement = {
      signalees: 1,
      repondues: 1,
      reponduesDansLesDixJours: 2,
      delaiMedianJours: null,
    };
    const { ecrites } = statsQuestions();
    renderScreen(
      <ResumeQuestions
        stats={{ ...AUCUNE, ecrites: { ...ecrites, signalement } }}
        termine={true}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /en attente \(questions écrites\)/ }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "1 signalée par un président de groupe, 2 répondues dans les dix jours.",
    );
  });
});

describe("ResumePoste et LigneQuestionsPoste", () => {
  const texte = (stats: StatsQuestions | null, termine = false) => {
    const poste = renderScreen(<ResumePoste stats={stats} termine={termine} />);
    const resume = texteDe(poste.container);
    poste.unmount();
    const ligne = renderScreen(<LigneQuestionsPoste stats={stats} termine={termine} />);
    const court = texteDe(ligne.container);
    ligne.unmount();
    return { resume, court };
  };

  it("donne le taux avec les caduques", () => {
    const { resume, court } = texte(statsQuestions({ deduites: { nombre: 1, comptees: false } }));
    expect(resume).toMatch(/1\s200 questions écrites reçues · réponse/);
    expect(resume).toContain("100 en attente depuis plus de deux mois");
    expect(resume).toContain("3 questions orales sans débat · 40 en séance · 1 attribuée par");
    expect(court).toContain("3 orales sans débat · 40 en séance · 1 attribuée par déduction");
    expect(texte(statsQuestions(), true).resume).toContain("réponse, caduques comprises");
    expect(texte(statsQuestions(), true).court).toContain("de réponse caduques comprises");
  });

  it("distingue l'absence de données de l'absence de question", () => {
    expect(texte(null)).toEqual({ resume: "Pas de données avant 1978.", court: "" });
    expect(texte(AUCUNE)).toEqual({ resume: "Aucune question reçue.", court: "" });
    expect(texte({ ...AUCUNE, deduites: { nombre: 2, comptees: false } }).resume).toContain(
      "2 attribuées par déduction",
    );
  });

  it("accorde au singulier et se passe de taux sans question close", () => {
    const { resume, court } = texte({
      ...AUCUNE,
      ecrites: statsNature({ recues: 1, enAttente: 1 }),
      orales: statsNature({ recues: 1 }),
    });
    expect(resume).toContain("1 question écrite reçue");
    expect(resume).toContain("1 question orale sans débat");
    expect(court).toBe("1 question écrite reçue · 1 orale sans débat");
    expect(texte({ ...AUCUNE, orales: statsNature({ recues: 2 }) }).resume).toBe(
      "2 questions orales sans débat",
    );
  });
});

describe("MarqueQuestionsPartielles", () => {
  it("ne dit que les chiffres partiels, et ce qu'ils couvrent", async () => {
    const vide = renderScreen(
      <MarqueQuestionsPartielles couverture={{ etat: "complete", perimetre: null }} />,
    );
    expect(screen.queryByText("Chiffres partiels")).toBeNull();
    vide.unmount();
    renderScreen(<MarqueQuestionsPartielles couverture={{ etat: "partielle", perimetre: null }} />);
    fireEvent.click(screen.getByRole("button", { name: /chiffres partiels/ }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "une partie de la période seulement",
    );
  });
});

describe("liste des questions reçues", () => {
  it("prend la demande d'un lien cliqué avant son montage, et la suivante", async () => {
    const { recus, routes } = espion();
    demanderQuestionsRecues({ nature: "orale" });
    renderScreen(<QuestionsRecuesListe portee={{ membre: "camille-exemple" }} />, { routes });
    await vi.waitFor(() => expect(recus.at(-1)).toContain('"nature":"orale"'));
    expect(recus.at(-1)).toContain('"membre":"camille-exemple"');
    act(() => demanderQuestionsRecues({ partie: { poste: "PM1", libelle: "Exemples" } }));
    await vi.waitFor(() => expect(recus.at(-1)).toContain('"poste":"PM1"'));
    expect(screen.getByText("Questions reçues par le poste :")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revenir à toutes les questions reçues" }));
    expect(screen.queryByText("Questions reçues par le poste :")).toBeNull();
    act(() => demanderQuestionsRecues({ partie: { domaine: "exemples", libelle: "Exemples" } }));
    await vi.waitFor(() => expect(recus.at(-1)).toContain('"domaine":"exemples"'));
    expect(screen.getByText("Questions reçues par le domaine :")).toBeInTheDocument();
  });

  it("descend à la liste déjà affichée au lieu de suivre l'ancre", async () => {
    const { routes } = espion();
    const defiler = vi.fn();
    const matchMedia = vi.spyOn(window, "matchMedia");
    renderScreen(
      <>
        <LienQuestionsRecues demande={{ sort: "caduque" }}>Les caduques</LienQuestionsRecues>
        <QuestionsRecuesListe portee={{ gouvernement: "exemple" }} />
      </>,
      { routes },
    );
    const liste = screen.getByRole("region", { name: "Liste des questions reçues" });
    liste.scrollIntoView = defiler;
    expect(fireEvent.click(screen.getByRole("link", { name: "Les caduques" }))).toBe(false);
    expect(defiler).toHaveBeenLastCalledWith({ behavior: "smooth", block: "start" });
    expect(liste).toHaveFocus();
    matchMedia.mockReturnValue({ ...window.matchMedia(""), matches: true });
    fireEvent.click(screen.getByRole("link", { name: "Les caduques" }));
    expect(defiler).toHaveBeenLastCalledWith({ behavior: "auto", block: "start" });
    matchMedia.mockRestore();
  });

  it("laisse l'ancre ouvrir l'onglet quand la liste n'est pas là", () => {
    renderScreen(<LienQuestionsRecues>Toutes</LienQuestionsRecues>);
    expect(fireEvent.click(screen.getByRole("link", { name: "Toutes" }))).toBe(true);
  });
});

describe("QuestionsGouvernement", () => {
  it("range les postes par domaine, avec leurs dates et leurs liens", async () => {
    renderScreen(<QuestionsGouvernement reponse={questionsDuGouvernement} />, espion());
    const domaine = screen.getByRole("heading", { name: "Exemples (3 postes)" });
    expect(domaine).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Camille Exemple" })).toHaveAttribute(
      "href",
      "/deputes/camille-exemple",
    );
    // Sans fiche d’élu, la page de membre.
    expect(screen.getByRole("link", { name: "Alix Fictif" })).toHaveAttribute(
      "href",
      "/gouvernements/membres/alix-fictif",
    );
    expect(screen.getByText(/1 février 2026/)).toHaveTextContent("→ en cours");
    expect(screen.getByText("1 autre poste sans question reçue.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Sans question/ })).toBeNull();
    expect(screen.getByText(/1 mars 2026/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tous ses titulaires : Exemples" })).toHaveAttribute(
      "href",
      "/gouvernements/membres?portefeuille=exemples",
    );
    await vi.waitFor(() =>
      expect(screen.getAllByRole("link", { name: "Alix Fictif" })).toHaveLength(2),
    );
  });

  it("rend une seule section sans domaines, pour un gouvernement terminé sans total", () => {
    const { data } = questionsDuGouvernement;
    renderScreen(
      <QuestionsGouvernement
        reponse={{
          ...questionsDuGouvernement,
          data: {
            ...data,
            gouvernement: { ...data.gouvernement, enCours: false, dateFin: "2026-06-01" },
            total: null,
            domaines: undefined,
            postes: [
              posteAvecQuestions({ dateDebut: "2025-10-05", dateFin: "2026-05-30" }),
              posteAvecQuestions({ uid: "PM2", dateFin: "2026-01-01" }),
            ],
          },
        }}
      />,
      espion(),
    );
    expect(screen.getByRole("heading", { name: "Postes (2 postes)" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Voir les/ })).toBeNull();
    expect(screen.getAllByText(/→/)).toHaveLength(1);
  });

  it("ne mène pas aux titulaires du domaine « autres »", () => {
    const { data } = questionsDuGouvernement;
    renderScreen(
      <QuestionsGouvernement
        reponse={{
          ...questionsDuGouvernement,
          data: {
            ...data,
            domaines: [{ cle: "autres", libelle: "Autres", questions: null, postes: ["PM-SEUL"] }],
          },
        }}
      />,
      espion(),
    );
    const titre = screen.getByRole("heading", { name: "Autres (1 poste)" });
    expect(
      within(titre.closest("section") ?? titre).queryByRole("link", { name: /titulaires/ }),
    ).toBeNull();
  });
});
