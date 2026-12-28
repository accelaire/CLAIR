"use client";

import { ApiError, useApiQuery } from "@clair/api-client";
import type { ActivitesPage, LobbyisteDetail } from "@clair/data";
import {
  buildHref,
  Container,
  ErrorState,
  LoadingState,
  LobbyisteLogo,
  type TabItem,
  Tabs,
  useNavigation,
} from "@clair/ui";
import { ExternalLink, Globe } from "lucide-react";
import type { ReactNode } from "react";
import { NotFoundScreen } from "../not-found/NotFoundScreen.tsx";
import { FilFiche } from "../shared/fiche/FilFiche.tsx";
import {
  categorieEnLettres,
  etatDInscription,
  lienHatvp,
  secteursDe,
} from "../shared/lobbying/lobbying.ts";
import { useOngletAncre } from "../shared/onglet-ancre.ts";
import type { ScreenProps } from "../shared/types.ts";
import { ActivitesLobbyiste } from "./ActivitesLobbyiste.tsx";
import { ActivitesRetirees } from "./ActivitesRetirees.tsx";
import { ChiffresLobbyiste } from "./ChiffresLobbyiste.tsx";
import { Exercices } from "./Exercices.tsx";
import classes from "./LobbyisteFicheScreen.module.css";
import { AmendementsCitants, Concordances } from "./Preuves.tsx";
import {
  lobbyisteFicheParamsOf,
  ONGLETS_LOBBYISTE,
  type OngletLobbyiste,
  parseLobbyisteFicheParams,
} from "./params.ts";
import { Relations } from "./Relations.tsx";

export type LobbyisteFicheScreenProps = ScreenProps<{ data: LobbyisteDetail }> & {
  id: string;
  /** Page d'activités de l'URL, chargée par la route. */
  initialActivites?: ActivitesPage;
};

/** Adresse du site déclaré, en http(s) seulement ; `null` si elle n'est pas exploitable. */
export const siteWebHref = (siteWeb: string | null) => {
  if (!siteWeb) return null;
  const adresse = /^https?:\/\//i.test(siteWeb) ? siteWeb : `https://${siteWeb}`;
  try {
    return new URL(adresse).href;
  } catch {
    return null;
  }
};

/** Nom d'usage et sigle, s'ils disent autre chose que le nom du registre. */
const nomUsuel = ({ nomUsage, sigle }: LobbyisteDetail) =>
  [nomUsage, sigle === nomUsage ? null : sigle].filter(Boolean).join(" · ");

/** Nom, catégorie, secteurs et état d'inscription au répertoire. */
const Entete = ({ lobbyiste: o }: { lobbyiste: LobbyisteDetail }) => {
  const categorie = categorieEnLettres(o);
  const usuel = nomUsuel(o);
  return (
    <header className={classes.entete}>
      <LobbyisteLogo nom={o.nom} size="lg" decorative />
      <div className={classes.identite}>
        <h1 className={classes.titre}>{o.nom}</h1>
        {usuel ? <p className={classes.nomUsage}>{usuel}</p> : null}
        <div className={classes.reperes}>
          {categorie ? (
            <span className={classes.etiquette} data-type="">
              {categorie}
            </span>
          ) : null}
          {secteursDe(o).map((secteur) => (
            <span key={secteur} className={classes.etiquette}>
              {secteur}
            </span>
          ))}
          {o.siren ? <span>SIREN: {o.siren}</span> : null}
        </div>
        <p className={classes.inscription}>
          {etatDInscription(o) ?? "Inscrite au répertoire des représentants d’intérêts"}
          {o.motifCessation ? ` (motif publié : ${o.motifCessation.toLowerCase()})` : null}
          {!o.sortiDuRegistreLe && o.identifiantNational ? (
            <>
              {" · "}
              <a href={lienHatvp(o.identifiantNational)} target="_blank" rel="noopener noreferrer">
                Sa page sur hatvp.fr
                <span className="clair-visually-hidden"> (nouvel onglet)</span>
              </a>
            </>
          ) : null}
        </p>
      </div>
    </header>
  );
};

/** Adresse et site déclarés. */
const Informations = ({ lobbyiste: o }: { lobbyiste: LobbyisteDetail }) => {
  const site = siteWebHref(o.siteWeb);
  if (!o.adresse && !site) return null;
  return (
    <section aria-labelledby="lobbyiste-informations" className={classes.informations}>
      <h2 id="lobbyiste-informations" className={classes.titreInformations}>
        Informations
      </h2>
      {o.adresse ? (
        <p className={classes.adresse}>
          <strong>Adresse :</strong> {o.adresse}
        </p>
      ) : null}
      {site ? (
        <p className={classes.site}>
          <Globe aria-hidden="true" />
          <a href={site} target="_blank" rel="noopener noreferrer">
            {o.siteWeb}
            <ExternalLink aria-hidden="true" />
            <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
          </a>
        </p>
      ) : null}
    </section>
  );
};

const nombre = (n: number) => n.toLocaleString("fr-FR");

/** Section titrée, pour une organisation qui n'a pas (ou plus) de barre d'onglets. */
const Section = ({ id, titre, children }: { id: string; titre: string; children: ReactNode }) => (
  <section aria-labelledby={`lobbyiste-${id}`} className={classes.section}>
    <h2 id={`lobbyiste-${id}`} className={classes.titreSection}>
      {titre}
    </h2>
    {children}
  </section>
);

/**
 * Organisation sortie du répertoire : la HATVP ne publie plus rien d'elle. Restent, à part, les
 * déclarations que CLAIR avait relevées et les amendements qui la citent.
 */
const HorsRepertoire = ({ lobbyiste: o }: { lobbyiste: LobbyisteDetail }) => {
  const retirees = o.activitesRetireesCount ?? 0;
  const citants = o.amendementsCitantsCount ?? 0;
  const concordances = o.concordancesCount ?? 0;
  return (
    <>
      {retirees > 0 ? (
        <Section
          id="retirees"
          titre={`Déclarations qui ne figurent plus au répertoire (${nombre(retirees)})`}
        >
          <ActivitesRetirees id={o.id} declarant={o.nom} desinscrite={Boolean(o.dateCessation)} />
        </Section>
      ) : null}
      {citants > 0 ? (
        <Section id="citants" titre={`Amendements qui la citent (${nombre(citants)})`}>
          <AmendementsCitants id={o.id} />
        </Section>
      ) : null}
      {concordances > 0 ? (
        <Section id="mot-pour-mot" titre={`Mot pour mot (${nombre(concordances)})`}>
          <Concordances id={o.id} />
        </Section>
      ) : null}
    </>
  );
};

/** Onglets de la fiche : les activités, puis ce que l'organisation a d'autre, s'il y en a. */
const ongletsDe = (
  o: LobbyisteDetail,
  activites: ReactNode,
): (Omit<TabItem, "value"> & { value: OngletLobbyiste; nombre: number | undefined })[] =>
  [
    {
      value: "activites" as const,
      label: "Activités déclarées",
      nombre: o.actionsCount,
      content: activites,
    },
    {
      value: "citants" as const,
      label: "Amendements qui la citent",
      nombre: o.amendementsCitantsCount ?? 0,
      content: <AmendementsCitants id={o.id} />,
    },
    {
      value: "mot-pour-mot" as const,
      label: "Mot pour mot",
      nombre: o.concordancesCount ?? 0,
      content: <Concordances id={o.id} />,
    },
    {
      value: "clients" as const,
      label: "Clients",
      nombre: o.clientsCount ?? 0,
      content: <Relations id={o.id} cote="clients" />,
    },
    {
      value: "mandats" as const,
      label: "Mandats",
      nombre: o.mandatsCount ?? 0,
      content: <Relations id={o.id} cote="mandats" />,
    },
    {
      value: "retirees" as const,
      label: "Retirées du répertoire",
      nombre: o.activitesRetireesCount ?? 0,
      content: <ActivitesRetirees id={o.id} declarant={o.nom} desinscrite={false} />,
    },
  ].filter((onglet) => onglet.value === "activites" || onglet.nombre);

/**
 * Fiche d'un représentant d'intérêts (répertoire de la HATVP) : identité, état d'inscription, ce
 * qu'il a déclaré exercice par exercice, activités, clients et mandats, amendements qui le citent
 * ou partagent un passage avec ses déclarations. L'onglet (`onglet`) et les dates de publication
 * (`dateFrom`, `dateTo`) vivent dans l'URL. Remplace `app/lobbying/[id]/PageClient.tsx` de apps/web.
 */
export const LobbyisteFicheScreen = ({
  id,
  params: rawParams,
  initialData,
  initialActivites,
}: LobbyisteFicheScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const params = parseLobbyisteFicheParams(rawParams);
  const query = useApiQuery<{ data: LobbyisteDetail }>(
    `/lobbying/${encodeURIComponent(id)}`,
    {},
    { initialData },
  );
  const ongletHref = (onglet: OngletLobbyiste) =>
    buildHref(pathname, lobbyisteFicheParamsOf({ ...params, page: 1, onglet }));
  // Anciens liens d'apps/web : `#clients`, `#retirees`…
  const barreOnglets = useOngletAncre(ONGLETS_LOBBYISTE, ongletHref);

  if (query.isPending) {
    return (
      <Container className={classes.page}>
        <LoadingState label="Chargement du représentant d'intérêts…" />
      </Container>
    );
  }
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) return <NotFoundScreen />;
    return (
      <Container className={classes.page}>
        <ErrorState onRetry={() => void query.refetch()} />
      </Container>
    );
  }

  const lobbyiste = query.data.data;
  const exercices = lobbyiste.exercices ?? [];
  const activites = (
    <ActivitesLobbyiste lobbyiste={lobbyiste} params={params} initialData={initialActivites} />
  );
  const onglets = ongletsDe(lobbyiste, activites);
  const actif = onglets.some(({ value }) => value === params.onglet) ? params.onglet : "activites";

  return (
    <Container className={classes.page}>
      <FilFiche parents={[{ label: "Lobbying", href: "/lobbying" }]} courant={lobbyiste.nom} />
      <Entete lobbyiste={lobbyiste} />
      {lobbyiste.sortiDuRegistreLe ? (
        <p className={classes.sortie}>
          Cette organisation ne figure plus au répertoire et la HATVP ne publie plus ses
          déclarations.
        </p>
      ) : null}
      <Informations lobbyiste={lobbyiste} />
      <ChiffresLobbyiste lobbyiste={lobbyiste} />
      {exercices.length > 1 ? <Exercices exercices={exercices} /> : null}

      {lobbyiste.sortiDuRegistreLe ? (
        <HorsRepertoire lobbyiste={lobbyiste} />
      ) : onglets.length > 1 ? (
        <section
          ref={barreOnglets}
          aria-labelledby="lobbyiste-declarations"
          className={classes.onglets}
        >
          <h2 id="lobbyiste-declarations" className="clair-visually-hidden">
            Déclarations de l'organisation
          </h2>
          <Tabs
            label="Déclarations de l'organisation"
            value={actif}
            onChange={(onglet) => {
              const choisi = ONGLETS_LOBBYISTE.find((cle) => cle === onglet);
              if (choisi) navigate(ongletHref(choisi));
            }}
            items={onglets.map(({ nombre: count, content, ...onglet }) => ({
              ...onglet,
              count,
              // Une liste ne se charge qu'à l'ouverture de son onglet ; les activités sont dans la page.
              content: onglet.value === actif || onglet.value === "activites" ? content : null,
            }))}
          />
        </section>
      ) : (
        <Section id="activites" titre="Activités déclarées">
          {activites}
        </Section>
      )}
    </Container>
  );
};
