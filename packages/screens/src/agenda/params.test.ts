import { buildHref } from "@clair/ui";
import { describe, expect, it } from "vitest";
import {
  agendaParamsOf,
  agendaQueryOf,
  decalerMois,
  jourChoisi,
  jourParis,
  joursDansLeMois,
  moisAffiche,
  parseAgendaParams,
} from "./params.ts";

describe("paramètres de l'agenda", () => {
  it("lit l'URL et ignore les valeurs inconnues", () => {
    expect(
      parseAgendaParams({
        date: "2026-03-03",
        mois: "2026-13",
        q: "budget",
        chambre: "senat",
        types: "reperes,inconnu,seances",
        organes: "organe-a, organe-b",
        video: "1",
      }),
    ).toEqual({
      date: "2026-03-03",
      mois: "",
      q: "budget",
      chambre: "senat",
      types: ["seances", "reperes"],
      organes: ["organe-a", "organe-b"],
      video: true,
    });
    expect(parseAgendaParams({ date: "2026-3-3", type: "x", chambre: "y" })).toEqual({
      date: "",
      mois: "",
      q: "",
      chambre: "",
      types: [],
      organes: [],
      video: false,
    });
  });

  it("lit l'ancien paramètre type des liens déjà partagés", () => {
    expect(parseAgendaParams({ type: "seance" }).types).toEqual(["seances"]);
    expect(parseAgendaParams({ type: "commission" }).types).toEqual([
      "commissions",
      "missions",
      "autres",
    ]);
    expect(parseAgendaParams({ type: "evenement", types: "seances" }).types).toEqual(["seances"]);
  });

  it("choisit le mois et le jour affichés", () => {
    const aujourdhui = "2026-10-26";
    expect(moisAffiche(parseAgendaParams({}), aujourdhui)).toBe("2026-10");
    expect(jourChoisi(parseAgendaParams({}), aujourdhui)).toBe(aujourdhui);
    expect(moisAffiche(parseAgendaParams({ mois: "2026-02" }), aujourdhui)).toBe("2026-02");
    expect(jourChoisi(parseAgendaParams({ mois: "2026-02" }), aujourdhui)).toBe("");
    expect(moisAffiche(parseAgendaParams({ date: "2025-12-31" }), aujourdhui)).toBe("2025-12");
  });

  it("demande tout le mois à l'API, sans filtre, avec une marge avant et après", () => {
    expect(agendaQueryOf(parseAgendaParams({ mois: "2028-02", chambre: "senat" }), "x")).toEqual({
      dateFrom: "2028-01-25",
      dateTo: "2028-03-01",
      limit: 1000,
      scrutins: "nombre",
    });
  });

  it("calcule les mois voisins et le jour de Paris", () => {
    expect(decalerMois("2026-12", 1)).toBe("2027-01");
    expect(decalerMois("2026-01", -1)).toBe("2025-12");
    expect(joursDansLeMois("2026-04")).toBe(30);
    expect(jourParis(new Date("2026-03-03T23:30:00Z"))).toBe("2026-03-04");
  });

  it("réécrit l'URL sans mois quand un jour est choisi", () => {
    const params = parseAgendaParams({
      date: "2026-03-03",
      mois: "2026-03",
      types: "commissions,autres",
    });
    expect(buildHref("/agenda", agendaParamsOf(params))).toBe(
      "/agenda?date=2026-03-03&types=commissions%2Cautres",
    );
    expect(buildHref("/agenda", agendaParamsOf({ ...params, date: "", types: [] }))).toBe(
      "/agenda?mois=2026-03",
    );
  });
});
