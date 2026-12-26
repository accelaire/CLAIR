import type { PetitionResume, PetitionVisant } from "@clair/data";

/** Pétitions fictives, pour les tests et les stories. */

export const petitionExemple = (champs: Partial<PetitionResume> = {}): PetitionResume => ({
  chambre: "assemblee",
  numero: 9001,
  titre: "Pour des bancs dans tous les jardins publics (exemple)",
  extrait: "Texte fictif : nous demandons que chaque jardin public ait des bancs à l'ombre.",
  signatures: 12_345,
  datePublication: "2026-03-02T00:00:00.000Z",
  dateLimite: "2027-03-02T00:00:00.000Z",
  statutSource: "ouverte",
  collecte: "ouverte",
  typeSource: null,
  etape: "examen",
  etapeDate: "2026-11-05T00:00:00.000Z",
  suivie: true,
  url: "https://example.org/petitions/9001",
  commission: { slug: "commission-exemple", nom: "Commission d'exemple" },
  ...champs,
});

export const petitionsVisantExemple: PetitionVisant[] = [
  {
    chambre: "assemblee",
    numero: 9001,
    titre: "Pour des bancs dans tous les jardins publics (exemple)",
    signatures: 12_345,
    relation: "designe",
  },
  {
    chambre: "senat",
    numero: 902,
    titre: "Des jardins ouverts le soir (exemple)",
    signatures: null,
    relation: "cite",
  },
];
