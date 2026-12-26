"use client";

import { useId, useState } from "react";
import { BoutonDeplier } from "./BoutonDeplier.tsx";
import classes from "./ExpandableText.module.css";

export type ExpandableTextProps = {
  /** Texte complet (les retours à la ligne sont conservés). */
  children: string;
  /** Nombre de caractères affichés replié ; au-delà, le bouton « Lire la suite » apparaît. */
  maxLength?: number;
  /** Texte déplié au premier rendu. */
  defaultExpanded?: boolean;
  expandLabel?: string;
  collapseLabel?: string;
};

/** Coupe le texte au dernier mot entier avant `maxLength`. */
const truncate = (text: string, maxLength: number) => {
  const cut = text.slice(0, maxLength);
  const lastSpace = cut.search(/\s\S*$/);
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd();
};

/**
 * Texte long replié, avec un bouton « Lire la suite » / « Réduire » (`aria-expanded`,
 * `aria-controls`). Un texte court s'affiche entier, sans bouton. La coupe se fait au nombre
 * de caractères : le rendu est identique côté serveur et côté navigateur.
 * Remplace `ExpandableText` de apps/web (qui chargeait lui-même la suite du texte).
 */
export const ExpandableText = ({
  children,
  maxLength = 280,
  defaultExpanded = false,
  expandLabel,
  collapseLabel,
}: ExpandableTextProps) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const id = useId();
  const text = children.trim();
  const long = text.length > maxLength;

  if (!long) {
    return <p className={classes.text}>{text}</p>;
  }

  return (
    <div className={classes.root}>
      <p id={id} className={classes.text}>
        {expanded ? text : `${truncate(text, maxLength)}…`}
      </p>
      <BoutonDeplier
        deplie={expanded}
        controle={id}
        onBascule={() => setExpanded((value) => !value)}
        lireLaSuite={expandLabel}
        reduire={collapseLabel}
      />
    </div>
  );
};
