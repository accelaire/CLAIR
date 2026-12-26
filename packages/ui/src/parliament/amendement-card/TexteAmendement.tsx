"use client";

import type { RenvoiDispositif } from "@clair/data";
import { useId, useState } from "react";
import { BoutonDeplier } from "../../core/expandable-text/BoutonDeplier.tsx";
import classes from "./TexteAmendement.module.css";
import {
  longueurSegments,
  type SegmentTexte,
  segmenterTexteAmendement,
  tronquerSegments,
} from "./texte-amendement.ts";

export type TexteAmendementProps = {
  /** Le texte tel que l'API le renvoie (dispositif ou exposé sommaire, HTML de la source accepté). */
  texte: string;
  /** Renvois au droit en vigueur, en positions dans `texte`. */
  renvois?: readonly RenvoiDispositif[];
  /** Caractères affichés replié ; au-delà, le bouton « Lire la suite » apparaît. */
  maxLength?: number;
  /**
   * Repli piloté par la carte : `true` coupe le texte à trois lignes, `false` le montre entier.
   * Le bouton est alors celui de la carte.
   */
  replie?: boolean;
  /** Bulle des liens : la date de la version liée, qui dépend du texte. */
  titreLien?: string;
  /** Texte déjà propre (résumé IA) : ni balise ni entité à retirer. */
  brut?: boolean;
};

const TITRE_LIEN = "Sur Légifrance, dans la version en vigueur au dépôt de l'amendement";

const Passages = ({
  segments,
  titreLien,
}: {
  segments: readonly SegmentTexte[];
  titreLien: string;
}) =>
  segments.map((segment, index) =>
    segment.renvoi ? (
      <a
        key={index}
        href={segment.renvoi.url}
        target="_blank"
        rel="noopener noreferrer"
        title={titreLien}
        className={classes.lien}
      >
        {segment.texte}
        <span className="clair-visually-hidden"> (Légifrance, nouvel onglet)</span>
      </a>
    ) : (
      <span key={index}>{segment.texte}</span>
    ),
  );

/**
 * Texte d'un amendement, rendu en texte (jamais en HTML injecté), retours à la ligne gardés.
 * Les articles et textes de loi cités (`renvois`) mènent à Légifrance, dans la
 * version en vigueur au dépôt. Un texte long est replié, avec « Lire la suite » (`aria-expanded`).
 * Reprend `TexteAmendement` de apps/web.
 */
export const TexteAmendement = ({
  texte,
  renvois,
  maxLength = 280,
  replie,
  titreLien = TITRE_LIEN,
  brut,
}: TexteAmendementProps) => {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const segments = segmenterTexteAmendement(texte, renvois, { brut });
  const long = longueurSegments(segments) > maxLength;

  if (replie !== undefined) {
    // Replié, les lignes vides sont retirées : elles prendraient la place du texte.
    const visibles = replie
      ? segments.map((segment) => ({ ...segment, texte: segment.texte.replace(/\n{2,}/g, "\n") }))
      : segments;
    return (
      <p className={classes.texteCarte} data-replie={replie || undefined}>
        <Passages segments={visibles} titreLien={titreLien} />
      </p>
    );
  }

  if (!long) {
    return (
      <p className={classes.text}>
        <Passages segments={segments} titreLien={titreLien} />
      </p>
    );
  }

  return (
    <div className={classes.root}>
      <p id={id} className={classes.text}>
        {expanded ? (
          <Passages segments={segments} titreLien={titreLien} />
        ) : (
          <>
            <Passages segments={tronquerSegments(segments, maxLength)} titreLien={titreLien} />…
          </>
        )}
      </p>
      <BoutonDeplier
        deplie={expanded}
        controle={id}
        onBascule={() => setExpanded((value) => !value)}
      />
    </div>
  );
};
