import type { DossierTrending } from "@clair/data";
import { Badge, Card, formatDossierTitre, Link, parseStatut, StatutBadge } from "@clair/ui";
import { ArrowRight, Vote } from "lucide-react";
import classes from "./ScrutinsListeScreen.module.css";

/** Dossiers en cours, en bande qui défile à l'horizontale : état, nombre de scrutins et titre. */
export const DossiersEnCours = ({ dossiers }: { dossiers: DossierTrending[] }) => (
  <section className={classes.section} aria-labelledby="dossiers-en-cours">
    <div className={classes.sectionTete}>
      <h2 id="dossiers-en-cours">Dossiers en cours</h2>
      <Link href="/dossiers" className={classes.tous}>
        Voir tous les dossiers
        <ArrowRight aria-hidden="true" />
      </Link>
    </div>
    <ul className={classes.dossiers}>
      {dossiers.map((dossier) => {
        const statut = parseStatut(dossier.etat);
        const scrutins = dossier._count.scrutins;
        return (
          <Card
            key={dossier.id}
            as="li"
            padding="sm"
            className={classes.dossier}
            href={`/dossiers/${encodeURIComponent(dossier.uid)}`}
            title={
              <span className={classes.dossierTitre}>
                {formatDossierTitre(dossier.titre, dossier.procedureLibelle)}
              </span>
            }
            eyebrow={
              <>
                {statut ? (
                  <StatutBadge statut={statut} size="sm" objet="dossier" />
                ) : dossier.etat ? (
                  <Badge size="sm">{dossier.etat}</Badge>
                ) : null}
                <span className={classes.dossierScrutins}>
                  <Vote aria-hidden="true" />
                  {scrutins}
                  <span className="clair-visually-hidden">
                    {scrutins > 1 ? " scrutins" : " scrutin"}
                  </span>
                </span>
              </>
            }
          />
        );
      })}
    </ul>
  </section>
);
