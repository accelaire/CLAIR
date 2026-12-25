"use client";

import { useApiQuery } from "@clair/api-client";
import type {
  ApiData,
  ApplicationDuMembre,
  AuditionsDuMembre,
  Chambre,
  PageVotes,
  PageVotesParDossier,
  ParlementaireDetail,
  QuestionsDuMembre,
  ReponseDeclarations,
} from "@clair/data";
import { buildHref, Container, ErrorState, LoadingState, Tabs, useNavigation } from "@clair/ui";
import { ApplicationMembre } from "../shared/application-lois/ApplicationMembre.tsx";
import { ListeLoisApplication } from "../shared/application-lois/ListeLoisApplication.tsx";
import { ListeAuditions } from "../shared/auditions/ListeAuditions.tsx";
import { DeclarationsHatvp } from "../shared/declarations/DeclarationsHatvp.tsx";
import { EncartSoutien } from "../shared/encart-soutien/EncartSoutien.tsx";
import { fonctionEnCours } from "../shared/gouvernements/gouvernements.ts";
import { mesurer } from "../shared/mesure/mesure.ts";
import { useOngletAncre } from "../shared/onglet-ancre.ts";
import { CHAMBRE_CONFIG } from "../shared/parlementaires/chambre.ts";
import { QuestionsFiche } from "../shared/questions/QuestionsFiche.tsx";
import { QuestionsMembre } from "../shared/questions/QuestionsMembre.tsx";
import { QuestionsRecuesListe } from "../shared/questions/QuestionsRecuesListe.tsx";
import { membreAvecQuestions, totalRecues } from "../shared/questions/questions.ts";
import type { ScreenProps } from "../shared/types.ts";
import { FicheComparer } from "./FicheComparer.tsx";
import { FicheEnTete } from "./FicheEnTete.tsx";
import { FicheMandats } from "./FicheMandats.tsx";
import { FicheResumeIA } from "./FicheResumeIA.tsx";
import { FicheStatistiques } from "./FicheStatistiques.tsx";
import { nombreMandats, titreBilan } from "./meta.ts";
import { OngletAmendements } from "./OngletAmendements.tsx";
import type { OngletProps } from "./OngletCommun.tsx";
import { OngletInterventions } from "./OngletInterventions.tsx";
import { OngletVotes } from "./OngletVotes.tsx";
import classes from "./ParlementaireFicheScreen.module.css";
import {
  FICHE_QUERY,
  ONGLETS,
  type OngletFiche,
  type ParlementaireFicheFiltres,
  parlementaireFicheParamsOf,
  parseParlementaireFicheParams,
} from "./params.ts";

/** Données chargées par la route : la fiche, et la première page de votes, selon la vue. */
export type ParlementaireFicheInitialData = {
  fiche?: ApiData<ParlementaireDetail>;
  votes?: PageVotes;
  votesParDossier?: PageVotesParDossier;
  /** Blocs d'un membre du Gouvernement, lus côté serveur : une panne retire le bloc, pas la fiche. */
  questionsRecues?: QuestionsDuMembre;
  applicationLois?: ApplicationDuMembre;
  auditions?: AuditionsDuMembre;
  /** Déclarations HATVP, avec le contenu de la plus récente ; à défaut, la liste de la fiche. */
  declarationsHatvp?: ReponseDeclarations;
};

export type ParlementaireFicheScreenProps = ScreenProps<ParlementaireFicheInitialData> & {
  chambre: Chambre;
  slug: string;
};

/** Filtres propres à un onglet, remis à zéro quand on en change (période et chambre restent). */
const ONGLET_PAR_DEFAUT: Pick<
  ParlementaireFicheFiltres,
  "page" | "vue" | "role" | "dissidents" | "votesPublics" | "type"
> = {
  page: 1,
  vue: "dossier",
  role: "",
  dissidents: false,
  votesPublics: false,
  type: "",
};

/**
 * Fiche d'un député ou d'un sénateur, dans l'ordre d'apps/web : en-tête, statistiques (calculées),
 * questions reçues et application de ses lois (membre du Gouvernement), mandats, « Aller plus
 * loin », synthèse (IA), encart de soutien, puis les onglets. Une liste vide n'a pas d'onglet.
 * L'onglet actif, sa page et ses filtres vivent dans l'URL. Fusionne les fiches député et
 * sénateur de apps/web.
 */
export const ParlementaireFicheScreen = ({
  chambre,
  slug,
  params = {},
  initialData = {},
}: ParlementaireFicheScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const { chemin } = CHAMBRE_CONFIG[chambre];
  const filtres = parseParlementaireFicheParams(params);
  const query = useApiQuery<ApiData<ParlementaireDetail>>(
    `${chemin}/${encodeURIComponent(slug)}`,
    FICHE_QUERY,
    {
      initialData: initialData.fiche,
    },
  );
  // Anciens liens d'apps/web : `#votes`, `#interventions`, `#amendements`.
  const ongletHref = (onglet: OngletFiche) =>
    buildHref(pathname, parlementaireFicheParamsOf({ ...filtres, ...ONGLET_PAR_DEFAUT, onglet }));
  const barreOnglets = useOngletAncre(ONGLETS, ongletHref);

  if (query.isPending) {
    return (
      <Container className={classes.page}>
        <LoadingState label="Chargement de la fiche…" />
      </Container>
    );
  }
  if (query.isError) {
    return (
      <Container className={classes.page}>
        <ErrorState
          message="La fiche n'a pas pu être chargée. Vérifiez votre connexion puis réessayez."
          onRetry={() => query.refetch()}
        />
      </Container>
    );
  }

  const fiche = query.data.data;
  const aller = (suivants: ParlementaireFicheFiltres) =>
    navigate(buildHref(pathname, parlementaireFicheParamsOf(suivants)));
  const deuxChambres =
    new Set(fiche.mandatsParlementaires.map((mandat) => mandat.chambre)).size > 1;
  const ongletProps: OngletProps = {
    chemin,
    slug,
    // Le filtre de chambre ne vaut que pour un élu passé par les deux chambres.
    filtres: deuxChambres ? filtres : { ...filtres, chambre: "" },
    changer: (changement) => aller({ ...filtres, ...changement, page: 1 }),
    pageHref: (page) => buildHref(pathname, parlementaireFicheParamsOf({ ...filtres, page })),
    dateMin: fiche.mandatsParlementaires
      .map((mandat) => mandat.dateDebut.slice(0, 10))
      .sort()
      .at(0),
    deuxChambres,
  };

  const { listes } = fiche;
  const { questionsRecues, applicationLois, auditions, declarationsHatvp } = initialData;
  const fonctions = fiche.fonctionsGouvernementales ?? [];
  const auGouvernement = fonctionEnCours(fonctions, fiche.sexe) !== null;
  const recues = questionsRecues?.data.total ?? null;
  const membreRecues = membreAvecQuestions(fonctions);
  const lois = applicationLois?.data.lois ?? [];
  const declarations = declarationsHatvp?.data.declarations ?? fiche.declarations;
  // Sans `listes` (réponse ancienne), tous les onglets : mieux vaut un onglet vide qu'une liste cachée.
  const items = [
    { value: "votes", label: "Votes récents", visible: listes?.votes !== 0 },
    { value: "interventions", label: "Interventions", visible: listes?.interventions !== 0 },
    { value: "amendements", label: "Amendements", visible: listes?.amendements !== 0 },
    { value: "questions", label: "Questions posées", visible: listes?.questions !== 0 },
    { value: "questions-recues", label: "Questions reçues", visible: totalRecues(recues) > 0 },
    { value: "auditions", label: "Auditions", visible: (auditions?.data.total ?? 0) > 0 },
    { value: "application", label: "Ses lois", visible: lois.length > 0 },
    { value: "declarations", label: "Déclarations HATVP", visible: declarations.length > 0 },
  ] satisfies Array<{ value: OngletFiche; label: string; visible: boolean }>;
  const visibles = items.filter((item) => item.visible);
  const onglet =
    visibles.find((item) => item.value === filtres.onglet)?.value ?? visibles[0]?.value;
  const premierePage =
    filtres.page === 1 &&
    !filtres.dissidents &&
    !filtres.dateFrom &&
    !filtres.dateTo &&
    !filtres.chambre;

  /** Seul l'onglet actif est rendu : les autres ne chargent rien. */
  const contenu = (valeur: OngletFiche) => {
    if (valeur !== onglet) return null;
    switch (valeur) {
      case "votes":
        return (
          <OngletVotes
            {...ongletProps}
            initialVotes={premierePage ? initialData.votes : undefined}
            initialDossiers={premierePage ? initialData.votesParDossier : undefined}
          />
        );
      case "amendements":
        return <OngletAmendements {...ongletProps} listes={listes} />;
      case "interventions":
        return <OngletInterventions {...ongletProps} />;
      case "declarations":
        return (
          <DeclarationsHatvp
            declarations={declarations}
            source={declarationsHatvp?.source}
            cheminApi={`${chemin}/${encodeURIComponent(slug)}/declarations`}
          />
        );
      case "questions":
        return (
          <QuestionsFiche
            slug={slug}
            chambre={chambre}
            deuxChambres={deuxChambres}
            parNatureInitial={fiche.stats?.questionsParNature}
          />
        );
      case "questions-recues":
        return membreRecues ? (
          <QuestionsRecuesListe
            portee={{ membre: membreRecues }}
            parNature={
              recues
                ? {
                    ecrite: recues.ecrites.recues,
                    orale: recues.orales.recues,
                    gouvernement: recues.gouvernement.recues,
                  }
                : undefined
            }
          />
        ) : null;
      case "auditions":
        return auditions ? <ListeAuditions reponse={auditions} /> : null;
      case "application":
        return <ListeLoisApplication lois={lois} role />;
    }
  };
  /** Une carte de statistique mène à l'onglet qui la détaille, s'il existe. */
  const listeHref = (valeur: OngletFiche) =>
    visibles.some((item) => item.value === valeur) ? ongletHref(valeur) : undefined;

  return (
    <Container className={classes.page}>
      <FicheEnTete
        fiche={fiche}
        chambre={chambre}
        questionsRecues={questionsRecues}
        applicationLois={applicationLois}
      />
      {fiche.stats ? (
        <FicheStatistiques
          stats={fiche.stats}
          titre={
            fiche.actif || auGouvernement
              ? "Statistiques"
              : titreBilan(nombreMandats(fiche, chambre) > 1)
          }
          calculeLe={fiche.statsCalculatedAt}
          chambre={chambre}
          fonctions={fiche.mandats}
          listeHref={listeHref}
          fonctionsGouvernementales={fonctions}
          gouvernementEnCours={auGouvernement}
        />
      ) : null}
      {questionsRecues ? (
        <QuestionsMembre reponse={questionsRecues} titre="Questions reçues au Gouvernement" />
      ) : null}
      {applicationLois ? (
        <ApplicationMembre reponse={applicationLois} enFonction={auGouvernement} />
      ) : null}
      <FicheMandats fiche={fiche} />
      <FicheComparer
        chambre={chambre}
        slug={fiche.slug}
        ministre={fonctions.find((f) => f.type === "poste_ministeriel" && f.membreSlug)?.membreSlug}
      />
      <FicheResumeIA {...fiche} titre={fonctions.length > 0 ? "Portrait" : undefined} />
      <EncartSoutien espace={false} />
      {onglet ? (
        <section ref={barreOnglets} className={classes.section} aria-label="Activité">
          <Tabs
            variant="souligne"
            label={`Activité de ${fiche.prenom} ${fiche.nom}`}
            value={onglet}
            onChange={(valeur) => {
              const suivant = visibles.find((item) => item.value === valeur);
              if (!suivant) return;
              if (suivant.value !== onglet) mesurer("Onglet de fiche", { onglet: suivant.value });
              aller({ ...filtres, ...ONGLET_PAR_DEFAUT, onglet: suivant.value });
            }}
            items={visibles.map(({ value, label }) => ({ value, label, content: contenu(value) }))}
          />
        </section>
      ) : null}
    </Container>
  );
};
