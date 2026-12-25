"use client";

import type {
  AgendaEvenement,
  DirectsDuJour,
  HomepageReunion,
  HomepageUpcoming,
} from "@clair/data";
import { ErrorState, EVENEMENT_TYPES, LoadingState, useNavigation } from "@clair/ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { libelleDateEvenement } from "../agenda/evenements.ts";
import {
  estSansHoraire,
  natureDeReunion,
  pointsDeLOrdreDuJour,
  titreDeReunion,
} from "../agenda/lecture.ts";
import { ICONE_EVENEMENT } from "../agenda/RepereCard.tsx";
import tons from "../agenda/tons.module.css";
import { lienDuDirect, useDirects, useHeureCourante } from "../shared/reunions/directs.ts";
import {
  chambreDeReunion,
  heureDe,
  type JourDuPlanning,
  joursDuPlanning,
  reunionEnCours,
  reunionsVisibles,
} from "./agenda.ts";
import classes from "./ProchainementAuParlement.module.css";

/** Jours visibles d'un coup sur grand écran ; au-delà, des flèches font défiler. */
const JOURS_VISIBLES = 3;

const CHAMBRE = {
  assemblee: { court: "AN", long: "Assemblée nationale" },
  senat: { court: "Sénat", long: "Sénat" },
} as const;

/** Repère institutionnel, en carte dans un jour ou en puce dans les prochaines échéances. */
const Repere = ({
  evenement,
  href,
  puce = false,
}: {
  evenement: AgendaEvenement;
  href: string;
  puce?: boolean;
}) => {
  const { Link: RouterLink } = useNavigation();
  const Icone = ICONE_EVENEMENT[evenement.type];
  return (
    <RouterLink
      href={href}
      className={`${puce ? classes.puce : classes.repere} ${tons.ton}`}
      data-ton={evenement.type}
    >
      <span className={classes.repereIcone}>
        <Icone aria-hidden="true" />
      </span>
      <span className={classes.repereTexte}>
        <span className="clair-visually-hidden">{EVENEMENT_TYPES[evenement.type].label} : </span>
        <span className={classes.repereTitre}>{evenement.titre}</span>{" "}
        <span className={classes.repereDate}>{libelleDateEvenement(evenement)}</span>
      </span>
    </RouterLink>
  );
};

const Reunion = ({
  reunion,
  enCours,
  directs,
}: {
  reunion: HomepageReunion;
  enCours: boolean;
  directs: DirectsDuJour | undefined;
}) => {
  const { Link: RouterLink } = useNavigation();
  const chambre = chambreDeReunion(reunion);
  // Retransmise en ce moment par la chaîne de sa chambre ? (la carte entière est déjà un lien
  // vers la réunion : la mention reste un texte)
  const enDirect = enCours && lienDuDirect(reunion, chambre, directs) !== undefined;
  const journee = estSansHoraire(reunion);
  const point = pointsDeLOrdreDuJour(reunion.odjResume)[0];
  return (
    <li>
      <RouterLink
        href={`/reunions/${encodeURIComponent(reunion.uid)}`}
        className={classes.reunion}
        data-etat={enDirect ? "direct" : enCours ? "en-cours" : undefined}
      >
        <time
          className={classes.heure}
          dateTime={reunion.dateDebut}
          data-journee={journee || undefined}
        >
          {journee ? "Journée" : heureDe(reunion.dateDebut)}
        </time>
        <span className={classes.reunionCorps}>
          <span className={classes.badges}>
            {chambre ? (
              <span className={classes.badge} data-chambre={chambre}>
                <span aria-hidden="true">{CHAMBRE[chambre].court}</span>
                <span className="clair-visually-hidden">{CHAMBRE[chambre].long}</span>
              </span>
            ) : null}
            {enDirect ? (
              <span className={classes.direct}>
                <span className={classes.signal} aria-hidden="true" />
                En direct
              </span>
            ) : (
              <span className={classes.badge}>{natureDeReunion(reunion)}</span>
            )}
            {enCours && !enDirect ? <span className="clair-visually-hidden">En cours</span> : null}
          </span>
          <span className={classes.organe}>{titreDeReunion(reunion)}</span>
          {point ? <span className={classes.odj}>{point}</span> : null}
        </span>
      </RouterLink>
    </li>
  );
};

const Jour = ({
  jour,
  maintenant,
  directs,
}: {
  jour: JourDuPlanning;
  maintenant: Date | null;
  directs: DirectsDuJour | undefined;
}) => {
  const { Link: RouterLink } = useNavigation();
  const { visibles, restantes } = reunionsVisibles(jour.reunions, maintenant);
  const agendaDuJour = `/agenda?date=${jour.jour}`;
  return (
    <li className={classes.jour}>
      <h3 className={classes.jourTitre}>{jour.titre}</h3>
      {/* Les repères du jour en tête : ils donnent le cadre dans lequel se lisent les réunions. */}
      {jour.evenements.length > 0 ? (
        <ul className={classes.liste}>
          {jour.evenements.map((evenement) => (
            <li key={evenement.id}>
              <Repere evenement={evenement} href={agendaDuJour} />
            </li>
          ))}
        </ul>
      ) : null}
      {visibles.length > 0 ? (
        <ul className={classes.liste}>
          {visibles.map((reunion) => (
            <Reunion
              key={reunion.id}
              reunion={reunion}
              enCours={reunionEnCours(reunion, maintenant)}
              directs={directs}
            />
          ))}
        </ul>
      ) : jour.evenements.length === 0 ? (
        <p className={classes.terminees}>Les réunions du jour sont terminées.</p>
      ) : null}
      {restantes > 0 ? (
        <RouterLink href={agendaDuJour} className={classes.plus}>
          Afficher plus ({restantes})
          <span className="clair-visually-hidden"> : réunions du {jour.titre}</span>
        </RouterLink>
      ) : null}
    </li>
  );
};

/** Grandes échéances, même au-delà des jours affichés (les sénatoriales, à six semaines…). */
const Echeances = ({ echeances }: { echeances: AgendaEvenement[] }) =>
  echeances.length === 0 ? null : (
    <div className={classes.echeances}>
      <h3 className={classes.echeancesTitre}>Prochaines échéances</h3>
      <ul className={classes.echeancesListe}>
        {echeances.map((evenement) => (
          <li key={evenement.id}>
            <Repere
              evenement={evenement}
              href={`/agenda?date=${evenement.dateDebut.slice(0, 10)}`}
              puce
            />
          </li>
        ))}
      </ul>
    </div>
  );

/** Une ligne de jours, avec des flèches dès qu'il y en a plus que n'en montre l'écran. */
const Jours = ({
  nombre,
  suite,
  children,
}: {
  nombre: number;
  /** Sous les jours, dans le cadre où les flèches se centrent. */
  suite: ReactNode;
  children: ReactNode;
}) => {
  const liste = useRef<HTMLOListElement>(null);
  const [premier, setPremier] = useState(0);
  const allerA = (index: number) => {
    setPremier(index);
    const carte = liste.current?.children[index];
    if (!(carte instanceof HTMLElement)) return;
    const reduit = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    carte.closest("section")?.scrollTo({
      left: carte.offsetLeft - 16,
      behavior: reduit ? "auto" : "smooth",
    });
  };
  return (
    <div className={classes.carrousel}>
      {premier > 0 ? (
        <button
          type="button"
          className={classes.fleche}
          data-sens="precedent"
          aria-label="Jours précédents"
          onClick={() => allerA(premier - 1)}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
      ) : null}
      {premier + JOURS_VISIBLES < nombre ? (
        <button
          type="button"
          className={classes.fleche}
          data-sens="suivant"
          aria-label="Jours suivants"
          onClick={() => allerA(premier + 1)}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      ) : null}
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: zone défilante, atteignable au clavier pour la faire défiler (RGAA 12.13) */}
      <section className={classes.defilement} aria-label="Jours à venir" tabIndex={0}>
        <ol ref={liste} className={classes.jours}>
          {children}
        </ol>
      </section>
      {suite}
    </div>
  );
};

export type ProchainementAuParlementProps = {
  upcoming: HomepageUpcoming | null | undefined;
  isPending: boolean;
  isError: boolean;
  onRetry: () => void;
};

/**
 * Planning des prochains jours de séance et de réunion : un jour par carte (défilement
 * horizontal, au clavier aussi), repères institutionnels en tête de chaque jour, puis les
 * prochaines grandes échéances. « En direct » signale en texte une réunion que la chaîne de sa
 * chambre retransmet.
 */
export const ProchainementAuParlement = ({
  upcoming,
  isPending,
  isError,
  onRetry,
}: ProchainementAuParlementProps) => {
  const maintenant = useHeureCourante();
  // Les directs ne sont demandés que si une réunion affichée est en cours.
  const directs = useDirects(
    (upcoming?.events ?? []).some((reunion) => reunionEnCours(reunion, maintenant)),
  );

  if (isPending) return <LoadingState label="Chargement de l'agenda…" variant="skeleton" />;
  if (isError) {
    return (
      <ErrorState
        message="L'agenda n'a pas pu être chargé. Vérifiez votre connexion puis réessayez."
        onRetry={onRetry}
      />
    );
  }

  const jours = joursDuPlanning(upcoming?.events ?? [], upcoming?.evenements ?? [], maintenant);

  const echeances = <Echeances echeances={upcoming?.echeances ?? []} />;

  if (jours.length === 0) {
    return (
      <>
        <p className={classes.vide}>Aucun événement à venir</p>
        {echeances}
      </>
    );
  }
  return (
    <Jours nombre={jours.length} suite={echeances}>
      {jours.map((jour) => (
        <Jour key={jour.jour} jour={jour} maintenant={maintenant} directs={directs} />
      ))}
    </Jours>
  );
};
