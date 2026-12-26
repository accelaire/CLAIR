import { buildHref } from "@clair/ui";
import { describe, expect, it } from "vitest";
import {
  ongletEffectif,
  pageDuDebat,
  pageDuRang,
  parseReunionParams,
  rangDeLAncre,
  reunionParamsOf,
} from "./params.ts";

describe("paramètres de la page d'une réunion", () => {
  it("lit le vote suivi et la page du débat", () => {
    expect(parseReunionParams({ vote: "abc", rang: "412", debat: "2" })).toEqual({
      vote: "abc",
      rang: 412,
      debat: 2,
      onglet: null,
    });
    expect(parseReunionParams({ rang: "-3", debat: "0" })).toEqual({
      vote: "",
      rang: null,
      debat: null,
      onglet: null,
    });
    expect(parseReunionParams({ onglet: "debat" }).onglet).toBe("debat");
    expect(parseReunionParams({ onglet: "autre" }).onglet).toBeNull();
  });

  it("déduit la page du débat du rang suivi", () => {
    expect(pageDuRang(1)).toBe(1);
    expect(pageDuRang(50)).toBe(1);
    expect(pageDuRang(51)).toBe(2);
    expect(pageDuDebat(parseReunionParams({ rang: "450" }))).toBe(9);
    expect(pageDuDebat(parseReunionParams({ rang: "450", debat: "1" }))).toBe(1);
    expect(pageDuDebat(parseReunionParams({}))).toBe(1);
  });

  it("réécrit l'URL sans les valeurs par défaut", () => {
    expect(
      buildHref("/reunions/X", reunionParamsOf(parseReunionParams({ vote: "v", debat: "1" }))),
    ).toBe("/reunions/X?vote=v");
    expect(buildHref("/reunions/X", reunionParamsOf(parseReunionParams({ debat: "3" })))).toBe(
      "/reunions/X?debat=3",
    );
  });

  it("ouvre l'onglet demandé, sinon celui que l'adresse vise", () => {
    const deux = ["sommaire", "debat"] as const;
    const onglet = (params: Parameters<typeof parseReunionParams>[0]) =>
      ongletEffectif(parseReunionParams(params), deux);
    expect(onglet({})).toBe("sommaire");
    expect(onglet({ rang: "12" })).toBe("debat");
    expect(onglet({ debat: "2" })).toBe("debat");
    expect(onglet({ rang: "12", onglet: "sommaire" })).toBe("sommaire");
    expect(ongletEffectif(parseReunionParams({}), ["debat"])).toBe("debat");
    expect(ongletEffectif(parseReunionParams({ onglet: "debat" }), ["sommaire"])).toBe("sommaire");
  });

  it("lit le rang visé par une ancre", () => {
    expect(rangDeLAncre("#prise-12")).toBe(12);
    expect(rangDeLAncre("#prise-")).toBeNull();
    expect(rangDeLAncre("#autre")).toBeNull();
  });
});
