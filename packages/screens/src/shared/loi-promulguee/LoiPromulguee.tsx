import type { ApplicationDuDossier } from "@clair/data";
import { ExternalLink, Scale } from "lucide-react";
import { ApplicationDeLaLoi } from "../application-lois/ApplicationDeLaLoi.tsx";
import classes from "./LoiPromulguee.module.css";

export type LoiPromulgueeProps = {
  loiNumero: string | null;
  loiTitre?: string | null;
  loiDateJO?: string | null;
  urlLegifrance?: string | null;
  urlJournalOfficiel?: string | null;
  /** La loi suivie par le baromètre de l'application des lois, et ses mesures. */
  application?: ApplicationDuDossier | null;
  /** Adresse de la liste des mesures (onglet « Application » du dossier). */
  mesuresHref?: string;
};

const jour = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Paris",
});

const Sortie = () => <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>;

/**
 * Carte verte « Loi promulguée » des fiches sujet et dossier (`LoiPromulgueeCard` de apps/web) :
 * numéro lié à Légifrance, intitulé, date de publication et boutons vers les textes officiels, puis
 * l'application de la loi quand le baromètre la suit. Il connaît parfois la loi avant le dossier : il
 * en donne alors le numéro et le lien.
 */
export const LoiPromulguee = ({
  loiNumero: numeroDuDossier,
  loiTitre,
  loiDateJO,
  urlLegifrance: urlDuDossier,
  urlJournalOfficiel,
  application,
  mesuresHref,
}: LoiPromulgueeProps) => {
  const loiNumero = numeroDuDossier ?? application?.numero ?? null;
  const urlLegifrance = urlDuDossier ?? application?.urlLegifrance ?? null;
  if (!loiNumero) return null;
  return (
    <section className={classes.carte} aria-labelledby="loi-promulguee">
      <div className={classes.loi}>
        <span className={classes.pictogramme}>
          <Scale aria-hidden="true" />
        </span>
        <div className={classes.corps}>
          <div className={classes.texte}>
            <h2 id="loi-promulguee" className={classes.surtitre}>
              Loi promulguée
            </h2>
            {urlLegifrance ? (
              <a
                href={urlLegifrance}
                target="_blank"
                rel="noopener noreferrer"
                className={classes.numero}
              >
                Loi n°{loiNumero}
                <ExternalLink aria-hidden="true" />
                <Sortie />
              </a>
            ) : (
              <p className={classes.numero}>Loi n°{loiNumero}</p>
            )}
            {loiTitre ? <p className={classes.titre}>{loiTitre}</p> : null}
            {loiDateJO ? (
              <p className={classes.date}>
                Publiée au Journal officiel le{" "}
                <time dateTime={loiDateJO}>{jour.format(new Date(loiDateJO))}</time>
              </p>
            ) : null}
          </div>
          {urlLegifrance || urlJournalOfficiel ? (
            <div className={classes.boutons}>
              {urlLegifrance ? (
                <a
                  href={urlLegifrance}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={classes.bouton}
                  data-plein
                >
                  <ExternalLink aria-hidden="true" />
                  Texte de loi
                  <Sortie />
                </a>
              ) : null}
              {urlJournalOfficiel ? (
                <a
                  href={urlJournalOfficiel}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={classes.bouton}
                >
                  <ExternalLink aria-hidden="true" />
                  Journal officiel
                  <Sortie />
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      {application ? (
        <div className={classes.application}>
          <ApplicationDeLaLoi application={application} mesuresHref={mesuresHref} />
        </div>
      ) : null}
    </section>
  );
};
