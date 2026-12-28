// Capture les composants de Storybook (packages/ui) dans .agents/skills/clair-comparer/composants/ : une story par
// composant, en ordinateur, en mobile et en sombre, plus les pages de fondations (tokens).
// Écrit aussi composants/composants.json (nom, famille, description de sa page de doc), que lisent
// la page de comparaison.
// Prérequis : `pnpm --filter @clair/storybook build` (storybook-static).
// Usage : node .agents/skills/clair-comparer/stories.mjs [--only=<motif>]
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { LANCEMENT } from "./navigateur.mjs";

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = join(ICI, "../../..");
const STATIQUE = join(RACINE, "apps/storybook/storybook-static");
const CAPTURES = join(ICI, "composants");
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);

if (!existsSync(join(STATIQUE, "index.json"))) {
  throw new Error("build absent : pnpm --filter @clair/storybook build");
}

// --- Serveur statique du build ---------------------------------------------------------------
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".woff": "font/woff" };
const serveur = createServer((req, res) => {
  const chemin = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let f = join(STATIQUE, chemin);
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!f.startsWith(STATIQUE) || !existsSync(f)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "content-type": TYPES[extname(f)] ?? "application/octet-stream" });
  createReadStream(f).pipe(res);
});
await new Promise((r) => serveur.listen(0, "127.0.0.1", r));
const URL_SB = `http://127.0.0.1:${serveur.address().port}`;

// --- Liste des composants et des fondations ----------------------------------------------------
const index = JSON.parse(readFileSync(join(STATIQUE, "index.json"), "utf8"));
const entrees = Object.values(index.entries);
const VITRINES = ["Tons", "Variantes", "Tailles", "Provenances", "Positions", "Sorts", "Etats Dossier", "Chambres", "Au Focus"];
export const FAMILLES = ["Fondations", "Mise en page", "Filtres", "Parlementaire", "Graphiques"];
export const composants = entrees
  .filter((e) => e.type === "story" && e.title.startsWith("Composants/") && e.name === "Defaut")
  .filter((e) => !only || e.id.includes(only))
  .map((e) => {
    const [, famille, nom] = e.title.split("/");
    const sombre = entrees.find((s) => s.title === e.title && s.name === "Sombre");
    // Une story qui montre toutes les variantes, quand elle existe, plutôt que la seule « Defaut ».
    const vitrine = VITRINES.map((v) => entrees.find((s) => s.title === e.title && s.name === v)).find(Boolean);
    return { famille, nom, id: (vitrine ?? e).id, histoire: (vitrine ?? e).name, sombreId: sombre?.id };
  })
  .sort((a, b) => FAMILLES.indexOf(a.famille) - FAMILLES.indexOf(b.famille) || a.nom.localeCompare(b.nom));
export const fondations = entrees.filter((e) => !only && e.type === "docs" && e.title.startsWith("Fondations/"));

// Description : premier paragraphe de la page de doc du composant (docs/04-front/03-composants).
const DOCS = join(RACINE, "docs/04-front/03-composants");
const pagesDoc = readdirSync(DOCS, { recursive: true }).filter((f) => String(f).endsWith(".mdx"));
const kebab = (nom) => nom.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
export const descriptionDe = (nom) => {
  const page = pagesDoc.find((f) => String(f).endsWith(`/${kebab(nom)}.mdx`));
  if (!page) return "";
  const corps = readFileSync(join(DOCS, String(page)), "utf8").replace(/^---[\s\S]*?---/, "");
  const paragraphe = corps.split(/\n\s*\n/).map((p) => p.trim()).find((p) => p && !/^[#<>|`!{]|^import /.test(p)) ?? "";
  return paragraphe
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\s*Toutes les variantes dans l'atelier Storybook\.?/, "")
    .replace(/`/g, "")
    .replace(/\*\*/g, "")
    .trim();
};

// --- Captures ---------------------------------------------------------------------------------
await mkdir(CAPTURES, { recursive: true });
const navigateur = await chromium.launch(LANCEMENT);
const VUES = { ordinateur: 1200, mobile: 390 };

const capturer = async (page, id, fichier, { docs = false, sombre = false } = {}) => {
  const largeur = page.viewportSize().width;
  const url = `${URL_SB}/iframe.html?id=${id}&viewMode=${docs ? "docs" : "story"}${sombre ? "&globals=theme:dark" : ""}`;
  await page.goto("about:blank");
  await page.goto(url, { waitUntil: "networkidle" });
  const racine = docs ? "#storybook-docs" : "#storybook-root";
  await page
    .waitForFunction((sel) => document.querySelector(sel)?.getBoundingClientRect().height > 0, racine, { timeout: 30_000 })
    .catch(() => {});
  await page.waitForTimeout(600);
  // Le test d'une story laisse parfois le focus sur un contrôle : son contour passerait pour le
  // style normal. Le lien d'évitement, lui, n'est visible qu'au focus.
  if (!docs && !id.includes("skiplink")) {
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.waitForTimeout(250);
  }
  let boite = await page.locator(docs ? `${racine} .sbdocs-content` : racine).first().boundingBox();
  // Composant hors du flux (lien d'évitement au focus) : la racine ne mesure rien, on prend le
  // haut de la page, que le rognage resserre ensuite.
  if (!docs && (!boite || boite.height < 2)) boite = { x: 16, y: 16, width: largeur - 32, height: 200 };
  // Barre fixée à l'écran (ComparisonBar) : sa place n'est pas dans la racine, on la cadre elle.
  const fixe = docs || id.includes("skiplink") ? null : await page.evaluate((sel) => {
    const e = [...document.querySelectorAll(`${sel} *, [data-portal] *`)].find((n) => {
      const r = n.getBoundingClientRect();
      return getComputedStyle(n).position === "fixed" && r.height > 10 && r.bottom > innerHeight - 40;
    });
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y + scrollY, width: r.width, height: r.height };
  }, racine);
  if (fixe) boite = fixe;
  if (!boite || boite.height < 2) return false;
  const marge = docs ? 0 : 16;
  const x = Math.max(0, boite.x - marge);
  await page.screenshot({
    path: fichier,
    fullPage: true,
    clip: {
      x,
      y: Math.max(0, boite.y - marge),
      width: Math.min(largeur - x, boite.width + 2 * marge),
      height: Math.min(6000, boite.height + 2 * marge),
    },
  });
  return true;
};

// Huit pages en parallèle : une centaine de stories tient alors en une minute environ.
const travaux = [];
for (const c of composants) {
  c.clair = join(CAPTURES, `${c.id}.png`);
  travaux.push(async (ouvrir) => {
    c.okClair = await capturer(await ouvrir("ordinateur"), c.id, c.clair);
  });
  travaux.push(async (ouvrir) => {
    await capturer(await ouvrir("mobile"), c.id, join(CAPTURES, `${c.id.split("--")[0]}--mobile.png`));
  });
  if (c.sombreId) {
    c.sombre = join(CAPTURES, `${c.sombreId}.png`);
    travaux.push(async (ouvrir) => {
      c.okSombre = await capturer(await ouvrir("ordinateur"), c.sombreId, c.sombre, { sombre: true });
    });
  }
}
for (const f of fondations) {
  f.fichier = join(CAPTURES, `${f.id}.png`);
  travaux.push(async (ouvrir) => {
    f.ok = await capturer(await ouvrir("ordinateur"), f.id, f.fichier, { docs: true });
  });
}
const echecs = [];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    const pages = {};
    const ouvrir = async (vue) =>
      (pages[vue] ??= await navigateur.newPage({
        viewport: { width: VUES[vue], height: 900 },
        deviceScaleFactor: 2,
        reducedMotion: "reduce",
      }));
    for (let t = travaux.shift(); t; t = travaux.shift()) {
      await t(ouvrir).catch((e) => echecs.push(String(e).slice(0, 160)));
      process.stdout.write(".");
    }
  }),
);
await navigateur.close();
serveur.close();

if (!only) {
  const fiches = Object.fromEntries(
    composants.map((c) => [c.id.split("--")[0], { nom: c.nom, famille: c.famille, description: descriptionDe(c.nom) }]),
  );
  await writeFile(join(CAPTURES, "composants.json"), JSON.stringify(fiches, null, 2));
}
console.log(`\n${composants.length} composants, ${fondations.length} fondations dans ${CAPTURES}`);
if (echecs.length) {
  console.error(`${echecs.length} échec(s) :\n${echecs.join("\n")}`);
  process.exitCode = 1;
}
