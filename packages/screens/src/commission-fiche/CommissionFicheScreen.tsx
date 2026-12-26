"use client";

import { ApiError, useApiQuery } from "@clair/api-client";
import type { ApiData, CommissionDetail } from "@clair/data";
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
import { ArrowLeft, Building2, Calendar, FileText, Users } from "lucide-react";
import { useMaintenant } from "../shared/maintenant.ts";
import { useOngletAncre } from "../shared/onglet-ancre.ts";
import { pluriel } from "../shared/reunions/reunions.ts";
import { parlementaireHref } from "../shared/scrutins.ts";
import type { ScreenProps } from "../shared/types.ts";
import classes from "./CommissionFicheScreen.module.css";
import { DossiersCommission } from "./DossiersCommission.tsx";
import { HistoriqueReunions } from "./HistoriqueReunions.tsx";
import { MembresCommission, membresUniques } from "./MembresCommission.tsx";
import { PetitionsCommission } from "./PetitionsCommission.tsx";
import {
  type CommissionFicheParams,
  commissionFicheParamsOf,
  ONGLETS_COMMISSION,
  ongletEffectif,
  ongletsDisponibles,
  parseCommissionFicheParams,
} from "./params.ts";
import { ReunionCommission } from "./ReunionCommission.tsx";

export type CommissionFicheScreenProps = ScreenProps<ApiData<CommissionDetail>> & {
  /** Slug de la commission (`assemblee-commission-des-affaires-sociales`). */
  slug: string;
  /** Instant du rendu serveur (ms), passé par la route : réunions passées ou à venir. */
  maintenant?: number;
};

const dateLongue = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));

const CHAMBRES: Record<string, string> = { assemblee: "Assemblée nationale", senat: "Sénat" };

const TYPES: Record<string, string> = {
  permanente: "Permanente",
  enquete: "Enquête",
  speciale: "Spéciale",
  mixte_paritaire: "Mixte paritaire",
  hemicycle: "Séance plénière",
  autre: "Autre",
};

/** Retour à la page d'avant ; sans page d'avant, à la liste des commissions. */
const Retour = () => {
  const { navigate } = useNavigation();
  return (
    <button
      type="button"
      className={classes.retour}
      onClick={() => (window.history.length > 1 ? window.history.back() : navigate("/commissions"))}
    >
      <ArrowLeft aria-hidden="true" />
      Retour
    </button>
  );
};

/** En-tête : nom, chambre, type, chiffres et présidence. */
const EnTete = ({ commission }: { commission: CommissionDetail }) => {
  const { Link } = useNavigation();
  const hemicycle = commission.type === "hemicycle";
  const presidence = commission.membres.find((m) =>
    m.qualite?.toLowerCase().startsWith("président"),
  );
  return (
    <header className={classes.entete}>
      <span className={classes.embleme}>
        <Building2 aria-hidden="true" />
      </span>
      <div className={classes.enteteTexte}>
        <h1 className={classes.titre}>{commission.nom}</h1>
        <p className={classes.etiquettes}>
          <span className={classes.etiquette} data-chambre={commission.chambre}>
            {CHAMBRES[commission.chambre] ?? commission.chambre}
          </span>
          <span className={classes.etiquette}>{TYPES[commission.type] ?? commission.type}</span>
          {commission.actif ? null : <span className={classes.etiquette}>Inactive</span>}
        </p>
        <div className={classes.chiffres}>
          {hemicycle ? null : (
            <span className={classes.chiffre}>
              <Users aria-hidden="true" />
              {pluriel(membresUniques(commission.membres).length, "membre")}
            </span>
          )}
          <span className={classes.chiffre}>
            <Calendar aria-hidden="true" />
            {pluriel(commission.nbReunions, hemicycle ? "séance" : "réunion")} au total
          </span>
          {!hemicycle && commission.nbDossiers > 0 ? (
            <span className={classes.chiffre}>
              <FileText aria-hidden="true" />
              {pluriel(commission.nbDossiers, "texte examiné", "textes examinés")}
            </span>
          ) : null}
          {commission.dateDebut ? (
            <span className={classes.depuis}>Depuis le {dateLongue(commission.dateDebut)}</span>
          ) : null}
        </div>
        {presidence ? (
          <p className={classes.presidence}>
            <span className={classes.presidePar}>Présidé par</span>
            <Link
              href={parlementaireHref(
                presidence.parlementaire.chambre,
                presidence.parlementaire.slug,
              )}
              className={classes.president}
            >
              {presidence.parlementaire.prenom} {presidence.parlementaire.nom}
            </Link>
            <span className={classes.qualitePresidence}>{presidence.qualite}</span>
          </p>
        ) : null}
      </div>
    </header>
  );
};

/**
 * Fiche d'une commission (ou d'un autre organe) : membres, prochaines réunions, réunions
 * passées, textes saisis et pétitions, en onglets dont l'état vit dans l'URL (`tab`, filtres des textes,
 * `page`). L'hémicycle n'a que ses séances.
 */
export const CommissionFicheScreen = ({
  slug,
  params: rawParams,
  initialData,
  maintenant: instant,
}: CommissionFicheScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const instantCourant = useMaintenant(instant);
  const maintenant = new Date(instantCourant);
  const params = parseCommissionFicheParams(rawParams);
  const query = useApiQuery<ApiData<CommissionDetail>>(
    `/commissions/${encodeURIComponent(slug)}`,
    {},
    { initialData },
  );
  // Anciens liens d'apps/web : `#membres`, `#agenda`, `#historique`, `#dossiers`, `#petitions`.
  const barreOnglets = useOngletAncre(ONGLETS_COMMISSION, (tab) =>
    buildHref(
      pathname,
      commissionFicheParamsOf({
        ...params,
        tab,
        role: "",
        etat: "",
        dateFrom: "",
        dateTo: "",
        sort: "",
        suivies: false,
        page: 1,
      }),
    ),
  );

  if (query.isPending) {
    return (
      <Container className={classes.page}>
        <LoadingState label="Chargement de la commission…" variant="skeleton" lines={6} />
      </Container>
    );
  }
  if (query.isError) {
    return (
      <Container className={classes.page}>
        {query.error instanceof ApiError && query.error.status === 404 ? (
          <EmptyState
            title="Commission introuvable"
            description="Cette commission n'existe pas ou n'est plus référencée."
            action={<Link href="/commissions">Voir toutes les commissions</Link>}
          />
        ) : (
          <ErrorState
            message="La commission n'a pas pu être chargée. Vérifiez votre connexion puis réessayez."
            onRetry={() => query.refetch()}
          />
        )}
      </Container>
    );
  }

  const commission = query.data.data;
  const hemicycle = commission.type === "hemicycle";
  const disponibles = ongletsDisponibles(commission);
  const onglet = ongletEffectif(params.tab, disponibles);

  const aller = (patch: Partial<CommissionFicheParams>) =>
    navigate(buildHref(pathname, commissionFicheParamsOf({ ...params, page: 1, ...patch })));
  const hrefFor = (page: number) =>
    buildHref(pathname, commissionFicheParamsOf({ ...params, tab: onglet, page }));

  const prochaines = commission.prochainesReunions;
  const contenus: Record<(typeof disponibles)[number], Omit<TabItem, "value">> = {
    membres: {
      label: "Membres",
      count: membresUniques(commission.membres).length,
      content: (
        <MembresCommission membres={commission.membres} anciens={commission.anciensMembres ?? []} />
      ),
    },
    agenda: {
      label: hemicycle ? "Prochaines séances" : "Agenda",
      count: prochaines.length > 0 ? prochaines.length : undefined,
      content:
        prochaines.length > 0 ? (
          <>
            <p className={classes.total}>
              {pluriel(prochaines.length, "prochaine réunion", "prochaines réunions")}
            </p>
            <ul className={classes.reunions}>
              {prochaines.map((reunion) => (
                <ReunionCommission key={reunion.id} reunion={reunion} maintenant={maintenant} />
              ))}
            </ul>
          </>
        ) : (
          <p className={classes.vide}>Aucune réunion à venir enregistrée pour cette commission.</p>
        ),
    },
    historique: {
      label: hemicycle ? "Séances passées" : "Historique",
      count: commission.nbReunions,
      content: (
        <HistoriqueReunions
          slug={slug}
          page={onglet === "historique" ? params.page : 1}
          hrefFor={hrefFor}
          maintenant={maintenant}
        />
      ),
    },
    dossiers: {
      label: "Textes & Rapports",
      count: commission.nbDossiers,
      content: (
        <DossiersCommission
          slug={slug}
          params={onglet === "dossiers" ? params : { ...params, page: 1 }}
          update={(patch) => aller({ tab: "dossiers", ...patch })}
          hrefFor={hrefFor}
        />
      ),
    },
    petitions: {
      label: "Pétitions",
      count: commission.nbPetitions,
      content: (
        <PetitionsCommission
          slug={slug}
          params={onglet === "petitions" ? params : { ...params, page: 1 }}
          maintenant={instantCourant}
          update={(patch) => aller({ tab: "petitions", ...patch })}
          hrefFor={hrefFor}
        />
      ),
    },
  };

  return (
    <Container className={classes.page}>
      <Retour />
      <EnTete commission={commission} />
      <section ref={barreOnglets} className={classes.onglets} aria-labelledby="activite-commission">
        {/* Titre de niveau 2 : les cartes des onglets sont des titres de niveau 3. */}
        <h2 id="activite-commission" className="clair-visually-hidden">
          Activité de la commission
        </h2>
        <Tabs
          label="Activité de la commission"
          value={onglet}
          items={disponibles.map((value) => ({
            value,
            ...contenus[value],
            // Seul l'onglet ouvert est rendu : les autres ne chargent rien.
            content: value === onglet ? contenus[value].content : null,
          }))}
          onChange={(tab) =>
            aller({
              tab: parseCommissionFicheParams({ tab }).tab,
              role: "",
              etat: "",
              dateFrom: "",
              dateTo: "",
              sort: "",
              suivies: false,
            })
          }
        />
      </section>
    </Container>
  );
};
