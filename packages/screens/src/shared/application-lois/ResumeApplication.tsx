import type { StatsApplication } from "@clair/data";
import { Aide } from "@clair/ui";
import classes from "./ApplicationLois.module.css";
import { enJours, METHODOLOGIE_APPLICATION, part, phraseLois } from "./application-lois.ts";

const fr = (n: number) => n.toLocaleString("fr-FR");

/** Ce que veut dire chaque chiffre, dans sa bulle d'aide. */
const AIDE = {
  sixMois:
    "Part des mesures attendues par les lois promulguées depuis plus de six mois dont le texte d’application a paru au Journal officiel au plus tard six mois après la loi : le délai que le Gouvernement s’est fixé (circulaire du Premier ministre du 29 février 2008).",
  taux: "Mesures appliquées à ce jour sur mesures attendues (hors mesures devenues sans objet). Il favorise les lois anciennes, dont les textes ont eu des années pour paraître : à lire avec la part appliquée dans les six mois.",
  retard: "Mesures toujours en attente alors que la loi a été promulguée il y a plus de six mois.",
  delai:
    "Médiane du nombre de jours entre la loi et la parution au Journal officiel du texte qui applique la mesure, sur les mesures appliquées.",
  depart:
    "Mesures appliquées au plus tard le dernier jour du gouvernement, sur les mesures attendues par ses lois.",
  /** Ajouté aux bulles des parts appliquées d'une fonction en cours. */
  enCours:
    " En fonction : les lois les plus récentes sont encore dans le délai de six mois, et ces chiffres ne se comparent pas à ceux d’une fonction terminée.",
} as const;

const Chiffre = ({
  libelle,
  valeur,
  detail,
  aide,
}: {
  libelle: string;
  valeur: string;
  detail?: string;
  aide: string;
}) => (
  <div className={classes.chiffre}>
    <dt>
      {libelle}
      <Aide label={libelle} learnMoreHref={METHODOLOGIE_APPLICATION}>
        {aide}
      </Aide>
    </dt>
    <dd className={classes.valeur}>{valeur}</dd>
    {detail ? <dd className={classes.detail}>{detail}</dd> : null}
  </div>
);

const detailRetard = (stats: StatsApplication) => {
  const dansLeDelai = stats.mesuresEnAttente - stats.enAttenteHorsDelai;
  if (dansLeDelai > 0) return `${fr(dansLeDelai)} autres en attente, dans le délai`;
  return stats.mesuresEnAttente === 0 ? "aucune mesure en attente" : undefined;
};

export type ResumeApplicationProps = {
  stats: StatsApplication;
  /** Un gouvernement ou un poste en cours : ses lois récentes sont encore dans le délai. */
  enCours: boolean;
  /** Ligne au-dessus des chiffres ; `phraseLois(stats)` par défaut. */
  phrase?: string;
};

/** Les chiffres d'application d'un groupe de lois, leurs définitions dans les bulles d'aide. */
export const ResumeApplication = ({ stats, enCours, phrase }: ResumeApplicationProps) => {
  if (stats.lois === 0) return <p className={classes.mention}>Aucune loi promulguée.</p>;
  const enFonction = enCours ? AIDE.enCours : "";
  return (
    <div>
      <p className={classes.mention}>{phrase ?? phraseLois(stats)}</p>
      {stats.mesuresAttendues > 0 ? (
        <dl className={classes.chiffres} data-depart={stats.auDepart ? true : undefined}>
          <Chiffre
            libelle="Appliquées dans les six mois"
            aide={AIDE.sixMois + enFonction}
            valeur={part(stats.sixMois.appliquees, stats.sixMois.mesures, stats.sixMois.part)}
            detail={
              stats.sixMois.mesures > 0
                ? `${fr(stats.sixMois.appliquees)} sur ${fr(stats.sixMois.mesures)} mesures des lois de plus de six mois`
                : "aucune loi de plus de six mois"
            }
          />
          <Chiffre
            libelle="Appliquées à ce jour"
            aide={AIDE.taux + enFonction}
            valeur={part(stats.mesuresAppliquees, stats.mesuresAttendues, stats.taux)}
            detail={`${fr(stats.mesuresAppliquees)} sur ${fr(stats.mesuresAttendues)} mesures attendues`}
          />
          {stats.auDepart ? (
            <Chiffre
              libelle="Appliquées à son départ"
              aide={AIDE.depart}
              valeur={part(stats.auDepart.appliquees, stats.mesuresAttendues, stats.auDepart.taux)}
              detail={`${fr(stats.auDepart.appliquees)} sur ${fr(stats.mesuresAttendues)}`}
            />
          ) : null}
          <Chiffre
            libelle="En retard"
            aide={AIDE.retard}
            valeur={fr(stats.enAttenteHorsDelai)}
            detail={detailRetard(stats)}
          />
          <Chiffre
            libelle="Délai médian"
            aide={AIDE.delai}
            valeur={enJours(stats.delaiMedianJours) ?? "—"}
          />
        </dl>
      ) : null}
    </div>
  );
};
