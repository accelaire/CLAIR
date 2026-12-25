"use client";

import type { SujetVoteEtape } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { PastilleSort } from "../pastille/Pastille.tsx";
import { scrutinHref } from "../scrutins.ts";
import classes from "./VotesDeLEtape.module.css";

type VotesDeLEtapeProps = {
  scrutins: SujetVoteEtape[];
  /** Date lisible de l'étape, pour distinguer les boutons aux lecteurs d'écran. */
  date: string;
  /** Contenu de la ligne, à gauche du bouton ; sans lui, le parent place le bouton et la liste. */
  children?: ReactNode;
};

/**
 * Ligne d'une étape du parcours (séance ou réunion) et ses votes, repliés derrière un bouton
 * « N votes » (`aria-expanded`), comme `ParcoursParlementaire.tsx` de apps/web : un texte
 * budgétaire compte des centaines de votes. Pas de bouton si l'étape n'a aucun vote.
 */
export const VotesDeLEtape = ({ scrutins, date, children }: VotesDeLEtapeProps) => {
  const { Link } = useNavigation();
  const [ouvert, setOuvert] = useState(false);
  const id = useId();
  const nombre = scrutins.length;
  if (nombre === 0 && !children) return null;
  const bouton =
    nombre > 0 ? (
      <button
        type="button"
        className={classes.bascule}
        aria-expanded={ouvert}
        aria-controls={id}
        onClick={() => setOuvert((valeur) => !valeur)}
      >
        {nombre} vote{nombre > 1 ? "s" : ""}
        <span className="clair-visually-hidden"> de l'étape du {date}</span>
        <ChevronDown className={classes.chevron} data-ouvert={ouvert} aria-hidden="true" />
      </button>
    ) : null;
  return (
    <>
      {children ? (
        <div className={classes.ligne}>
          {children}
          {bouton}
        </div>
      ) : (
        bouton
      )}
      {nombre > 0 ? (
        <ul id={id} hidden={!ouvert} className={classes.votes}>
          {scrutins.map((scrutin) => (
            <li key={scrutin.id}>
              <Link href={scrutinHref(scrutin)} className={classes.vote}>
                <PastilleSort sort={scrutin.sort} taille="sm" />
                <span className="clair-visually-hidden">Scrutin n° {scrutin.numero} : </span>
                <span className={classes.titre}>{scrutin.titre}</span>
                <span className={`${classes.voix} clair-chiffres`}>
                  {scrutin.nombrePour}
                  <span className="clair-visually-hidden"> pour</span> / {scrutin.nombreContre}
                  <span className="clair-visually-hidden"> contre</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
};
