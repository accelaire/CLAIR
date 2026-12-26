import type { InterventionSeance, SeanceInterventions } from "@clair/data";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { page } from "./fixtures.ts";
import { OngletInterventions } from "./OngletInterventions.tsx";
import { type ParlementaireFicheFiltres, parseParlementaireFicheParams } from "./params.ts";

// Séances et prises de parole FICTIVES.
const intervention = (
  id: string,
  partiel: Partial<InterventionSeance> = {},
): InterventionSeance => ({
  id,
  date: "2026-03-03T14:00:00.000Z",
  type: "intervention",
  contenu: `Propos fictif ${id}`,
  hasMore: false,
  motsCles: [],
  sourceUrl: null,
  ordre: 1,
  articleVise: null,
  dossier: null,
  scrutinIds: [],
  ...partiel,
});

const seance = (id: string, partiel: Partial<SeanceInterventions> = {}): SeanceInterventions => ({
  seanceId: id,
  date: "2026-03-03T14:00:00.000Z",
  interventions: [intervention(`${id}-1`)],
  scrutins: [],
  ordreDuJour: [],
  ...partiel,
});

const route = "/deputes/camille-exemple/interventions";

const rendre = (reponse: unknown, filtres: Partial<ParlementaireFicheFiltres> = {}) => {
  const changements: Partial<ParlementaireFicheFiltres>[] = [];
  const rendu = renderScreen(
    <OngletInterventions
      chemin="/deputes"
      slug="camille-exemple"
      filtres={{ ...parseParlementaireFicheParams({}), ...filtres }}
      changer={(changement) => changements.push(changement)}
      pageHref={(n) => `?page=${n}`}
    />,
    { routes: { [route]: reponse } },
  );
  return { ...rendu, changements };
};

describe("OngletInterventions, variantes", () => {
  it("dit qu'aucune prise de parole de cette nature n'existe et explique les interruptions", async () => {
    const { changements } = rendre(page([]), { type: "interruption" });
    expect(
      await screen.findByText("Aucune prise de parole de cette nature pour cette période."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Les interruptions sont de vraies prises de parole/)).toBeVisible();
    fireEvent.change(screen.getByLabelText("Nature des prises de parole"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText("Nature des prises de parole"), {
      target: { value: "question" },
    });
    expect(changements).toEqual([{ type: "" }, { type: "question" }]);
  });

  it("présente les séances : la première ouverte, avec ses votes, les autres repliées", async () => {
    rendre(
      page([
        seance("S1", {
          interventions: [
            intervention("S1-1", {
              type: "question",
              articleVise: "Article 2",
              dossier: { uid: "DLR-FICTIF", titre: "Projet de loi fictif" },
              sourceUrl: "https://exemple.fr/compte-rendu",
              hasMore: true,
              motsCles: ["jardins"],
              scrutinIds: ["sc1"],
            }),
            intervention("S1-2", { type: "nature_inconnue" }),
          ],
          scrutins: [
            {
              id: "sc1",
              numero: 9,
              titre: "l'article 2",
              date: "2026-03-03T00:00:00.000Z",
              sort: "adopte",
              chambre: "assemblee",
              session: "17",
            },
            {
              id: "sc2",
              numero: 10,
              titre: "l'article 3",
              date: "2026-03-03T00:00:00.000Z",
              sort: "rejete",
              chambre: "assemblee",
              session: "17",
            },
          ],
        }),
        seance("S2"),
      ]),
    );
    expect(await screen.findByText("14 heures · 2 interventions · 2 votes")).toBeInTheDocument();
    expect(screen.getByText("Question")).toBeInTheDocument();
    expect(screen.getByText("Nature inconnue")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Projet de loi fictif" })).toHaveAttribute(
      "href",
      "/dossiers/DLR-FICTIF",
    );
    expect(screen.getByText(/· Article 2$/)).toBeInTheDocument();
    expect(screen.getByText("Propos fictif S1-1…")).toBeInTheDocument();
    expect(screen.getByText("jardins")).toBeInTheDocument();
    const passage = screen.getByRole("list", { name: "Votes de ce passage" });
    expect(within(passage).getByRole("link", { name: "Vote n°9 Adopté" })).toHaveAttribute(
      "href",
      "/scrutins/9?chambre=assemblee&session=17",
    );
    expect(screen.getByText("Autres votes de cette séance :")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vote n°10 Rejeté" })).toBeInTheDocument();
    expect(screen.getByText("14 heures · 1 intervention")).toBeInTheDocument();
    const boutons = screen.getAllByRole("button", { name: "Mardi 3 mars 2026" });
    expect(boutons[0]).toHaveAttribute("aria-expanded", "true");
    expect(boutons[1]).toHaveAttribute("aria-expanded", "false");
    expect(screen.getAllByRole("link", { name: /Voir la séance complète/ })).toHaveLength(1);
    fireEvent.click(boutons[1] as HTMLElement);
    expect(screen.getAllByRole("link", { name: /Voir la séance complète/ })).toHaveLength(2);
  });

  it("situe chaque passage avec ce que dit le compte rendu, et rien de plus", async () => {
    const vote = {
      id: "sc1",
      numero: 9,
      titre: "l'article 2",
      date: "2026-03-03T00:00:00.000Z",
      sort: "adopte",
      chambre: "assemblee" as const,
      session: "17",
    };
    rendre(
      page([
        seance("S1", {
          ordreDuJour: [{ ordre: 1, titre: "Questions fictives" }],
          scrutins: [{ ...vote, id: "sc3", numero: 11 }],
          interventions: [
            // Sans sujet connu, mais avec un vote connu et un que la séance ne détaille pas.
            intervention("a", { scrutinIds: ["sc3", "absent-de-la-seance"] }),
            intervention("b", { ordre: 2, articleVise: "3" }),
            intervention("c", { ordre: 3, texteNumero: "123" }),
          ],
        }),
        seance("S2", { scrutins: [vote] }),
      ]),
    );
    expect(await screen.findByText("Questions fictives")).toBeInTheDocument();
    expect(screen.getByText("Article 3")).toBeInTheDocument();
    expect(screen.getByText("Texte n° 123")).toBeInTheDocument();
    const votes = screen.getByRole("list", { name: "Votes de ce passage" });
    expect(within(votes).getAllByRole("listitem")).toHaveLength(1);
    expect(votes).toHaveTextContent("Vote n°11");
    const [, seconde] = screen.getAllByRole("button", { name: "Mardi 3 mars 2026" });
    if (!seconde) throw new Error("seconde séance absente");
    fireEvent.click(seconde);
    expect(
      screen.getByText("Votes de cette séance, sans rattachement certain :"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vote n°9 Adopté" })).toBeInTheDocument();
  });

  it("filtre par période, puis l'efface", async () => {
    const annee = new Date().getFullYear() - 1;
    const choix = rendre(page([]));
    fireEvent.click(screen.getByRole("button", { name: "Période" }));
    fireEvent.click(await screen.findByRole("button", { name: `Année ${annee}`, hidden: true }));
    expect(choix.changements).toEqual([{ dateFrom: `${annee}-01-01`, dateTo: `${annee}-12-31` }]);
    choix.unmount();
    const effacement = rendre(page([]), { dateFrom: "2026-01-01", dateTo: "2026-02-01" });
    fireEvent.click(screen.getByRole("button", { name: "Effacer la période" }));
    expect(effacement.changements).toEqual([{ dateFrom: "", dateTo: "" }]);
  });
});
