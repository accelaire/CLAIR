import { Badge } from "../../core/badge/Badge.tsx";
import { StatutBadge } from "../../core/statut-badge/StatutBadge.tsx";
import { parseStatut } from "../../core/statut-badge/statuts.ts";
import classes from "./AmendementCard.module.css";

/** Sort d'un amendement en pilule : le libellé de la source s'il se lit, celui du site sinon. */
export const SortAmendement = ({ sort: brut }: { sort: string | null | undefined }) => {
  const sort = brut?.trim();
  if (!sort) return null;
  const statut = parseStatut(sort);
  const libelle = !sort.includes("_") && sort !== sort.toLowerCase() ? sort : undefined;
  return (
    <span className={classes.sort} data-statut={statut ?? undefined}>
      {statut ? (
        <StatutBadge statut={statut} label={libelle} size="sm" />
      ) : (
        <Badge tone="neutre" size="sm">
          {sort}
        </Badge>
      )}
    </span>
  );
};
