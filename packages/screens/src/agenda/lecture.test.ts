import type { AgendaActe, AgendaReunion } from "@clair/data";
import { describe, expect, it } from "vitest";
import { acteExemple, reunionAgendaExemple, seanceAgendaExemple } from "./fixtures.ts";
import {
  estSansHoraire,
  horaireDeLaReunion,
  momentDeLaReunion,
  natureDeReunion,
  pointsDeLOrdreDuJour,
  rangsDesSeances,
  reunionsParJour,
  texteDeLActe,
} from "./lecture.ts";

/** Réunion FICTIVE à ces horaires (UTC ; Paris est à +1 h en mars, avant le 29). */
const reunion = (dateDebut: string, dateFin: string | null = null, id = dateDebut) => ({
  ...reunionAgendaExemple,
  id,
  dateDebut,
  dateFin,
});
const mission = reunion("2026-03-02T23:00:00.000Z", "2026-03-05T22:59:00.000Z", "mission");

describe("horaire d'une réunion", () => {
  it.each([
    ["une heure seule", reunion("2026-03-03T08:30:00Z"), "09:30", null],
    [
      "un début et une fin",
      reunion("2026-03-03T08:30:00Z", "2026-03-03T10:00:00Z"),
      "09:30",
      "11:00",
    ],
    ["une mission de plusieurs jours", mission, "3 mars", "5 mars"],
    ["minuit sans fin", reunion("2026-03-02T23:00:00Z"), "Journée", null],
    [
      "une séance qui passe minuit",
      reunion("2026-03-03T20:30:00Z", "2026-03-04T00:15:00Z"),
      "21:30",
      "01:15",
    ],
    [
      "une réunion qui reprend le lendemain",
      reunion("2026-03-03T08:30:00Z", "2026-03-04T10:00:00Z"),
      "09:30",
      "4 mars",
    ],
    [
      "une longue journée",
      reunion("2026-03-03T07:00:00Z", "2026-03-03T20:00:00Z"),
      "08:00",
      "21:00",
    ],
  ])("écrit %s", (_cas, donnee, debut, fin) => {
    expect(horaireDeLaReunion(donnee)).toEqual({ debut, fin });
  });

  it("tient minuit pour une absence d'horaire, sauf si la réunion finit le même jour", () => {
    expect(estSansHoraire(mission)).toBe(true);
    expect(estSansHoraire(reunion("2026-03-02T23:00:00Z"))).toBe(true);
    expect(estSansHoraire(reunion("2026-03-02T23:00:00Z", "2026-03-03T01:00:00Z"))).toBe(false);
  });

  it("range matin, après-midi et soir à l'heure de Paris", () => {
    expect(momentDeLaReunion(reunion("2026-03-03T10:59:00Z"))).toBe("matin");
    expect(momentDeLaReunion(reunion("2026-03-03T11:00:00Z"))).toBe("apres-midi");
    expect(momentDeLaReunion(reunion("2026-03-03T18:00:00Z"))).toBe("soir");
  });
});

describe("réunions par jour", () => {
  it("place une mission à chacun de ses jours et une réunion de nuit à son jour de Paris", () => {
    const nuit = reunion("2026-03-03T23:30:00.000Z", null, "nuit");
    const parJour = reunionsParJour([nuit, mission, mission]);
    expect(
      Object.fromEntries(Object.entries(parJour).map(([jour, r]) => [jour, r.map(({ id }) => id)])),
    ).toEqual({
      "2026-03-03": ["mission"],
      "2026-03-04": ["mission", "nuit"],
      "2026-03-05": ["mission"],
    });
  });
});

describe("rang des séances", () => {
  const seance = (id: string, dateDebut: string, plus: Partial<AgendaReunion> = {}) => ({
    ...seanceAgendaExemple,
    commission: reunionAgendaExemple.commission,
    id,
    dateDebut,
    ...plus,
  });

  it("numérote les séances de l'Assemblée d'un même jour, hors séances annulées", () => {
    const rangs = rangsDesSeances([
      seance("soir", "2026-03-03T20:30:00.000Z"),
      seance("matin", "2026-03-03T08:00:00.000Z"),
      seance("annulee", "2026-03-03T14:00:00.000Z", { etat: "annule" }),
      seance("seule", "2026-03-04T08:00:00.000Z"),
      reunionAgendaExemple,
    ]);
    expect([...rangs]).toEqual([
      ["matin", "1re séance"],
      ["soir", "2e séance"],
    ]);
  });

  it("ne numérote pas les séances du Sénat", () => {
    const commission = reunionAgendaExemple.commission;
    if (!commission) throw new Error("fixture sans commission");
    const senat = { commission: { ...commission, chambre: "senat" } };
    const rangs = rangsDesSeances([
      seance("a", "2026-03-03T08:00:00.000Z", senat),
      seance("b", "2026-03-03T14:00:00.000Z", senat),
    ]);
    expect(rangs.size).toBe(0);
  });
});

describe("nature et ordre du jour", () => {
  it("nomme la nature de l'organe, à défaut celle de la réunion", () => {
    const nature = (type: string, organe: string | null) =>
      natureDeReunion({ type, commission: organe ? { nom: "Organe fictif", type: organe } : null });
    expect(nature("seance", null)).toBe("Séance publique");
    expect(nature("commission", "enquete")).toBe("Commission d'enquête");
    expect(nature("commission", "type_inconnu")).toBe("Commission");
    expect(nature("initiative_parlementaire", null)).toBe("Groupe d'études");
  });

  it("sépare les points de l'Assemblée et du Sénat, sans puce ni ligne vide", () => {
    expect(pointsDeLOrdreDuJour("- examen d'un texte\r\n\n• Audition | vote")).toEqual([
      "Examen d'un texte",
      "Audition",
      "Vote",
    ]);
    expect(pointsDeLOrdreDuJour(null)).toEqual([]);
  });
});

describe("texte d'un acte du Gouvernement", () => {
  const { id, date, chambre, gouvernement } = acteExemple;
  const base = { id, date, chambre, gouvernement };
  const dossier = { uid: "DLREXEMPLE2", titre: "Texte d'exemple", titreCourt: null };
  const motion = {
    ...base,
    type: "motion",
    alinea: 2,
    premierSignataire: "Camille Exemple",
    scrutin: { numero: 7, chambre: "assemblee", session: "2025", sort: "rejete", titre: "Motion" },
  } satisfies AgendaActe;

  it("annonce la nomination et la fin d'un gouvernement", () => {
    expect(texteDeLActe({ ...base, type: "nomination" })).toEqual({
      surtitre: "Gouvernement",
      titre: "Nomination du gouvernement Exemple",
      detail: null,
    });
    expect(texteDeLActe({ ...base, type: "fin", gouvernement: null }).titre).toBe(
      "Fin du Gouvernement",
    );
  });

  it("dit où un projet de loi est déposé, quand on le sait", () => {
    const projet = { ...base, type: "projet", nature: "ordinaire", dossier } as const;
    expect(texteDeLActe(projet)).toEqual({
      surtitre: "Dépôt d’un projet de loi à l’Assemblée nationale",
      titre: "Texte d'exemple",
      detail: "Gouvernement Exemple",
    });
    expect(texteDeLActe({ ...projet, chambre: "senat" }).surtitre).toBe(
      "Dépôt d’un projet de loi au Sénat",
    );
    expect(texteDeLActe({ ...projet, chambre: null }).surtitre).toBe("Dépôt d’un projet de loi");
  });

  it("ne répète pas l'engagement de responsabilité devant le titre du texte", () => {
    expect(
      texteDeLActe({
        ...base,
        type: "engagement",
        dossier: {
          ...dossier,
          titre: "Engagement de la responsabilité du Gouvernement sur le texte d'exemple",
        },
      }),
    ).toEqual({
      surtitre: "Recours à l’article 49, alinéa 3",
      titre: "Le gouvernement Exemple engage sa responsabilité",
      detail: "le texte d'exemple",
    });
  });

  it("donne l'issue d'une motion de censure et son premier signataire", () => {
    expect(texteDeLActe(motion)).toEqual({
      surtitre: "Motion de censure · article 49, alinéa 2",
      titre: "Motion de censure rejetée",
      detail: "Contre le gouvernement Exemple, déposée par Camille Exemple",
    });
    expect(
      texteDeLActe({
        ...motion,
        premierSignataire: null,
        scrutin: { ...motion.scrutin, sort: "adopte" },
      }),
    ).toMatchObject({
      titre: "Motion de censure adoptée",
      detail: "Contre le gouvernement Exemple",
    });
  });
});
