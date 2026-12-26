import type { ApplicationDuGouvernement } from "@clair/data";
import { Aide } from "@clair/ui";
import classes from "./ApplicationLois.module.css";
import { METHODOLOGIE_APPLICATION } from "./application-lois.ts";
import { ListeLoisApplication } from "./ListeLoisApplication.tsx";
import { ResumeApplication } from "./ResumeApplication.tsx";

/** Onglet « Application des lois » d'un gouvernement : les chiffres, puis ses lois. */
export const ApplicationGouvernement = ({ reponse }: { reponse: ApplicationDuGouvernement }) => {
  const { gouvernement, application, lois } = reponse.data;
  return (
    <div>
      <ResumeApplication stats={application} enCours={gouvernement.enCours} />
      {lois.length > 0 ? (
        <>
          <h3 className={classes.sousTitre}>
            Les lois promulguées sous ce gouvernement
            <Aide label="ordre des lois" learnMoreHref={METHODOLOGIE_APPLICATION}>
              Celles qui ont le plus de mesures en retard d’abord.
            </Aide>
          </h3>
          <ListeLoisApplication lois={lois} />
        </>
      ) : null}
    </div>
  );
};
