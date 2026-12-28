import type { AgendaReunion } from "@clair/data";
import { describe, expect, it } from "vitest";
import {
  actePasse,
  categorieDeReunion,
  evenementPasse,
  nombreDeFiltres,
  optionsOrganes,
  reunionPasse,
} from "./filtres.ts";
import {
  acteExemple,
  evenementExemple,
  reunionAgendaExemple,
  seanceAgendaExemple,
} from "./fixtures.ts";
import { type AgendaParams, parseAgendaParams } from "./params.ts";

const filtres = (patch: Partial<AgendaParams> = {}) => ({ ...parseAgendaParams(), ...patch });

const organe = reunionAgendaExemple.commission;
if (!organe) throw new Error("fixture sans commission");
/** Réunion FICTIVE de cet organe. */
const reunionDe = (patch: Partial<typeof organe>, id = "r"): AgendaReunion => ({
  ...reunionAgendaExemple,
  id,
  commission: { ...organe, ...patch },
});
const avecMinistre: AgendaReunion = {
  ...reunionAgendaExemple,
  membresGouvernement: [
    {
      acteurUid: "PAEXEMPLE",
      civilite: "M.",
      prenom: "Andréa",
      nom: "Exempleñez",
      parlementaire: null,
      poste: { qualite: "Ministre", intitule: "Exemples", intituleCourt: null },
    },
  ],
};

describe("catégorie d'une réunion", () => {
  it("suit l'organe réuni, à défaut le type de la réunion", () => {
    expect(categorieDeReunion(seanceAgendaExemple)).toBe("seances");
    expect(categorieDeReunion(reunionDe({ type: "enquete" }))).toBe("commissions");
    expect(categorieDeReunion(reunionDe({ type: "delegation" }))).toBe("missions");
    expect(categorieDeReunion(reunionDe({ type: "groupe_amitie" }))).toBe("autres");
    expect(categorieDeReunion({ type: "initiative_parlementaire", commission: null })).toBe(
      "autres",
    );
    expect(categorieDeReunion({ type: "commission", commission: null })).toBe("missions");
  });
});

describe("filtres d'une réunion", () => {
  it("cherche tous les mots, sans accent ni ordre, ministres et lieu compris", () => {
    expect(reunionPasse(avecMinistre, filtres({ q: "exemplenez ANDREA" }))).toBe(true);
    expect(reunionPasse(avecMinistre, filtres({ q: "salle d'exemple" }))).toBe(true);
    expect(reunionPasse(avecMinistre, filtres({ q: "andrea introuvable" }))).toBe(false);
    expect(reunionPasse(seanceAgendaExemple, filtres({ q: "séance publique" }))).toBe(true);
  });

  it("garde la chambre demandée", () => {
    expect(reunionPasse(reunionAgendaExemple, filtres({ chambre: "assemblee" }))).toBe(true);
    expect(reunionPasse(reunionAgendaExemple, filtres({ chambre: "senat" }))).toBe(false);
  });

  it("sous « Gouvernement », garde une commission qui entend un ministre", () => {
    const gouvernement = filtres({ types: ["gouvernement"] });
    expect(reunionPasse(avecMinistre, gouvernement)).toBe(true);
    expect(reunionPasse(reunionAgendaExemple, gouvernement)).toBe(false);
    expect(reunionPasse(avecMinistre, filtres({ types: ["seances"] }))).toBe(false);
    expect(reunionPasse(avecMinistre, filtres({ types: ["commissions"] }))).toBe(true);
  });

  it("garde les organes demandés ; une réunion sans organe n'en est jamais", () => {
    const organes = filtres({ organes: [organe.slug] });
    expect(reunionPasse(reunionAgendaExemple, organes)).toBe(true);
    expect(reunionPasse(reunionDe({ slug: "autre-organe" }), organes)).toBe(false);
    expect(reunionPasse(seanceAgendaExemple, organes)).toBe(false);
  });

  it("sous « Filmées », garde une captation annoncée ou une vidéo publiée", () => {
    const video = filtres({ video: true });
    const muette = { ...reunionAgendaExemple, captationVideo: null, urlVideo: null };
    expect(reunionPasse(muette, video)).toBe(false);
    expect(reunionPasse({ ...muette, captationVideo: true }, video)).toBe(true);
    expect(reunionPasse({ ...muette, urlVideo: "https://video.exemple.test/1" }, video)).toBe(true);
  });
});

describe("filtres des repères et des actes", () => {
  it("les écarte par organe ou sur la vidéo, sauf si leur type est demandé", () => {
    for (const patch of [{ organes: ["un-organe"] }, { video: true }]) {
      expect(evenementPasse(evenementExemple, filtres(patch))).toBe(false);
      expect(evenementPasse(evenementExemple, filtres({ ...patch, types: ["reperes"] }))).toBe(
        true,
      );
    }
    expect(actePasse(acteExemple, filtres({ types: ["gouvernement"] }))).toBe(true);
    expect(actePasse(acteExemple, filtres({ types: ["reperes"] }))).toBe(false);
  });

  it("montre dans les deux chambres un repère qui n'en a pas", () => {
    const senat = filtres({ chambre: "senat" });
    expect(evenementPasse(evenementExemple, senat)).toBe(true);
    expect(evenementPasse({ ...evenementExemple, chambre: "senat" }, senat)).toBe(true);
    expect(evenementPasse({ ...evenementExemple, chambre: "assemblee" }, senat)).toBe(false);
  });

  it("cherche dans leur texte", () => {
    expect(actePasse(acteExemple, filtres({ q: "projet jardins" }))).toBe(true);
    expect(actePasse(acteExemple, filtres({ q: "motion" }))).toBe(false);
    expect(evenementPasse(evenementExemple, filtres({ q: "ouverture session" }))).toBe(true);
  });
});

describe("organes du mois", () => {
  const reunions = [
    reunionDe({ slug: "b", nom: "Bureau fictif" }, "1"),
    reunionDe({ slug: "a", nom: "Atelier fictif", chambre: "senat" }, "2"),
    reunionDe({ slug: "c", nom: "Comité fictif" }, "3"),
    reunionDe({ slug: "c", nom: "Comité fictif" }, "4"),
    reunionDe({ slug: "sans-nom", nom: "" }, "5"),
    seanceAgendaExemple,
  ];

  it("classe par nombre de réunions puis par nom, et nomme la chambre", () => {
    expect(optionsOrganes(reunions, "")).toEqual([
      { value: "c", label: "Comité fictif (AN)", count: 2 },
      { value: "a", label: "Atelier fictif (Sénat)", count: 1 },
      { value: "b", label: "Bureau fictif (AN)", count: 1 },
    ]);
  });

  it("n'écrit pas la chambre quand elle est choisie", () => {
    expect(optionsOrganes(reunions, "senat")).toEqual([
      { value: "a", label: "Atelier fictif", count: 1 },
    ]);
  });
});

describe("nombre de filtres", () => {
  it("compte chaque sorte de filtre une fois, et ignore une recherche vide", () => {
    expect(nombreDeFiltres(filtres({ q: "  " }))).toBe(0);
    expect(
      nombreDeFiltres(
        filtres({
          q: "budget",
          chambre: "senat",
          types: ["seances", "autres"],
          organes: ["a", "b"],
          video: true,
        }),
      ),
    ).toBe(5);
  });
});
