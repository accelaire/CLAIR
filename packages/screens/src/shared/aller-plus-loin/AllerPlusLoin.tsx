"use client";

import { useNavigation } from "@clair/ui";
import { ArrowRight, type LucideIcon } from "lucide-react";
import classes from "./AllerPlusLoin.module.css";

export type ActionAllerPlusLoin = {
  href: string;
  icone: LucideIcon;
  titre: string;
  description: string;
};

/**
 * « Aller plus loin », sous les chiffres d'une fiche : classement ou comparaison
 * (`FicheCompareCallout` de apps/web).
 */
export const AllerPlusLoin = ({ actions }: { actions: ActionAllerPlusLoin[] }) => {
  const { Link } = useNavigation();
  return (
    <section className={classes.bloc} aria-labelledby="aller-plus-loin">
      <h2 id="aller-plus-loin" className={classes.titre}>
        Aller plus loin
      </h2>
      <div className={classes.actions}>
        {actions.map(({ href, icone: Icone, titre, description }) => (
          <Link key={href} href={href} className={classes.action}>
            <span className={classes.icone} aria-hidden="true">
              <Icone />
            </span>
            <span className={classes.texte}>
              <span className={classes.libelle}>{titre}</span>
              <span className={classes.description}>{description}</span>
            </span>
            <ArrowRight className={classes.fleche} aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  );
};
