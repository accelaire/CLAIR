// Part de pixels différents entre la capture du site actuel et celle de la bêta, par vue.
// Calculée dans le navigateur (canvas), sans dépendance de plus. Écrit <dossier>/ecart.json :
//   { "desktop": { "pixels": 2.1, "hauteur": [3958, 3930] }, "mobile": … }
// Une différence de hauteur décale tout ce qui suit : le chiffre se lit avec les repères, pas seul.
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** La capture entière, ou ses tuiles dans l'ordre. */
const fichiers = (dossier, nom) => {
  const entier = join(dossier, `${nom}.png`);
  if (existsSync(entier)) return [entier];
  const tuiles = [];
  for (let i = 1; existsSync(join(dossier, `${nom}-${i}.png`)); i++) tuiles.push(join(dossier, `${nom}-${i}.png`));
  return tuiles;
};
const enUrl = async (f) => (f ? `data:image/png;base64,${(await readFile(f)).toString("base64")}` : null);

/** Compare deux tuiles de même rang ; ce qui dépasse d'un côté compte comme différent. */
const comparer = async ([a, b]) => {
  const lire = async (url) => {
    if (!url) return null;
    const image = new Image();
    image.src = url;
    await image.decode();
    const c = new OffscreenCanvas(image.width, image.height);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, image.width, image.height);
  };
  const [x, y] = [await lire(a), await lire(b)];
  const l = Math.max(x?.width ?? 0, y?.width ?? 0);
  const commune = Math.min(x?.height ?? 0, y?.height ?? 0);
  const h = Math.max(x?.height ?? 0, y?.height ?? 0);
  let differents = l * (h - commune);
  if (x && y && x.width === y.width) {
    const [p, q] = [new Uint32Array(x.data.buffer), new Uint32Array(y.data.buffer)];
    for (let i = 0; i < l * commune; i++) if (p[i] !== q[i]) differents++;
  } else if (x && y) differents = l * h;
  return { differents, total: l * h, hauteurs: [x?.height ?? 0, y?.height ?? 0] };
};

export const ecart = async (navigateur, dossier) => {
  const mesures = {};
  const page = await navigateur.newPage();
  try {
    for (const vue of ["desktop", "mobile"]) {
      const [a, b] = ["actuel", "beta"].map((site) => fichiers(dossier, `${site}-${vue}`));
      if (!a.length || !b.length) continue;
      let [differents, total] = [0, 0];
      const hauteur = [0, 0];
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const r = await page.evaluate(comparer, [await enUrl(a[i]), await enUrl(b[i])]);
        differents += r.differents;
        total += r.total;
        hauteur[0] += r.hauteurs[0];
        hauteur[1] += r.hauteurs[1];
      }
      mesures[vue] = { pixels: Math.round((1000 * differents) / total) / 10, hauteur };
    }
  } finally {
    await page.close();
  }
  if (!Object.keys(mesures).length) return null;
  await writeFile(join(dossier, "ecart.json"), JSON.stringify(mesures, null, 2));
  return mesures;
};
