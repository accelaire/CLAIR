"use client";

import { DateRangePicker, FilterBar } from "@clair/ui";
import { NativeSelect } from "@mantine/core";
import type { ReactNode } from "react";
import { ChambreSelect } from "../shared/filtres/ChambreSelect.tsx";
import classes from "./Onglets.module.css";
import type { ParlementaireFicheFiltres, VueFiche } from "./params.ts";

/** Ce que chaque onglet paginé reçoit de l'écran. */
export type OngletProps = {
  /** Chemin de l'API et des pages (`/deputes`, `/senateurs`). */
  chemin: string;
  slug: string;
  filtres: ParlementaireFicheFiltres;
  /** Change les filtres de l'onglet (retour à la première page, URL mise à jour). */
  changer: (changement: Partial<ParlementaireFicheFiltres>) => void;
  pageHref: (page: number) => string;
  /** Début du premier mandat (AAAA-MM-JJ) : borne du calendrier. */
  dateMin?: string;
  /** Élu passé par l'Assemblée et par le Sénat : le filtre de chambre est proposé. */
  deuxChambres?: boolean;
};

const VUES: Array<{ valeur: VueFiche; libelle: string }> = [
  { valeur: "dossier", libelle: "Par dossier" },
  { valeur: "chrono", libelle: "Chronologique" },
];

/** Bascule entre les listes rangées par dossier et la liste chronologique. */
export const BasculeVue = ({
  value,
  onChange,
}: {
  value: VueFiche;
  onChange: (vue: VueFiche) => void;
}) => (
  <fieldset className={classes.vues}>
    <legend className="clair-visually-hidden">Présentation</legend>
    {VUES.map((vue) => (
      <label key={vue.valeur} className={classes.vue}>
        <input
          type="radio"
          name="vue"
          className="clair-visually-hidden"
          checked={value === vue.valeur}
          onChange={() => onChange(vue.valeur)}
        />
        {vue.libelle}
      </label>
    ))}
  </fieldset>
);

/** Liste déroulante native d'une barre de filtres ; `label` reste lu, sans s'afficher. */
export const FiltreListe = <T extends string>({
  label,
  value,
  options,
  onChange,
  compact = false,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string; disabled?: boolean }>;
  onChange: (value: T) => void;
  /** Menu en 14 px, avec la flèche du navigateur, comme celui des interventions d'apps/web. */
  compact?: boolean;
}) => (
  <NativeSelect
    className={compact ? classes.compact : undefined}
    label={label}
    value={value}
    data={[...options]}
    onChange={(event) => {
      const choix = options.find((option) => option.value === event.currentTarget.value);
      if (choix) onChange(choix.value);
    }}
  />
);

/**
 * Barre de filtres d'un onglet : bascule de vue, filtres propres à la liste, période et, pour un
 * élu passé par les deux chambres, chambre (`FiltreChambre` d'apps/web ; ailleurs, elle n'aurait
 * qu'une réponse possible). `actifs` : nombre de filtres propres à la liste en cours.
 */
export const FiltresOnglet = ({
  filtres,
  changer,
  dateMin,
  deuxChambres = false,
  avecVue = false,
  actifs,
  effacer,
  avant,
  children,
}: Pick<OngletProps, "filtres" | "changer" | "dateMin" | "deuxChambres"> & {
  avecVue?: boolean;
  actifs: number;
  /** Valeurs par défaut des filtres propres à la liste. */
  effacer: Partial<ParlementaireFicheFiltres>;
  /** Filtre placé avant la période. */
  avant?: ReactNode;
  children?: ReactNode;
}) => (
  <FilterBar
    search={
      avecVue ? <BasculeVue value={filtres.vue} onChange={(vue) => changer({ vue })} /> : undefined
    }
    activeCount={actifs + (filtres.dateFrom || filtres.dateTo ? 1 : 0) + (filtres.chambre ? 1 : 0)}
    onReset={() => changer({ ...effacer, dateFrom: "", dateTo: "", chambre: "" })}
  >
    {avant}
    <DateRangePicker
      label="Période"
      placeholder="Filtrer par période"
      value={{ from: filtres.dateFrom || null, to: filtres.dateTo || null }}
      minDate={dateMin}
      onChange={({ from, to }) => changer({ dateFrom: from ?? "", dateTo: to ?? "" })}
    />
    {deuxChambres ? (
      <ChambreSelect
        toutes="Les deux chambres"
        value={filtres.chambre}
        onChange={(chambre) => changer({ chambre })}
      />
    ) : null}
    {children}
  </FilterBar>
);
