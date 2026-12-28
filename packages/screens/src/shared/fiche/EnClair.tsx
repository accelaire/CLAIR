"use client";

import type { RenvoiDispositif } from "@clair/data";
import { TexteAmendement, useNavigation } from "@clair/ui";
import { BookOpen, Info } from "lucide-react";
import classes from "./EnClair.module.css";

/**
 * Résumé généré par IA d'un scrutin ou d'un dossier, toujours signalé comme tel. Les articles et
 * textes de loi qu'il cite (`renvois`, repérés par CLAIR) mènent à Légifrance.
 */
export const EnClair = ({
  resume,
  renvois,
  version,
}: {
  resume: string;
  renvois?: readonly RenvoiDispositif[];
  /** Version des textes liés : « le jour du vote », « à la date du résumé ». */
  version: string;
}) => {
  const { Link } = useNavigation();
  return (
    <section className={classes.resume} aria-labelledby="en-clair">
      <h2 id="en-clair" className={classes.titre}>
        <BookOpen aria-hidden="true" />
        En clair
      </h2>
      <div className={classes.texte}>
        <TexteAmendement
          texte={resume}
          renvois={renvois}
          brut
          replie={false}
          titreLien={`Sur Légifrance, dans la version en vigueur ${version}`}
        />
      </div>
      <Link href="/methodologie#enrichissement-ia" className={classes.provenance}>
        <Info aria-hidden="true" />
        Résumé généré par IA
      </Link>
    </section>
  );
};
