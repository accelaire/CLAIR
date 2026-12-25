import { describe, expect, it } from "vitest";
import { passagesDuDebat } from "./debats.ts";

const dossier = { uid: "DOSSIER-FICTIF", titre: "Texte fictif" };

describe("passagesDuDebat", () => {
  it("regroupe les prises consécutives de même sujet, sans réordonner la séance", () => {
    const passages = passagesDuDebat([
      { id: 1, articleVise: "2", dossier, scrutinIds: ["s1"] },
      { id: 2, articleVise: "2", dossier, scrutinIds: ["s1", "s2"] },
      { id: 3, articleVise: null, texteNumero: "42" },
      { id: 4, articleVise: "Article 2", amendementsVises: ["7", "8"], dossier },
    ]);
    expect(passages.map((p) => p.prises.map((prise) => prise.id))).toEqual([[1, 2], [3], [4]]);
    expect(passages.map((p) => p.sousTitre)).toEqual([
      "Article 2",
      null,
      "Article 2 · Amendements n° 7, n° 8",
    ]);
    expect(passages.map((p) => p.texte?.titre)).toEqual([
      "Texte fictif",
      "Texte n° 42",
      "Texte fictif",
    ]);
    expect(passages[0]?.scrutinIds).toEqual(["s1", "s2"]);
  });

  it("annonce un point de l'ordre du jour au seul passage qu'il ouvre", () => {
    const passages = passagesDuDebat(
      [
        { articleVise: "1", ordre: 1 },
        { articleVise: "2", ordre: 5 },
        { articleVise: "3", ordre: 9 },
        { articleVise: "4", ordre: null },
      ],
      [{ ordre: 4, titre: "Discussion d'un texte fictif" }],
    );
    expect(passages.map((p) => p.ouverture)).toEqual([
      null,
      "Discussion d'un texte fictif",
      null,
      null,
    ]);
  });
});
