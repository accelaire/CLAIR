import { describe, expect, it } from "vitest";
import {
  type Cellule,
  celluleDe,
  enDecimal,
  enJours,
  enPourcent,
  format,
  partOuNombres,
  plusGrande,
  slugsDemandes,
} from "./comparer.ts";

const complete = { etat: "complete", perimetre: null } as const;
const partielle = { etat: "partielle", perimetre: "depuis une date fictive" } as const;

describe("slugsDemandes", () => {
  const connus = new Set(["fictif-1", "fictif-2", "exemple", "modele", "imaginaire"]);

  it("garde les slugs connus, sans doublon, quatre au plus", () => {
    expect(slugsDemandes("exemple,inconnu,modele,exemple", connus)).toEqual(["exemple", "modele"]);
    expect(slugsDemandes([...connus].join(","), connus)).toHaveLength(4);
  });

  it("accepte un paramètre répété ou absent", () => {
    expect(slugsDemandes(["exemple", "modele"], connus)).toEqual(["exemple", "modele"]);
    expect(slugsDemandes(undefined, connus)).toEqual([]);
  });
});

describe("mise en forme", () => {
  it("dit des jours cumulés en années et mois", () => {
    expect(format.duree(2692)).toBe("7 ans et 4 mois");
    expect(format.duree(365)).toBe("11 mois");
    expect(format.duree(366)).toBe("1 an");
    expect(format.duree(31)).toBe("1 mois");
    expect(format.duree(20)).toBe("20 jours");
    expect(format.duree(1)).toBe("1 jour");
  });

  it("laisse sans texte une valeur absente", () => {
    expect([enPourcent(null), enDecimal(null), enJours(null)]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect([enPourcent(15.54), enDecimal(2.81), enJours(42)]).toEqual([
      "15,5\u00a0%",
      "2,8",
      "42\u00a0j",
    ]);
  });

  it("donne les nombres quand la part ne l'est pas", () => {
    expect(partOuNombres(9, 19, null)).toBe("9 sur 19");
    expect(partOuNombres(9, 90, 10)).toBe("10\u00a0%");
    expect(partOuNombres(0, 0, null)).toBeUndefined();
  });
});

describe("celluleDe", () => {
  const lire = ({ n }: { n: number }) => n;

  it("lit la valeur, son texte et son lien", () => {
    const bloc = { couverture: partielle, valeurs: { n: 3 } };
    expect(celluleDe(bloc, lire, { texte: ({ n }) => `${n} fois`, lien: "/x" })).toEqual({
      couverture: partielle,
      valeur: 3,
      texte: "3 fois",
      lien: "/x",
    });
  });

  it("ne change pas une absence de données en zéro", () => {
    const aucune = { etat: "aucune", perimetre: null } as const;
    expect(celluleDe({ couverture: aucune, valeurs: null }, lire, { lien: "/x" })).toEqual({
      couverture: aucune,
      valeur: null,
    });
    expect(celluleDe(null, lire).valeur).toBeNull();
  });
});

describe("plusGrande", () => {
  const cellule = (
    valeur: number | null,
    couverture: Cellule["couverture"] = complete,
  ): Cellule => ({ valeur, couverture });

  it("compare les seuls chiffres complets", () => {
    expect(plusGrande([cellule(3), cellule(7), cellule(90, partielle)])).toBe(7);
  });

  it("ne met rien en avant sans deux valeurs différentes", () => {
    expect(plusGrande([cellule(3), cellule(90, partielle)])).toBeNull();
    expect(plusGrande([cellule(3), cellule(null)])).toBeNull();
    expect(plusGrande([cellule(3), cellule(3)])).toBeNull();
  });
});
