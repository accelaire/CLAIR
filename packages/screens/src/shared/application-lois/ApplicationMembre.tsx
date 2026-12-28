import type { ApplicationDuMembre } from "@clair/data";
import { Scale } from "lucide-react";
import { useId } from "react";
import classes from "./ApplicationLois.module.css";
import { phraseLois } from "./application-lois.ts";
import { ResumeApplication } from "./ResumeApplication.tsx";

export type ApplicationMembreProps = {
  reponse: ApplicationDuMembre;
  /** Encore membre du Gouvernement. */
  enFonction: boolean;
};

/**
 * Bloc « Application de ses lois » d'un membre du Gouvernement (sa page, ou sa fiche d'élu) : les
 * lois issues de ses projets. Rien sans loi. La liste des lois est dans l'onglet « Ses lois ».
 */
export const ApplicationMembre = ({ reponse, enFonction }: ApplicationMembreProps) => {
  const titre = useId();
  const { chefDeFile, cosignataire } = reponse.data;
  if (!chefDeFile && !cosignataire) return null;
  const autres = cosignataire
    ? ` ; ${cosignataire.lois.toLocaleString("fr-FR")} autre${cosignataire.lois > 1 ? "s" : ""} comme cosignataire.`
    : ".";
  return (
    <section aria-labelledby={titre} className={classes.membre}>
      <div className={classes.membreEntete}>
        <Scale aria-hidden="true" />
        <h2 id={titre}>Application de ses lois</h2>
      </div>
      {chefDeFile ? (
        <ResumeApplication
          stats={chefDeFile}
          enCours={enFonction}
          phrase={phraseLois(chefDeFile, "comme chef de file").replace(/\.$/, autres)}
        />
      ) : cosignataire ? (
        <p className={classes.mention}>{phraseLois(cosignataire, "comme cosignataire")}</p>
      ) : null}
    </section>
  );
};
