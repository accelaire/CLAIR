"use client";

import { ApiError, useApiQuery } from "@clair/api-client";
import type { DossierDetail, EtapeParcoursDossier } from "@clair/data";
import {
  buildHref,
  Container,
  EmptyState,
  ErrorState,
  Link,
  LoadingState,
  type TabItem,
  Tabs,
  useNavigation,
} from "@clair/ui";
import {
  ArrowRight,
  Calendar,
  CalendarClock,
  ExternalLink,
  FileText,
  Layers,
  Scale,
  Vote,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { MesuresApplication } from "../shared/application-lois/MesuresApplication.tsx";
import { EtatDossier } from "../shared/fiche/EtatDossier.tsx";
import { FilFiche } from "../shared/fiche/FilFiche.tsx";
import { useOngletAncre } from "../shared/onglet-ancre.ts";
import type { ScreenProps } from "../shared/types.ts";
import { AmendementsDossier } from "./AmendementsDossier.tsx";
import { DossierContexte } from "./DossierContexte.tsx";
import classes from "./DossierFicheScreen.module.css";
import { ParcoursDossier } from "./ParcoursDossier.tsx";
import {
  type DossierFicheParams,
  dossierFicheParamsOf,
  estOngletDossier,
  ONGLETS_DOSSIER,
  type OngletDossier,
  parseDossierFicheParams,
} from "./params.ts";
import { ScrutinsDossier } from "./ScrutinsDossier.tsx";
import { titreDossier } from "./titres.ts";

/** Données chargées par la route : le dossier et son parcours (qui décide de l'onglet par défaut). */
export type DossierFicheInitial = {
  dossier: DossierDetail;
  parcours?: EtapeParcoursDossier[] | null;
};

export type DossierFicheScreenProps = ScreenProps<DossierFicheInitial> & {
  /** Identifiant du dossier (`DLR5L17N…`). */
  uid: string;
};

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Paris",
  }).format(new Date(iso));

/**
 * Onglet affiché : celui de l'URL s'il a quelque chose à montrer, sinon le parcours quand il
 * existe (c'est par là qu'on entre dans un texte), puis les amendements, puis les scrutins.
 */
export const ongletEffectif = (
  demande: OngletDossier | null,
  {
    parcours,
    amendements,
    application = false,
  }: { parcours: boolean; amendements: boolean; application?: boolean },
): OngletDossier => {
  const parDefaut: OngletDossier = parcours ? "parcours" : amendements ? "amendements" : "scrutins";
  if (demande === "parcours" && !parcours) return parDefaut;
  if (demande === "amendements" && !amendements) return parDefaut;
  if (demande === "application" && !application) return parDefaut;
  return demande ?? parDefaut;
};

const EnTete = ({ dossier }: { dossier: DossierDetail }) => {
  const { Link: NavLink } = useNavigation();
  const senat = dossier.chambre === "senat";
  // La page officielle de la chambre du dossier, comme dans apps/web.
  const source = senat ? dossier.urlSenat : dossier.urlAN;
  const chambre = senat ? "Sénat" : "Assemblée nationale";
  return (
    <header className={classes.entete}>
      <div className={classes.badges}>
        <span className={classes.chambre} data-chambre={dossier.chambre}>
          {chambre}
        </span>
        {dossier.etat ? <EtatDossier etat={dossier.etat} size="md" /> : null}
        {dossier.procedureLibelle ? (
          <span className={classes.procedure}>{dossier.procedureLibelle}</span>
        ) : null}
      </div>
      <h1 className={classes.titre}>{titreDossier(dossier)}</h1>
      <div className={classes.meta}>
        {dossier.dateDepot ? (
          <span className={classes.depot}>
            <Calendar aria-hidden="true" />
            <span>
              Déposé le <time dateTime={dossier.dateDepot}>{formatDate(dossier.dateDepot)}</time>
            </span>
          </span>
        ) : null}
        {source ? (
          <a href={source} target="_blank" rel="noopener noreferrer" className={classes.source}>
            <ExternalLink aria-hidden="true" />
            <span>
              <span className="clair-visually-hidden">Source officielle : </span>
              {chambre}
              <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
            </span>
          </a>
        ) : null}
        {dossier.sujet ? (
          <NavLink href={`/sujets/${dossier.sujet.slug}`} className={classes.sujet}>
            <Layers aria-hidden="true" />
            Voir l'analyse complète du sujet
            <ArrowRight aria-hidden="true" />
          </NavLink>
        ) : null}
      </div>
    </header>
  );
};

/**
 * Fiche d'un dossier législatif : en-tête (chambre, état, procédure, sources), commissions
 * saisies, résumé IA signalé, chiffres, loi promulguée, puis onglets dans l'URL (`?tab=`) :
 * parcours du texte (frise), amendements (filtrables), scrutins (filtrables par objet du vote) et mesures
 * d'application de la loi.
 */
export const DossierFicheScreen = ({
  uid,
  params: rawParams,
  initialData,
}: DossierFicheScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const params = parseDossierFicheParams(rawParams);
  const chemin = `/dossiers/${encodeURIComponent(uid)}`;
  const query = useApiQuery<DossierDetail>(chemin, {}, { initialData: initialData?.dossier });
  const parcoursQuery = useApiQuery<{ data: EtapeParcoursDossier[] }>(
    `${chemin}/chronologie`,
    {},
    { initialData: initialData?.parcours ? { data: initialData.parcours } : undefined },
  );
  // Anciens liens d'apps/web : `#parcours`, `#amendements`, `#scrutins`, `#application`.
  const barreOnglets = useOngletAncre(ONGLETS_DOSSIER, (tab) =>
    buildHref(pathname, dossierFicheParamsOf({ ...params, tab, amendement: "", page: 1 })),
  );

  // Un lien `?tab=` mène à la barre d'onglets ; un amendement visé fait défiler jusqu'à lui.
  const aDefiler = useRef(params.tab !== null && params.amendement === "");
  const charge = query.isSuccess;
  useEffect(() => {
    if (!charge || !aDefiler.current) return;
    aDefiler.current = false;
    barreOnglets.current?.scrollIntoView?.({ block: "start" });
  }, [charge, barreOnglets]);

  if (query.isPending) {
    return (
      <Container className={classes.page}>
        <LoadingState label="Chargement du dossier…" variant="skeleton" lines={6} />
      </Container>
    );
  }
  if (query.isError) {
    const introuvable = query.error instanceof ApiError && query.error.status === 404;
    return (
      <Container className={classes.page}>
        {introuvable ? (
          <EmptyState
            title="Dossier législatif introuvable"
            description={<Link href="/dossiers">Voir tous les dossiers législatifs</Link>}
          />
        ) : (
          <ErrorState onRetry={() => query.refetch()} />
        )}
      </Container>
    );
  }

  const dossier = query.data;
  const parcours = parcoursQuery.data?.data ?? [];
  const aUnParcours = parcours.length > 0 || parcoursQuery.isPending;
  const aDesAmendements = dossier.amendementsCount > 0;
  // Les mesures d'application : un onglet seulement quand la loi en attend.
  const mesures =
    dossier.application?.statut === "mesures" ? dossier.application.mesuresAttendues : null;
  const onglet = ongletEffectif(params.amendement ? "amendements" : params.tab, {
    parcours: aUnParcours,
    amendements: aDesAmendements || params.amendement !== "",
    application: mesures !== null,
  });

  const hrefOf = (patch: Partial<DossierFicheParams>) =>
    buildHref(pathname, dossierFicheParamsOf({ ...params, tab: onglet, ...patch }));
  /** Un changement de filtre revient en page 1. */
  const update = (patch: Partial<DossierFicheParams>) => navigate(hrefOf({ page: 1, ...patch }));
  const hrefFor = (page: number) => hrefOf({ page });

  const items: TabItem[] = [
    ...(aUnParcours
      ? [
          {
            value: "parcours",
            label: "Parcours",
            count: parcoursQuery.isPending ? undefined : parcours.length,
            icon: <CalendarClock />,
            content: parcoursQuery.isPending ? (
              <LoadingState label="Chargement du parcours…" variant="skeleton" lines={3} />
            ) : (
              <ParcoursDossier etapes={parcours} />
            ),
          },
        ]
      : []),
    ...(aDesAmendements || params.amendement
      ? [
          {
            value: "amendements",
            label: "Amendements",
            count: dossier.amendementsCount,
            icon: <FileText />,
            content: (
              <AmendementsDossier
                dossier={dossier}
                params={params}
                onChange={update}
                hrefFor={hrefFor}
              />
            ),
          },
        ]
      : []),
    {
      value: "scrutins",
      label: "Scrutins",
      count: dossier.scrutinsCount,
      icon: <Vote />,
      content: (
        <ScrutinsDossier
          dossier={dossier}
          nature={params.nature}
          page={params.page}
          onNatureChange={(nature) => update({ nature })}
          hrefFor={hrefFor}
        />
      ),
    },
    ...(mesures !== null
      ? [
          {
            value: "application",
            label: "Application",
            count: mesures,
            icon: <Scale />,
            content: <MesuresApplication uid={dossier.uid} />,
          },
        ]
      : []),
  ];

  return (
    <Container className={classes.page}>
      <FilFiche parents={[{ label: "Dossiers", href: "/dossiers" }]} courant={dossier.uid} />
      <EnTete dossier={dossier} />
      <DossierContexte
        dossier={dossier}
        mesuresHref={mesures !== null ? `${chemin}#application` : undefined}
      />
      <section ref={barreOnglets} className={classes.onglets} aria-label="Détail du dossier">
        <Tabs
          variant="compact"
          label="Détail du dossier"
          items={items}
          value={onglet}
          onChange={(tab) =>
            navigate(
              buildHref(
                pathname,
                dossierFicheParamsOf({
                  ...params,
                  tab: estOngletDossier(tab) ? tab : null,
                  amendement: "",
                  page: 1,
                }),
              ),
            )
          }
        />
      </section>
    </Container>
  );
};
