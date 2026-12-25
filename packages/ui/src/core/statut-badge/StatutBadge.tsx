import { Badge, type BadgeTone } from "../badge/Badge.tsx";
import { STATUTS, type Statut } from "./statuts.ts";

export type StatutBadgeProps = {
  statut: Statut;
  /** Libellé plus précis que celui du statut (« Irrecevable (art. 40) »), ton inchangé. */
  label?: string;
  size?: "sm" | "md";
  /**
   * Ce que qualifie le statut. L'état d'un dossier a ses propres tons, ceux de apps/web : en cours
   * en ambre, adopté en bleu (le vert reste à la loi promulguée), fusionné en violet.
   */
  objet?: "vote" | "dossier";
};

const TONS_DOSSIER: Partial<Record<Statut, BadgeTone>> = {
  en_cours: "avertissement",
  adopte: "info",
  fusionne: "violet",
};

/**
 * Statut législatif : sort d'un scrutin ou d'un amendement, état d'un dossier. Le ton vient du
 * mapping central `STATUTS` ; le libellé porte toujours l'information (jamais la couleur seule).
 * Pour une valeur brute de l'API, passer par `parseStatut`.
 * Remplace `AmendementSortBadge` et les classes `.badge-*` de statut de apps/web.
 */
export const StatutBadge = ({ statut, label, size = "md", objet = "vote" }: StatutBadgeProps) => {
  const definition = STATUTS[statut];
  const tone = (objet === "dossier" ? TONS_DOSSIER[statut] : undefined) ?? definition.tone;
  return (
    <Badge tone={tone} size={size}>
      {label ?? definition.label}
    </Badge>
  );
};
