"use client";

import type { InterventionScrutin } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { Gavel, Users } from "lucide-react";
import type { ReactNode } from "react";
import { TextePrise } from "../shared/fiche/TextePrise.tsx";
import { parlementaireHref } from "../shared/scrutins.ts";
import classes from "./Intervention.module.css";
import { fondDeGroupe } from "./pastille-groupe.ts";

/** Nom de l'orateur : le parlementaire relié, sinon le nom écrit au compte rendu. */
export const nomOrateur = (intervention: InterventionScrutin) => {
  const p = intervention.parlementaire;
  return p
    ? `${p.prenom} ${p.nom}`
    : [intervention.orateurPrenom, intervention.orateurNom].filter(Boolean).join(" ") ||
        "Orateur non identifié";
};

/** Natures nommées dans le fil : une « intervention », le cas courant, ne se signale pas. */
const NATURE_SIGNALEE: Record<string, string> = {
  question: "Question",
  reponse_gouvernement: "Réponse du Gouvernement",
  explication_vote: "Explication de vote",
};

type InterventionProps = {
  intervention: InterventionScrutin;
  chambre: string;
  /** Numéro de l'amendement que cette prise de parole défend, s'il y en a un. */
  defend?: string;
  /** Sous la défense d'un amendement : portrait plus petit, sans bulle, quatre lignes de texte. */
  encadree?: boolean;
  /** Liens placés sous le texte. */
  children?: ReactNode;
};

/**
 * Prise de parole en séance : portrait et orateur (lien vers sa fiche), groupe, nature et qualité,
 * puis l'extrait repliable dans une bulle. Une interruption est une réplique en retrait, la
 * présidence une ligne sans bulle (`PriseDeParole` de apps/web).
 */
export const Intervention = ({
  intervention,
  chambre,
  defend,
  encadree = false,
  children,
}: InterventionProps) => {
  const { Link } = useNavigation();
  const p = intervention.parlementaire;
  const nom = nomOrateur(intervention);
  const Nom = p ? (
    <Link href={parlementaireHref(chambre, p.slug)} className={classes.nom}>
      {nom}
    </Link>
  ) : (
    <span className={classes.nom}>{nom}</span>
  );
  if (intervention.estPresidence) {
    return (
      <article className={classes.prise} data-genre="presidence">
        <span className={classes.marteau} aria-hidden="true">
          <Gavel />
        </span>
        <div className={classes.corps}>
          <p className={classes.fauteuil}>
            <span className={classes.mot}>Présidence</span>
            <span aria-hidden="true"> · </span>
            {Nom}
          </p>
          <TextePrise prise={intervention} lignes={3} />
        </div>
      </article>
    );
  }
  const interruption = intervention.type === "interruption";
  const nature = encadree ? undefined : NATURE_SIGNALEE[intervention.type];
  return (
    <article
      className={classes.prise}
      data-encadree={encadree || undefined}
      data-genre={interruption ? "interruption" : undefined}
    >
      <span className={classes.portrait} aria-hidden="true">
        {p?.photoUrl ? <img src={p.photoUrl} alt="" loading="lazy" /> : <Users />}
      </span>
      <div className={classes.corps}>
        <p className={classes.orateur}>
          {Nom}
          {p?.groupe ? (
            <span className={classes.groupe} style={fondDeGroupe(p.groupe.couleur)}>
              {p.groupe.nom}
            </span>
          ) : intervention.orateurGroupe ? (
            <span className={classes.nature}>{intervention.orateurGroupe}</span>
          ) : null}
          {nature ? <span className={classes.nature}>{nature}</span> : null}
          {defend ? (
            <span className={classes.defense}>Défense de l'amendement n°{defend}</span>
          ) : null}
          {intervention.orateurQualite && !encadree && !interruption ? (
            <span className={classes.qualite}>{intervention.orateurQualite}</span>
          ) : null}
        </p>
        <div className={classes.bulle} data-defense={defend ? "" : undefined}>
          <TextePrise prise={intervention} lignes={encadree ? 4 : interruption ? 3 : undefined} />
        </div>
        {children}
      </div>
    </article>
  );
};
