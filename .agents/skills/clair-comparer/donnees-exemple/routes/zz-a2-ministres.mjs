// Données FICTIVES : ministres, comparateurs du Gouvernement.
import { readFileSync } from "node:fs";
const J = JSON.parse(readFileSync(new URL("../ministres.json", import.meta.url), "utf8"));

const P = ["Camille", "Dominique", "Alex", "Sacha", "Claude", "Andrea", "Morgan"],
  N = ["Exemple", "Modèle", "Fictif", "Essai", "Spécimen", "Maquette"];
const D = [
  ["Jardins partagés et biodiversité", "ecologie"],
  ["Culture", "culture"],
  ["Portefeuille au très long intitulé, écrit pour voir comment la carte le coupe", "culture"],
];
const membres = Array.from({ length: 110 }, (_, i) => ({
  ...J.ml,
  slug: i ? `ministre-exemple-${i}` : "camille-exemple",
  prenom: P[i % 7],
  nom: N[i % 6] + (i > 5 ? " " + i : ""),
  postes: [
    {
      qualite: i % 3 ? "Ministre" : "Secrétaire d’État",
      intitule: D[i % 3][0],
      intituleCourt: D[i % 3][0],
      domaine: D[i % 3][1],
      gouvernement: {
        slug: `fictif-${5 - (i % 5)}`,
        nom: ["Fictif III", "Fictif II", "Fictif I", "Imaginaire", "Ancien"][i % 5],
      },
      dateDebut: "2023-05-20",
      dateFin: i % 5 ? "2024-01-08" : null,
    },
  ],
}));
const parSlugs = (paires) => (sp) => ({
  ...J.comp,
  data: (sp.get("slugs") || "").split(",").map(paires),
});
const gov = (slug, i) => {
  const b = i % 2 ? J.gN : J.gA;
  const n =
    {
      "fictif-5": "Fictif III",
      "fictif-4": "Fictif II",
      "fictif-3": "Fictif I",
      "fictif-2": "Imaginaire",
      "fictif-1": "Ancien",
    }[slug] ?? slug;
  return { ...b, gouvernement: { ...b.gouvernement, slug, nom: n } };
};
const min = (slug, i) => {
  const b = i % 2 ? J.mA : J.mN;
  const m = membres.find((x) => x.slug === slug) ?? b.membre;
  return { ...b, membre: { ...b.membre, slug, prenom: m.prenom, nom: m.nom } };
};
const B = "/api/v1/gouvernements/membres",
  X = B + "/camille-exemple";
const pres = {
  ...J.ministre,
  data: {
    ...J.ministre.data,
    slug: "ariane-exemple",
    prenom: "Ariane",
    postes: J.ministre.data.postes.slice(3),
    presidences: [{ uid: "PA-A", dateDebut: "2022-05-14", dateFin: null }],
  },
};
export default {
  [B]: {
    ...J.membres,
    data: membres,
    domaines: [
      { cle: "ecologie", libelle: "Écologie" },
      { cle: "culture", libelle: "Culture" },
    ],
  },
  "/api/v1/gouvernements/comparer": parSlugs(gov),
  [B + "/comparer"]: parSlugs(min),
  [X]: J.ministre,
  [X + "/questions"]: J.questions,
  [X + "/application-lois"]: J.app,
  [X + "/declarations"]: J.declarations,
  [X + "/auditions"]: J.aud,
  [B + "/ariane-exemple"]: pres,
};
