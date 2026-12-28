"use client";

import type { AuditionsDuMembre } from "@clair/data";
import { Aide, useNavigation } from "@clair/ui";
import { jourAParis, pointsDeLOrdreDuJour, titreDeReunion } from "../../agenda/lecture.ts";
import { dateLongue, nombre } from "../gouvernements/gouvernements.ts";
import { LigneSources, SOURCE_ASSEMBLEE, SOURCE_SENAT } from "../gouvernements/LigneSources.tsx";
import classes from "./ListeAuditions.module.css";

const METHODOLOGIE = "/methodologie#agenda";
const CHAMBRES = { assemblee: "Assemblée nationale", senat: "Sénat" } as const;

/** Mots en minuscules, sans accents ni ponctuation, entourés d'espaces : comparés mot entier. */
const enMots = (texte: string) =>
  ` ${texte
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

/**
 * Le point de l'ordre du jour qui nomme la personne : une réunion en entend souvent plusieurs, et
 * son premier point peut concerner quelqu'un d'autre. À défaut, le premier point.
 */
export const pointQuiNomme = (
  ordreDuJour: string | null,
  { prenom, nom }: { prenom: string; nom: string },
): string | undefined => {
  const points = pointsDeLOrdreDuJour(ordreDuJour);
  const cherche = enMots(`${prenom} ${nom}`);
  return points.find((point) => enMots(point).includes(cherche)) ?? points[0];
};

/**
 * Onglet « Auditions » d'une fiche ou de la page d'un membre du Gouvernement, des plus récentes
 * aux plus anciennes (reprise d'`auditions-membre.tsx`, apps/web).
 */
export const ListeAuditions = ({ reponse }: { reponse: AuditionsDuMembre }) => {
  const { Link } = useNavigation();
  const { auditions, total, membre } = reponse.data;
  return (
    <div>
      <div className={classes.entete}>
        <p className={classes.total}>
          {nombre(total, "audition")} au Parlement
          <Aide label="auditions au Parlement" learnMoreHref={METHODOLOGIE}>
            Réunions de commission, de mission ou de délégation où ce membre du Gouvernement a été
            entendu, repérées par CLAIR dans l'ordre du jour : son prénom et son nom y figurent
            pendant qu'il occupait un poste.
            {reponse.depuis
              ? ` L'agenda ne remonte qu'au ${dateLongue(reponse.depuis)} : rien n'est connu avant.`
              : null}
          </Aide>
        </p>
        <LigneSources sources={[SOURCE_ASSEMBLEE, SOURCE_SENAT]} methodologie={METHODOLOGIE} />
      </div>
      <ul className={classes.liste}>
        {auditions.map(({ reunion, poste }) => {
          const annulee = reunion.etat === "annule";
          const point = pointQuiNomme(reunion.odjResume, membre);
          return (
            <li key={reunion.uid} className={classes.audition}>
              <Link
                href={`/reunions/${encodeURIComponent(reunion.uid)}`}
                className={classes.reunion}
                data-annulee={annulee || undefined}
              >
                {titreDeReunion({ type: reunion.type, commission: reunion.organe })}
              </Link>
              {point ? <span className={classes.point}>{point}</span> : null}
              <span className={classes.precisions}>
                {dateLongue(jourAParis(reunion.dateDebut))} · {CHAMBRES[reunion.chambre]} ·{" "}
                {poste.intituleCourt ?? poste.qualite}
                {annulee ? " · annulée" : null}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
