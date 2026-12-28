import type { AgendaEvenement, AgendaReunion, DirectsDuJour } from "@clair/data";
import { fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { DetailDuJour, type DetailDuJourProps } from "./DetailDuJour.tsx";
import {
  acteExemple,
  evenementExemple,
  reunionAgendaExemple,
  seanceAgendaExemple,
} from "./fixtures.ts";
import { jourParis } from "./params.ts";

const JOUR = "2026-03-03";
const AUJOURDHUI = jourParis(new Date());
const APRES = new Date("2026-03-04T00:00:00.000Z");

const rendre = (
  reunions: AgendaReunion[],
  evenements: AgendaEvenement[] = [],
  {
    maintenant = APRES,
    routes = {},
    jour = JOUR,
    aujourdhui = "2026-03-04",
    ...reste
  }: { routes?: Record<string, unknown> } & Partial<DetailDuJourProps> = {},
) =>
  renderScreen(
    <DetailDuJour
      jour={jour}
      aujourdhui={aujourdhui}
      reunions={reunions}
      evenements={evenements}
      maintenant={maintenant}
      onNavigate={() => {}}
      {...reste}
    />,
    { routes },
  );

afterEach(() => {
  window.location.hash = "";
});

describe("DetailDuJour", () => {
  it("invite à choisir un jour", () => {
    const { getByText } = rendre([], [], { jour: "" });
    expect(getByText("Sélectionnez un jour dans le calendrier")).toBeInTheDocument();
  });

  it("titre une réunion sans organe, ou d'un organe sans nom, par sa nature", () => {
    const commission = reunionAgendaExemple.commission;
    if (!commission) throw new Error("fixture sans commission");
    const { getByRole, getAllByRole } = rendre([
      { ...seanceAgendaExemple, id: "s", scrutins: [] },
      { ...reunionAgendaExemple, id: "r", commission: null, nbParticipants: 0 },
      { ...reunionAgendaExemple, id: "c", commission: { ...commission, nom: "" } },
    ]);
    expect(getByRole("heading", { level: 4, name: "Séance publique" })).toBeInTheDocument();
    expect(getAllByRole("heading", { level: 4, name: "Réunion de commission" })).toHaveLength(2);
  });

  it("ne donne ni vidéo ni compte rendu à une réunion à venir sans adresse", () => {
    const { queryByRole } = rendre(
      [
        {
          ...reunionAgendaExemple,
          urlVideo: "pas une adresse",
          nbParticipants: 0,
          odjResume: null,
        },
      ],
      [],
      { maintenant: new Date("2026-03-01T00:00:00.000Z") },
    );
    expect(queryByRole("link", { name: /Vidéo/ })).toBeNull();
    expect(queryByRole("link", { name: /Compte rendu/ })).toBeNull();
  });

  it("déplie puis replie un long ordre du jour", () => {
    const long = Array.from({ length: 8 }, (_, i) => `Point d'exemple numéro ${i} assez long`).join(
      "|",
    );
    const { getByRole } = rendre([{ ...reunionAgendaExemple, odjResume: long }]);
    const bouton = getByRole("button", { name: /Tout l'ordre du jour/ });
    fireEvent.click(bouton);
    expect(bouton).toHaveAccessibleName(/Réduire/);
  });

  it("lie la page dédiée d'un événement et ignore une source sans adresse sûre", () => {
    const { getByRole, getByText } = rendre(
      [],
      [
        {
          ...evenementExemple,
          slug: "bureau-senat-2026",
          sources: [{ label: "Source sans adresse", url: "javascript:alert(1)" }],
        },
        {
          ...evenementExemple,
          id: "e2",
          slug: "autre",
          titre: "Autre repère d'exemple",
          sources: null,
        },
      ],
    );
    expect(getByRole("link", { name: "Les résultats des sénatoriales" })).toHaveAttribute(
      "href",
      "/senatoriales-2026#resultats",
    );
    expect(getByText(/Source sans adresse/)).toBeInTheDocument();
    expect(getByText("Autre repère d'exemple")).toBeInTheDocument();
  });

  it("annonce une réunion en cours avec le lien du direct de sa commission", async () => {
    const debut = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const directs: DirectsDuJour = {
      commissions: [
        {
          organeRef: "POEXEMPLE1",
          directUrl: "https://direct.exemple.test/commission",
          chambre: "assemblee",
        },
      ],
      seances: [],
    };
    const { findByRole, queryByRole } = rendre(
      [{ ...reunionAgendaExemple, dateDebut: debut }],
      [],
      {
        jour: AUJOURDHUI,
        aujourdhui: AUJOURDHUI,
        maintenant: new Date(),
        routes: { "/agenda/direct": directs },
      },
    );
    expect(await findByRole("heading", { level: 3, name: /En ce moment/ })).toBeInTheDocument();
    expect(await findByRole("link", { name: /En direct/ })).toHaveAttribute(
      "href",
      "https://direct.exemple.test/commission",
    );
    expect(queryByRole("link", { name: /Vidéo/ })).toBeNull();
  });

  it("replie les réunions terminées d'aujourd'hui et les réunions annulées", async () => {
    const debut = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();
    const { findByRole, getByRole, getByText, queryAllByRole } = rendre(
      [
        { ...reunionAgendaExemple, dateDebut: debut, dateFin: debut },
        { ...reunionAgendaExemple, id: "x", etat: "annule" },
      ],
      [],
      { jour: AUJOURDHUI, aujourdhui: AUJOURDHUI, maintenant: new Date() },
    );
    const terminees = await findByRole("button", { name: "1 réunion terminée" });
    expect(queryAllByRole("heading", { level: 4 })).toHaveLength(0);
    fireEvent.click(terminees);
    expect(queryAllByRole("heading", { level: 4 })).toHaveLength(1);
    fireEvent.click(getByRole("button", { name: "1 réunion annulée" }));
    expect(getByText("Annulée")).toBeInTheDocument();
  });

  it("replie les groupes d'amitié sous les commissions, sauf s'ils sont demandés", () => {
    const amitie: AgendaReunion = {
      ...reunionAgendaExemple,
      id: "amitie",
      type: "initiative_parlementaire",
      commission: null,
    };
    const { getByRole, queryByRole, unmount } = rendre([reunionAgendaExemple, amitie]);
    const titre = { level: 4, name: "Réunion d'un groupe d'études" } as const;
    expect(queryByRole("heading", titre)).toBeNull();
    fireEvent.click(getByRole("button", { name: "1 autre réunion" }));
    expect(getByRole("heading", titre)).toBeInTheDocument();
    unmount();
    const demandes = rendre([reunionAgendaExemple, amitie], [], { replierAutres: false });
    expect(demandes.getByRole("heading", titre)).toBeInTheDocument();
  });

  it("montre les actes du Gouvernement et les ministres entendus", () => {
    const { getByRole } = rendre(
      [
        {
          ...reunionAgendaExemple,
          membresGouvernement: [
            {
              acteurUid: "PAEXEMPLE",
              civilite: "Mme",
              prenom: "Camille",
              nom: "Exemple",
              parlementaire: null,
              poste: { qualite: "Ministre", intitule: "Exemples", intituleCourt: "Jardins" },
            },
          ],
        },
      ],
      [],
      { actes: [acteExemple] },
    );
    expect(
      getByRole("link", { name: "Voir le dossier : Projet de loi d'exemple sur les jardins" }),
    ).toHaveAttribute("href", "/dossiers/DLREXEMPLE1");
    expect(getByRole("list", { name: "Membres du Gouvernement entendus" })).toHaveTextContent(
      "Camille Exemple, Jardins",
    );
  });

  it("charge les scrutins d'une séance quand on déplie sa carte", async () => {
    const { scrutins, ...sansScrutins } = seanceAgendaExemple;
    const { getByRole, findByRole } = rendre([{ ...sansScrutins, nbScrutins: 1 }], [], {
      routes: { "/agenda": { byDay: { [JOUR]: [{ ...sansScrutins, scrutins }] } } },
    });
    fireEvent.click(getByRole("button", { name: /Ordre du jour et scrutins/ }));
    expect(await findByRole("link", { name: /Scrutin n° 42/ })).toBeInTheDocument();
  });

  it("amène à l'écran la réunion visée par l'ancre, sans animation si le lecteur le demande", () => {
    const defiler = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = defiler;
    const matchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    window.location.hash = `#event-${reunionAgendaExemple.id}`;
    try {
      rendre([reunionAgendaExemple]);
      expect(defiler).toHaveBeenCalledWith({ behavior: "auto", block: "center" });
    } finally {
      Element.prototype.scrollIntoView = original;
      window.matchMedia = matchMedia;
    }
  });

  it("défile en douceur vers la réunion visée quand rien ne s'y oppose", () => {
    const defiler = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = defiler;
    window.location.hash = `#event-${reunionAgendaExemple.id}`;
    try {
      rendre([reunionAgendaExemple]);
      expect(defiler).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
      defiler.mockClear();
      window.location.hash = "#event-reunion-disparue";
      rendre([reunionAgendaExemple]);
      expect(defiler).not.toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it("ignore une ancre qui ne vise pas une réunion", () => {
    const defiler = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = defiler;
    window.location.hash = "#ailleurs";
    try {
      rendre([reunionAgendaExemple]);
      expect(defiler).not.toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  describe("aujourd'hui, à 0 h 30", () => {
    /** 0 h 30 à Paris le 4 mars 2026. */
    const MINUIT_TRENTE = new Date("2026-03-03T23:30:00.000Z");
    const JOUR_J = "2026-03-04";
    const seanceDuSoir = (id: string, plus: Partial<AgendaReunion> = {}): AgendaReunion => ({
      ...seanceAgendaExemple,
      id,
      dateDebut: "2026-03-03T20:30:00.000Z",
      scrutins: [],
      ...plus,
    });
    const aMinuit = (reunions: AgendaReunion[], veille: AgendaReunion[], routes = {}) => {
      vi.useFakeTimers({ toFake: ["Date"], now: MINUIT_TRENTE });
      return rendre(reunions, [], {
        jour: JOUR_J,
        aujourdhui: JOUR_J,
        maintenant: MINUIT_TRENTE,
        veille,
        routes: { "/agenda/direct": { commissions: [], seances: [] }, ...routes },
      });
    };
    afterEach(() => {
      vi.useRealTimers();
    });

    it("garde les séances d'hier qui durent encore, sans les annulées ni les finies", async () => {
      const aVenir = { ...reunionAgendaExemple, dateDebut: "2026-03-04T09:00:00.000Z" };
      const { findByRole, getByText, getAllByText, getByRole } = aMinuit(
        [aVenir],
        [
          seanceDuSoir("soir-1"),
          seanceDuSoir("soir-2"),
          seanceDuSoir("annulee", { etat: "annule" }),
          seanceDuSoir("finie", { dateFin: "2026-03-03T22:00:00.000Z" }),
        ],
      );
      expect(await findByRole("heading", { level: 3, name: "En ce moment 2" })).toBeVisible();
      expect(getAllByText("Depuis hier")).toHaveLength(2);
      expect(getByText("1 réunion · 2 commencées hier · 1 à venir")).toBeInTheDocument();
      expect(getByRole("heading", { level: 3, name: "À venir · matin 1" })).toBeInTheDocument();
    });

    it("compte les séances retransmises dans le résumé du jour", async () => {
      const { findByText } = aMinuit([], [seanceDuSoir("soir")], {
        "/agenda/direct": {
          commissions: [],
          seances: [
            {
              isoDate: "2026-03-03",
              order: 1,
              directUrl: "https://direct.exemple.test/seance",
              chambre: "senat",
            },
          ],
        },
      });
      expect(await findByText("0 réunion · 1 commencée hier · 1 en direct")).toBeInTheDocument();
    });
  });

  it("montre à part une mission de plusieurs jours, et accorde les groupes repliés", () => {
    const amitie = (id: string): AgendaReunion => ({
      ...reunionAgendaExemple,
      id,
      type: "initiative_parlementaire",
      commission: null,
    });
    const mission: AgendaReunion = {
      ...reunionAgendaExemple,
      id: "mission",
      dateDebut: "2026-03-01T23:00:00.000Z",
      dateFin: "2026-03-05T22:59:00.000Z",
    };
    const { getByRole } = rendre([mission, reunionAgendaExemple, amitie("a"), amitie("b")]);
    expect(getByRole("heading", { level: 3, name: "Toute la journée 1" })).toBeInTheDocument();
    expect(getByRole("button", { name: "2 autres réunions" })).toBeInTheDocument();
  });

  it("ne replie pas un groupe d'études seul dans son moment", () => {
    const { getByRole, queryByRole } = rendre([
      { ...reunionAgendaExemple, type: "initiative_parlementaire", commission: null },
    ]);
    expect(
      getByRole("heading", { level: 4, name: "Réunion d'un groupe d'études" }),
    ).toBeInTheDocument();
    expect(queryByRole("button", { name: /autre réunion/ })).toBeNull();
  });
});
