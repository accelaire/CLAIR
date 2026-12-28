"use client";

import type { AgendaActe, AgendaEvenement, AgendaReunion } from "@clair/data";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { lienDuDirect, useDirects, useHeureCourante } from "../shared/reunions/directs.ts";
import { pluriel } from "../shared/reunions/reunions.ts";
import classes from "./DetailDuJour.module.css";
import { chambreDeReunion } from "./evenements.ts";
import { categorieDeReunion } from "./filtres.ts";
import {
  decalerJour,
  estAnnulee,
  estEnCours,
  estSansHoraire,
  estSeance,
  finPresumee,
  MOMENTS,
  momentDeLaReunion,
  rangsDesSeances,
} from "./lecture.ts";
import { jourParis } from "./params.ts";
import { ActeCard, RepereCard } from "./RepereCard.tsx";
import { ReunionCard } from "./ReunionCard.tsx";

const titreDuJour = (jour: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${jour}T12:00:00Z`));

const Section = ({
  titre,
  nombre,
  children,
}: {
  titre: string;
  nombre: number;
  children: ReactNode;
}) => (
  <section className={classes.section}>
    <h3 className={classes.titreSection}>
      {titre} <span className={classes.nombre}>{nombre}</span>
    </h3>
    {children}
  </section>
);

/** Une liste repliée sous un bouton : autres réunions, réunions terminées, réunions annulées. */
const Repli = ({
  libelle,
  titre = false,
  children,
}: {
  libelle: string;
  /** Le bouton titre sa liste dans le plan de la page. */
  titre?: boolean;
  children: ReactNode;
}) => {
  const [ouvert, setOuvert] = useState(false);
  const Balise = titre ? "h3" : "div";
  return (
    <div>
      <Balise className={classes.repli}>
        <button type="button" aria-expanded={ouvert} onClick={() => setOuvert((v) => !v)}>
          {libelle}
          <ChevronDown aria-hidden="true" />
        </button>
      </Balise>
      {ouvert ? <ul className={`${classes.liste} ${classes.depliee}`}>{children}</ul> : null}
    </div>
  );
};

const Vide = ({ children }: { children: ReactNode }) => (
  <div className={classes.vide}>
    <Calendar aria-hidden="true" />
    <p>{children}</p>
  </div>
);

/** Dernier rang : groupes d'amitié et d'études, délégations internationales. */
const AUTRES = 3;

/**
 * L'ordre dans un moment de la journée : les séances, puis les réunions où un membre du
 * Gouvernement est entendu, puis les commissions et missions, à l'heure près. Le reste vient en
 * dernier, replié : ce sont les réunions qu'on cherche le moins.
 */
const rangDansLeMoment = (reunion: AgendaReunion) => {
  if (estSeance(reunion)) return 0;
  if ((reunion.membresGouvernement?.length ?? 0) > 0) return 1;
  return categorieDeReunion(reunion) === "autres" ? AUTRES : 2;
};

const ordonner = (reunions: readonly AgendaReunion[]) =>
  // `sort` est stable : à rang égal, l'ordre horaire d'entrée est gardé.
  [...reunions].sort((a, b) => rangDansLeMoment(a) - rangDansLeMoment(b));

export type DetailDuJourProps = {
  /** Jour choisi, `YYYY-MM-DD`, ou vide. */
  jour: string;
  /** Aujourd'hui à Paris, `YYYY-MM-DD`. */
  aujourdhui: string;
  reunions: AgendaReunion[];
  /** Aujourd'hui seulement : les réunions d'hier, dont on garde celles qui durent encore. */
  veille?: AgendaReunion[];
  evenements: AgendaEvenement[];
  actes?: AgendaActe[];
  /** Replier les « autres réunions » de chaque moment ; faux quand le lecteur les a demandées. */
  replierAutres?: boolean;
  /** Des filtres sont actifs : un jour vide l'est peut-être à cause d'eux. */
  filtre?: boolean;
  maintenant: Date;
  onNavigate: (jour: string) => void;
};

/**
 * Détail du jour choisi : repères institutionnels et actes du Gouvernement d'abord (ils donnent le
 * contexte), puis les réunions du matin au soir. Aujourd'hui, la journée se lit depuis l'instant
 * présent : ce qui se tient en ce moment, ce qui vient, et ce qui est fini replié en bas. Le lien
 * du direct vient des chaînes des chambres (relu toutes les cinq minutes).
 */
export const DetailDuJour = ({
  jour,
  aujourdhui,
  reunions,
  veille = [],
  evenements,
  actes = [],
  replierAutres = true,
  filtre = false,
  maintenant,
  onNavigate,
}: DetailDuJourProps) => {
  // `null` au premier rendu : le serveur ne sait pas quelle réunion est en cours à la visite.
  const heureCourante = useHeureCourante();
  const instant =
    heureCourante && jourParis(heureCourante) === jour ? heureCourante.getTime() : null;
  const enCours = (reunion: AgendaReunion) =>
    instant !== null && !estSansHoraire(reunion) && estEnCours(reunion, instant);

  const ids = new Set(reunions.map(({ id }) => id));
  const depuisHier = veille.filter((r) => !ids.has(r.id) && !estAnnulee(r) && enCours(r));
  const triees = [...reunions].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut));
  const annulees = triees.filter(estAnnulee);
  const actives = triees.filter((r) => !estAnnulee(r));
  const journee = actives.filter(estSansHoraire);
  const minutees = actives.filter((r) => !estSansHoraire(r));
  const enCeMoment = [...depuisHier, ...minutees.filter(enCours)];
  const terminees =
    instant === null ? [] : minutees.filter((r) => !enCours(r) && finPresumee(r) < instant);
  const restantes = minutees.filter((r) => !enCeMoment.includes(r) && !terminees.includes(r));
  const rangs = rangsDesSeances([...veille.filter((r) => !ids.has(r.id)), ...reunions]);

  const directs = useDirects(enCeMoment.length > 0);
  const directDe = (reunion: AgendaReunion) =>
    enCeMoment.includes(reunion)
      ? lienDuDirect(reunion, chambreDeReunion(reunion), directs)
      : undefined;
  const nbDirects = enCeMoment.filter(directDe).length;

  // Un lien vers une réunion (`#event-<id>`) amène sa carte à l'écran, une fois la liste rendue.
  useEffect(() => {
    if (reunions.length === 0) return;
    const ancre = window.location.hash.slice(1);
    if (!ancre.startsWith("event-")) return;
    const carte = document.getElementById(ancre);
    if (carte && typeof carte.scrollIntoView === "function") {
      const reduit =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      carte.scrollIntoView({ behavior: reduit ? "auto" : "smooth", block: "center" });
    }
  }, [reunions.length]);

  if (!jour) return <Vide>Sélectionnez un jour dans le calendrier</Vide>;

  const aucune = reunions.length + depuisHier.length === 0;
  const resume = [
    pluriel(actives.length, "réunion"),
    depuisHier.length > 0
      ? `${depuisHier.length} commencée${depuisHier.length > 1 ? "s" : ""} hier`
      : null,
    nbDirects > 0 ? `${nbDirects} en direct` : null,
    instant !== null && restantes.length > 0 ? `${restantes.length} à venir` : null,
    annulees.length > 0 ? pluriel(annulees.length, "annulée") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const carte = (reunion: AgendaReunion) => (
    <ReunionCard
      key={reunion.id}
      reunion={reunion}
      commencee={new Date(reunion.dateDebut) < maintenant}
      enCours={enCeMoment.includes(reunion)}
      direct={directDe(reunion)}
      rang={rangs.get(reunion.id)}
      depuisHier={depuisHier.includes(reunion)}
    />
  );

  /** Les réunions d'un moment, les « autres » repliées sous un bouton. */
  const liste = (duMoment: readonly AgendaReunion[]) => {
    const rangees = ordonner(duMoment);
    const autres = replierAutres ? rangees.filter((r) => rangDansLeMoment(r) === AUTRES) : [];
    const principales = rangees.filter((r) => !autres.includes(r));
    // Rien que des « autres » : les replier laisserait le moment vide.
    if (principales.length === 0) return <ul className={classes.liste}>{rangees.map(carte)}</ul>;
    return (
      <>
        <ul className={classes.liste}>{principales.map(carte)}</ul>
        {autres.length > 0 ? (
          <Repli
            key={jour}
            libelle={`${autres.length} ${autres.length > 1 ? "autres réunions" : "autre réunion"}`}
          >
            {autres.map(carte)}
          </Repli>
        ) : null}
      </>
    );
  };

  return (
    <section aria-labelledby="jour-choisi">
      <div className={classes.entete}>
        <div className={classes.jour}>
          <h2 id="jour-choisi" className={classes.titreJour}>
            {titreDuJour(jour)}
          </h2>
          <p className={classes.resume}>{aucune ? "Aucune réunion" : resume}</p>
        </div>
        <div className={classes.navigation}>
          {jour === aujourdhui ? null : (
            <button
              type="button"
              className={classes.aujourdhui}
              onClick={() => onNavigate(aujourdhui)}
            >
              Aujourd'hui
            </button>
          )}
          <button
            type="button"
            className={classes.fleche}
            aria-label="Jour précédent"
            onClick={() => onNavigate(decalerJour(jour, -1))}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            className={classes.fleche}
            aria-label="Jour suivant"
            onClick={() => onNavigate(decalerJour(jour, 1))}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className={classes.sections}>
        {evenements.length > 0 ? (
          <ul className={classes.liste} aria-label="Événements institutionnels du jour">
            {evenements.map((evenement) => (
              <RepereCard key={evenement.id} evenement={evenement} />
            ))}
          </ul>
        ) : null}

        {actes.length > 0 ? (
          <Section titre="Gouvernement" nombre={actes.length}>
            <ul className={classes.liste}>
              {actes.map((acte) => (
                <ActeCard key={acte.id} acte={acte} />
              ))}
            </ul>
          </Section>
        ) : null}

        {aucune ? (
          <Vide>
            {filtre
              ? "Aucune réunion ne répond aux filtres ce jour-là."
              : "Ni séance ni réunion ce jour-là."}
          </Vide>
        ) : null}

        {enCeMoment.length > 0 ? (
          <Section titre="En ce moment" nombre={enCeMoment.length}>
            <ul className={classes.liste}>{ordonner(enCeMoment).map(carte)}</ul>
          </Section>
        ) : null}

        {journee.length > 0 ? (
          <Section titre="Toute la journée" nombre={journee.length}>
            {liste(journee)}
          </Section>
        ) : null}

        {MOMENTS.map(({ cle, label }) => {
          const duMoment = restantes.filter((r) => momentDeLaReunion(r) === cle);
          return duMoment.length > 0 ? (
            <Section
              key={cle}
              titre={instant === null ? label : `À venir · ${label.toLowerCase()}`}
              nombre={duMoment.length}
            >
              {liste(duMoment)}
            </Section>
          ) : null;
        })}

        {terminees.length > 0 || annulees.length > 0 ? (
          <div className={classes.replis}>
            {terminees.length > 0 ? (
              <Repli
                key={`terminees-${jour}`}
                titre
                libelle={pluriel(terminees.length, "réunion terminée", "réunions terminées")}
              >
                {terminees.map(carte)}
              </Repli>
            ) : null}
            {/* Une réunion annulée est le plus souvent remplacée par une autre à une autre heure :
                la laisser parmi les autres doublerait la journée. */}
            {annulees.length > 0 ? (
              <Repli
                key={`annulees-${jour}`}
                titre
                libelle={pluriel(annulees.length, "réunion annulée", "réunions annulées")}
              >
                {annulees.map(carte)}
              </Repli>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
};
