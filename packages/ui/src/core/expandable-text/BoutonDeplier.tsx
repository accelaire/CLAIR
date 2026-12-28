import { ChevronDown } from "lucide-react";
import classes from "./BoutonDeplier.module.css";

/** Bouton « Lire la suite » / « Réduire » d'un texte long replié. */
export const BoutonDeplier = ({
  deplie,
  controle,
  onBascule,
  lireLaSuite = "Lire la suite",
  reduire = "Réduire",
}: {
  deplie: boolean;
  /** `id` du texte. */
  controle: string;
  onBascule: () => void;
  lireLaSuite?: string;
  reduire?: string;
}) => (
  <button
    type="button"
    className={classes.toggle}
    aria-expanded={deplie}
    aria-controls={controle}
    onClick={onBascule}
  >
    {deplie ? reduire : lireLaSuite}
    <ChevronDown className={classes.chevron} aria-hidden="true" />
  </button>
);
