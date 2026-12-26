import type { ParlementaireDetail } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { Info, Sparkles } from "lucide-react";
import classes from "./ParlementaireFicheScreen.module.css";

type FicheResumeIAProps = Pick<
  ParlementaireDetail,
  "resumeIA" | "parcoursIA" | "positionsClesIA" | "faitsNotablesIA" | "iaGeneratedAt"
> & {
  /** « Portrait » pour un membre du Gouvernement, « Fiche parlementaire » sinon. */
  titre?: string;
};

const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris" });

/**
 * Synthèse générée par IA (Mistral) à partir des données publiques : toujours signalée comme
 * telle, avec sa date et un lien vers la méthode. Rien n'est affiché sans résumé.
 */
export const FicheResumeIA = ({
  resumeIA,
  parcoursIA,
  positionsClesIA,
  faitsNotablesIA,
  iaGeneratedAt,
  titre = "Fiche parlementaire",
}: FicheResumeIAProps) => {
  const { Link } = useNavigation();
  if (!resumeIA) return null;
  const blocs = [
    { titre: "En bref", texte: resumeIA },
    { titre: "Parcours", texte: parcoursIA },
    { titre: "Positions clés", texte: positionsClesIA },
    { titre: "Faits notables", texte: faitsNotablesIA },
  ].filter((bloc) => bloc.texte);

  return (
    <section className={classes.resume} aria-labelledby="resume-ia">
      <div className={classes.titreIcone}>
        <Sparkles className={classes.iconeIA} aria-hidden="true" />
        <h2 id="resume-ia" className={classes.titreSection}>
          {titre}
        </h2>
        <p className={classes.mentionIA}>
          {iaGeneratedAt ? `Mise à jour le ${jour.format(new Date(iaGeneratedAt))} - ` : null}
          <Link href="/methodologie#enrichissement-ia" className={classes.lienIA}>
            <Info aria-hidden="true" />
            Généré par IA
          </Link>
        </p>
      </div>
      <ul className={classes.grilleDeux}>
        {blocs.map((bloc) => (
          <li key={bloc.titre} className={classes.blocIA}>
            <h3 className={classes.surtitre}>{bloc.titre}</h3>
            <p className={classes.texte}>{bloc.texte}</p>
          </li>
        ))}
      </ul>
    </section>
  );
};
