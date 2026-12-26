// Génère index.html, la page de comparaison : site actuel et bêta (et première bêta, si ses captures sont là).
// Usage : node .agents/skills/clair-comparer/planche.mjs
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { absenteDeBeta1, IDEES, NOTES, reperesDe, STATUTS, SUITES, statutDe, TYPES, voirDe } from "./notes.mjs";
import { PAGES } from "./pages.mjs";

const ICI = dirname(fileURLToPath(import.meta.url));
const echapper = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const json = (...chemin) => {
  const f = join(ICI, ...chemin);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
};

/** Dimensions d'un PNG, lues dans son en-tête : la page garde sa place pendant le chargement. */
const dimensions = (fichier) => {
  const entete = Buffer.alloc(24);
  const f = openSync(fichier);
  readSync(f, entete, 0, 24, 0);
  closeSync(f);
  return `width="${entete.readUInt32BE(16)}" height="${entete.readUInt32BE(20)}"`;
};
const balise = (dossier, nom) =>
  `<a href="${dossier}/${nom}"><img loading="lazy" ${dimensions(join(ICI, dossier, nom))} src="${dossier}/${nom}" alt="${echapper(`${dossier} ${nom}`)}"></a>`;

/** Une capture entière, ou ses tuiles (`-1.png`, `-2.png`…) empilées dans l'ordre. */
const image = (dossier, nom) => {
  if (existsSync(join(ICI, dossier, nom))) return balise(dossier, nom);
  const tuiles = [];
  for (let i = 1; existsSync(join(ICI, dossier, nom.replace(/\.png$/, `-${i}.png`))); i++) {
    tuiles.push(balise(dossier, nom.replace(/\.png$/, `-${i}.png`)));
  }
  return tuiles.length > 0
    ? `<div class="tuiles">${tuiles.join("")}</div>`
    : `<p class="manque">Capture absente</p>`;
};

/** Repères posés sur la capture d'une des deux bêtas, en pourcentage de la page : ils suivent l'image. */
const calque = (dossier, vue, site = "beta") => {
  const ancienne = site === "beta1";
  const r = json(dossier, `reperes-${ancienne ? "beta1-" : ""}${vue}.json`);
  if (!r) return "";
  const pc = (v, total) => `${((100 * v) / total).toFixed(3)}%`;
  // Plusieurs repères au même endroit : leurs numéros s'empilent.
  const rang = (p, i) => r.poses.slice(0, i).filter((q) => Math.abs(q.x - p.x) < 40 && Math.abs(q.y - p.y) < 30).length;
  return r.poses
    .map(
      (p, i) =>
        `<a class="zone${ancienne ? " ancienne" : ""}" href="#${dossier}-${ancienne ? "b" : ""}${p.n}" style="left:${pc(p.x, r.largeur)};top:${pc(p.y, r.hauteur)};width:${pc(p.l, r.largeur)};height:${pc(p.h, r.hauteur)}"><b style="top:${rang(p, i) * 28 - 4}px">${p.n}</b></a>`,
    )
    .join("");
};

const mesure = (dossier) => {
  const m = json(dossier, "ecart.json");
  if (!m) return "";
  const dire = (vue, nom) => (m[vue] ? `${nom} ${String(m[vue].pixels).replace(".", ",")} %` : "");
  return `<span class="mesure">pixels différents : ${[dire("desktop", "ordinateur"), dire("mobile", "mobile")].filter(Boolean).join(", ")}</span>`;
};
const differences = (dossier) => {
  const reperes = reperesDe(dossier);
  if (statutDe(dossier) === "relire") return `<p class="manque">Écran pas encore relu.</p>`;
  if (!reperes.length) return `<p class="rien">Aucune différence relevée avec le site actuel.</p>`;
  return `<table><thead><tr><th>N°</th><th>Avant</th><th>Maintenant</th><th>Pourquoi</th></tr></thead><tbody>${reperes
    .map(
      (r) =>
        `<tr id="${dossier}-${r.n}"><td><b class="num">${r.n}</b></td><td>${echapper(r.avant)}</td><td>${echapper(r.apres)}</td><td><strong>${TYPES[r.type]}.</strong> ${echapper(r.pourquoi)}</td></tr>`,
    )
    .join("")}</tbody></table>`;
};

/** Ce que la première bêta avait de particulier, et ce que c'est devenu. */
const premiereBeta = (dossier) => {
  if (absenteDeBeta1(dossier)) return `<p class="rien">Cette page n'existait pas dans la première bêta.</p>`;
  const reperes = reperesDe(dossier, undefined, "beta1");
  if (!reperes.length) return `<p class="rien">Première bêta : rien de particulier à signaler.</p>`;
  return `<table class="ancienne"><thead><tr><th>N°</th><th>Première bêta</th><th>Aujourd'hui</th><th>Pourquoi</th></tr></thead><tbody>${reperes
    .map(
      (r) =>
        `<tr id="${dossier}-b${r.n}" class="${r.suite}"><td><b class="num">${r.n}</b></td><td>${echapper(r.constat)}</td><td>${echapper(r.devenu)}</td><td><span class="suite">${SUITES[r.suite]}</span> ${echapper(r.pourquoi)}</td></tr>`,
    )
    .join("")}</tbody></table>`;
};
const aReprendre = (dossier) => reperesDe(dossier, undefined, "beta1").some((r) => r.suite === "reprendre");

/** Les bonnes idées de la première bêta, une ligne par idée, avec les pages où la voir. */
const synthese = () =>
  IDEES.map(
    ({ groupe, idees }) =>
      `<h3>${echapper(groupe)}</h3><ul class="idees">${idees
        .map(
          (i) =>
            `<li><strong>${echapper(i.titre)}.</strong> ${echapper(i.pourquoi)}${i.deja ? ` <em>${echapper(i.deja)}</em>` : ""} <span class="pages">${i.pages.map((p) => `<a href="#${p}">${echapper(NOTES[p].titre)}</a>`).join(", ")}</span></li>`,
        )
        .join("")}</ul>`,
  ).join("");

/** Un onglet ne décrit que son contenu : le haut de la page est décrit une seule fois. */
const renvoi = (dossier) => {
  const v = voirDe(dossier);
  return v ? `<p class="rien">Cet écran montre un onglet. Pour le haut de la page, voir <a href="#${v.dossier}">${echapper(v.titre)}</a>.</p>` : "";
};

/** Composants de Storybook : une carte par composant, ordinateur, mobile et sombre. */
const composants = () => {
  const fiches = json("composants", "composants.json");
  if (!fiches) return "";
  const images = readdirSync(join(ICI, "composants")).filter((f) => f.endsWith(".png"));
  return `<h1 id="composants">Composants (Storybook)</h1>${Object.entries(fiches)
    .map(
      ([id, c]) =>
        `<section><h2>${echapper(c.nom)} <code>${echapper(c.famille)}</code></h2><p>${echapper(c.description)}</p><div class="variantes">${images
          .filter((f) => f.startsWith(`${id}--`))
          .map((f) => `<figure><figcaption>${f.split("--")[1].replace(".png", "")}</figcaption>${balise("composants", f)}</figure>`)
          .join("")}</div></section>`,
    )
    .join("\n")}`;
};

/** Rubriques du menu, par le premier chiffre du dossier (voir README.md). */
const RUBRIQUES = {
  0: "Accueil et recherche",
  1: "Parlementaires",
  2: "Groupes, classements, gouvernements",
  3: "Votes et dossiers",
  4: "Sujets",
  5: "Commissions, agenda, pétitions",
  6: "Lobbying",
  7: "Sénatoriales 2026",
  8: "Pages éditoriales",
  9: "Guides et pages légales",
};
const VUES = { desktop: "ordinateur", mobile: "mobile" };
/** Les captures de la première bêta demandent son code (README.md) : sans elles, deux colonnes. */
const AVEC_BETA1 = PAGES.some((p) => existsSync(join(ICI, p.dossier, "beta1-desktop.png")));

const sections = PAGES.map((p) => {
  const statut = statutDe(p.dossier);
  return `<section id="${p.dossier}" class="ecran ${statut}" data-statut="${statut}" data-idee="${aReprendre(p.dossier)}" data-rubrique="${p.dossier[0]}">
  <h2>${echapper(NOTES[p.dossier]?.titre ?? p.dossier)} <span class="statut">${STATUTS[statut]}</span> <code>${echapper(p.beta ?? p.chemin)}</code> ${mesure(p.dossier)}</h2>
  <div class="notes">${renvoi(p.dossier)}<div class="deux"><div><h3>La bêta face au site actuel</h3>${differences(p.dossier)}</div>${AVEC_BETA1 ? `<div class="v-beta1"><h3>La première bêta face au site actuel</h3>${premiereBeta(p.dossier)}</div>` : ""}</div></div>
  ${Object.entries(VUES)
    .map(
      ([vp, nom]) => `<div class="paire ${vp}">
    <figure class="v-actuel"><figcaption>Site actuel · ${nom}</figcaption>${image(p.dossier, `actuel-${vp}.png`)}</figure>
    ${AVEC_BETA1 ? `<figure class="v-beta1"><figcaption>Première bêta · ${nom}</figcaption>${absenteDeBeta1(p.dossier) ? `<p class="rien">Page absente de la première bêta.</p>` : `<div class="posee">${image(p.dossier, `beta1-${vp}.png`)}${calque(p.dossier, vp, "beta1")}</div>`}</figure>` : ""}
    <figure class="v-beta"><figcaption>Bêta · ${nom}</figcaption><div class="posee">${image(p.dossier, `beta-${vp}.png`)}${calque(p.dossier, vp)}</div></figure>
  </div>`,
    )
    .join("\n  ")}
</section>`;
}).join("\n");

const radio = (nom, valeurs) =>
  Object.entries(valeurs)
    .map(([v, texte]) => `<label><input type="radio" name="${nom}" value="${v}"> ${texte}</label>`)
    .join("");
const case_ = (nom, texte) => `<label><input type="checkbox" name="${nom}"> ${texte}</label>`;

const barre = `<form class="barre" aria-label="Réglages de la comparaison">
<fieldset><legend>Écran</legend>${radio("ecran", { desktop: "Ordinateur", mobile: "Mobile", tous: "Les deux" })}</fieldset>
<fieldset><legend>Vue</legend>${radio("vue", { cote: "Côte à côte", curseur: "Superposées, avec curseur" })}</fieldset>
<fieldset class="versions"><legend>Versions</legend>${case_("actuel", "Site actuel")}${AVEC_BETA1 ? case_("beta1", "Première bêta") : ""}${case_("beta", "Bêta")}</fieldset>
<fieldset><legend>Montrer</legend>${radio("montrer", { tout: "Tout", change: "Avec différences", identique: "Identiques", ...(AVEC_BETA1 ? { idee: "Idées à reprendre" } : {}) })}</fieldset>
<fieldset><legend>Aide</legend>${case_("reperes", "Repères")}${case_("notes", "Notes")}</fieldset>
<label>Rubrique <select name="rubrique"><option value="">Toutes</option>${Object.entries(RUBRIQUES)
  .map(([n, nom]) => `<option value="${n}">${nom}</option>`)
  .join("")}</select></label>
<label>Page <select name="page"><option value="">Aller à…</option>${PAGES.map((p) => `<option value="${p.dossier}">${echapper(NOTES[p.dossier]?.titre ?? p.dossier)}</option>`).join("")}</select></label>
<label class="curseur">Site actuel <input type="range" name="coupe" min="0" max="100" value="50" aria-label="Position du curseur : à gauche le site actuel, à droite la bêta"> Bêta</label>
<output></output></form>`;

/** Dans la page. Les réglages vont dans l'adresse : un lien partagé rouvre la même vue. */
const script = () => {
  const barre = document.querySelector(".barre");
  const defauts = {
    ecran: matchMedia("(max-width: 800px)").matches ? "mobile" : "desktop",
    vue: "cote",
    montrer: "tout",
    rubrique: "",
    actuel: "1",
    beta1: "1",
    beta: "1",
    reperes: "1",
    notes: "1",
  };
  const adresse = new URLSearchParams(location.search);
  const etat = Object.fromEntries(Object.entries(defauts).map(([k, v]) => [k, adresse.get(k) ?? v]));

  const appliquer = () => {
    for (const [k, v] of Object.entries(etat)) {
      const champ = barre.elements[k];
      if (!champ) continue;
      if (champ.type === "checkbox") champ.checked = v === "1";
      else champ.value = v;
      document.body.dataset[k] = v;
    }
    let vus = 0;
    for (const s of document.querySelectorAll(".ecran")) {
      const { statut, idee, rubrique } = s.dataset;
      const garde =
        (!etat.rubrique || etat.rubrique === rubrique) &&
        (etat.montrer === "tout" || etat.montrer === statut || (etat.montrer === "idee" && idee === "true"));
      s.hidden = !garde;
      if (garde) vus += 1;
    }
    barre.querySelector("output").textContent = `${vus} page${vus > 1 ? "s" : ""}`;
  };

  /** Page en cours de lecture : on la garde sous les yeux quand la hauteur des autres change. */
  const enLecture = () =>
    [...document.querySelectorAll(".ecran:not([hidden])")].find((s) => s.getBoundingClientRect().bottom > barre.offsetHeight + 40);

  barre.addEventListener("submit", (e) => e.preventDefault());
  barre.addEventListener("input", ({ target }) => {
    if (target.name === "coupe") {
      document.body.style.setProperty("--coupe", `${target.value}%`);
      return;
    }
    if (target.name === "page") {
      const s = document.getElementById(target.value);
      if (s?.hidden) Object.assign(etat, { montrer: "tout", rubrique: "" });
      appliquer();
      s?.scrollIntoView();
      target.value = "";
      return;
    }
    const debut = enLecture();
    const lue = debut && debut.getBoundingClientRect().top < innerHeight / 2 ? debut : null;
    etat[target.name] = target.type === "checkbox" ? (target.checked ? "1" : "0") : target.value;
    appliquer();
    if (lue && !lue.hidden) lue.scrollIntoView();
    const q = new URLSearchParams(Object.entries(etat).filter(([k, v]) => v !== defauts[k]));
    history.replaceState(null, "", `${location.pathname}${q.size ? `?${q}` : ""}${location.hash}`);
  });
  /** Un lien vers une page masquée par les filtres la montre quand même. */
  const versAncre = () => {
    const cible = document.getElementById(location.hash.slice(1));
    const s = cible?.closest(".ecran");
    if (s?.hidden) {
      Object.assign(etat, { montrer: "tout", rubrique: "" });
      appliquer();
    }
    cible?.scrollIntoView();
  };
  addEventListener("hashchange", versAncre);
  // Barre collée en haut (pas sur téléphone) : les titres s'arrêtent dessous.
  const mesurerBarre = () => {
    const collee = getComputedStyle(barre).position === "sticky";
    document.body.style.setProperty("--barre", `${collee ? barre.offsetHeight : 0}px`);
  };
  new ResizeObserver(mesurerBarre).observe(barre);
  mesurerBarre();
  appliquer();
  if (location.hash) versAncre();
};

const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>CLAIR : site actuel et bêta, côte à côte</title>
<style>
body{font:14px/1.5 system-ui,sans-serif;margin:0 0 64px;background:#f6f6f4;color:#1b1b1b;--coupe:50%}
body>:not(.barre){margin-left:24px;margin-right:24px}
h1{font-size:22px;margin:24px 0 8px}h2{font-size:16px;margin:0 0 8px}h3{font-size:14px;margin:8px 0}
.intro{max-width:900px}details{max-width:1000px;margin:8px 0}summary{cursor:pointer;font-weight:600}
.barre{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;padding:8px 24px;background:#fff;border-block:1px solid #ddd}
fieldset{display:flex;flex-wrap:wrap;gap:2px 12px;margin:0;padding:2px 10px 4px;border:1px solid #ddd;border-radius:6px}legend{padding:0 4px;font-size:12px;color:#555}
label{white-space:nowrap}select{font:inherit;max-width:240px}output{color:#555}
.curseur{display:none}[data-vue=curseur] .curseur{display:inline-flex;gap:8px;align-items:center}
.ecran{padding-top:32px;scroll-margin-top:var(--barre,80px)}.ecran[hidden]{display:none}tr[id]{scroll-margin-top:calc(var(--barre,80px) + 16px)}
.paire{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:16px;align-items:start;margin-bottom:16px}
.paire.mobile{grid-auto-columns:minmax(0,390px)}
[data-ecran=desktop] .paire.mobile,[data-ecran=mobile] .paire.desktop{display:none}
[data-actuel="0"] .v-actuel,[data-beta1="0"] .v-beta1,[data-beta="0"] figure.v-beta{display:none}
[data-reperes="0"] .zone,[data-notes="0"] .notes{display:none}
figure{margin:0}figcaption{font-size:12px;font-weight:600;margin-bottom:4px}
img{width:100%;height:auto;box-sizing:border-box;outline:1px solid #ccc;background:#fff;display:block}.manque{color:#a00;font-size:13px}
.posee{position:relative}.zone{position:absolute;outline:3px solid #e03173;outline-offset:3px;border-radius:4px}
.zone b,.num{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:#e03173;color:#fff;font-size:13px}.zone b{position:absolute;left:-12px;border:2px solid #fff}
[data-vue=curseur] .versions,[data-vue=curseur] figure.v-beta1,[data-vue=curseur] .ecran .zone,[data-vue=curseur] figcaption{display:none}
[data-vue=curseur] figure.v-actuel,[data-vue=curseur] figure.v-beta{display:block;grid-area:1/1}
[data-vue=curseur] .paire{grid-auto-columns:minmax(0,1440px)}[data-vue=curseur] .paire.mobile{grid-auto-columns:minmax(0,390px)}
[data-vue=curseur] figure.v-actuel{clip-path:inset(0 calc(100% - var(--coupe)) 0 0)}
[data-vue=curseur] figure.v-beta{clip-path:inset(0 0 0 var(--coupe));box-shadow:none}
[data-vue=curseur] .paire{position:relative}[data-vue=curseur] .paire::after{content:"";grid-area:1/1;justify-self:start;align-self:stretch;width:2px;margin-left:var(--coupe);background:#e03173;pointer-events:none}
.statut{font-size:12px;padding:3px 8px;border-radius:6px;background:#ffe98a}.identique .statut{background:#b2f2bb}.mesure{font-size:12px;font-weight:400;color:#555}
table{border-collapse:collapse;margin:0 0 16px;max-width:1200px;background:#fff}th,td{border:1px solid #ddd;padding:8px;text-align:left;vertical-align:top}tr:target{background:#ffe3ee}
.variantes{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}.variantes figure{max-width:600px}
.ancienne .num,.zone.ancienne b{background:#6741d9}.zone.ancienne{outline-color:#6741d9}
.deux{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,520px),1fr));gap:16px;align-items:start;overflow-x:auto}
.suite{font-size:12px;font-weight:600;padding:2px 6px;border-radius:6px;background:#e9ecef}.reprendre .suite{background:#ffd8a8}.garde .suite{background:#b2f2bb}
.idees{line-height:1.5}.pages{font-size:12px;color:#555}.pages a{color:inherit}
@media(max-width:800px){body>:not(.barre){margin-left:12px;margin-right:12px}.barre{position:static;padding:8px 12px}.curseur{position:fixed;inset:auto 12px 12px;z-index:6;justify-content:center;padding:8px;background:#fff;border:1px solid #ccc;border-radius:6px}
[data-vue=cote] .paire{grid-auto-flow:row;grid-auto-columns:auto}}
</style></head><body>
<h1>CLAIR : le site actuel et la bêta, côte à côte</h1>
<p class="intro">${PAGES.length} pages, capturées avec les mêmes données fictives : un écart vient donc toujours de l'interface. En rose, ce qui change dans la bêta${AVEC_BETA1 ? " ; en violet, ce que la première bêta avait de particulier" : ""}. Chaque numéro renvoie à une note qui dit pourquoi.</p>
${AVEC_BETA1 ? `<details id="reprendre"><summary>Les idées de la première bêta à reprendre ?</summary><p>Rien n'est repris sans accord : la bêta suit le site actuel.</p>${synthese()}</details>` : ""}
<details><summary>Ce qui change sur toutes les pages</summary>${differences("00-commun")}</details>
${barre}
${sections}
${composants()}
<script>(${script})()</script>
</body></html>
`;
await writeFile(join(ICI, "index.html"), html);
console.log("Planche écrite : .agents/skills/clair-comparer/index.html");
