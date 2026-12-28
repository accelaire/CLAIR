import { majuscule } from "../parlementaires/chambre.ts";

/**
 * Le titre court d'un dossier est parfois un identifiant technique (`pjl_exemple`, un uid,
 * `PLFSS2024`) : il n'est affiché que s'il se lit.
 */
export const dossierTitreCourtLisible = (titreCourt: string | null | undefined) =>
  titreCourt && !titreCourt.includes("_") && !/^[A-Z0-9]{8,}$/.test(titreCourt) ? titreCourt : null;

/** « … du projet de loi », « … de la proposition de loi organique ». */
const RENVOI_AU_TEXTE = /\s(?:du|de la|de l['’])\s?(?:projet|proposition)\s/i;
const LECTURE = /\(([^()]*lecture[^()]*)\)\.?\s*$/i;

/**
 * Titre d'un scrutin rangé sous son dossier, sans l'intitulé du texte qui s'y répète :
 * « L'amendement n° 7 à l'article 2 · première lecture ». Un titre où cet intitulé ne se repère
 * pas est rendu tel quel (reprise de `lib/titre-scrutin-dossier.ts`, apps/web).
 */
export const titreDansLeDossier = (titre: string) => {
  const net = titre.trim();
  const position = net.search(RENVOI_AU_TEXTE);
  if (position <= 0) return majuscule(net.replace(/\.$/, ""));
  const debut = net
    .slice(0, position)
    .replace(/^sur\s+/i, "")
    .replace(/,\s*$/, "");
  const objet = /^l['’]ensemble$/i.test(debut) ? "l'ensemble du texte" : debut;
  const lecture = LECTURE.exec(net)?.[1];
  return majuscule(objet) + (lecture ? ` · ${lecture}` : "");
};
