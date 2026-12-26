import type { MembreCompare } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { Briefcase } from "lucide-react";
import { COMPARER_MIN } from "../shared/comparaison/comparer.ts";
import {
  dateLongue,
  duree,
  libellePoste,
  lienFiche,
  nomPersonne,
} from "../shared/gouvernements/gouvernements.ts";
import { CHAMBRE_CONFIG } from "../shared/parlementaires/chambre.ts";
import classes from "./LeursPostes.module.css";

/**
 * Les postes de chaque ministre comparé. Leur bilan de parlementaire se compare à part, quand deux
 * au moins ont une fiche dans la même chambre.
 */
export const LeursPostes = ({
  membres,
  jour,
}: {
  membres: readonly MembreCompare[];
  /** Aujourd'hui, à Paris : durée des postes en cours. */
  jour: string;
}) => {
  const { Link } = useNavigation();
  return (
    <section className={classes.postes} aria-labelledby="leurs-postes">
      <h2 id="leurs-postes" className={classes.titre}>
        <Briefcase aria-hidden="true" />
        Leurs postes
      </h2>
      {(["assemblee", "senat"] as const).map((chambre) => {
        const fiches = membres.flatMap(({ membre: { parlementaire } }) =>
          parlementaire?.chambre === chambre ? [parlementaire.slug] : [],
        );
        const { chemin, pluriel } = CHAMBRE_CONFIG[chambre];
        return fiches.length < COMPARER_MIN ? null : (
          <p key={chambre} className={classes.fiches}>
            <Link href={`${chemin}/comparer?slugs=${fiches.join(",")}`} className={classes.lien}>
              Comparer aussi leurs fiches de {pluriel}
            </Link>
          </p>
        );
      })}
      <ul className={classes.grille}>
        {membres.map(({ membre, postes }) => {
          const nom = nomPersonne(membre);
          const fiche = lienFiche(membre);
          return (
            <li key={membre.slug} className={classes.carte}>
              <h3>{nom}</h3>
              {fiche ? (
                <Link href={fiche} className={classes.lien}>
                  Sa fiche de parlementaire
                  <span className="clair-visually-hidden"> : {nom}</span>
                </Link>
              ) : null}
              <ul className={classes.liste}>
                {postes.map((p) => (
                  <li key={p.uid}>
                    {libellePoste(p.qualite, p.intituleCourt, p.intitule)}
                    <p>
                      {p.gouvernement ? (
                        <>
                          <Link href={`/gouvernements/${p.gouvernement.slug}`}>
                            {p.gouvernement.nom}
                          </Link>
                          {" · "}
                        </>
                      ) : null}
                      {dateLongue(p.dateDebut)} → {p.dateFin ? dateLongue(p.dateFin) : "en cours"} (
                      {duree(p.dateDebut, p.dateFin ?? jour)})
                    </p>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
