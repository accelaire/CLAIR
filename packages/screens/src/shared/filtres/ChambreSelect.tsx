"use client";

import type { Chambre } from "@clair/data";
import { NativeSelect } from "@mantine/core";

type ChambreSelectProps = {
  /** Chambre choisie ; `""` pour les deux (paramètre omis de l'URL). */
  value: Chambre | "";
  onChange: (chambre: Chambre | "") => void;
  /** Premier choix, affiché quand aucune chambre n'est filtrée. */
  toutes?: string;
  className?: string;
};

/** Filtre par chambre des listes : la même liste déroulante native que dans apps/web. */
export const ChambreSelect = ({
  value,
  onChange,
  toutes = "Toutes les chambres",
  className,
}: ChambreSelectProps) => (
  <NativeSelect
    label="Chambre"
    className={className}
    value={value}
    onChange={(event) => {
      const choix = event.currentTarget.value;
      onChange(choix === "assemblee" || choix === "senat" ? choix : "");
    }}
    data={[
      { value: "", label: toutes },
      { value: "assemblee", label: "Assemblée nationale" },
      { value: "senat", label: "Sénat" },
    ]}
  />
);
