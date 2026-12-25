import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast.ts";
import { cssVariables, tokensCss } from "./css.ts";
import { type ColorScheme, type ColorToken, colors, voteChartColors } from "./tokens.ts";

describe("tokens.css", () => {
  it("est à jour avec tokens.ts (sinon : pnpm --filter @clair/theme generate)", () => {
    const onDisk = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
    expect(onDisk).toBe(tokensCss());
  });

  it("ne déclare jamais deux fois la même variable", () => {
    const names = cssVariables().map(([name]) => name);
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
  });

  it("reste la seule source des couleurs : aucune en dur dans les CSS du nouveau front", () => {
    const racine = new URL("../../../", import.meta.url).pathname;
    const enDur = globSync(["packages/{ui,screens}/src/**/*.css", "apps/site/app/**/*.css"], {
      cwd: racine,
    }).filter((fichier) =>
      /#[\da-f]{3,8}\b|\b(?:rgb|hsl)a?\(/i.test(
        readFileSync(racine + fichier, "utf8").replace(/\/\*[\s\S]*?\*\//g, ""),
      ),
    );
    expect(enDur).toEqual([]);
  });

  it("définit les mêmes rôles de couleur en clair et en sombre", () => {
    expect(Object.keys(colors.sombre).sort()).toEqual(Object.keys(colors.clair).sort());
  });
});

/** Texte sur fond : WCAG AA exige 4,5:1. */
const textPairs: [ColorToken, ColorToken][] = [
  ["texte-defaut", "fond-page"],
  ["texte-defaut", "fond-surface"],
  ["texte-defaut", "fond-neutre"],
  ["texte-titre", "fond-page"],
  ["texte-mention", "fond-page"],
  ["texte-mention", "fond-surface"],
  ["texte-mention", "fond-neutre"],
  ["texte-action", "fond-page"],
  ["texte-action", "fond-surface"],
  ["texte-action", "fond-neutre"],
  ["texte-sur-action", "fond-action"],
  ["texte-sur-action", "fond-action-survol"],
  ["texte-sur-action", "fond-marque"],
  ["texte-sur-action", "fond-marque-fonce"],
  ...(["succes", "erreur", "avertissement", "info", "neutre"] as const).map(
    (status): [ColorToken, ColorToken] => [`statut-${status}`, `statut-${status}-fond`],
  ),
  ...(["assemblee", "senat"] as const).map((chamber): [ColorToken, ColorToken] => [
    `chambre-${chamber}`,
    `chambre-${chamber}-fond`,
  ]),
  ...(["pour", "contre", "abstention", "absent"] as const).map((vote): [ColorToken, ColorToken] => [
    `vote-${vote}`,
    `vote-${vote}-fond`,
  ]),
  ...(["orange", "indigo", "violet"] as const).map((ton): [ColorToken, ColorToken] => [
    `filtre-${ton}`,
    `filtre-${ton}-fond`,
  ]),
  ...(["orange", "indigo"] as const).map((ton): [ColorToken, ColorToken] => [
    `filtre-${ton}-compte`,
    `filtre-${ton}-compte-fond`,
  ]),
  ["vote-lien", "vote-lien-fond"],
  ...(["dissident-fond", "dissident-fond-ligne"] as const).flatMap(
    (fond): [ColorToken, ColorToken][] => [
      ["texte-defaut", fond],
      ["texte-mention", fond],
      ["ecart-bas", fond],
    ],
  ),
  ...(["pour", "contre", "abstention", "ambre", "moyen", "cohesion"] as const).map(
    (decompte): [ColorToken, ColorToken] => [`decompte-${decompte}`, "fond-surface"],
  ),
  ["lien-assemblee", "fond-surface"],
  ["lien-senat", "fond-surface"],
  ["decompte-jaune", "vote-abstention-fond"],
  ...(["ouverte", "avance", "examen", "aboutie", "seuil"] as const).map(
    (etape): [ColorToken, ColorToken] => [`petition-${etape}`, `petition-${etape}-fond`],
  ),
  ...(["fond", "avis"] as const).map((saisie): [ColorToken, ColorToken] => [
    `saisie-${saisie}`,
    `saisie-${saisie}-fond`,
  ]),
  ...(["adopte", "rejete", "retire", "tombe", "irrecevable", "attente"] as const).map(
    (sort): [ColorToken, ColorToken] => [`sort-${sort}`, `sort-${sort}-fond`],
  ),
  ...(["appliquee", "retard", "delai"] as const).map((etat): [ColorToken, ColorToken] => [
    `application-${etat}`,
    `application-${etat}-fond`,
  ]),
  ...(["avertissement", "info"] as const).flatMap((note): [ColorToken, ColorToken][] => [
    [`note-${note}`, `note-${note}-fond`],
    [`note-${note}-titre`, `note-${note}-fond`],
  ]),
  ["chambre-assemblee", "etiquette-violet-fond"],
  ["chambre-senat", "etiquette-bleu-fond"],
  ["ecart-haut", "etiquette-vert-fond"],
  ["statut-avertissement", "etiquette-ambre-fond"],
  ["statut-erreur", "etiquette-rouge-fond"],
  ["ecart-bas", "amendement-tombe-fond"],
  ...(["rejete", "tombe", "irrecevable", "attente", "autre"] as const).map(
    (sort): [ColorToken, ColorToken] => [`amendement-${sort}`, `amendement-${sort}-fond`],
  ),
  ["terminal-texte", "terminal-fond"],
  ["terminal-mention", "terminal-fond"],
];

const schemes: ColorScheme[] = ["clair", "sombre"];

describe.each(schemes)("contrastes du thème %s (WCAG AA)", (scheme) => {
  it.each(["picto-pour", "picto-contre", "application-icone"] as const)(
    "icône %s sur la page ≥ 3:1",
    (picto) => {
      expect(
        contrastRatio(colors[scheme][picto], colors[scheme]["fond-surface"]),
      ).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(textPairs)("%s sur %s ≥ 4,5:1", (fg, bg) => {
    expect(contrastRatio(colors[scheme][fg], colors[scheme][bg])).toBeGreaterThanOrEqual(4.5);
  });

  const voiles: [ColorToken, ColorToken][] = [
    ...(["haut", "bas"] as const).map((ecart): [ColorToken, ColorToken] => [
      `ecart-${ecart}`,
      `ecart-${ecart}-vif`,
    ]),
    ...(["repondue", "attente", "caduque", "transformee"] as const).map(
      (etat): [ColorToken, ColorToken] => [`question-${etat}`, `question-${etat}-vif`],
    ),
  ];

  it.each(voiles)("%s sur le voile à 10 %% de %s ≥ 4,5:1", (texte, vif) => {
    const couleurs = colors[scheme];
    const canaux = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
    const dessous = canaux(couleurs["fond-surface"]);
    const fond = `#${canaux(couleurs[vif])
      .map((canal, i) => Math.round(canal * 0.1 + (dessous[i] ?? 0) * 0.9))
      .map((canal) => canal.toString(16).padStart(2, "0"))
      .join("")}`;
    expect(contrastRatio(couleurs[texte], fond)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["orange", "indigo"] as const)("icône du filtre actif %s ≥ 3:1", (ton) => {
    const couleurs = colors[scheme];
    expect(
      contrastRatio(couleurs[`filtre-${ton}-icone`], couleurs[`filtre-${ton}-fond`]),
    ).toBeGreaterThanOrEqual(3);
  });

  const fonds: ColorToken[] = ["fond-page", "fond-surface", "fond-neutre"];

  /** Éléments graphiques et contours de composants : WCAG 1.4.11 exige 3:1. */
  it.each(fonds)("la bordure forte (champs, sièges vacants) se voit sur %s (≥ 3:1)", (fond) => {
    expect(
      contrastRatio(colors[scheme]["bordure-forte"], colors[scheme][fond]),
    ).toBeGreaterThanOrEqual(3);
  });

  it.each(
    fonds.flatMap((fond) =>
      Object.entries(voteChartColors).map(([vote, couleur]) => [vote, couleur, fond]),
    ),
  )("la couleur de graphique « %s » (%s) se voit sur %s (≥ 3:1)", (_vote, couleur, fond) => {
    expect(contrastRatio(couleur, colors[scheme][fond as ColorToken])).toBeGreaterThanOrEqual(3);
  });

  it("le focus se voit sur le fond de page (≥ 3:1)", () => {
    expect(contrastRatio(colors[scheme].focus, colors[scheme]["fond-page"])).toBeGreaterThanOrEqual(
      3,
    );
  });
});
