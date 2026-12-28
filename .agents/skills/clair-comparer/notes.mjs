// Lecture de notes.json : pour chaque écran, ce qui diffère du site actuel, où, et pourquoi.
//
//   "32-scrutin-fiche-debats": {
//     "titre": "Page d'un scrutin, débat",
//     "voir": "31-scrutin-fiche-vote",           // onglet : l'écran qui décrit le haut de la page
//     "reperes": [{
//       "vue": "desktop" | "mobile" | "les deux",
//       "selecteur": "role=heading[name='Votes']",   // dans la bêta, premier élément visible
//       "avant": "…", "apres": "…", "pourquoi": "…",
//       "type": "accessibilite" | "technique" | "donnee" | "correction" | "choix"
//     }],
//     "beta1": "absente" | [{                      // la première bêta, face au site actuel
//       "vue": "…", "selecteur": "…",              // dans la première bêta
//       "constat": "…", "devenu": "…", "pourquoi": "…",
//       "suite": "revenu" | "garde" | "reprendre"
//     }]
//   }
//
// idees-beta1.json regroupe les « reprendre » par idée : une idée vue sur dix pages s'y lit une fois.
//
// Un écran relu sans différence a `"reperes": []` et s'annonce « Identique » ; sans fiche, « À relire ».
// "00-commun" décrit ce qui diffère sur toutes les pages, sans sélecteur. `capture.mjs` cherche chaque sélecteur et échoue
// bruyamment s'il ne trouve rien : un repère ne peut pas survivre à l'écart qu'il décrit.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const NOTES = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "notes.json"), "utf8"),
);

export const TYPES = {
  accessibilite: "Accessibilité",
  technique: "Technique",
  donnee: "Données",
  correction: "Correction",
  choix: "Choix",
};

/** Ce qu'une particularité de la première bêta est devenue dans la bêta. */
export const SUITES = {
  revenu: "Revenu au site actuel",
  garde: "Gardé dans la bêta",
  reprendre: "À reprendre ?",
};

export const IDEES = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "idees-beta1.json"), "utf8"),
);

/** La page n'existait pas dans la première bêta. */
export const absenteDeBeta1 = (dossier) => NOTES[dossier]?.beta1 === "absente";

/** Repères d'un écran, numérotés dans l'ordre du fichier (même numéro en ordinateur et en mobile). */
export const reperesDe = (dossier, vue, site = "beta") =>
  ((site === "beta1" ? !absenteDeBeta1(dossier) && NOTES[dossier]?.beta1 : NOTES[dossier]?.reperes) || [])
    .map((r, i) => ({ ...r, n: i + 1 }))
    .filter((r) => !vue || r.vue === "les deux" || r.vue === vue);

/** Pour un onglet : l'écran dont la fiche décrit le haut de la page. */
export const voirDe = (dossier) => {
  const voir = NOTES[dossier]?.voir;
  if (voir && !NOTES[voir]) throw new Error(`notes.json : « ${dossier} » renvoie à « ${voir} », qui n'existe pas`);
  return voir ? { dossier: voir, titre: NOTES[voir].titre } : null;
};

export const STATUTS = {
  identique: "Identique (hors différences communes)",
  change: "Des différences, expliquées",
  relire: "À relire",
};
export const statutDe = (dossier) => {
  if (!NOTES[dossier]?.reperes) return "relire";
  return NOTES[dossier].reperes.length > 0 ? "change" : "identique";
};
