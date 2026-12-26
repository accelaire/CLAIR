"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { Children, type ReactNode, useId, useState } from "react";
import classes from "./ComprendreArticleScreen.module.css";

/**
 * Liste longue repliée : seuls les `visible` premiers éléments sont affichés, un bouton
 * (`aria-expanded`) déplie le reste. Reprend `SORTSList` de apps/web.
 */
export const CollapsibleList = ({
  visible,
  moreLabel,
  className,
  columns,
  ecart,
  children,
}: {
  visible: number;
  /** Libellé du bouton replié (« Voir 28 autres sorts »). */
  moreLabel: string;
  className?: string;
  columns: number;
  /** Écart entre les cartes, 16 px par défaut. */
  ecart?: "serre";
  children: ReactNode;
}) => {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const items = Children.toArray(children);
  const hidden = items.length - visible;
  return (
    <div>
      <ul id={listId} className={className} data-columns={columns} data-ecart={ecart}>
        {expanded ? items : items.slice(0, visible)}
      </ul>
      {hidden > 0 ? (
        <button
          type="button"
          className={classes.plus}
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          {expanded ? "Masquer" : moreLabel}
        </button>
      ) : null}
    </div>
  );
};
