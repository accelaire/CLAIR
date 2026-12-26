"use client";

import { useNavigation } from "@clair/ui";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import classes from "./Editorial.module.css";

export type Rubrique = { titre: string; resume: string; href: string; icon: ReactNode };

/** Cartes d'accueil d'une rubrique (Comprendre, Guide) : icône, titre, résumé ; toute la carte mène à la page. */
export const Rubriques = ({ rubriques }: { rubriques: readonly Rubrique[] }) => {
  const { Link } = useNavigation();
  return (
    <ul className={`${classes.grille} ${classes.rubriques}`} data-columns="3">
      {rubriques.map(({ titre, resume, href, icon }) => (
        <li key={href} className={`${classes.carte} ${classes.rubrique}`} data-marge="lg">
          <div className={classes.rubriqueTete} aria-hidden="true">
            <span className={classes.pastille}>{icon}</span>
            <ArrowRight className={classes.rubriqueFleche} />
          </div>
          <h2 className={classes.carteTitre}>
            <Link href={href} className={classes.rubriqueLien}>
              {titre}
            </Link>
          </h2>
          <p className={classes.carteTexte}>{resume}</p>
        </li>
      ))}
    </ul>
  );
};
