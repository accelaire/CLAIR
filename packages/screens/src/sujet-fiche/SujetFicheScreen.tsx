"use client";

import { ApiError, useApiQuery } from "@clair/api-client";
import type { PageMeta, SujetDetail, SujetDossier } from "@clair/data";
import { buildHref, Container, ErrorState, LoadingState, STATUTS, useNavigation } from "@clair/ui";
import { NotFoundScreen } from "../not-found/NotFoundScreen.tsx";
import { ContexteGouvernementalBandeau } from "../shared/contexte-gouvernemental/ContexteGouvernemental.tsx";
import { FilFiche } from "../shared/fiche/FilFiche.tsx";
import { PetitionsVisant } from "../shared/petitions/PetitionsVisant.tsx";
import type { ScreenProps } from "../shared/types.ts";
import { formatDate, statutSujet } from "../sujets-liste/format.ts";
import { ContexteSujet } from "./ContexteSujet.tsx";
import { DocumentsLies, DossiersSujet } from "./DossiersSujet.tsx";
import { ParcoursSujet } from "./ParcoursSujet.tsx";
import {
  DOSSIERS_DU_SUJET,
  parseSujetFicheParams,
  type SujetFicheParams,
  sujetFicheParamsOf,
} from "./params.ts";
import { RessourcesSujet } from "./RessourcesSujet.tsx";
import { ScrutinsSujet } from "./ScrutinsSujet.tsx";
import { StatsGroupes } from "./StatsGroupes.tsx";
import classes from "./SujetFicheScreen.module.css";

/** Données chargées par la route : le sujet et ses dossiers. */
export type SujetFicheInitial = {
  sujet: { data: SujetDetail };
  dossiers?: PageMeta<SujetDossier>;
};

export type SujetFicheScreenProps = ScreenProps<SujetFicheInitial> & { slug: string };

/**
 * Fiche d'un sujet : en-tête (statut, dates), parcours parlementaire, contexte (résumé IA
 * signalé, loi promulguée), ressources, dossiers, groupes politiques et scrutins.
 * Remplace `app/sujets/[slug]/PageClient.tsx` de apps/web.
 */
export const SujetFicheScreen = ({ slug, params, initialData }: SujetFicheScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const etat = parseSujetFicheParams(params);
  const detail = useApiQuery<{ data: SujetDetail }>(
    `/sujets/${encodeURIComponent(slug)}`,
    {},
    { initialData: initialData?.sujet },
  );
  const sujet = detail.data?.data;
  const dossiersQuery = useApiQuery<PageMeta<SujetDossier>>(
    `/sujets/${encodeURIComponent(slug)}/dossiers`,
    DOSSIERS_DU_SUJET,
    { initialData: initialData?.dossiers, enabled: sujet !== undefined },
  );
  const dossiers = dossiersQuery.data?.data ?? [];

  const hrefPour = (changement: Partial<SujetFicheParams>) =>
    buildHref(pathname, sujetFicheParamsOf({ ...etat, ...changement }));

  if (detail.isPending) {
    return (
      <Container className={classes.page}>
        <LoadingState label="Chargement du sujet…" />
      </Container>
    );
  }
  if (detail.isError) {
    if (detail.error instanceof ApiError && detail.error.status === 404) return <NotFoundScreen />;
    return (
      <Container className={classes.page}>
        <ErrorState onRetry={() => void detail.refetch()} />
      </Container>
    );
  }
  if (!sujet) return <NotFoundScreen />;

  const statut = statutSujet(sujet.status);
  const dates = [
    sujet.dateDebut ? { cle: "depot", texte: `Déposé le ${formatDate(sujet.dateDebut)}` } : null,
    sujet.dateDernierVote
      ? { cle: "vote", texte: `Dernier vote le ${formatDate(sujet.dateDernierVote)}` }
      : null,
    statut === "promulgue" && sujet.dateFin
      ? { cle: "promulgation", texte: `Promulgué le ${formatDate(sujet.dateFin)}` }
      : null,
  ].filter((date) => date !== null);

  return (
    <Container className={classes.page}>
      <FilFiche parents={[{ label: "Sujets", href: "/sujets" }]} courant={sujet.label} />
      <header className={classes.entete}>
        <div className={classes.pastilles}>
          <span className={classes.statut} data-statut={statut}>
            {STATUTS[statut].label}
          </span>
          {sujet.category ? <span className={classes.categorie}>{sujet.category}</span> : null}
        </div>
        <h1 className={classes.titre}>{sujet.label}</h1>
        {sujet.description ? <p className={classes.description}>{sujet.description}</p> : null}
        {dates.length > 0 ? (
          <ul className={classes.dates}>
            {dates.map(({ cle, texte }) => (
              <li key={cle} data-date={cle}>
                {texte}
              </li>
            ))}
          </ul>
        ) : null}
      </header>

      <ContexteGouvernementalBandeau contexte={sujet.gouvernement} />
      <PetitionsVisant petitions={sujet.petitionsVisant} />
      <ParcoursSujet slug={slug} sujet={sujet} dossiers={dossiers} />
      <ContexteSujet sujet={sujet} dossiers={dossiers} />
      <RessourcesSujet slug={slug} liens={sujet.liens} />

      <div className={classes.tableau}>
        <div className={classes.dossiers}>
          <DossiersSujet dossiers={dossiers} />
          <DocumentsLies slug={slug} />
        </div>
        <div className={classes.groupes}>
          <StatsGroupes
            slug={slug}
            dossiers={dossiers}
            chambre={etat.groupes}
            tri={etat.tri}
            onChange={(choix) => navigate(hrefPour(choix))}
          />
        </div>
        <div className={classes.scrutins}>
          <ScrutinsSujet
            slug={slug}
            totalSujet={sujet.scrutinCount}
            chambre={etat.chambre}
            nature={etat.nature}
            page={etat.page}
            hrefFor={(filtres) => hrefPour(filtres)}
            navigate={navigate}
          />
        </div>
      </div>
    </Container>
  );
};
