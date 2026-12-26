"use client";

import { useNavigation } from "@clair/ui";
import { ArrowLeft } from "lucide-react";
import classes from "./FilFiche.module.css";

export type FilFicheProps = {
  /** Pages parentes, de la liste à la plus proche (« Scrutins », « Jardins partagés »). */
  parents: Array<{ label: string; href: string }>;
  /** Page courante. */
  courant: string;
  /** Garde aussi les niveaux intermédiaires sur mobile (« Groupes / AN / … »). */
  complet?: boolean;
  /** Seule page parente gardée sur mobile : la liste, ou la plus proche de la page courante. */
  parentMobile?: "liste" | "proche";
};

/**
 * Fil d'une fiche, comme dans apps/web : bouton de retour, puis « Députés / Camille Exemple ». Le
 * retour suit l'historique du navigateur ; sans page précédente, il mène à la page parente.
 */
export const FilFiche = ({
  parents,
  courant,
  complet = false,
  parentMobile = "liste",
}: FilFicheProps) => {
  const { Link, navigate } = useNavigation();
  const retour = () => {
    if (window.history.length > 1) window.history.back();
    else navigate(parents.at(-1)?.href ?? "/");
  };
  return (
    <nav aria-label="Fil d'Ariane" className={classes.fil}>
      <button type="button" className={classes.retour} aria-label="Retour" onClick={retour}>
        <ArrowLeft aria-hidden="true" />
      </button>
      <ol
        className={classes.niveaux}
        data-complet={complet || undefined}
        data-parent-mobile={parentMobile}
      >
        {parents.map((parent) => (
          <li key={parent.href} className={classes.niveau}>
            <Link href={parent.href} className={classes.lien}>
              {parent.label}
            </Link>
            <span aria-hidden="true">/</span>
          </li>
        ))}
        <li className={classes.courant} aria-current="page">
          {courant}
        </li>
      </ol>
    </nav>
  );
};
