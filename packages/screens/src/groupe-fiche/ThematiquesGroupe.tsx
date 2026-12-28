"use client";

import { useApiQuery } from "@clair/api-client";
import type { ApiData, Chambre, GroupeThematiques } from "@clair/data";
import { ErrorState, LoadingState } from "@clair/ui";
import { Radar as RadarIcon } from "lucide-react";
import { Radar } from "./Graphiques.tsx";
import classes from "./GroupeFicheScreen.module.css";
import { SansDonnee, TitreSection } from "./TitreSection.tsx";

const LIBELLES: Record<string, string> = {
  budget: "Budget",
  fiscalité: "Fiscalité",
  social: "Social",
  travail: "Travail",
  santé: "Santé",
  éducation: "Éducation",
  sécurité: "Sécurité",
  justice: "Justice",
  environnement: "Environnement",
  europe: "Europe",
  international: "International",
  immigration: "Immigration",
  institutions: "Institutions",
  agriculture: "Agriculture",
  économie: "Économie",
  culture: "Culture",
};

/** Seuils de scrutins en dessous desquels un thème n'est pas montré (ceux de apps/web). */
const MIN_SCRUTINS = 3;
const MIN_SCRUTINS_RADAR = 5;
const THEMES_DU_RADAR = 8;

const libelle = (thematique: string) => LIBELLES[thematique] ?? thematique;

const tonCohesion = (cohesion: number) =>
  cohesion >= 90 ? "haut" : cohesion < 75 ? "bas" : "moyen";

/** Cohésion du groupe par thématique de scrutins : radar des premiers thèmes, puis le détail. */
export const ThematiquesGroupe = ({
  chambre,
  slug,
  legislature,
  couleur,
}: {
  chambre: Chambre;
  slug: string;
  legislature: string;
  /** Couleur du groupe, pour le radar. */
  couleur: string;
}) => {
  const query = useApiQuery<ApiData<GroupeThematiques>>(
    `/groupes/${chambre}/${encodeURIComponent(slug)}/thematiques`,
    {
      legislature,
    },
  );
  const thematiques = query.data?.data.thematiques ?? [];
  const detail = thematiques
    .filter((item) => item.votesTotaux >= MIN_SCRUTINS)
    .sort((a, b) => b.cohesion - a.cohesion);
  const axes = thematiques
    .filter((item) => item.votesTotaux >= MIN_SCRUTINS_RADAR)
    .slice(0, THEMES_DU_RADAR)
    .map((item) => ({ label: libelle(item.thematique), valeur: item.cohesion }));
  return (
    <section aria-labelledby="thematiques" className={classes.section}>
      <TitreSection id="thematiques" icone={RadarIcon}>
        Cohésion par thématique
      </TitreSection>
      {query.isPending ? (
        <LoadingState label="Chargement des thématiques…" />
      ) : query.isError ? (
        <ErrorState
          message="Les thématiques n'ont pas pu être chargées."
          onRetry={() => query.refetch()}
        />
      ) : thematiques.length > 0 ? (
        <div className={classes.deuxColonnes}>
          <div className={classes.carte}>
            <h3 className={classes.titreCarte}>Radar de cohésion</h3>
            <Radar axes={axes} couleur={couleur} />
            <p className={classes.noteRadar}>
              Plus la zone est étendue, plus le groupe vote de façon unanime sur ce thème
            </p>
          </div>
          <div className={classes.carte}>
            <h3 id="detail-par-theme" className={classes.titreCarte}>
              Détail par thème
            </h3>
            {/* biome-ignore lint/a11y/noNoninteractiveTabindex: cadre défilant, atteignable au clavier. */}
            <section className={classes.cadre} tabIndex={0} aria-label="Cohésion de chaque thème">
              <ul className={classes.themes}>
                {detail.map(({ thematique, votesTotaux, cohesion }) => (
                  <li key={thematique} className={classes.theme}>
                    <span className={classes.themeTexte}>
                      <span className={classes.themeNom}>{libelle(thematique)}</span>
                      <span className={classes.themeScrutins}>{votesTotaux} scrutins</span>
                    </span>
                    <span className={classes.themeBarre} aria-hidden="true">
                      <span data-ton={tonCohesion(cohesion)} style={{ width: `${cohesion}%` }} />
                    </span>
                    <span className={classes.themeTaux} data-ton={tonCohesion(cohesion)}>
                      {cohesion}%<span className="clair-visually-hidden"> de cohésion</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      ) : (
        <SansDonnee icone={RadarIcon}>Aucune donnée thématique disponible.</SansDonnee>
      )}
    </section>
  );
};
