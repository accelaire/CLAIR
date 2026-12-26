"use client";

import { ApiError, useApiQuery } from "@clair/api-client";
import { estAdopte, type ScrutinDetail } from "@clair/data";
import {
  Button,
  buildHref,
  Container,
  EmptyState,
  ErrorState,
  LoadingState,
  parseStatut,
  type TabItem,
  Tabs,
  useNavigation,
} from "@clair/ui";
import { ArrowRight, FileText, MessageSquare, Vote } from "lucide-react";
import { MotionCensureBandeau } from "../shared/contexte-gouvernemental/ContexteGouvernemental.tsx";
import { EncartSoutien } from "../shared/encart-soutien/EncartSoutien.tsx";
import { EnClair } from "../shared/fiche/EnClair.tsx";
import { FilFiche } from "../shared/fiche/FilFiche.tsx";
import { dossierTitreCourtLisible } from "../shared/fiche/titres.ts";
import { TitreScrutin } from "../shared/legifrance/TitreScrutin.tsx";
import { useOngletAncre } from "../shared/onglet-ancre.ts";
import { libelleSort } from "../shared/parlementaires/chambre.ts";
import type { ScreenProps } from "../shared/types.ts";
import { AmendementsOnglet } from "./AmendementsOnglet.tsx";
import { DebatsOnglet } from "./DebatsOnglet.tsx";
import { DossierBandeau } from "./DossierBandeau.tsx";
import {
  ONGLETS,
  type Onglet,
  parseScrutinFicheParams,
  type ScrutinFicheParams,
  scrutinApiQuery,
  scrutinFicheParamsOf,
} from "./params.ts";
import classes from "./ScrutinFicheScreen.module.css";
import { ScrutinInfos } from "./ScrutinInfos.tsx";
import { VotesOnglet } from "./VotesOnglet.tsx";

export type ScrutinFicheScreenProps = ScreenProps<{ data: ScrutinDetail }> & {
  /** Numéro du scrutin (dans l'adresse) ; la chambre et la session viennent de `params`. */
  numero: number;
};

/**
 * Fiche d'un scrutin : titre et résultat, dossier législatif, résumé IA signalé comme tel, informations (date,
 * demandeurs, mode, résultat officiel), puis onglets dans l'URL (`?onglet=`) : amendements mis aux
 * voix, débats qui ont précédé le vote, votes par groupe et par élu. Le scrutin est identifié par
 * son numéro, sa chambre et sa session (le numéro seul est ambigu).
 */
export const ScrutinFicheScreen = ({
  numero,
  params: rawParams,
  initialData,
}: ScrutinFicheScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const params = parseScrutinFicheParams(rawParams);
  const query = useApiQuery<{ data: ScrutinDetail }>(
    `/scrutins/${encodeURIComponent(numero)}`,
    scrutinApiQuery(params),
    { initialData },
  );

  const href = (patch: Partial<ScrutinFicheParams>) =>
    buildHref(pathname, scrutinFicheParamsOf({ ...params, ...patch }));
  /** Un filtre change : la page des débats revient à 1. */
  const update = (patch: Partial<ScrutinFicheParams>) => navigate(href({ page: 1, ...patch }));
  // Anciens liens d'apps/web : `#amendements`, `#debats`, `#vote`.
  const barreOnglets = useOngletAncre(ONGLETS, (onglet) => href({ onglet, page: 1 }));

  if (query.isPending) {
    return (
      <Container className={classes.page}>
        <LoadingState label="Chargement du scrutin…" variant="skeleton" lines={8} />
      </Container>
    );
  }

  if (query.isError) {
    const introuvable = query.error instanceof ApiError && query.error.status === 404;
    return (
      <Container className={classes.page}>
        {introuvable ? (
          <EmptyState
            title="Scrutin introuvable"
            description="Ce numéro ne correspond à aucun scrutin de cette chambre et de cette période."
            action={
              <Button href="/scrutins" variant="secondaire">
                Voir tous les scrutins
              </Button>
            }
          />
        ) : (
          <ErrorState
            message="Le scrutin n'a pas pu être chargé. Vérifiez votre connexion puis réessayez."
            onRetry={() => query.refetch()}
          />
        )}
      </Container>
    );
  }

  const scrutin = query.data.data;
  const statut = parseStatut(scrutin.sort);
  const amendementsCount = scrutin.amendements.length;
  const libelleDebats =
    scrutin.debatRattache === undefined
      ? "Débats"
      : scrutin.debatRattache
        ? "Débat du vote"
        : "Débats du jour";

  const items: (TabItem & { value: Onglet })[] = [
    ...(amendementsCount > 0
      ? [
          {
            value: "amendements" as const,
            label: "Amendements",
            count: amendementsCount,
            icon: <FileText />,
            content: (
              <AmendementsOnglet
                scrutin={scrutin}
                debatHref={
                  scrutin.totalInterventions > 0 ? href({ onglet: "debats", page: 1 }) : null
                }
              />
            ),
          },
        ]
      : []),
    ...(scrutin.totalInterventions > 0
      ? [
          {
            value: "debats" as const,
            label: libelleDebats,
            count: scrutin.totalInterventions,
            icon: <MessageSquare />,
            content: (
              <DebatsOnglet
                scrutin={scrutin}
                params={params}
                update={update}
                hrefFor={(page) => href({ onglet: "debats", page })}
              />
            ),
          },
        ]
      : []),
    {
      value: "vote",
      label: "Vote",
      count: scrutin.totalVotes,
      icon: <Vote />,
      content: <VotesOnglet scrutin={scrutin} params={params} update={update} />,
    },
  ];
  const ongletParDefaut: Onglet = amendementsCount > 0 ? "amendements" : "vote";
  const onglet = items.some((item) => item.value === params.onglet)
    ? params.onglet
    : ongletParDefaut;

  const { motionCensure } = scrutin;
  /** Ouvre l'onglet « Vote » et amène la barre d'onglets à l'écran. */
  const voirVotes = () => {
    navigate(href({ onglet: ongletParDefaut === "vote" ? "" : "vote", page: 1 }));
    barreOnglets.current?.scrollIntoView?.({ block: "start" });
  };

  return (
    <Container className={classes.page}>
      <FilFiche
        parents={[
          { label: "Scrutins", href: "/scrutins" },
          ...(scrutin.dossier
            ? [
                {
                  label:
                    dossierTitreCourtLisible(scrutin.dossier.titreCourt) ?? scrutin.dossier.titre,
                  href: `/dossiers/${encodeURIComponent(scrutin.dossier.uid)}`,
                },
              ]
            : []),
        ]}
        courant={`Scrutin n°${scrutin.numero}`}
      />
      <TitreScrutin
        key={scrutin.id}
        titre={scrutin.titre}
        renvois={scrutin.renvoisTitre}
        className={classes.titre}
      />
      <div className={classes.resultat}>
        <span className={classes.sort} data-adopte={estAdopte(scrutin.sort) || undefined}>
          {statut ? libelleSort(scrutin.sort) : scrutin.sort}
        </span>
        <p className={classes.voix}>
          <strong data-position="pour">{scrutin.nombrePour}</strong>
          {/* Une motion de censure ne compte que les voix pour : on dit le seuil. */}
          {motionCensure?.majoriteRequise != null ? (
            <> voix pour, {motionCensure.majoriteRequise.toLocaleString("fr-FR")} requises</>
          ) : (
            <>
              {" pour · "}
              <strong data-position="contre">{scrutin.nombreContre}</strong> contre
              {scrutin.nombreAbstention > 0 ? (
                <>
                  {" · "}
                  <strong data-position="abstention">{scrutin.nombreAbstention}</strong> abstention
                  {scrutin.nombreAbstention > 1 ? "s" : ""}
                </>
              ) : null}
            </>
          )}
        </p>
        <button type="button" className={classes.voirVotes} onClick={voirVotes}>
          Voir qui a voté
          <ArrowRight aria-hidden="true" />
        </button>
      </div>

      <MotionCensureBandeau motion={motionCensure} />
      {scrutin.dossier ? <DossierBandeau dossier={scrutin.dossier} /> : null}

      {scrutin.resumeIA ? (
        <EnClair
          resume={scrutin.resumeIA}
          renvois={scrutin.renvoisResume}
          version="le jour du vote"
        />
      ) : null}

      <div className={classes.grille}>
        <aside className={classes.aside} aria-label="Informations sur le scrutin">
          <ScrutinInfos scrutin={scrutin} />
        </aside>
        <section ref={barreOnglets} className={classes.contenu} aria-labelledby="detail-scrutin">
          <h2 id="detail-scrutin" className="clair-visually-hidden">
            Détail du scrutin
          </h2>
          <Tabs
            label="Détail du scrutin"
            items={items}
            value={onglet}
            onChange={(value) => {
              const choisi = ONGLETS.find((item) => item === value) ?? "";
              navigate(href({ onglet: choisi === ongletParDefaut ? "" : choisi, page: 1 }));
            }}
          />
        </section>
      </div>
      <EncartSoutien />
    </Container>
  );
};
