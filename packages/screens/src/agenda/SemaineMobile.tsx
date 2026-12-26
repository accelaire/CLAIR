import type { AgendaReunion } from "@clair/data";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import classes from "./CalendrierDuMois.module.css";
import { chambresDuJour, marquesDuJour } from "./CalendrierDuMois.tsx";
import { decalerJour, estAnnulee } from "./lecture.ts";

const LETTRES = ["L", "M", "M", "J", "V", "S", "D"];

const nomDuJour = (jour: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${jour}T12:00:00Z`));

/** Le lundi de la semaine d'un jour. */
const lundi = (jour: string) =>
  decalerJour(jour, -((new Date(`${jour}T12:00:00Z`).getUTCDay() + 6) % 7));

/**
 * La semaine du jour choisi, en bande, pour le téléphone : le mois entier prenait tout le premier
 * écran et repoussait la journée sous la ligne de flottaison. Le mois reste à un appui.
 */
export const SemaineMobile = ({
  selection,
  reunionsParJour,
  aujourdhui,
  onSelect,
  moisOuvert,
  idMois,
  onMois,
}: {
  /** Jour choisi, `YYYY-MM-DD`, ou vide. */
  selection: string;
  reunionsParJour: Record<string, AgendaReunion[]>;
  aujourdhui: string;
  onSelect: (jour: string) => void;
  moisOuvert: boolean;
  /** `id` du calendrier que « Voir le mois » montre. */
  idMois: string;
  onMois: () => void;
}) => {
  const reference = selection || aujourdhui;
  const debut = lundi(reference);
  const jours = LETTRES.map((lettre, index) => ({ lettre, jour: decalerJour(debut, index) }));
  return (
    <div className={classes.bande}>
      <div className={classes.semaine}>
        <button
          type="button"
          className={classes.fleche}
          aria-label="Semaine précédente"
          onClick={() => onSelect(decalerJour(reference, -7))}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
        <div className={classes.jours}>
          {jours.map(({ lettre, jour }, index) => {
            const actives = (reunionsParJour[jour] ?? []).filter((r) => !estAnnulee(r));
            const nombre = actives.length;
            return (
              <button
                key={jour}
                type="button"
                className={classes.jourBande}
                data-weekend={index >= 5 || undefined}
                aria-pressed={jour === selection}
                aria-current={jour === aujourdhui ? "date" : undefined}
                aria-label={`${nomDuJour(jour)}, ${
                  nombre > 0 ? `${nombre} réunion${nombre > 1 ? "s" : ""}` : "aucune réunion"
                }`}
                onClick={() => onSelect(jour)}
              >
                <span className={classes.lettre} data-lettre={lettre} />
                <span className={classes.numero}>{Number(jour.slice(8))}</span>
                <span className={classes.marquesBande}>
                  {marquesDuJour(chambresDuJour(actives))}
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className={classes.fleche}
          aria-label="Semaine suivante"
          onClick={() => onSelect(decalerJour(reference, 7))}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
      <button
        type="button"
        className={classes.bascule}
        aria-expanded={moisOuvert}
        aria-controls={idMois}
        onClick={onMois}
      >
        <CalendarDays aria-hidden="true" />
        {moisOuvert ? "Masquer le mois" : "Voir le mois"}
        <ChevronDown className={classes.chevron} aria-hidden="true" />
      </button>
    </div>
  );
};
