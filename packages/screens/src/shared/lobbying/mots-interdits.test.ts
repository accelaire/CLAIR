// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const DOSSIERS = [
  "lobbying-liste",
  "lobbying-actions",
  "lobbyiste-fiche",
  "shared/lobbying",
  "shared/origine-texte",
];
const racine = new URL("../../", import.meta.url);

const fichiers = DOSSIERS.flatMap((dossier) =>
  readdirSync(new URL(`${dossier}/`, racine))
    .filter((nom) => /\.tsx?$/.test(nom) && !nom.includes(".test."))
    .map((nom) => `${dossier}/${nom}`),
);

// Un fait rapporté, jamais une accusation : ces mots n'ont rien à faire dans ce que lit le visiteur.
const INTERDITS =
  /\binfluen[cç]|\bdict[ée]|écrit par|copi[ée]s?[- ]coll|sous la pression|lobby derrière|\bcachée?s?\b|n[’']a pas cité|ne cite personne|taux de réussite|\bscore\b/iu;
const SEULE_EXCEPTION = "ni que l’organisation a influencé l’auteur.";

describe("mots interdits sur les pages du lobbying", () => {
  it("lit les écrans et les blocs", () => {
    expect(fichiers.length).toBeGreaterThan(20);
  });

  it.each(fichiers)("%s", (fichier) => {
    const texte = readFileSync(new URL(fichier, racine), "utf8")
      .replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu, "")
      .replace(SEULE_EXCEPTION, "");
    expect(texte.match(INTERDITS)?.[0]).toBeUndefined();
  });
});
