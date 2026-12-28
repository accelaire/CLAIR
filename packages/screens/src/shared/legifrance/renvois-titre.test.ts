import { describe, expect, it } from "vitest";
import { renvoiExemple } from "./fixtures.ts";
import { articleConstitution, ficheDuRenvoi, segmenterTitre } from "./renvois-titre.ts";

const TITRE_49 = "l'article 49, alinéa 3, de la Constitution";
const PASSAGE_49 = "article 49, alinéa 3, de la Constitution";

describe("segmenterTitre", () => {
  it("isole la référence et garde le reste du titre tel quel", () => {
    const titre =
      "la motion déposée en application de l'article 49, alinéa 3, de la Constitution par M. X.";
    const segments = segmenterTitre(titre, [renvoiExemple(titre, PASSAGE_49)]);
    expect(segments.map((s) => s.texte)).toEqual([
      "la motion déposée en application de l'",
      PASSAGE_49,
      " par M. X.",
    ]);
    expect(segments.map((s) => s.texte).join("")).toBe(titre);
    expect(segments[1]?.renvois).toHaveLength(1);
  });

  it("réunit les articles d'une énumération en un seul passage", () => {
    const titre = "les collectivités régies par les articles 73 et 74 de la Constitution.";
    const segments = segmenterTitre(titre, [
      renvoiExemple(titre, "74", { numero: "74", alinea: null }),
      renvoiExemple(titre, "articles 73", { numero: "73", alinea: null }),
    ]);
    expect(segments.map((s) => s.texte)).toEqual([
      "les collectivités régies par les ",
      "articles 73 et 74",
      " de la Constitution.",
    ]);
    expect(segments[1]?.renvois?.map((r) => r.numero)).toEqual(["73", "74"]);
  });

  it("ne réunit ni deux références séparées par du texte, ni deux textes différents", () => {
    const titre = `${TITRE_49} et l'article 13 de la loi n° 9999-1 fictive`;
    const segments = segmenterTitre(titre, [
      renvoiExemple(titre, PASSAGE_49),
      renvoiExemple(titre, "article 13 de la loi n° 9999-1 fictive", {
        texte: "JORFTEXT000000009999",
        nature: "LOI",
        numero: "13",
        alinea: null,
      }),
    ]);
    expect(segments.filter((s) => s.renvois)).toHaveLength(2);
    expect(segmenterTitre("sans référence")).toEqual([{ texte: "sans référence" }]);
  });

  it("ignore un renvoi hors du titre, vide ou qui en chevauche un autre", () => {
    const bon = renvoiExemple(TITRE_49, PASSAGE_49);
    const segments = segmenterTitre(TITRE_49, [
      bon,
      { ...bon, debut: 10, fin: 20 },
      { ...bon, debut: 0, fin: 999 },
      { ...bon, debut: 1, fin: 1 },
    ]);
    expect(segments.filter((s) => s.renvois)).toHaveLength(1);
    expect(segments.map((s) => s.texte).join("")).toBe(TITRE_49);
  });
});

describe("ficheDuRenvoi", () => {
  it("article de la Constitution : libellé et explication de l'alinéa", () => {
    const fiche = ficheDuRenvoi(renvoiExemple(TITRE_49, PASSAGE_49));
    expect(fiche.titre).toBe("Article 49, alinéa 3, de la Constitution");
    expect(fiche.constitution?.objet).toBe("Le « 49.3 »");
    expect(
      ficheDuRenvoi(renvoiExemple(TITRE_49, PASSAGE_49, { numero: "13", alinea: null })).titre,
    ).toBe("Article 13 de la Constitution");
  });

  it("alinéa sans explication propre : celle de l'article ; article inconnu : aucune", () => {
    expect(articleConstitution("13", 5)?.objet).toBe(
      "Les nominations du Président de la République",
    );
    expect(articleConstitution("47-1", 2)?.objet).toBe("Le vote du budget de la Sécurité sociale");
    expect(articleConstitution("3", null)).toBeNull();
  });

  it("article d'une loi : libellé avec l'intitulé, sans explication", () => {
    const loi = { nature: "LOI", numero: "13", alinea: null };
    const intitule = "Loi n° 9999-1 fictive relative aux jardins";
    const fiche = ficheDuRenvoi(renvoiExemple(TITRE_49, PASSAGE_49, { ...loi, intitule }));
    expect(fiche).toEqual({ titre: `Article 13 · ${intitule}`, constitution: null });
    expect(
      ficheDuRenvoi(renvoiExemple(TITRE_49, PASSAGE_49, { ...loi, intitule: null })).titre,
    ).toBe("Article 13");
  });

  it("texte cité en entier : son intitulé, sinon un nom générique", () => {
    const texte = { type: "texte", numero: null, alinea: null } as const;
    const de = (champs: object) =>
      ficheDuRenvoi(renvoiExemple(TITRE_49, PASSAGE_49, { ...texte, ...champs })).titre;
    expect(de({ nature: "LOI", intitule: "Loi fictive" })).toBe("Loi fictive");
    expect(de({ nature: "LOI", intitule: null })).toBe("Texte cité");
    expect(de({ nature: "CONSTITUTION", intitule: null })).toBe("Constitution du 4 octobre 1958");
  });
});
