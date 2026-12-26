import type { GroupeDetail } from "@clair/data";
import { Users } from "lucide-react";
import {
  formatNombre,
  libellePosition,
  libelleSession,
  nomDuGroupe,
} from "../groupes-liste/format.ts";
import { FilFiche } from "../shared/fiche/FilFiche.tsx";
import { libelleLegislature } from "../shared/parlementaires/chambre.ts";
import classes from "./GroupeFicheScreen.module.css";
import { LogoGroupe } from "./LogoGroupe.tsx";

const ELU = { assemblee: "député", senat: "sénateur" } as const;

/**
 * En-tête de la fiche d'un groupe : fil, logo, sigle et nom complet, chambre, période
 * (législature ou session, signalée quand c'est une composition d'époque), position et effectif
 * (lien vers la liste des membres).
 */
export const EnTeteGroupe = ({ groupe }: { groupe: GroupeDetail }) => {
  const actifs = groupe.membresActifsCount;
  const position = libellePosition(groupe.position);
  return (
    <>
      <FilFiche
        parents={[
          { label: "Groupes", href: "/groupes" },
          {
            label: groupe.chambre === "senat" ? "Sénat" : "AN",
            href: `/groupes?chambre=${groupe.chambre}`,
          },
        ]}
        courant={nomDuGroupe(groupe)}
        complet
      />
      <header className={classes.entete}>
        <LogoGroupe groupe={groupe} taille="fiche" />
        <div className={classes.identite}>
          <div className={classes.nomLigne}>
            <h1 className={classes.nom}>{groupe.nom}</h1>
            <span className={classes.pilule} data-ton={groupe.chambre}>
              {groupe.chambre === "assemblee" ? (
                <abbr title="Assemblée nationale">AN</abbr>
              ) : (
                "Sénat"
              )}
            </span>
            {groupe.legislature !== null ? (
              <span className={classes.pilule}>{libelleLegislature(groupe.legislature)}</span>
            ) : null}
            {groupe.session !== null ? (
              <span
                className={classes.pilule}
                data-ton={groupe.sessionCourante ? undefined : "epoque"}
              >
                {libelleSession(groupe.session)}
                {groupe.sessionCourante ? "" : " · composition d'époque"}
              </span>
            ) : null}
          </div>
          {groupe.nomComplet && groupe.nomComplet !== groupe.nom ? (
            <p className={classes.nomComplet}>{groupe.nomComplet}</p>
          ) : null}
          <div className={classes.reperes}>
            {position ? (
              <span className={classes.pilule}>
                <span className="clair-visually-hidden">Position déclarée : </span>
                {position}
              </span>
            ) : null}
            <a href="#membres" className={classes.effectif}>
              <Users aria-hidden="true" />
              {formatNombre(actifs)} {ELU[groupe.chambre]}
              {actifs > 1 ? "s" : ""} actif{actifs > 1 ? "s" : ""}
            </a>
          </div>
        </div>
      </header>
    </>
  );
};
