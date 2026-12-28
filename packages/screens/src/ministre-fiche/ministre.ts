import type { MembreGouvernement } from "@clair/data";
import {
  fonctionEnCours,
  fonctionsDuMembre,
  nombre,
  nomPersonne,
  regrouperPostes,
} from "../shared/gouvernements/gouvernements.ts";

/** Ce que la page dit d'un membre, en tête et dans ses métadonnées. */
export const lectureDuMinistre = (m: MembreGouvernement) => {
  const fonctions = fonctionsDuMembre(m);
  const gouvernements = new Set(m.postes.flatMap((p) => p.gouvernement?.slug ?? []));
  return {
    fonctions,
    entrees: regrouperPostes(fonctions),
    enCours: fonctionEnCours(fonctions, m.civilite === "Mme" ? "F" : null),
    ancien:
      m.civilite === "Mme" ? "Ancienne membre du Gouvernement" : "Ancien membre du Gouvernement",
    debut: fonctions.map((f) => f.dateDebut).sort()[0] ?? null,
    nbGouvernements: gouvernements.size,
  };
};

/** Titre et description de la page, au format des fiches d'élus : le nom, la fonction, le contenu. */
export const metaDuMinistre = (m: MembreGouvernement): { title: string; description: string } => {
  const { enCours, ancien, debut, nbGouvernements } = lectureDuMinistre(m);
  const nom = nomPersonne(m);
  const fonction = enCours?.dansUnTitre ?? ancien.charAt(0).toLowerCase() + ancien.slice(1);
  return {
    title: `${nom}, ${fonction} — parcours et bilan au Gouvernement`,
    description:
      `${nom}, ${fonction} : ${nombre(m.postes.length, "poste ministériel", "postes ministériels")}` +
      (nbGouvernements > 0 ? ` dans ${nombre(nbGouvernements, "gouvernement")}` : "") +
      (debut ? ` depuis ${debut.slice(0, 4)}` : "") +
      ", les projets de loi signés et les réponses en séance, d'après l'open data de l'Assemblée nationale et du Sénat.",
  };
};
