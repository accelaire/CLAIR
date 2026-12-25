import type { LucideIcon } from "lucide-react";
import { type ReactNode, useId } from "react";
import classes from "./Panneau.module.css";

export type PanneauProps = {
  titre: string;
  icone?: LucideIcon;
  /** Nombre d'éléments, entre parenthèses après le titre. */
  compte?: ReactNode;
  /** Phrase sous le titre, dans l'en-tête. */
  mention?: string;
  /** Menus de l'en-tête (voir `MenuPanneau`), à droite du titre dès 640 px. */
  filtres?: ReactNode;
  children: ReactNode;
};

/** Carte à en-tête séparé par un trait : dossiers, scrutins et groupes des fiches, comme apps/web. */
export const Panneau = ({
  titre,
  icone: Icone,
  compte,
  mention,
  filtres,
  children,
}: PanneauProps) => {
  const id = useId();
  return (
    <section className={classes.panneau} aria-labelledby={id}>
      <div className={classes.entete}>
        <div>
          <h2 id={id} className={classes.titre}>
            {Icone ? <Icone aria-hidden="true" /> : null}
            {titre}
            {compte !== undefined ? <span className={classes.compte}> ({compte})</span> : null}
          </h2>
          {mention ? <p className={classes.mention}>{mention}</p> : null}
        </div>
        {filtres ? <div className={classes.filtres}>{filtres}</div> : null}
      </div>
      {children}
    </section>
  );
};

export type MenuPanneauProps<V extends string> = {
  label: string;
  value: V;
  options: readonly { value: V; label: string }[];
  onChange: (valeur: V) => void;
};

/** Petite liste déroulante native d'un en-tête de panneau. */
export const MenuPanneau = <V extends string>({
  label,
  value,
  options,
  onChange,
}: MenuPanneauProps<V>) => (
  <select
    className={classes.menu}
    aria-label={label}
    value={value}
    onChange={(event) => {
      const choix = options.find((option) => option.value === event.currentTarget.value);
      if (choix) onChange(choix.value);
    }}
  >
    {options.map((option) => (
      <option key={option.value} value={option.value}>
        {option.label}
      </option>
    ))}
  </select>
);
