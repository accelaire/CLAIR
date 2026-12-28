"use client";

import { ApiError, useApiQuery } from "@clair/api-client";
import type {
  ApplicationDuMembre,
  AuditionsDuMembre,
  MembreGouvernementDetailReponse,
  QuestionsDuMembre,
  ReponseDeclarations,
} from "@clair/data";
import {
  buildHref,
  Container,
  EmptyState,
  ErrorState,
  LoadingState,
  MandatsTimeline,
  Tabs,
  useNavigation,
} from "@clair/ui";
import { GitCompareArrows } from "lucide-react";
import type { ReactNode } from "react";
import { AllerPlusLoin } from "../shared/aller-plus-loin/AllerPlusLoin.tsx";
import { ApplicationMembre } from "../shared/application-lois/ApplicationMembre.tsx";
import { ListeLoisApplication } from "../shared/application-lois/ListeLoisApplication.tsx";
import { ListeAuditions } from "../shared/auditions/ListeAuditions.tsx";
import { DeclarationsHatvp } from "../shared/declarations/DeclarationsHatvp.tsx";
import { parcoursDuMembre } from "../shared/gouvernements/BilanEntree.tsx";
import { nomPersonne } from "../shared/gouvernements/gouvernements.ts";
import {
  SOURCE_HISTORIQUE,
  SOURCE_SENAT,
  sourceComposition,
  sourceLexImpact,
} from "../shared/gouvernements/LigneSources.tsx";
import { StatsGouvernement } from "../shared/gouvernements/StatsGouvernement.tsx";
import { mesurer } from "../shared/mesure/mesure.ts";
import { useOngletAncre } from "../shared/onglet-ancre.ts";
import { QuestionsMembre } from "../shared/questions/QuestionsMembre.tsx";
import { QuestionsRecuesListe } from "../shared/questions/QuestionsRecuesListe.tsx";
import { cumulerStatsQuestions, totalRecues } from "../shared/questions/questions.ts";
import type { ScreenProps } from "../shared/types.ts";
import { EnTeteMinistre } from "./EnTeteMinistre.tsx";
import classes from "./MinistreFicheScreen.module.css";
import { lectureDuMinistre } from "./ministre.ts";
import { ONGLETS_MINISTRE, type OngletMinistre, parseMinistreFicheParams } from "./params.ts";

/** Données chargées par la route ; un bloc absent se charge dans le navigateur. */
export type MinistreFicheInitialData = {
  membre?: MembreGouvernementDetailReponse;
  questions?: QuestionsDuMembre;
  application?: ApplicationDuMembre;
  declarations?: ReponseDeclarations;
  auditions?: AuditionsDuMembre;
};

export type MinistreFicheScreenProps = ScreenProps<MinistreFicheInitialData> & { slug: string };

const LIBELLES: Record<OngletMinistre, string> = {
  "questions-recues": "Questions reçues",
  auditions: "Auditions",
  application: "Ses lois",
  declarations: "Déclarations HATVP",
};

/**
 * Page d'un membre du Gouvernement sans fiche d'élu (la plupart des ministres d'avant 2007), au
 * gabarit d'une fiche : en-tête, bilan au Gouvernement, questions reçues, application de ses lois,
 * parcours, puis ses listes en onglets (`?onglet=`). Une liste vide n'a pas d'onglet, un bloc en
 * panne disparaît sans faire tomber la page. Reprise de `/gouvernements/membres/[slug]`, apps/web.
 */
export const MinistreFicheScreen = ({
  slug,
  params = {},
  initialData = {},
}: MinistreFicheScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const chemin = `/gouvernements/membres/${encodeURIComponent(slug)}`;
  const membre = useApiQuery<MembreGouvernementDetailReponse>(
    chemin,
    {},
    { initialData: initialData.membre },
  );
  const enabled = membre.isSuccess;
  const questions = useApiQuery<QuestionsDuMembre>(
    `${chemin}/questions`,
    {},
    { initialData: initialData.questions, enabled },
  ).data;
  const application = useApiQuery<ApplicationDuMembre>(
    `${chemin}/application-lois`,
    {},
    { initialData: initialData.application, enabled },
  ).data;
  const declarations = useApiQuery<ReponseDeclarations>(
    `${chemin}/declarations`,
    { contenu: "dernier" },
    { initialData: initialData.declarations, enabled },
  ).data;
  const auditions = useApiQuery<AuditionsDuMembre>(
    `${chemin}/auditions`,
    {},
    { initialData: initialData.auditions, enabled },
  ).data;
  const ongletHref = (onglet: OngletMinistre) => buildHref(pathname, { onglet });
  const barre = useOngletAncre(ONGLETS_MINISTRE, ongletHref);

  if (membre.isPending) {
    return (
      <Container className={classes.page}>
        <LoadingState label="Chargement de la fiche…" />
      </Container>
    );
  }
  if (membre.isError) {
    return (
      <Container className={classes.page}>
        {membre.error instanceof ApiError && membre.error.status === 404 ? (
          <EmptyState
            title="Membre du Gouvernement introuvable"
            description="Cette adresse ne correspond à aucun membre du Gouvernement connu de CLAIR."
          />
        ) : (
          <ErrorState
            message="La fiche n'a pas pu être chargée. Vérifiez votre connexion puis réessayez."
            onRetry={() => membre.refetch()}
          />
        )}
      </Container>
    );
  }

  const { data: m, source, sourceHistorique } = membre.data;
  const { fonctions, entrees, enCours } = lectureDuMinistre(m);
  const recues = questions?.data.total ?? null;
  const parPoste = new Map(questions?.data.postes.map((p) => [p.uid, p.questions]));
  const sources = [
    sourceComposition(source.url),
    ...(sourceHistorique ? [{ ...SOURCE_HISTORIQUE, url: sourceHistorique.url }] : []),
    ...(totalRecues(recues) > 0 || m.postes.some((p) => p.bilan) ? [SOURCE_SENAT] : []),
    ...(application?.data.chefDeFile || application?.data.cosignataire
      ? [sourceLexImpact(application.source.url)]
      : []),
  ];

  /** Contenu de chaque onglet ; `null` : pas d'onglet. */
  const panneaux: Record<OngletMinistre, ReactNode | null> = {
    "questions-recues":
      recues && totalRecues(recues) > 0 ? (
        <QuestionsRecuesListe
          portee={{ membre: m.slug }}
          parNature={{
            ecrite: recues.ecrites.recues,
            orale: recues.orales.recues,
            gouvernement: recues.gouvernement.recues,
          }}
        />
      ) : null,
    auditions:
      auditions && auditions.data.total > 0 ? <ListeAuditions reponse={auditions} /> : null,
    application:
      application && application.data.lois.length > 0 ? (
        <ListeLoisApplication lois={application.data.lois} role />
      ) : null,
    declarations:
      declarations && declarations.data.declarations.length > 0 ? (
        <DeclarationsHatvp
          declarations={declarations.data.declarations}
          source={declarations.source}
          cheminApi={`${chemin}/declarations`}
        />
      ) : null,
  };
  const visibles = ONGLETS_MINISTRE.filter((onglet) => panneaux[onglet] !== null);
  const demande = parseMinistreFicheParams(params).onglet;
  const actif = visibles.find((onglet) => onglet === demande) ?? visibles[0];

  return (
    <Container className={classes.page}>
      <EnTeteMinistre m={m} sources={sources} />
      <div className={classes.bloc}>
        <StatsGouvernement fonctions={fonctions} />
      </div>
      <div className={classes.bloc}>
        <AllerPlusLoin
          actions={[
            {
              href: `/gouvernements/membres?compare=${encodeURIComponent(m.slug)}`,
              icone: GitCompareArrows,
              titre: "Comparer avec un autre ministre",
              description: "Textes portés, questions reçues, réponses en séance, côte à côte.",
            },
          ]}
        />
      </div>
      {questions ? <QuestionsMembre reponse={questions} /> : null}
      {application ? (
        <ApplicationMembre reponse={application} enFonction={enCours !== null} />
      ) : null}
      <MandatsTimeline
        title="Parcours"
        mandats={[]}
        postes={parcoursDuMembre(entrees, ({ postes }) =>
          cumulerStatsQuestions(postes.map(({ uid }) => parPoste.get(uid))),
        )}
      />
      {actif ? (
        <section ref={barre} className={classes.onglets} aria-label="Activité">
          <Tabs
            variant="souligne"
            label={`Activité de ${nomPersonne(m)}`}
            value={actif}
            onChange={(valeur) => {
              const suivant = visibles.find((onglet) => onglet === valeur);
              if (!suivant || suivant === actif) return;
              mesurer("Onglet de fiche", { onglet: suivant });
              navigate(ongletHref(suivant));
            }}
            items={visibles.map((onglet) => ({
              value: onglet,
              label: LIBELLES[onglet],
              // Seul l'onglet ouvert est rendu : les autres ne chargent rien.
              content: onglet === actif ? panneaux[onglet] : null,
            }))}
          />
        </section>
      ) : null}
    </Container>
  );
};
