import type { DeclarationConcordante, SourceCitee } from "@clair/data";
import { describe, expect, it } from "vitest";
import {
  autourDesActeurs,
  autresDeclarants,
  nomLisible,
  parPhrase,
  premierSignataire,
  separateur,
} from "./origine-texte.ts";

const source = (
  nom: string,
  phrase: string,
  relation: SourceCitee["relation"] = "source",
): SourceCitee => ({
  relation,
  phrase,
  acteur: { slug: nom.toLowerCase(), nom, lobbyisteId: null, antenneLocale: false },
});

const DECLARATION: Omit<DeclarationConcordante, "fiche" | "organisation"> = {
  champHatvp: "objet",
  passageHatvp: { avant: "", passage: "", apres: "" },
  exerciceDebut: "2025-01-01",
  exerciceFin: "2025-12-31",
  enPropre: false,
  tiers: [],
  tiersCount: 0,
  retireeLe: null,
  dernierePresenceLe: null,
};

describe("formulations", () => {
  it("une par relation", () => {
    const phrase = (r: SourceCitee["relation"], n?: number) => {
      const { avant, apres } = autourDesActeurs(r, n);
      return `L’auteur ${avant}X${apres}`;
    };
    expect(phrase("source")).toBe("L’auteur cite X comme source");
    expect(phrase("source", 2)).toBe("L’auteur cite X comme sources");
    expect(phrase("soutenu")).toBe("L’auteur indique le soutien de X");
    expect(phrase("demande")).toBe("L’auteur dit répondre à une demande de X");
  });

  it("une phrase qui nomme plusieurs acteurs ne se lit qu’une fois", () => {
    const p = "Travaillé avec Exemple A et Exemple B.";
    const groupes = parPhrase([
      source("Exemple A", p),
      source("Exemple B", p),
      source("Exemple C", p, "soutenu"),
      source("Exemple D", "Autre phrase."),
    ]);
    expect(groupes.map((g) => [g.relation, g.acteurs.map((a) => a.nom)])).toEqual([
      ["source", ["Exemple A", "Exemple B"]],
      ["soutenu", ["Exemple C"]],
      ["source", ["Exemple D"]],
    ]);
  });

  it("noms et énumérations", () => {
    expect(["A", "B", "C"].map((n, i) => separateur(i, 3) + n).join("")).toBe("A, B et C");
    expect(premierSignataire("Mme Exemple, M. Fictif et M. Essai")).toBe("Mme Exemple");
    expect(premierSignataire(null)).toBeNull();
    expect(nomLisible({ nom: "FEDE NAT", nomUsage: null })).toBe("FEDE NAT");
    expect(nomLisible({ nom: "FEDE NAT", nomUsage: "Fédération" })).toBe("Fédération");
  });

  it("chaque autre organisation est nommée une fois", () => {
    const d = (fiche: string, id: string): DeclarationConcordante => ({
      ...DECLARATION,
      fiche,
      organisation: { id, nom: id, nomUsage: null },
    });
    expect(
      autresDeclarants([d("1", "A"), d("2", "A"), d("3", "B"), d("4", "B"), d("5", "C")]).map(
        (x) => x.fiche,
      ),
    ).toEqual(["3", "5"]);
  });
});
