import type { SearchPersonne, SearchResult } from "@clair/data";
import { describe, expect, it } from "vitest";
import {
  ancienneDeputee,
  deputeExemple,
  gouvernementExemple,
  ministreExemple,
  petitionTrouvee,
  scrutinExemple,
} from "./fixtures.ts";
import { carteDe, categorieDe, cleDe, compte } from "./resultats.ts";

/** Résultats FICTIFS, un par type. */
const lobbyiste: SearchResult = {
  _type: "lobbyiste",
  id: "lob-exemple",
  nom: "Association d'exemple",
  type: null,
  secteur: null,
};
const dossier: SearchResult = {
  _type: "dossier",
  id: "dos-exemple",
  uid: "DLEXEMPLE1",
  titre: "Texte d'exemple",
  legislature: 17,
  etat: null,
  procedureLibelle: null,
  loiNumero: null,
};
const groupe: SearchResult = {
  _type: "groupe",
  id: "grp-exemple",
  slug: "groupe-exemple",
  nom: "GEX",
  nomComplet: null,
  couleur: null,
  chambre: "senat",
  actif: true,
  statsMembresActifs: null,
};
const commission: SearchResult = {
  _type: "commission",
  id: "com-exemple",
  slug: "commission-exemple",
  nom: "Commission d'exemple",
  nomCourt: null,
  chambre: "assemblee",
  type: null,
  actif: true,
};
const sujet: SearchResult = {
  _type: "sujet",
  id: "suj-exemple",
  slug: "sujet-exemple",
  label: "Sujet d'exemple",
  description: null,
  category: null,
  status: null,
  dossierCount: 0,
  scrutinCount: 0,
};
const lienDe = (resultat: SearchResult) => carteDe(resultat).href;

type Fiche = NonNullable<SearchPersonne["parlementaire"]>;
/** Ancien membre, avec une fiche modifiée. */
const ancien = (fiche: Partial<Fiche>, sexe: string | null = "F"): SearchPersonne => {
  if (!ancienneDeputee.parlementaire) throw new Error("fixture inattendue");
  return {
    ...ancienneDeputee,
    sexe,
    parlementaire: { ...ancienneDeputee.parlementaire, ...fiche },
  };
};
const mandat = { chambre: "senat", legislature: null, mandature: null, dateFin: null };

describe("categorieDe", () => {
  it("range chaque type dans sa catégorie", () => {
    expect(categorieDe(deputeExemple)).toBe("personnes");
    expect(categorieDe(gouvernementExemple)).toBe("gouvernements");
    expect(categorieDe(lobbyiste)).toBe("lobbyistes");
    expect(categorieDe(dossier)).toBe("dossiers");
    expect(categorieDe(groupe)).toBe("groupes");
    expect(categorieDe(commission)).toBe("commissions");
    expect(categorieDe(sujet)).toBe("sujets");
    expect(categorieDe(petitionTrouvee)).toBe("petitions");
  });
});

describe("adresse d'un résultat", () => {
  it("mène à la fiche de chaque type", () => {
    expect(lienDe(deputeExemple)).toBe("/deputes/camille-exemple");
    expect(lienDe(ancien({ chambre: "senat" }))).toBe("/senateurs/dominique-exemple");
    expect(lienDe(gouvernementExemple)).toBe("/gouvernements/exemple-ii");
    expect(lienDe(lobbyiste)).toBe("/lobbying/lob-exemple");
    expect(lienDe(dossier)).toBe("/dossiers/DLEXEMPLE1");
    expect(lienDe(groupe)).toBe("/groupes/senat/groupe-exemple");
    expect(lienDe(commission)).toBe("/commissions/commission-exemple");
    expect(lienDe(sujet)).toBe("/sujets/sujet-exemple");
  });

  it("mène un ministre sans fiche à sa page de membre du Gouvernement", () => {
    expect(lienDe(ministreExemple)).toBe("/gouvernements/membres/andrea-exemple");
    expect(lienDe({ ...ministreExemple, gouvernement: null })).toBe("/gouvernements");
  });

  it("range un groupe sans chambre à l'Assemblée", () => {
    expect(lienDe({ ...groupe, chambre: "" })).toBe("/groupes/assemblee/groupe-exemple");
  });

  it("donne une clé stable", () => {
    expect(cleDe(sujet)).toBe("sujet-suj-exemple");
    expect(cleDe(petitionTrouvee)).toBe("petition-assemblee-9001");
    expect(cleDe(deputeExemple)).toBe("parl-exemple-1");
    expect(cleDe(gouvernementExemple)).toBe("gouvernement-exemple-ii");
  });
});

describe("lignes d'une personne", () => {
  it("accorde et date un mandat clos", () => {
    const contexte = (personne: SearchPersonne) => carteDe(personne).contexte;
    expect(contexte(ancienneDeputee)).toBe("Ancienne députée · XVIe législature");
    expect(contexte(ancien({ dernierMandat: null }, "M"))).toBe("Ancien député");
    expect(
      contexte(
        ancien({ chambre: "senat", dernierMandat: { ...mandat, dateFin: "2023-09-30T00:00:00Z" } }),
      ),
    ).toBe("Ancienne sénatrice · jusqu'en 2023");
    expect(
      contexte(ancien({ chambre: "senat", dernierMandat: { ...mandat, mandature: 2 } }, "M")),
    ).toBe("Ancien sénateur · Mandature 2");
    expect(contexte(ancien({ chambre: "senat", dernierMandat: mandat }))).toBe(
      "Ancienne sénatrice",
    );
  });

  it("met la fonction en cours d'abord, à défaut la plus récente", () => {
    const poste = ministreExemple.gouvernement?.dernierPoste;
    if (!poste || !ministreExemple.gouvernement) throw new Error("fixture inattendue");
    const avecPoste = (personne: SearchPersonne, dateFin: string | null): SearchPersonne => ({
      ...personne,
      gouvernement: {
        membreSlug: "x",
        civilite: null,
        dernierPoste: { ...poste, dateFin },
      },
    });
    const ministre = "Ministre · Jardins partagés · Gouvernement Exemple II";
    expect(carteDe(avecPoste(deputeExemple, null))).toMatchObject({
      contexte: ministre,
      pastille: null,
      detail: "Députée · EX · 1re circonscription",
    });
    expect(carteDe(avecPoste(deputeExemple, "2026-02-01"))).toMatchObject({
      contexte: "Députée · EX · 1re circonscription",
      pastille: "#336699",
      detail: `${ministre}, jusqu'en févr. 2026`,
    });
    expect(carteDe(avecPoste(ancienneDeputee, "2026-02-01")).contexte).toContain("Ministre");
    expect(carteDe(avecPoste(ancienneDeputee, "2020-02-01")).contexte).toContain("députée");
  });

  it("crédite une photo de Wikimedia Commons", () => {
    const photo = { auteur: "Auteur d'exemple", licence: "CC BY-SA 4.0" };
    const url = "https://photo.exemple.invalid/1.jpg";
    const credit = "Photo : Auteur d'exemple, CC BY-SA 4.0, Wikimedia Commons";
    expect(carteDe({ ...ministreExemple, photoUrl: url, photoCredit: photo }).credit).toBe(credit);
    expect(
      carteDe({
        ...gouvernementExemple,
        premierMinistre: {
          prenom: "Sacha",
          nom: "Exemple",
          parlementaire: null,
          photo: { ...photo, url },
        },
      }),
    ).toMatchObject({ photo: url, credit });
  });
});

describe("crédit et dates incomplets", () => {
  it("crédite une photo sans auteur par sa seule licence", () => {
    expect(
      carteDe({
        ...ministreExemple,
        photoUrl: "https://photo.exemple.invalid/1.jpg",
        photoCredit: { auteur: null, licence: "CC0" },
      }).credit,
    ).toBe("Photo : CC0, Wikimedia Commons");
  });

  it("date un gouvernement fini, sans Premier ministre connu", () => {
    expect(
      carteDe({
        ...gouvernementExemple,
        dateFin: "2026-02-01",
        enCours: false,
        premierMinistre: null,
      }),
    ).toMatchObject({ badge: undefined, contexte: undefined, detail: "oct. 2025 → févr. 2026" });
  });
});

describe("badge d'un vote ou d'un dossier", () => {
  it("écrit l'issue d'un scrutin et sa chambre, Congrès compris", () => {
    if (scrutinExemple._type !== "scrutin") throw new Error("fixture inattendue");
    expect(carteDe({ ...scrutinExemple, sort: "rejete", chambre: "congres" })).toMatchObject({
      badge: { texte: "Rejeté", ton: "erreur" },
      detail: "Scrutin n° 42 · 10 février 2026 · Congrès",
    });
  });

  it("écrit l'état d'un dossier", () => {
    expect(carteDe({ ...dossier, etat: "promulgue" }).badge).toEqual({
      texte: "Promulgué",
      ton: "succes",
    });
  });
});

describe("compte", () => {
  it("accorde le mot au nombre", () => {
    expect(compte(1, "scrutin")).toBe("1 scrutin");
    expect(compte(0, "scrutin")).toBe("0 scrutin");
    expect(compte(12, "scrutin")).toBe("12 scrutins");
  });
});
