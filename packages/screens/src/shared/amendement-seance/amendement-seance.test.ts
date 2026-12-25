import { describe, expect, it } from "vitest";
import { deLAuteur, pastillesDeSeance, premierAuteur } from "./amendement-seance.ts";

describe("auteurs", () => {
  it("garde le premier signataire", () => {
    expect(premierAuteur("Mme A, M. B et M. C")).toBe("Mme A");
    expect(premierAuteur("M. B et M. C")).toBe("M. B");
    expect(premierAuteur("")).toBeNull();
    expect(premierAuteur(null)).toBeNull();
  });

  it("accorde « du Gouvernement »", () => {
    expect(deLAuteur("Le Gouvernement")).toBe("du Gouvernement");
    expect(deLAuteur("M. Exemple")).toBe("de M. Exemple");
  });
});

describe("pastillesDeSeance", () => {
  it("rien à dire : aucune pastille", () => {
    expect(pastillesDeSeance({})).toEqual([]);
  });

  it("sous-amendements au singulier et au pluriel", () => {
    expect(pastillesDeSeance({ sousAmendementsCount: 1 })[0]?.libelle).toBe("1 sous-amendement");
    expect(pastillesDeSeance({ sousAmendementsCount: 3 })[0]?.libelle).toBe("3 sous-amendements");
  });

  it("discussion commune, avec sa position si elle est connue", () => {
    const de = (positionDiscussionCommune: string | null) =>
      pastillesDeSeance({ idDiscussionCommune: "d1", positionDiscussionCommune })[0]?.titre;
    expect(de("Premier")).toMatch(/passage, appelé en premier\.$/);
    expect(de(null)).toMatch(/passage\.$/);
    expect(de("Inconnue")).toMatch(/passage\.$/);
  });

  it("amendements identiques, dont un cite une source", () => {
    expect(pastillesDeSeance({ idDiscussionIdentique: "i1" })[0]?.libelle).toBe(
      "Amendements identiques",
    );
    expect(
      pastillesDeSeance({ idDiscussionIdentique: "i1", jumeauxCitantsCount: 2 }).map(
        (p) => p.libelle,
      ),
    ).toEqual(["Amendements identiques, source citée"]);
  });

  it("jumeaux hors de toute discussion", () => {
    expect(pastillesDeSeance({ jumeauxCitantsCount: 1 })[0]?.libelle).toBe(
      "Même texte : 1 cite une source",
    );
    expect(pastillesDeSeance({ jumeauxCitantsCount: 2 })[0]?.libelle).toBe(
      "Même texte : 2 citent une source",
    );
  });
});
