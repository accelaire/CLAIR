import { type GroupeDetail, PRESENCE_SENAT_EXPLICATION } from "@clair/data";
import { FilePen, type LucideIcon, ShieldCheck, Users, Vote } from "lucide-react";
import { formatNombre } from "../groupes-liste/format.ts";
import classes from "./GroupeFicheScreen.module.css";

type ChiffreProps = {
  icone: LucideIcon;
  label: string;
  valeur: string;
  detail?: string;
  /** Mode de calcul, lu par les lecteurs d'écran et proposé en infobulle. */
  aide?: string;
};

const Chiffre = ({ icone: Icone, label, valeur, detail, aide }: ChiffreProps) => (
  <div className={classes.chiffre} title={aide}>
    <dt className={classes.chiffreLabel}>
      <Icone aria-hidden="true" />
      <span>{label}</span>
      {aide ? <span className="clair-visually-hidden"> ({aide})</span> : null}
    </dt>
    <dd className={classes.chiffreValeur}>
      <span>{valeur}</span>
      {detail ? <span className={classes.chiffreDetail}>{detail}</span> : null}
    </dd>
  </div>
);

/**
 * Chiffres clés du groupe : effectif et rang, présence, loyauté moyenne et amendements.
 * Au Sénat, la présence ne se mesure qu'aux votes solennels ; le taux tous scrutins compte des
 * bulletins déposés par le groupe (#108).
 */
export const ChiffresGroupe = ({ groupe }: { groupe: GroupeDetail }) => {
  const { stats, rang } = groupe;
  const solennel = stats.presenceSolennelMoyenne;
  const senat = groupe.chambre === "senat";
  return (
    <section aria-labelledby="chiffres-cles">
      <h2 id="chiffres-cles" className="clair-visually-hidden">
        Chiffres clés
      </h2>
      <dl className={classes.chiffres}>
        <Chiffre
          icone={Users}
          label="Membres actifs"
          valeur={formatNombre(groupe.membresActifsCount)}
          detail={
            rang && groupe.totalGroupes
              ? `${rang}${rang === 1 ? "er" : "e"} groupe sur ${groupe.totalGroupes}`
              : undefined
          }
        />
        <Chiffre
          icone={Vote}
          label={senat && solennel === null ? "Participation" : "Présence"}
          valeur={`${solennel ?? stats.presenceMoyenne}%`}
          detail={
            solennel !== null
              ? `${stats.presenceMoyenne}% tous scrutins`
              : senat
                ? "Pas de scrutin solennel"
                : undefined
          }
          aide={senat ? PRESENCE_SENAT_EXPLICATION : undefined}
        />
        <Chiffre icone={ShieldCheck} label="Loyauté moyenne" valeur={`${stats.loyauteMoyenne}%`} />
        <Chiffre
          icone={FilePen}
          label="Amendements déposés"
          valeur={formatNombre(groupe.totauxAmendements)}
        />
      </dl>
    </section>
  );
};
