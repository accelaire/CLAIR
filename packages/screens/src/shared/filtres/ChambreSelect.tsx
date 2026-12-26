"use client";

import type { Chambre, ChambreScrutin } from "@clair/data";
import { NativeSelect } from "@mantine/core";

const OPTIONS: { value: ChambreScrutin; label: string }[] = [
  { value: "assemblee", label: "Assemblée nationale" },
  { value: "senat", label: "Sénat" },
  { value: "congres", label: "Congrès du Parlement" },
];

type ChambreSelectProps<C extends ChambreScrutin> = {
  /** Chambre choisie ; `""` pour toutes (paramètre omis de l'URL). */
  value: C | "";
  onChange: (chambre: C | "") => void;
  /** Chambres proposées, dans l'ordre de la liste. */
  chambres: readonly C[];
  /** Premier choix, affiché quand aucune chambre n'est filtrée. */
  toutes?: string;
  className?: string;
};

/** Filtre par chambre dont les choix se règlent : les scrutins y ajoutent le Congrès. */
export const ChambreScrutinSelect = <C extends ChambreScrutin>({
  value,
  onChange,
  chambres,
  toutes = "Toutes les chambres",
  className,
}: ChambreSelectProps<C>) => (
  <NativeSelect
    label="Chambre"
    className={className}
    value={value}
    onChange={(event) => {
      const choix = event.currentTarget.value;
      onChange(chambres.find((chambre) => chambre === choix) ?? "");
    }}
    data={[
      { value: "", label: toutes },
      ...OPTIONS.filter((option) => chambres.some((chambre) => chambre === option.value)),
    ]}
  />
);

const DEUX_CHAMBRES: readonly Chambre[] = ["assemblee", "senat"];

/** Filtre par chambre des listes : la même liste déroulante native que dans apps/web. */
export const ChambreSelect = (props: Omit<ChambreSelectProps<Chambre>, "chambres">) => (
  <ChambreScrutinSelect {...props} chambres={DEUX_CHAMBRES} />
);
