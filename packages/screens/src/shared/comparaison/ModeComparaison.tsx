"use client";

import { buildHref, ComparisonBar, type ComparisonItem } from "@clair/ui";
import { Check, GitCompareArrows, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { COMPARER_MAX } from "./comparer.ts";
import classes from "./ModeComparaison.module.css";

export type EtatComparaison = {
  actif: boolean;
  /** Slugs choisis, dans leur ordre. */
  choisis: string[];
  basculer: (slug: string) => void;
  retirer: (slug: string) => void;
  vider: () => void;
  ouvrir: () => void;
  quitter: () => void;
};

/**
 * Mode comparaison d'une liste. La sélection vit dans l'URL (`?compare=a,b`) ; le mode s'ouvre par
 * son bouton, par `?compare=true` (menu « Outils ») ou par une sélection. `demande` : le paramètre
 * tel que reçu ; `choisis` : les slugs connus qu'il nomme.
 */
export const useModeComparaison = (
  demande: string | string[] | undefined,
  choisis: string[],
  choisir: (slugs: string[]) => void,
): EtatComparaison => {
  const [ouvert, setOuvert] = useState(demande !== undefined);
  const retirer = (slug: string) => choisir(choisis.filter((choisi) => choisi !== slug));
  return {
    actif: ouvert || choisis.length > 0,
    choisis,
    basculer: (slug) => {
      if (choisis.includes(slug)) retirer(slug);
      else if (choisis.length < COMPARER_MAX) choisir([...choisis, slug]);
      setOuvert(true);
    },
    retirer,
    vider: () => {
      setOuvert(true);
      choisir([]);
    },
    ouvrir: () => setOuvert(true),
    quitter: () => {
      setOuvert(false);
      if (demande !== undefined) choisir([]);
    },
  };
};

/** Bouton qui ouvre ou quitte le mode comparaison d'une liste. */
export const BoutonComparaison = ({
  mode,
  libelle,
}: {
  mode: EtatComparaison;
  libelle: string;
}) => (
  <button
    type="button"
    className={classes.bouton}
    data-actif={mode.actif || undefined}
    onClick={mode.actif ? mode.quitter : mode.ouvrir}
  >
    {mode.actif ? <X aria-hidden="true" /> : <GitCompareArrows aria-hidden="true" />}
    {mode.actif ? "Quitter la comparaison" : libelle}
  </button>
);

/** Bandeau du mode comparaison : ce qu'il faut faire des cartes. */
export const BandeauComparaison = ({ pluriel }: { pluriel: string }) => (
  <p className={classes.bandeau}>
    <GitCompareArrows aria-hidden="true" />
    Mode comparaison actif — Cliquez sur les cartes pour sélectionner 2 à {COMPARER_MAX} {pluriel}
  </p>
);

/**
 * Carte à cocher du mode comparaison : un bouton à bascule, sans lien à l'intérieur. À quatre
 * choix, les autres cartes sont annoncées indisponibles.
 */
export const CarteACocher = ({
  mode,
  slug,
  accent = false,
  children,
}: {
  mode: EtatComparaison;
  slug: string;
  /** Carte mise en avant avant même d'être cochée (gouvernement en fonction). */
  accent?: boolean;
  children: ReactNode;
}) => {
  const coche = mode.choisis.includes(slug);
  return (
    <button
      type="button"
      className={classes.carte}
      data-accent={accent || undefined}
      aria-pressed={coche}
      aria-disabled={(!coche && mode.choisis.length >= COMPARER_MAX) || undefined}
      onClick={() => mode.basculer(slug)}
    >
      <span className={classes.coche} aria-hidden="true">
        {coche ? <Check /> : null}
      </span>
      {children}
    </button>
  );
};

/** Barre des éléments choisis, fixée en bas de l'écran, qui mène au comparateur. */
export const BarreComparaison = ({
  mode,
  chemin,
  noun,
  elements,
}: {
  mode: EtatComparaison;
  /** Page du comparateur (`/gouvernements/comparer`). */
  chemin: string;
  noun: [singulier: string, pluriel: string];
  elements: ComparisonItem[];
}) => (
  <ComparisonBar
    items={elements}
    max={COMPARER_MAX}
    noun={noun}
    compareHref={buildHref(chemin, { slugs: mode.choisis.join(",") })}
    onRemove={mode.retirer}
    onClear={mode.vider}
  />
);
