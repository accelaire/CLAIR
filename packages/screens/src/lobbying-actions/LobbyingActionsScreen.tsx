"use client";

import { useApiQuery } from "@clair/api-client";
import {
  type ActiviteListee,
  type ActivitesListeesPage,
  LOBBYING_CIBLE_LIBELLES,
  type LobbyingSecteur,
} from "@clair/data";
import {
  type ActiveFilter,
  buildHref,
  Container,
  DateRangePicker,
  EmptyState,
  FilterBar,
  Link,
  MultiSelectFilter,
  PageHeader,
  SearchInput,
  useNavigation,
} from "@clair/ui";
import { NativeSelect } from "@mantine/core";
import { ArrowLeft, Briefcase } from "lucide-react";
import { ResultatsDeListe } from "../shared/liste-continue/ResultatsDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import { formatJour } from "../shared/lobbying/lobbying.ts";
import { pluriel } from "../shared/scrutins.ts";
import type { ScreenProps } from "../shared/types.ts";
import { ActiviteAvecAuteur } from "./ActiviteAvecAuteur.tsx";
import classes from "./LobbyingActionsScreen.module.css";
import {
  activitesQueryOf,
  aDesFiltres,
  CIBLES_FILTRE,
  type LobbyingActionsParams,
  lobbyingActionsParamsOf,
  parseLobbyingActionsParams,
  TEXTES_VISES,
} from "./params.ts";

export type LobbyingActionsScreenProps = ScreenProps<ActivitesListeesPage>;

const TRIS = [
  { value: "dateDebut-desc", label: "Publication (récentes en premier)" },
  { value: "dateDebut-asc", label: "Publication (anciennes en premier)" },
  { value: "lobbyiste-asc", label: "Lobbyiste (A → Z)" },
  { value: "lobbyiste-desc", label: "Lobbyiste (Z → A)" },
];

const SANS_FILTRE: Partial<LobbyingActionsParams> = {
  cible: "",
  texteVise: "",
  secteurs: [],
  dateFrom: "",
  dateTo: "",
};

const jourCourt = (jour: string) => formatJour(`${jour}T12:00:00Z`);

/**
 * Toutes les activités de lobbying déclarées à la HATVP : recherche (objet, organisation),
 * responsables et décisions visés, domaines, date de publication, tri et défilement continu. L'état vit dans
 * l'URL avec les clés de apps/web. Remplace `app/lobbying/actions/page.tsx` de apps/web.
 */
export const LobbyingActionsScreen = ({
  params: rawParams,
  initialData,
}: LobbyingActionsScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const params = parseLobbyingActionsParams(rawParams);
  const liste = useListeContinue<ActiviteListee, ActivitesListeesPage>(
    "/lobbying/activites",
    activitesQueryOf(params),
    { initialData },
  );
  const { elements: activites, total } = liste;
  const secteursQuery = useApiQuery<{ data: LobbyingSecteur[] }>("/lobbying/secteurs");
  const secteurs = (secteursQuery.data?.data ?? []).filter((secteur) => secteur.actionsCount > 0);
  const nomSecteur = (slug: string) => secteurs.find((item) => item.slug === slug)?.name ?? slug;

  const update = (patch: Partial<LobbyingActionsParams>) =>
    navigate(buildHref(pathname, lobbyingActionsParamsOf({ ...params, page: 1, ...patch })));
  const hrefFor = (page: number) =>
    buildHref(pathname, lobbyingActionsParamsOf({ ...params, page }));

  const texteVise = TEXTES_VISES.find((texte) => texte.value === params.texteVise);
  const actifs: ActiveFilter[] = [
    ...(params.cible
      ? [
          {
            id: `cible=${params.cible}`,
            label: `Responsables visés : ${LOBBYING_CIBLE_LIBELLES[params.cible]}`,
            onRemove: () => update({ cible: "" }),
          },
        ]
      : []),
    ...(texteVise
      ? [
          {
            id: `texteVise=${texteVise.value}`,
            label: `Décision visée : ${texteVise.label}`,
            onRemove: () => update({ texteVise: "" }),
          },
        ]
      : []),
    ...params.secteurs.map((slug) => ({
      id: `secteurs=${slug}`,
      label: `Domaine : ${nomSecteur(slug)}`,
      onRemove: () => update({ secteurs: params.secteurs.filter((item) => item !== slug) }),
    })),
    ...(params.dateFrom || params.dateTo
      ? [
          {
            id: "periode",
            label: `Publication${params.dateFrom ? ` du ${jourCourt(params.dateFrom)}` : ""}${
              params.dateTo ? ` au ${jourCourt(params.dateTo)}` : ""
            }`,
            onRemove: () => update({ dateFrom: "", dateTo: "" }),
          },
        ]
      : []),
  ];

  const filtre = aDesFiltres(params);

  return (
    <Container className={classes.page}>
      <Link href="/lobbying" className={classes.retour}>
        <ArrowLeft aria-hidden="true" />
        Retour au lobbying
      </Link>
      <PageHeader
        title="Activités de lobbying"
        description="Toutes les activités de lobbying déclarées auprès de la HATVP"
      />

      <FilterBar
        label="Filtrer les activités"
        search={
          <SearchInput
            aria-label="Rechercher une activité ou une organisation"
            placeholder="Rechercher une activité, une organisation..."
            value={params.search}
            debounceMs={300}
            onChange={(search) => update({ search })}
          />
        }
        activeFilters={actifs}
        onReset={() => update(SANS_FILTRE)}
      >
        <NativeSelect
          label="Responsables visés"
          value={params.cible}
          onChange={(event) => {
            const cible = event.currentTarget.value;
            update({ cible: CIBLES_FILTRE.find((valeur) => valeur === cible) ?? "" });
          }}
          data={[
            { value: "", label: "Tous les responsables visés" },
            ...CIBLES_FILTRE.map((cible) => ({
              value: cible,
              label: LOBBYING_CIBLE_LIBELLES[cible],
            })),
          ]}
        />
        <NativeSelect
          label="Décision visée"
          value={params.texteVise}
          onChange={(event) => update({ texteVise: event.currentTarget.value })}
          data={[{ value: "", label: "Toutes les décisions visées" }, ...TEXTES_VISES]}
        />
        {secteurs.length > 0 ? (
          <MultiSelectFilter
            label="Domaines"
            placeholder="Tous les domaines"
            plural="domaines"
            options={secteurs.map((secteur) => ({
              value: secteur.slug,
              label: secteur.name,
              count: secteur.actionsCount,
            }))}
            value={params.secteurs}
            onChange={(valeurs) => update({ secteurs: valeurs })}
            countLabel={(count) =>
              `${count} domaine${count > 1 ? "s" : ""} choisi${count > 1 ? "s" : ""}`
            }
          />
        ) : null}
        <NativeSelect
          label="Trier par"
          value={`${params.sort}-${params.order}`}
          data={TRIS}
          onChange={({ currentTarget: { value } }) => {
            const [sort, order] = value.split("-");
            update({
              sort: sort === "lobbyiste" ? "lobbyiste" : "dateDebut",
              order: order === "asc" ? "asc" : "desc",
            });
          }}
        />
        <DateRangePicker
          label="Date de publication"
          placeholder="Filtrer par date de publication"
          value={{ from: params.dateFrom || null, to: params.dateTo || null }}
          onChange={({ from, to }) => update({ dateFrom: from ?? "", dateTo: to ?? "" })}
        />
      </FilterBar>

      <section aria-label="Résultats" className={classes.results}>
        <ResultatsDeListe
          liste={liste}
          hrefFor={hrefFor}
          textes={{
            chargement: "Chargement des activités…",
            erreur: "Une erreur est survenue lors du chargement des activités.",
            fin: "Toutes les activités ont été chargées",
            affiches: ["activité affichée", "activités affichées"],
          }}
          compte={
            <>
              {pluriel(total, "activité déclarée", "activités déclarées")}
              {filtre ? (
                <span className="clair-visually-hidden"> correspondant aux filtres</span>
              ) : null}
            </>
          }
          serree
          vide={
            <EmptyState
              icon={<Briefcase />}
              title="Aucune activité trouvée"
              action={
                filtre ? (
                  <button
                    type="button"
                    className={classes.effacer}
                    onClick={() => update({ ...SANS_FILTRE, search: "" })}
                  >
                    Effacer les filtres
                  </button>
                ) : undefined
              }
            />
          }
        >
          {activites.map((activite) => (
            <ActiviteAvecAuteur key={activite.id} activite={activite} />
          ))}
        </ResultatsDeListe>
      </section>
    </Container>
  );
};
