import type { BilanPoste, FonctionGouvernementale } from "@clair/data";
import { FileText, Gavel, Mic, ShieldAlert } from "lucide-react";
import { type CarteChiffreProps, RangeeChiffres } from "../carte-chiffre/CarteChiffre.tsx";
import { cumulerBilans, nombre } from "./gouvernements.ts";
import classes from "./StatsGouvernement.module.css";

const DEPUIS_2017 = "Données depuis juin 2017 : rien avant la XVe législature.";
const TEXTES_DEPUIS_1977 = "Données depuis octobre 1977, complètes depuis juin 2017.";

/** Le bilan sommé sur tous les postes ministériels ; `null` si aucun n'en a. */
export const bilanDesPostes = (fonctions: readonly FonctionGouvernementale[]) =>
  cumulerBilans(fonctions.filter((f) => f.type === "poste_ministeriel").map((f) => f.bilan));

/**
 * Les cartes du bilan au Gouvernement. Un compte à zéro n'a pas de carte : sept semaines de ministre
 * ne font ni texte porté ni réponse. Sauf pour un Premier ministre, dont « 0 recours au 49.3 » est
 * une information.
 */
export const cartesGouvernement = ({
  textes,
  reponses,
  premierMinistre,
}: BilanPoste): CarteChiffreProps[] => {
  const cartes: CarteChiffreProps[] = [];
  if (textes && textes.chefDeFile.portes > 0) {
    const { portes, parStadePortes } = textes.chefDeFile;
    const { couverture } = textes;
    cartes.push({
      label: "Textes portés",
      value: portes,
      detail: `dont ${nombre(parStadePortes.promulgue, "promulgué")}`,
      icon: <FileText />,
      help: `Projets de loi déposés comme ministre chef de file, hors ratifications d’ordonnances et conventions internationales. ${
        couverture?.etat === "partielle"
          ? `Chiffres partiels : ${couverture.perimetre ?? "une partie de la période seulement"}.`
          : TEXTES_DEPUIS_1977
      }`,
    });
  }
  const totalReponses = reponses ? reponses.assemblee + reponses.senat : 0;
  if (totalReponses > 0) {
    cartes.push({
      label: "Réponses en séance",
      value: totalReponses,
      icon: <Mic />,
      help: `Réponses aux questions des parlementaires en séance publique, à l’Assemblée et au Sénat. ${DEPUIS_2017}`,
    });
  }
  if (premierMinistre) {
    const { engagements, motions, motionsAdoptees } = premierMinistre;
    cartes.push(
      {
        label: "Recours au 49.3",
        value: engagements,
        icon: <Gavel />,
        help: "Engagements de la responsabilité du Gouvernement sur un texte (article 49, alinéa 3, de la Constitution) comme Premier ministre : le texte est adopté sans vote, sauf motion de censure.",
      },
      {
        label: "Motions de censure",
        value: motions,
        detail: motionsAdoptees > 0 ? `dont ${nombre(motionsAdoptees, "adoptée")}` : undefined,
        icon: <ShieldAlert />,
        help: "Motions de censure votées à l’Assemblée contre son gouvernement pendant qu’il était Premier ministre.",
      },
    );
  }
  return cartes;
};

/** Le bilan au Gouvernement seul : la page d'un membre sans fiche parlementaire. */
export const StatsGouvernement = ({
  fonctions,
}: {
  fonctions: readonly FonctionGouvernementale[];
}) => {
  const bilan = bilanDesPostes(fonctions);
  const cartes = bilan ? cartesGouvernement(bilan) : [];
  if (cartes.length === 0) return null;
  return (
    <section aria-labelledby="bilan-gouvernement">
      <h2 id="bilan-gouvernement" className={classes.titre}>
        Bilan au Gouvernement
      </h2>
      <RangeeChiffres cartes={cartes} />
    </section>
  );
};
