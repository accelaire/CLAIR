import type { LoiApplication, RoleLoi } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { dateLongue } from "../gouvernements/gouvernements.ts";
import classes from "./ApplicationLois.module.css";
import { libelleSansMesure } from "./application-lois.ts";

const fr = (n: number) => n.toLocaleString("fr-FR");

type LoiListee = LoiApplication & { role?: RoleLoi };

/** Le dossier de la loi sur CLAIR (onglet de ses mesures), sinon la loi sur Légifrance. */
const TitreLoi = ({ loi }: { loi: LoiApplication }) => {
  const { Link } = useNavigation();
  const uid = loi.dossiers.assemblee ?? loi.dossiers.senat;
  return uid ? (
    <Link href={`/dossiers/${uid}#application`} className={classes.titreLoi}>
      {loi.titre}
    </Link>
  ) : (
    <a
      href={loi.urlLegifrance}
      target="_blank"
      rel="noopener noreferrer"
      className={classes.titreLoi}
    >
      {loi.titre}
      <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
    </a>
  );
};

const mesuresEnClair = (loi: LoiApplication): string => {
  const sans = libelleSansMesure(loi.statut);
  if (sans) return sans;
  const compte = `${fr(loi.mesuresAppliquees)} appliquée${loi.mesuresAppliquees > 1 ? "s" : ""} sur ${fr(loi.mesuresAttendues)}`;
  if (loi.enAttenteHorsDelai > 0) return `${compte} · ${fr(loi.enAttenteHorsDelai)} en retard`;
  if (loi.mesuresEnAttente > 0)
    return `${compte} · ${fr(loi.mesuresEnAttente)} en attente, dans le délai`;
  return compte;
};

const Ligne = ({ loi, role }: { loi: LoiListee; role: boolean }) => (
  <li className={classes.loi}>
    <span className={classes.loiTitre}>
      <TitreLoi loi={loi} />
    </span>
    <span className={classes.petit}>
      {dateLongue(loi.dateLoi)}
      {role && loi.role
        ? ` · ${loi.role === "chef_de_file" ? "chef de file" : "cosignataire"}`
        : null}{" "}
      · {mesuresEnClair(loi)}
    </span>
  </li>
);

export type ListeLoisApplicationProps = {
  lois: LoiListee[];
  /** Sur la page d'un membre du Gouvernement : dire son rôle sur chaque loi. */
  role?: boolean;
};

/**
 * Les lois d'un gouvernement ou d'un membre, chacune avec ses mesures, dans l'ordre de l'API (le
 * plus de mesures en retard d'abord). Les lois sans mesure sont comptées, à déplier.
 */
export const ListeLoisApplication = ({ lois, role = false }: ListeLoisApplicationProps) => {
  const avecMesures = lois.filter((loi) => loi.statut === "mesures");
  const sansMesure = lois.filter((loi) => loi.statut !== "mesures");
  return (
    <div>
      {avecMesures.length > 0 ? (
        <ul className={classes.liste}>
          {avecMesures.map((loi) => (
            <Ligne key={loi.jorftext} loi={loi} role={role} />
          ))}
        </ul>
      ) : null}
      {sansMesure.length > 0 ? (
        <details className={classes.sansMesure}>
          <summary>
            {fr(sansMesure.length)} loi{sansMesure.length > 1 ? "s" : ""} sans mesure attendue ou
            sans échéancier publié
          </summary>
          <ul className={classes.liste}>
            {sansMesure.map((loi) => (
              <Ligne key={loi.jorftext} loi={loi} role={role} />
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
};
