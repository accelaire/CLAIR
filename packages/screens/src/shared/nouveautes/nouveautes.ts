import { aujourdhuiParis } from "../petitions/petitions.ts";

/**
 * Sections récentes, signalées « nouveau » jusqu'à une date fixée à l'avance (dernier jour inclus,
 * jour civil à Paris) : le marqueur s'éteint seul. Pour en signaler une autre, ajouter son chemin.
 */
const NOUVEAUTES = new Map([
  ["/gouvernements", "2027-01-31"],
  ["/petitions", "2027-01-31"],
]);

/** Ce chemin mène à une section encore signalée comme nouvelle. */
export const estNouveau = (chemin: string, aujourdhui = aujourdhuiParis()) => {
  const fin = NOUVEAUTES.get(chemin);
  return fin !== undefined && aujourdhui <= fin;
};

/** La section signalée qui contient ce chemin (`/petitions/senat/742` → `/petitions`). */
export const sectionNouvelleDe = (chemin: string) =>
  [...NOUVEAUTES.keys()].find(
    (section) => chemin === section || chemin.startsWith(`${section}/`),
  ) ?? null;
