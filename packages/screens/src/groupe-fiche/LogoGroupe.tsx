import { couleurGroupe } from "@clair/ui";
import classes from "./GroupeFicheScreen.module.css";

/** Gris de repli de apps/web : celui des non-inscrits est trop clair sous des initiales blanches. */
const fondInitiales = ({ nom, couleur }: { nom: string; couleur: string | null }) =>
  couleurGroupe(nom, couleur).replace("var(--clair-groupe-ni)", "#6b7280");

/** Logo d'un groupe, ou ses deux premières lettres sur sa couleur. Décoratif : le nom suit. */
export const LogoGroupe = ({
  groupe,
  taille,
}: {
  groupe: { nom: string; couleur: string | null; logoUrl: string | null };
  taille: "fiche" | "ligne";
}) =>
  groupe.logoUrl ? (
    <span className={classes.logo} data-taille={taille}>
      <img src={groupe.logoUrl} alt="" />
    </span>
  ) : (
    <span
      className={classes.initiales}
      data-taille={taille}
      style={{ backgroundColor: fondInitiales(groupe) }}
      aria-hidden="true"
    >
      {groupe.nom.slice(0, 2).toUpperCase()}
    </span>
  );
