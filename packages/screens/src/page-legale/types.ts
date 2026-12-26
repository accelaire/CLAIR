import type { Block } from "../shared/rich-text/rich-text.ts";

export type LegalSection = {
  /** Ancre de la section. */
  id: string;
  title: string;
  /** Écart entre les blocs, 16 px par défaut. */
  ecart?: "serre" | "large";
  blocks: readonly Block[];
};

/** Contenu d'une page légale : titre, date de mise à jour et sections titrées. */
export type LegalPage = {
  title: string;
  /** Mois de la dernière mise à jour, tel qu'affiché (« janvier 2026 »). */
  updatedAt: string;
  sections: readonly LegalSection[];
};
