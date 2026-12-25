import type { ApplicationDuDossier } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { ArrowRight } from "lucide-react";
import { dateLongue } from "../gouvernements/gouvernements.ts";
import classes from "./ApplicationLois.module.css";
import { enJours, libelleSansMesure, METHODOLOGIE_APPLICATION } from "./application-lois.ts";

const fr = (n: number) => n.toLocaleString("fr-FR");

/** Le délai court depuis la loi : ses mesures en attente sont toutes en retard, ou toutes dans le délai. */
const Mesures = ({ application: a }: { application: ApplicationDuDossier }) => {
  const enRetard = a.enAttenteHorsDelai;
  const dansLeDelai = a.mesuresEnAttente - enRetard;
  const largeur = (n: number) => ({ width: `${(100 * n) / a.mesuresAttendues}%` });
  return (
    <>
      <p className={classes.comptes}>
        <strong>
          {fr(a.mesuresAppliquees)} mesure{a.mesuresAppliquees > 1 ? "s" : ""} appliquée
          {a.mesuresAppliquees > 1 ? "s" : ""}
        </strong>{" "}
        sur {fr(a.mesuresAttendues)} attendue{a.mesuresAttendues > 1 ? "s" : ""}
      </p>
      <div
        className={classes.barre}
        role="img"
        aria-label={`${fr(a.mesuresAppliquees)} appliquées, ${fr(enRetard)} en retard, ${fr(dansLeDelai)} dans le délai, sur ${fr(a.mesuresAttendues)}`}
      >
        <span data-etat="appliquee" style={largeur(a.mesuresAppliquees)} />
        <span data-etat="en_retard" style={largeur(enRetard)} />
        <span data-etat="dans_le_delai" style={largeur(dansLeDelai)} />
      </div>
      <p className={classes.precisions}>
        {enRetard > 0 ? (
          <span className={classes.enRetard}>
            {fr(enRetard)} en retard : le délai de six mois a expiré le {dateLongue(a.dateLimite)}
          </span>
        ) : null}
        {dansLeDelai > 0 ? (
          <span className={classes.dansLeDelai}>
            {fr(dansLeDelai)} en attente, dans le délai de six mois (jusqu’au{" "}
            {dateLongue(a.dateLimite)})
          </span>
        ) : null}
        {a.mesuresEnAttente === 0 ? "Aucune mesure en attente" : null}
        {a.delaiEcoule && a.sixMois && a.sixMois.mesures > 0
          ? ` · ${fr(a.sixMois.appliquees)} sur ${fr(a.sixMois.mesures)} appliquée${a.sixMois.appliquees > 1 ? "s" : ""} dans les six mois`
          : null}
        {a.delaiMedianJours !== null ? ` · délai médian ${enJours(a.delaiMedianJours)}` : null}
      </p>
    </>
  );
};

export type ApplicationDeLaLoiProps = {
  application: ApplicationDuDossier;
  /** Adresse de la liste des mesures : l'onglet du dossier (`?onglet=application`, ou sa page). */
  mesuresHref?: string;
};

/**
 * Où en sont les mesures réglementaires d'une loi, au bas de la carte « Loi promulguée » d'un
 * dossier ou d'un sujet (`application-de-la-loi.tsx` de apps/web).
 */
export const ApplicationDeLaLoi = ({ application, mesuresHref }: ApplicationDeLaLoiProps) => {
  const { Link } = useNavigation();
  const sans = libelleSansMesure(application.statut);
  const { source } = application;
  return (
    <div className={classes.deLaLoi}>
      <h3 className={classes.surtitre}>Application de la loi</h3>
      {sans ? <p className={classes.mention}>{sans}.</p> : <Mesures application={application} />}
      <div className={classes.pied}>
        {!sans && mesuresHref ? (
          <Link href={mesuresHref} className={classes.voirMesures}>
            Voir les mesures
            <ArrowRight aria-hidden="true" />
          </Link>
        ) : null}
        <span>
          D’après l’échéancier de Légifrance, repris par le{" "}
          <a href={source.url} target="_blank" rel="noopener noreferrer">
            baromètre de l’application des lois
            <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
          </a>
          {source.miseAJour ? ` (fichier du ${dateLongue(source.miseAJour)})` : null}.{" "}
          <Link href={METHODOLOGIE_APPLICATION}>Méthodologie</Link>
        </span>
      </div>
    </div>
  );
};
