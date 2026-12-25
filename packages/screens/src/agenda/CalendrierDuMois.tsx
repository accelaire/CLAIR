"use client";

import type { AgendaEvenement, AgendaReunion } from "@clair/data";
import { type CalendrierJour, CalendrierMois } from "@clair/ui";
import classes from "./CalendrierDuMois.module.css";
import { chambreDeReunion, jourDe, joursCouverts, libelleDateEvenement } from "./evenements.ts";
import { estAnnulee } from "./lecture.ts";
import { ICONE_EVENEMENT } from "./RepereCard.tsx";
import tons from "./tons.module.css";

const nomDuJour = (jour: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${jour}T12:00:00Z`));

const CHAMBRES = ["assemblee", "senat"] as const;

/** Les chambres qui siègent un jour : le nombre de réunions disait peu, qui siège dit où regarder. */
export const chambresDuJour = (reunions: readonly AgendaReunion[]) =>
  CHAMBRES.filter((chambre) => reunions.some((r) => chambreDeReunion(r) === chambre));

/** Une pastille par chambre, aux couleurs de leurs badges. */
export const marquesDuJour = (chambres: readonly (typeof CHAMBRES)[number][]) =>
  chambres.map((chambre) => (
    <span key={chambre} className={classes.pastille} data-chambre={chambre} />
  ));

export type CalendrierDuMoisProps = {
  /** Mois affiché, `YYYY-MM`. */
  mois: string;
  /** Réunions par jour `YYYY-MM-DD`. */
  reunionsParJour: Record<string, AgendaReunion[]>;
  evenements: AgendaEvenement[];
  /** Jours qui portent un acte du Gouvernement (nomination, projet de loi, 49.3, motion). */
  joursActes: ReadonlySet<string>;
  /** Jour choisi, `YYYY-MM-DD`, ou vide. */
  selection: string;
  aujourdhui: string;
  onSelect: (jour: string) => void;
  onMois: (ecart: number) => void;
};

/**
 * Calendrier d'un mois (`CalendrierMois`, sur `@mantine/dates`) : chaque jour est un bouton dont
 * le libellé dit le nombre de réunions, les événements et les actes du Gouvernement que montrent
 * ses marques. Les périodes (suspension, session) sont listées sous la grille.
 */
export const CalendrierDuMois = ({
  mois,
  reunionsParJour,
  evenements,
  joursActes,
  selection,
  aujourdhui,
  onSelect,
  onMois,
}: CalendrierDuMoisProps) => {
  const ponctuels = evenements.filter((e) => !e.dateFin);
  const periodes = evenements.filter((e) => e.dateFin);
  const enPeriode = new Set(periodes.flatMap((e) => joursCouverts(e)));

  const getJour = (cle: string): CalendrierJour => {
    const actives = (reunionsParJour[cle] ?? []).filter((r) => !estAnnulee(r));
    const nombre = actives.length;
    const duJour = ponctuels.filter((e) => jourDe(e.dateDebut) === cle);
    const acte = joursActes.has(cle);
    return {
      label: [
        nomDuJour(cle),
        nombre > 0 ? `${nombre} réunion${nombre > 1 ? "s" : ""}` : "aucune réunion",
        ...duJour.map((e) => e.titre),
        ...(acte ? ["Gouvernement"] : []),
      ].join(", "),
      periode: enPeriode.has(cle),
      marques: (
        <>
          {marquesDuJour(chambresDuJour(actives))}
          {duJour.map((e) => (
            <span key={e.id} className={`${classes.carre} ${tons.ton}`} data-ton={e.type} />
          ))}
          {acte ? (
            <span className={`${classes.carre} ${tons.ton}`} data-ton="gouvernement" />
          ) : null}
        </>
      ),
    };
  };

  /** Écart en mois entre deux `YYYY-MM`. */
  const ecart = (suivant: string) => {
    const [a1 = 0, m1 = 0] = mois.split("-").map(Number);
    const [a2 = 0, m2 = 0] = suivant.split("-").map(Number);
    return (a2 - a1) * 12 + (m2 - m1);
  };

  return (
    <div>
      <CalendrierMois
        mois={mois}
        onMoisChange={(suivant) => onMois(ecart(suivant))}
        selection={selection || null}
        aujourdhui={aujourdhui}
        onSelect={onSelect}
        getJour={getJour}
      />

      {periodes.length > 0 ? (
        <ul className={classes.periodes} aria-label="Périodes en cours ce mois-ci">
          {periodes.map((periode) => {
            const Icone = ICONE_EVENEMENT[periode.type];
            return (
              <li
                key={periode.id}
                className={`${classes.periode} ${tons.ton}`}
                data-ton={periode.type}
              >
                <Icone aria-hidden="true" />
                <span className={classes.periodeTexte}>
                  <span className={classes.periodeTitre}>{periode.titre}</span>
                  <span>{libelleDateEvenement(periode)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}

      <ul className={classes.legende} aria-label="Légende du calendrier">
        <li>
          <span className={classes.pastille} data-chambre="assemblee" aria-hidden="true" />
          Assemblée
        </li>
        <li>
          <span className={classes.pastille} data-chambre="senat" aria-hidden="true" />
          Sénat
        </li>
        {ponctuels.length > 0 ? (
          <li>
            <span
              className={`${classes.carre} ${tons.ton}`}
              data-ton="election"
              aria-hidden="true"
            />
            Événement
          </li>
        ) : null}
        {joursActes.size > 0 ? (
          <li>
            <span
              className={`${classes.carre} ${tons.ton}`}
              data-ton="gouvernement"
              aria-hidden="true"
            />
            Gouvernement
          </li>
        ) : null}
      </ul>
    </div>
  );
};
