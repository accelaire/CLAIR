"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import classes from "./PetitionFicheScreen.module.css";

/** Au-delà, le texte est replié. */
const LONGUEUR_REPLIEE = 1_400;

/**
 * Le texte entier d'une pétition, toujours dans le HTML (moteurs, lecteurs d'écran) : le repli n'est
 * qu'une hauteur maximale.
 */
export const TextePetition = ({ texte }: { texte: string }) => {
  const [ouvert, setOuvert] = useState(false);
  const id = useId();
  const long = texte.length > LONGUEUR_REPLIEE;
  return (
    <div>
      <div id={id} className={classes.texte} data-replie={(long && !ouvert) || undefined}>
        {texte.split("\n\n").map((paragraphe, rang) => (
          <p key={rang}>{paragraphe}</p>
        ))}
      </div>
      {long ? (
        <button
          type="button"
          className={classes.deplier}
          aria-expanded={ouvert}
          aria-controls={id}
          onClick={() => setOuvert((valeur) => !valeur)}
        >
          {ouvert ? "Réduire le texte" : "Lire tout le texte"}
          <ChevronDown aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
};
