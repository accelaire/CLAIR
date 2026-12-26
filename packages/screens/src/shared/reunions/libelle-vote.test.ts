import { describe, expect, it } from "vitest";
import { libelleCourtDuVote } from "./libelle-vote.ts";

const TEXTE = "du projet de loi relatif aux jardins (première lecture).";

// Titres fictifs, écrits dans les formes de la source.
describe("libelleCourtDuVote", () => {
  it.each([
    [
      `l'amendement n° I-200 de Mme Exemple à l'article premier ${TEXTE}`,
      "Amendement I-200 · Mme Exemple · art. 1er",
    ],
    [
      `l'amendement n° 12 (rect.) de M. Fictif et les amendements identiques suivants après l'article 3 ${TEXTE}`,
      "Amendement 12 rect. et ses identiques · M. Fictif · après l'art. 3",
    ],
    [
      `l'amendement n° 12 de suppression de l'article 3 ${TEXTE}`,
      "Amendement 12 · suppression de l'art. 3",
    ],
    [
      `les amendements identiques n° 1, n° 2 et n° 3 à l'article 4 ${TEXTE}`,
      "Amendements identiques 1, 2 et 3 · art. 4",
    ],
    [
      `les amendements n° 1, n° 2, n° 3, n° 4 et n° 5 à l'article 4 ${TEXTE}`,
      "Amendements 1, 2, 3 et 2 autres · art. 4",
    ],
    [
      `le sous-amendement n° 8 de Mme Exemple à l'amendement n° 7 ${TEXTE}`,
      "Sous-amendement 8 à l'amendement 7 · Mme Exemple",
    ],
    [
      `les sous-amendements identiques n° 8 et n° 9 à l'amendement n° 7 ${TEXTE}`,
      "Sous-amendements identiques 8 et 9 à l'amendement 7",
    ],
    [
      `sur l'amendement n° 7 rectifié bis, présenté par Mme Exemple et plusieurs de ses collègues, tendant à insérer un article additionnel après l'article 2 ${TEXTE}`,
      "Amendement 7 rect. bis · Mme Exemple · article additionnel après l'art. 2",
    ],
    [
      `sur l'amendement n° 7, présenté par le Gouvernement, tendant à rétablir l'article 2 ${TEXTE}`,
      "Amendement 7 · Gouvernement · rétablissement de l'art. 2",
    ],
    [
      `sur l'amendement n° 7, présenté par M. Fictif au nom de la commission des jardins, à l'intitulé ${TEXTE}`,
      "Amendement 7 · commission des jardins · intitulé du texte",
    ],
    [
      "sur la motion n° 1, présentée par Mme Exemple et les membres du groupe TST, tendant à opposer la question préalable au projet de loi",
      "Question préalable · Mme Exemple",
    ],
    [
      "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par Mme Exemple.",
      "Motion de censure (art. 49.3) · Mme Exemple",
    ],
    [
      "l'ensemble du texte élaboré par la commission mixte paritaire",
      "Ensemble du texte de la commission mixte paritaire",
    ],
    [`l'ensemble ${TEXTE}`, "L'ensemble du texte · première lecture"],
    ["la motion de rejet préalable.", "La motion de rejet préalable"],
    [`les amendements n° 5 à l'article 4 ${TEXTE}`, "Amendements 5 · art. 4"],
    [
      `l'amendement n° 5 et l'amendement identique suivant avant l'article 4 ${TEXTE}`,
      "Amendement 5 et son identique · avant l'art. 4",
    ],
    [
      `le sous-amendement n° 8 de Mme Exemple à l'article 4 ${TEXTE}`,
      "Sous-amendement 8 · Mme Exemple · art. 4",
    ],
    [
      `l'amendement n° 5 sur les crédits de la mission « Jardins » ${TEXTE}`,
      "Amendement 5 · crédits « Jardins »",
    ],
    [
      "sur la motion n° 2 rectifiée, présentée par M. Fictif, au nom de la commission des jardins, tendant au renvoi en commission du projet de loi",
      "Renvoi en commission · M. Fictif",
    ],
    [
      "sur la motion n° 3, présentée par le Gouvernement, tendant à opposer l'exception d'irrecevabilité au projet de loi",
      "Exception d'irrecevabilité · Gouvernement",
    ],
  ])("%s", (titre, attendu) => {
    expect(libelleCourtDuVote(titre)).toBe(attendu);
  });

  it("garde le titre d'un vote numéroté qui ne porte ni sur un amendement ni sur une motion connue", () => {
    const libelle = libelleCourtDuVote(`la demande de vote séparé n° 4 ${TEXTE}`);
    expect(libelle).toContain("demande de vote séparé n° 4");
    expect(libelle).not.toMatch(/^Amendement/);
  });
});
