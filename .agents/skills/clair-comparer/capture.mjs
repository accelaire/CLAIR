// Captures page par page du site actuel (apps/web), de la première bêta (beta1, un clone d'apps/site
// à un commit antérieur) et de la bêta (apps/site).
// Usage : node .agents/skills/clair-comparer/capture.mjs [--only=<motif>,<motif>] [--sites=actuel,beta,beta1] [--manquantes] [--parallele=5]
// Prérequis : API fictive sur :4399, apps/web sur :3000, apps/site sur :3010 (voir README.md).
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { ecart } from "./ecart.mjs";
import { LANCEMENT } from "./navigateur.mjs";
import { absenteDeBeta1, reperesDe } from "./notes.mjs";
import { PAGES } from "./pages.mjs";

const ICI = dirname(fileURLToPath(import.meta.url));
const SITES = {
  actuel: process.env.ACTUEL_URL ?? "http://localhost:3000",
  beta: process.env.BETA_URL ?? "http://localhost:3010",
  // Seulement sur demande (`--sites=beta1`) : elle demande un second clone, voir README.md.
  beta1: process.env.BETA1_URL ?? "http://localhost:3020",
};
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};

const arg = (nom) => process.argv.find((a) => a.startsWith(`--${nom}=`))?.split("=")[1];
const only = arg("only");
const sites = (arg("sites") ?? "actuel,beta").split(",");
// `--manquantes` : ne refait que les captures absentes (reprise après une coupure).
const manquantes = process.argv.includes("--manquantes");

const pages = PAGES.filter((p) => !only || only.split(",").some((o) => p.dossier.includes(o) || p.chemin.includes(o)));
const journal = [];

// Chromium ne capture pas une image de plus de 16 384 px de haut : une page plus longue est
// découpée en tuiles (`beta-desktop-1.png`, `-2.png`…) à lire l'une sous l'autre.
// Au-delà de TUILES_MAX tuiles (liste à chargement continu), la fin est coupée et le journal le dit.
const HAUTEUR_MAX_PX = 16_000;
const TUILES_MAX = 10;

/** Position, en pixels CSS, de chaque repère de notes.json dans la page d'une des deux bêtas. */
const poserReperes = async (page, dossier, vp, site) => {
  const reperes = reperesDe(dossier, vp, site);
  const poses = [];
  const perdus = [];
  for (const r of reperes) {
    const boite = await page
      .locator(r.selecteur)
      .filter({ visible: true })
      .first()
      .boundingBox({ timeout: 3_000 })
      .catch(() => null);
    if (boite?.height > 0) poses.push({ n: r.n, x: boite.x, y: boite.y, l: boite.width, h: boite.height });
    else perdus.push(r.n);
  }
  const page_ = await page.evaluate(() => ({
    largeur: document.documentElement.clientWidth,
    hauteur: document.documentElement.scrollHeight,
  }));
  await writeFile(join(ICI, dossier, `${site === "beta" ? "reperes" : `reperes-${site}`}-${vp}.json`), JSON.stringify({ ...page_, poses }, null, 2));
  return perdus;
};

/** Charge une page et l'enregistre, entière ou en tuiles. */
const capturer = async (page, { site, vp, p }) => {
  const echelle = vp === "mobile" ? 2 : 1;
  const url = `${SITES[site]}${site !== "actuel" && p.beta ? p.beta : p.chemin}`;
  const fichier = join(ICI, p.dossier, `${site}-${vp}.png`);
  await mkdir(dirname(fichier), { recursive: true });
  const debut = Date.now();
  // Page blanche d'abord : une même adresse avec une autre ancre ne recharge pas la page.
  await page.goto("about:blank");
  const reponse = await page.goto(url, { waitUntil: "load", timeout: 60_000 });
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  // Charge les images différées sans faire défiler : une liste à chargement continu demanderait
  // sinon la suite, un nombre de pages différent d'un site et d'une capture à l'autre.
  await page.evaluate(async () => {
    const images = [...document.images];
    for (const i of images) i.loading = "eager";
    await Promise.race([
      Promise.all(images.map((i) => i.decode().catch(() => {}))),
      new Promise((r) => setTimeout(r, 8_000)),
    ]);
  });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  // Laisse finir les graphiques et les compteurs animés du site actuel (jusqu'à 2 s), et le
  // défilement vers l'onglet que nomme l'ancre.
  await page.waitForTimeout(3_000);
  // Puis revient en haut : l'en-tête, collé à l'écran, serait sinon photographié en pleine page.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(200);
  const hauteur = await page.evaluate(() => document.documentElement.scrollHeight);
  const largeur = await page.evaluate(() => document.documentElement.scrollWidth);
  if (largeur > VIEWPORTS[vp].width) {
    console.error(`DÉBORDE ${site}/${vp} ${p.dossier} : ${largeur} px pour ${VIEWPORTS[vp].width}`);
    if (site === "beta") process.exitCode = 1;
  }
  const max = Math.floor(HAUTEUR_MAX_PX / echelle);
  // Efface les fichiers d'une capture précédente (entière ou en tuiles) de cette page.
  for (let i = 0; i <= TUILES_MAX; i++) {
    await rm(i === 0 ? fichier : fichier.replace(/\.png$/, `-${i}.png`), { force: true });
  }
  const tuiles = Math.min(Math.ceil(hauteur / max), TUILES_MAX);
  const coupee = hauteur > max * TUILES_MAX;
  if (tuiles <= 1) {
    await page.screenshot({ path: fichier, fullPage: true, animations: "disabled" });
  } else {
    for (let i = 0; i < tuiles; i++) {
      const y = i * max;
      await page.screenshot({
        path: fichier.replace(/\.png$/, `-${i + 1}.png`),
        fullPage: true,
        animations: "disabled",
        clip: { x: 0, y, width: VIEWPORTS[vp].width, height: Math.min(max, hauteur - y) },
      });
    }
  }
  const perdus = site === "actuel" ? [] : await poserReperes(page, p.dossier, vp, site);
  if (perdus.length) {
    process.exitCode = 1;
    console.error(`REPÈRE INTROUVABLE ${site} ${p.dossier}/${vp} : ${perdus.join(", ")}`);
  }
  const statut = reponse?.status() ?? 0;
  journal.push({ site, vp, dossier: p.dossier, url, statut, hauteur, tuiles, coupee, perdus, ms: Date.now() - debut });
  console.log(
    `${statut} ${site}/${vp} ${url}${tuiles > 1 ? ` (${tuiles} tuiles, ${hauteur} px)` : ""}${coupee ? " (fin coupée)" : ""}`,
  );
};

const dejaLa = ({ site, vp, p }) => {
  const fichier = join(ICI, p.dossier, `${site}-${vp}.png`);
  return existsSync(fichier) || existsSync(fichier.replace(/\.png$/, "-1.png"));
};
const travaux = pages
  .flatMap((p) => sites.flatMap((site) => Object.keys(VIEWPORTS).map((vp) => ({ site, vp, p }))))
  // Une page que la première bêta n'avait pas y répondrait par une erreur : rien à montrer.
  .filter((t) => t.site !== "beta1" || !absenteDeBeta1(t.p.dossier))
  .filter((t) => !manquantes || !dejaLa(t));

// Quelques pages à la fois (--parallele=N, 5 par défaut), chacune dans un contexte neuf : ni
// préférence ni compteur de visites ne passe d'une capture à la suivante.
const browser = await chromium.launch(LANCEMENT);
await Promise.all(
  Array.from({ length: Number(arg("parallele") ?? 5) }, async () => {
    for (let t = travaux.shift(); t; t = travaux.shift()) {
      const context = await browser.newContext({
        viewport: VIEWPORTS[t.vp],
        deviceScaleFactor: t.vp === "mobile" ? 2 : 1,
        reducedMotion: "reduce",
        colorScheme: "light",
        locale: "fr-FR",
        timezoneId: "Europe/Paris",
      });
      try {
        await capturer(await context.newPage(), t);
      } catch (erreur) {
        process.exitCode = 1;
        journal.push({ site: t.site, vp: t.vp, dossier: t.p.dossier, erreur: String(erreur).slice(0, 200) });
        console.log(`ERR ${t.site}/${t.vp} ${t.p.dossier} ${String(erreur).slice(0, 120)}`);
      } finally {
        await context.close().catch(() => {});
      }
    }
  }),
);

// Part de pixels différents entre les deux sites, pour chaque écran dont les deux captures existent.
for (const p of pages) {
  const mesure = await ecart(browser, join(ICI, p.dossier));
  if (mesure) console.log(`écart ${p.dossier} : ${JSON.stringify(mesure)}`);
}
await browser.close().catch(() => {});
await writeFile(
  join(ICI, `journal-${new Date().toISOString().replace(/[:.]/g, "-")}.json`),
  JSON.stringify(journal, null, 2),
);
