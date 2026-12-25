import type { PetitionResume, PetitionsFiltres, PetitionsResponse } from "@clair/data";
import { petitionExemple } from "../shared/petitions/fixtures.ts";

/** Pétitions FICTIVES de la liste, pour les tests et les stories. */

export const petitionsExemple: PetitionResume[] = [
  petitionExemple(),
  petitionExemple({
    chambre: "senat",
    numero: 902,
    titre: "Des jardins ouverts le soir (exemple)",
    signatures: null,
    collecte: "close",
    etape: null,
    etapeDate: null,
    commission: null,
    typeSource: "Demande de mission de contrôle",
  }),
];

export const pagePetitions = (
  data: PetitionResume[] = petitionsExemple,
  { totalPages = 1, page = 1, total = data.length } = {},
): PetitionsResponse => ({
  data,
  meta: { total, page, limit: 20, totalPages, hasNext: page < totalPages },
});

export const filtresPetitions: PetitionsFiltres = {
  chambres: [
    { chambre: "assemblee", total: 30 },
    { chambre: "senat", total: 12 },
  ],
  etapes: [
    { etape: "examen", total: 4 },
    { etape: "aucune", total: 38 },
  ],
  suivies: 7,
  commissions: [{ slug: "commission-exemple", nom: "Commission d'exemple", total: 5 }],
};
