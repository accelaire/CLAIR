import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import classes from "./Bascule.module.css";

/**
 * Bouton qui ouvre et ferme un bloc : il porte le titre du bloc, et sa zone de clic couvre tout
 * l'en-tête (l'élément parent en `position: relative`).
 */
export const Bascule = ({
  ouvert,
  controle,
  onBascule,
  className,
  children,
}: {
  ouvert: boolean;
  /** `id` du contenu ouvert ; absent tant qu'il n'est pas dans la page. */
  controle?: string;
  onBascule: () => void;
  className?: string;
  children: ReactNode;
}) => (
  <button
    type="button"
    className={className ? `${classes.bouton} ${className}` : classes.bouton}
    aria-expanded={ouvert}
    aria-controls={controle}
    onClick={onBascule}
  >
    {children}
  </button>
);

/** Chevron d'un bloc, retourné quand le bloc est ouvert. */
export const ChevronBascule = ({ ouvert }: { ouvert: boolean }) => (
  <ChevronDown className={classes.chevron} data-ouvert={ouvert || undefined} aria-hidden="true" />
);
