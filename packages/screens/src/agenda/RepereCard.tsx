import type { AgendaActe, AgendaEvenement } from "@clair/data";
import { Link } from "@clair/ui";
import {
  ArrowRight,
  CirclePause,
  Coins,
  DoorOpen,
  FileText,
  Flag,
  FlagOff,
  Gavel,
  Landmark,
  type LucideIcon,
  Scale,
  Vote,
} from "lucide-react";
import { Fragment } from "react";
import { lienSur } from "../shared/reunions/reunions.ts";
import { scrutinHref } from "../shared/scrutins.ts";
import { libelleDateEvenement, pageDedieePour } from "./evenements.ts";
import { texteDeLActe } from "./lecture.ts";
import classes from "./RepereCard.module.css";
import tons from "./tons.module.css";

export const ICONE_EVENEMENT: Record<AgendaEvenement["type"], LucideIcon> = {
  election: Vote,
  session: DoorOpen,
  suspension: CirclePause,
  budget: Coins,
  institution: Landmark,
};

const CHAMBRE = { assemblee: "Assemblée nationale", senat: "Sénat" } as const;

/** Repère institutionnel du jour (élection, session, suspension, budget), à la couleur de son type. */
export const RepereCard = ({ evenement }: { evenement: AgendaEvenement }) => {
  const Icone = ICONE_EVENEMENT[evenement.type];
  const page = pageDedieePour(evenement.slug);
  const sources = evenement.sources ?? [];
  return (
    <li className={`${classes.carte} ${tons.ton}`} data-ton={evenement.type}>
      <Icone className={classes.icone} aria-hidden="true" />
      <div className={classes.corps}>
        <div className={classes.entete}>
          <h3 className={classes.titre}>{evenement.titre}</h3>
          {evenement.chambre ? (
            <span className={classes.chambre}>{CHAMBRE[evenement.chambre]}</span>
          ) : null}
        </div>
        <p className={classes.date}>
          {libelleDateEvenement(evenement)}
          {evenement.datePrecise ? null : (
            <span className={classes.nonFixee}> (date non encore fixée)</span>
          )}
        </p>
        {evenement.description ? (
          <p className={classes.description}>{evenement.description}</p>
        ) : null}
        {page ? (
          <Link href={page.href} className={classes.page}>
            {page.label}
            <ArrowRight aria-hidden="true" />
          </Link>
        ) : null}
        {sources.length > 0 ? (
          <p className={classes.sources}>
            {sources.length > 1 ? "Sources" : "Source"} :{" "}
            {sources.map((source, index) => {
              const href = lienSur(source.url);
              return (
                <Fragment key={source.label}>
                  {index > 0 ? " · " : null}
                  {href ? (
                    <Link href={href} external>
                      {source.label}
                    </Link>
                  ) : (
                    source.label
                  )}
                </Fragment>
              );
            })}
          </p>
        ) : null}
      </div>
    </li>
  );
};

const ICONE_ACTE: Record<AgendaActe["type"], LucideIcon> = {
  nomination: Flag,
  fin: FlagOff,
  projet: FileText,
  engagement: Scale,
  motion: Gavel,
};

const lienDeLActe = (acte: AgendaActe): { href: string; libelle: string } | null => {
  switch (acte.type) {
    case "projet":
    case "engagement":
      return {
        href: `/dossiers/${encodeURIComponent(acte.dossier.uid)}`,
        libelle: "Voir le dossier",
      };
    case "motion":
      return { href: scrutinHref(acte.scrutin), libelle: "Voir le scrutin" };
    default:
      return acte.gouvernement
        ? { href: `/gouvernements/${acte.gouvernement.slug}`, libelle: "Voir le gouvernement" }
        : null;
  }
};

/** Acte du Gouvernement du jour (nomination, projet de loi, 49.3, motion de censure). */
export const ActeCard = ({ acte }: { acte: AgendaActe }) => {
  const Icone = ICONE_ACTE[acte.type];
  const { surtitre, titre, detail } = texteDeLActe(acte);
  const lien = lienDeLActe(acte);
  const adoptee = acte.type === "motion" && acte.scrutin.sort === "adopte";
  return (
    <li
      className={`${classes.carte} ${tons.ton}`}
      data-ton={adoptee ? "motion-adoptee" : "gouvernement"}
      data-lien={lien ? true : undefined}
    >
      {/* Toute la carte mène à la page de l'acte, comme une carte de réunion. */}
      {lien ? (
        <Link href={lien.href} className={classes.etale}>
          <span className="clair-visually-hidden">
            {lien.libelle} : {titre}
          </span>
        </Link>
      ) : null}
      <Icone className={classes.icone} aria-hidden="true" />
      <div className={classes.corps}>
        <p className={classes.surtitre}>{surtitre}</p>
        <h4 className={classes.titreActe}>{titre}</h4>
        {detail ? <p className={classes.detail}>{detail}</p> : null}
      </div>
    </li>
  );
};
