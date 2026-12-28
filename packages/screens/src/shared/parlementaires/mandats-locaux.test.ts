import type { MandatLocal } from "@clair/data";
import { describe, expect, it } from "vitest";
import { titresDeLaFiche } from "../gouvernements/fonctions-en-vue.ts";
import {
  enumererFonctions,
  fonctionAvecMandatLocal,
  fonctionEtLieu,
  fonctionsLocalesEnVue,
  sourceMandatsLocaux,
} from "./mandats-locaux.ts";

const mandat = (
  famille: string,
  role: string,
  libelle: string,
  sourceDate = "2026-11-20",
): MandatLocal => ({
  id: libelle,
  famille,
  role,
  libelle,
  lieu: null,
  codeInsee: null,
  debutMandat: "2026-03-27",
  sourceDate,
});
const ville = mandat("commune", "maire", "Maire d'Exempleville");
const metropole = mandat(
  "intercommunalite",
  "president",
  "Président du conseil communautaire (Métropole Exemple)",
);
const conseiller = mandat("departement", "membre", "Conseiller départemental (Exemple)");

describe("fonctionsLocalesEnVue", () => {
  it("garde la mairie et les présidences de département ou de région, pas les sièges ni l'intercommunalité", () => {
    const region = mandat("region", "president", "Présidente du conseil régional (Exemple)");
    expect(fonctionsLocalesEnVue([ville, region, metropole, conseiller])).toEqual([ville, region]);
  });

  it("ne prend pas un maire d'arrondissement pour le maire de la ville", () => {
    expect(
      fonctionsLocalesEnVue([mandat("arrondissement", "maire", "Maire d'arrondissement")]),
    ).toEqual([]);
  });

  it("supporte une réponse sans mandats locaux", () => {
    expect(fonctionsLocalesEnVue(undefined)).toEqual([]);
  });
});

describe("fonctionAvecMandatLocal", () => {
  it("dit les deux mandats en exercice, la fonction actuelle d'abord ensuite", () => {
    expect(fonctionAvecMandatLocal({ libelle: "député", enCours: true }, [ville])).toBe(
      "député et maire d'Exempleville",
    );
    expect(fonctionAvecMandatLocal({ libelle: "ancien député", enCours: false }, [ville])).toBe(
      "maire d'Exempleville, ancien député",
    );
  });

  it("ne change rien pour un simple conseiller", () => {
    expect(fonctionAvecMandatLocal({ libelle: "sénatrice", enCours: true }, [conseiller])).toBe(
      "sénatrice",
    );
  });
});

describe("enumererFonctions", () => {
  it("énumère avec une seule majuscule", () => {
    expect(enumererFonctions(["Maire d'Exempleville"])).toBe("Maire d'Exempleville");
    expect(enumererFonctions(["député", "Maire de X", "Président du conseil (Y)"])).toBe(
      "Député, maire de X et président du conseil (Y)",
    );
    expect(enumererFonctions([])).toBe("");
  });
});

describe("titresDeLaFiche", () => {
  it("écrit le siège et la mairie sur une seule ligne quand ils se cumulent, sans date", () => {
    const fonctions = [{ libelle: "Présidente du groupe EXE", depuis: "2024-09-01" }];
    expect(
      titresDeLaFiche(null, fonctions, { libelle: "députée", enCours: true }, [ville]),
    ).toEqual([
      { titre: "Députée et maire d'Exempleville" },
      { titre: "Présidente du groupe EXE", depuis: "2024-09-01" },
    ]);
  });

  it("ne parle pas de cumul pour un ancien, dont la mention dit déjà qu'il est ancien député", () => {
    expect(
      titresDeLaFiche(null, [], { libelle: "ancien député", enCours: false }, [ville]),
    ).toEqual([{ titre: "Maire d'Exempleville" }]);
  });

  it("ne change pas la fiche de qui n'a aucune fonction locale en vue", () => {
    expect(titresDeLaFiche(null, [], { libelle: "député", enCours: true }, [conseiller])).toEqual(
      [],
    );
  });
});

describe("affichage", () => {
  it("sépare la fonction du lieu, parenthèses imbriquées comprises", () => {
    expect(fonctionEtLieu("Conseiller communautaire (CC de la Vallée (Ccv))")).toEqual({
      fonction: "Conseiller communautaire",
      lieu: "CC de la Vallée (Ccv)",
    });
    expect(fonctionEtLieu("Maire de X")).toEqual({ fonction: "Maire de X", lieu: null });
  });

  it("date la source du plus ancien fichier lu", () => {
    const source = { nom: "RNE", url: "https://example.org", licence: "LO" };
    const mandats = [mandat("francais_etranger", "membre", "x", "2026-12-16"), ville];
    expect(sourceMandatsLocaux({ source, mandats })).toEqual([
      { libelle: "Répertoire national des élus au 20 novembre 2026", url: "https://example.org" },
    ]);
    expect(sourceMandatsLocaux({ source, mandats: [] })).toEqual([]);
    expect(sourceMandatsLocaux(undefined)).toEqual([]);
  });
});
