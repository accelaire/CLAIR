"use client";

import type { GroupeOption } from "@clair/data";
import { type ChambreSwitchValue, couleurGroupe } from "@clair/ui";
import { ChevronDown } from "lucide-react";
import { type CSSProperties, type ReactNode, useId } from "react";
import classes from "./FiltresClassement.module.css";

/** Panneau « Filtres » des classements, déplié sur tous les écrans comme dans apps/web. */
export const PanneauFiltres = ({ label, children }: { label: string; children: ReactNode }) => (
  <section className={classes.panneau} aria-label={label}>
    <p className={classes.titre}>Filtres</p>
    <div className={classes.rangee}>{children}</div>
  </section>
);

/** Chambre et listes déroulantes : une rangée qui défile sur un écran étroit. */
export const ChoixDefilants = ({ children }: { children: ReactNode }) => (
  <div className={classes.choix}>{children}</div>
);

const CHAMBRES: { value: ChambreSwitchValue; label: string }[] = [
  { value: "", label: "Toutes" },
  { value: "assemblee", label: "Assemblée nationale" },
  { value: "senat", label: "Sénat" },
];

/** Choix de la chambre (`ChambreToggle` de apps/web), en boutons radio natifs. */
export const ChoixChambre = ({
  value,
  onChange,
}: {
  value: ChambreSwitchValue;
  onChange: (value: ChambreSwitchValue) => void;
}) => {
  const name = useId();
  return (
    <fieldset className={classes.chambres}>
      <legend className="clair-visually-hidden">Chambre</legend>
      {CHAMBRES.map((chambre) => (
        <label key={chambre.value} className={classes.chambre}>
          <input
            type="radio"
            name={name}
            className="clair-visually-hidden"
            checked={value === chambre.value}
            onChange={() => onChange(chambre.value)}
          />
          {chambre.label}
        </label>
      ))}
    </fieldset>
  );
};

/** Liste déroulante native de la barre (`SortSelect` de apps/web). */
export const ListeChoix = <T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) => (
  <span className={classes.liste}>
    <select
      aria-label={label}
      value={value}
      onChange={(event) => {
        const choisi = options.find((option) => option.value === event.currentTarget.value);
        if (choisi) onChange(choisi.value);
      }}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
    <ChevronDown aria-hidden="true" />
  </span>
);

/** Groupes politiques en pastilles, « Tous » en tête (premier choix). */
export const ChoixGroupe = ({
  value,
  groupes,
  onChange,
}: {
  value: string;
  groupes: GroupeOption[];
  onChange: (slug: string) => void;
}) => (
  <>
    <div className={classes.separateur} />
    <fieldset className={classes.groupes}>
      <legend className="clair-visually-hidden">Groupe politique</legend>
      <button
        type="button"
        className={classes.groupe}
        aria-pressed={!value}
        onClick={() => onChange("")}
      >
        Tous
      </button>
      {groupes.map((groupe) => (
        <button
          key={groupe.slug}
          type="button"
          className={classes.groupe}
          aria-pressed={value === groupe.slug}
          onClick={() => onChange(groupe.slug)}
        >
          <span
            className={classes.pastille}
            style={
              { "--groupe-couleur": couleurGroupe(groupe.nom, groupe.couleur) } as CSSProperties
            }
            aria-hidden="true"
          />
          {groupe.nom}
          {groupe.nomComplet && groupe.nomComplet !== groupe.nom ? (
            <span className="clair-visually-hidden">, {groupe.nomComplet}</span>
          ) : null}
        </button>
      ))}
    </fieldset>
  </>
);
