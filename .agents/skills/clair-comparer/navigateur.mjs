// Réglages communs du Chromium des captures.
// `--font-render-hinting=none` : sans lui, Chromium arrondit la largeur des lettres, et deux
// fichiers de la même police ne coupent plus les lignes au même endroit d'un site à l'autre.
// CHROMIUM : chemin d'un Chromium déjà installé, si celui de Playwright manque.
export const LANCEMENT = {
  args: ["--font-render-hinting=none"],
  ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}),
};
