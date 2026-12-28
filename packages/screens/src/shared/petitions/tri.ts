/** Tris des listes de pétitions ; sans tri, les plus signées d'abord (ordre par défaut de l'API). */
export const TRIS_PETITIONS = ["etape", "date"] as const;
export type TriPetitions = (typeof TRIS_PETITIONS)[number];

export const OPTIONS_TRI_PETITIONS: { value: TriPetitions | ""; label: string }[] = [
  { value: "", label: "Les plus signées" },
  { value: "etape", label: "Étape la plus récente" },
  { value: "date", label: "Les plus récentes" },
];
