import { describe, expect, it } from "vitest";
import { dossierTitreCourtLisible, titreDansLeDossier } from "./titres.ts";

describe("dossierTitreCourtLisible", () => {
  it("garde un intitulé et écarte un identifiant technique", () => {
    expect(dossierTitreCourtLisible("Jardins partagés")).toBe("Jardins partagés");
    for (const code of ["pjl_jardins", "DLR5L17N00001", "0000070001", "", null, undefined]) {
      expect(dossierTitreCourtLisible(code)).toBeNull();
    }
  });
});

describe("titreDansLeDossier", () => {
  it("retire l'intitulé du texte et garde la lecture", () => {
    expect(
      titreDansLeDossier(
        "l'amendement n° 7 à l'article 2 de la proposition de loi relative aux jardins (première lecture).",
      ),
    ).toBe("L'amendement n° 7 à l'article 2 · première lecture");
    expect(titreDansLeDossier("sur l'ensemble du projet de loi relatif aux jardins")).toBe(
      "L'ensemble du texte",
    );
  });

  it("rend tel quel un titre sans intitulé reconnu", () => {
    expect(titreDansLeDossier("la motion de rejet préalable.")).toBe(
      "La motion de rejet préalable",
    );
  });
});
