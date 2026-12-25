"use client";

import { useClickOutside } from "@mantine/hooks";
import { Check, ChevronDown, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import classes from "./MultiSelectFilter.module.css";

export type MultiSelectFilterOption = {
  /** Valeur écrite dans l'URL (`?groupe=SOC&groupe=EPR`). */
  value: string;
  /** Libellé affiché et cherché. */
  label: string;
  /** Nombre d'éléments correspondants, affiché à droite de l'option. */
  count?: number;
};

export type MultiSelectFilterProps = {
  /** Nom du filtre (« Groupes politiques »), lu par les lecteurs d'écran. */
  label: string;
  /** Options proposées. */
  options: MultiSelectFilterOption[];
  /** Valeurs choisies (contrôlées : l'écran les lit et les écrit dans l'URL). */
  value: string[];
  onChange: (value: string[]) => void;
  /** Texte du bouton quand rien n'est choisi (« Tous les secteurs »). */
  placeholder?: string;
  /** Ce qu'on compte quand plusieurs options sont choisies (« 3 secteurs »). */
  plural?: string;
  /** Nombre maximal de valeurs choisies. */
  maxValues?: number;
  /** Annonce du nombre d'éléments choisis (« 2 groupes choisis »). */
  countLabel?: (count: number) => string;
  disabled?: boolean;
};

/** Au-delà, la liste porte un champ de recherche, comme dans apps/web. */
const SANS_RECHERCHE = 8;

const numberFormat = new Intl.NumberFormat("fr-FR");

/** « Aucun élément choisi », « 1 élément choisi », « 3 éléments choisis ». */
const defaultCountLabel = (count: number) =>
  count === 0
    ? "Aucun élément choisi"
    : `${count} élément${count > 1 ? "s" : ""} choisi${count > 1 ? "s" : ""}`;

/** Ignore la casse et les accents : « ecologiste » trouve « Écologiste ». */
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/**
 * Filtre à choix multiple : un bouton de la taille d'une liste déroulante ouvre une liste de cases
 * à cocher, avec une recherche (insensible aux accents) au-delà de huit choix. Échap ou un clic
 * dehors la ferme. Le nombre de choix décrit le bouton et s'annonce quand il change ; une limite
 * (`maxValues`) est annoncée, et signalée quand elle est atteinte. Reprend l'aspect de
 * `components/MultiSelectFilter.tsx` de apps/web.
 */
export const MultiSelectFilter = ({
  label,
  options,
  value,
  onChange,
  placeholder = "Filtrer…",
  plural = "choix",
  maxValues,
  countLabel = defaultCountLabel,
  disabled = false,
}: MultiSelectFilterProps) => {
  const [opened, setOpened] = useState(false);
  const [search, setSearch] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = () => {
    setOpened(false);
    setSearch("");
  };
  const root = useClickOutside<HTMLDivElement>(close);

  const atteinte = maxValues !== undefined && value.length >= maxValues;
  const limite =
    maxValues === undefined
      ? null
      : atteinte
        ? `Limite de ${maxValues} choix atteinte.`
        : `${maxValues} choix au maximum.`;
  const announcement = [countLabel(value.length), limite].filter(Boolean).join(". ");

  const query = normalize(search);
  const found = options.filter((option) => normalize(option.label).includes(query));
  const premier = value[0];
  const resume =
    value.length === 1
      ? (options.find((option) => option.value === premier)?.label ?? premier)
      : `${value.length} ${plural}`;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Échap, reçu des contrôles contenus
    <div
      ref={root}
      className={classes.root}
      onKeyDown={(event) => {
        // Échap ferme la liste, pas le tiroir de filtres qui la contient.
        if (event.key !== "Escape" || !opened) return;
        event.stopPropagation();
        close();
        trigger.current?.focus();
      }}
      onBlur={(event) => {
        if (opened && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
          close();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={classes.trigger}
        aria-expanded={opened}
        aria-controls={opened ? id : undefined}
        aria-describedby={`${id}-choix`}
        disabled={disabled}
        onClick={() => (opened ? close() : setOpened(true))}
      >
        <span className="clair-visually-hidden">{label} : </span>
        {value.length === 0 ? (
          <span className={classes.texte}>{placeholder}</span>
        ) : (
          <>
            <span className={`${classes.count} clair-chiffres`} aria-hidden="true">
              {value.length}
            </span>
            <span className={classes.texte}>{resume}</span>
          </>
        )}
        <ChevronDown className={classes.chevron} aria-hidden="true" />
      </button>
      {value.length > 0 && !disabled ? (
        <button
          type="button"
          className={classes.clear}
          aria-label={`Tout désélectionner : ${label}`}
          onClick={() => {
            onChange([]);
            trigger.current?.focus();
          }}
        >
          <X aria-hidden="true" />
        </button>
      ) : null}
      <span id={`${id}-choix`} role="status" className="clair-visually-hidden">
        {announcement}
      </span>

      {opened ? (
        <fieldset id={id} className={classes.dropdown}>
          <legend className="clair-visually-hidden">{label}</legend>
          {options.length > SANS_RECHERCHE ? (
            <div className={classes.search}>
              <input
                type="text"
                aria-label={`Rechercher : ${label}`}
                placeholder="Rechercher..."
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
                // biome-ignore lint/a11y/noAutofocus: la personne vient d'ouvrir cette liste
                autoFocus
              />
            </div>
          ) : null}
          <div className={classes.options}>
            {found.length === 0 ? <p className={classes.empty}>Aucun résultat</p> : null}
            {found.map((option) => {
              const checked = value.includes(option.value);
              return (
                <label key={option.value} className={classes.option}>
                  <input
                    type="checkbox"
                    className={classes.checkbox}
                    checked={checked}
                    disabled={atteinte && !checked}
                    onChange={() =>
                      onChange(
                        checked
                          ? value.filter((choisi) => choisi !== option.value)
                          : [...value, option.value],
                      )
                    }
                  />
                  <span className={classes.box} aria-hidden="true">
                    <Check />
                  </span>
                  <span className={classes.optionLabel}>{option.label}</span>
                  {option.count !== undefined ? (
                    <span className={`${classes.optionCount} clair-chiffres`}>
                      {numberFormat.format(option.count)}
                    </span>
                  ) : null}
                </label>
              );
            })}
          </div>
          {atteinte ? (
            <p className={classes.limite} aria-hidden="true">
              {limite}
            </p>
          ) : null}
        </fieldset>
      ) : null}
    </div>
  );
};
