import type { AgendaReunion } from "@clair/data";
import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { reunionAgendaExemple } from "./fixtures.ts";
import { ReunionCard, type ReunionCardProps } from "./ReunionCard.tsx";

const rendre = (
  patch: Partial<AgendaReunion>,
  props: Partial<ReunionCardProps> = {},
  routes = {},
) =>
  renderScreen(
    <ul>
      <ReunionCard reunion={{ ...reunionAgendaExemple, ...patch }} commencee {...props} />
    </ul>,
    { routes },
  );

beforeEach(() => window.sessionStorage.clear());

describe("ReunionCard", () => {
  it("garde une carte dépliée au retour sur la page, jusqu'à ce qu'on la réduise", () => {
    const points = { odjResume: "Premier point|Deuxième point" };
    const premiere = rendre(points);
    fireEvent.click(premiere.getByRole("button", { name: /Tout l'ordre du jour/ }));
    premiere.unmount();
    const retour = rendre(points);
    fireEvent.click(retour.getByRole("button", { name: /Réduire/ }));
    retour.unmount();
    expect(rendre(points).getByRole("button", { name: /Tout l'ordre du jour/ })).toBeVisible();
  });

  it("se déplie même sans stockage, ou avec un stockage illisible", () => {
    window.sessionStorage.setItem("agenda-expanded", '{"pas":"une liste"}');
    const ecriture = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("stockage plein");
    });
    const { getByRole } = rendre({ odjResume: "Premier point|Deuxième point" });
    fireEvent.click(getByRole("button", { name: /Tout l'ordre du jour/ }));
    expect(getByRole("button", { name: /Réduire/ })).toBeInTheDocument();
    ecriture.mockRestore();
  });

  it("écrit l'heure de fin, « Depuis hier » et tait le lieu inconnu", () => {
    const { getByText, queryByText } = rendre(
      { dateFin: "2026-03-03T10:00:00.000Z", lieu: null },
      { depuisHier: true },
    );
    expect(getByText(/11:00/)).toBeInTheDocument();
    expect(getByText("Depuis hier")).toBeInTheDocument();
    expect(queryByText("Salle d'exemple")).toBeNull();
  });

  it("accorde le nombre de points repliés", () => {
    const deux = rendre({ odjResume: "Premier point|Deuxième point" });
    expect(deux.getByText("Premier point · 1 autre point")).toBeInTheDocument();
    deux.unmount();
    const trois = rendre({ odjResume: "Premier point|Deuxième point|Troisième point" });
    expect(trois.getByText("Premier point · 2 autres points")).toBeInTheDocument();
  });

  it("déplie un point unique mais long, et ne propose rien pour un point court", () => {
    const court = rendre({ odjResume: "Un seul point" });
    expect(court.queryByRole("button", { name: /ordre du jour/ })).toBeNull();
    court.unmount();
    const long = rendre({ odjResume: "Un seul point fictif ".repeat(12) });
    expect(long.getByRole("button", { name: /Tout l'ordre du jour/ })).toBeInTheDocument();
  });

  it("n'annonce ni scrutin ni requête quand leur nombre manque (ancien cache)", () => {
    const { queryByText, getByRole, getAllByRole } = rendre({
      scrutins: undefined,
      nbScrutins: undefined,
    });
    expect(queryByText(/scrutin/)).toBeNull();
    fireEvent.click(getByRole("button", { name: /Tout l'ordre du jour/ }));
    expect(getAllByRole("listitem")).toHaveLength(3);
  });

  it("montre la photo d'un ministre qui a une fiche et y mène, avec sa qualité à défaut d'intitulé", () => {
    const { getByRole, container } = rendre({
      membresGouvernement: [
        {
          acteurUid: "PAEXEMPLE",
          civilite: "M.",
          prenom: "Camille",
          nom: "Exemple",
          parlementaire: {
            slug: "camille-exemple",
            chambre: "senat",
            photoUrl: "https://photo.exemple.test/1.jpg",
          },
          poste: { qualite: "Ministre délégué", intitule: "Exemples", intituleCourt: null },
        },
      ],
    });
    expect(getByRole("link", { name: "Camille Exemple" })).toHaveAttribute(
      "href",
      "/senateurs/camille-exemple",
    );
    expect(getByRole("list", { name: "Membres du Gouvernement entendus" })).toHaveTextContent(
      "Camille Exemple, Ministre délégué",
    );
    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "https://photo.exemple.test/1.jpg",
    );
  });

  it("ne dit ni « En direct » ni « En cours » d'une réunion annulée", () => {
    const { getByText, queryByText } = rendre(
      { etat: "annule" },
      { enCours: true, direct: "https://direct.exemple.test/1" },
    );
    expect(getByText("Annulée")).toBeInTheDocument();
    expect(queryByText("En direct")).toBeNull();
    expect(queryByText("En cours")).toBeNull();
  });
});
