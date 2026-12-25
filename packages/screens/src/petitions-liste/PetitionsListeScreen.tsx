"use client";

import { useApiQuery } from "@clair/api-client";
import type { PetitionResume, PetitionsFiltres, PetitionsResponse } from "@clair/data";
import {
  type ActiveFilter,
  Button,
  buildHref,
  Container,
  EmptyState,
  FilterBar,
  Link,
  PageHeader,
  SearchInput,
  useNavigation,
} from "@clair/ui";
import { NativeSelect } from "@mantine/core";
import { ChambreScrutinSelect } from "../shared/filtres/ChambreSelect.tsx";
import { jourAParis } from "../shared/gouvernements/gouvernements.ts";
import { ResultatsDeListe } from "../shared/liste-continue/ResultatsDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import { useMaintenant } from "../shared/maintenant.ts";
import { PetitionCard } from "../shared/petitions/PetitionCard.tsx";
import { LIBELLE_CHAMBRE, LIBELLE_ETAPE, SEUIL_SUIVIE } from "../shared/petitions/petitions.ts";
import { OPTIONS_TRI_PETITIONS } from "../shared/petitions/tri.ts";
import { pluriel } from "../shared/scrutins.ts";
import type { ScreenProps } from "../shared/types.ts";
import { DernieresEtapes } from "./DernieresEtapes.tsx";
import classes from "./PetitionsListeScreen.module.css";
import {
  aDesFiltresPetitions,
  ETAPES_FILTRABLES,
  type PetitionsListeParams,
  parsePetitionsListeParams,
  petitionsListeParamsOf,
  petitionsQueryOf,
} from "./params.ts";

export type PetitionsListeScreenProps = ScreenProps<PetitionsResponse> & {
  /** Instant du rendu serveur (ms), passé par la route : étapes à venir. */
  maintenant?: number;
};

const SANS_FILTRE: Partial<PetitionsListeParams> = {
  chambre: "",
  commission: "",
  collecte: "",
  etape: "",
  suivies: false,
};

const LIBELLE_COLLECTE = { ouverte: "Signatures ouvertes", close: "Collecte close" } as const;

/** Lit la valeur d'une liste déroulante comme l'URL : une valeur inconnue est ignorée. */
const choix = <C extends keyof PetitionsListeParams>(cle: C, valeur: string) => ({
  [cle]: parsePetitionsListeParams({ [cle]: valeur })[cle],
});

/** Un filtre de la barre : sa clé, son nom et ses choix (le premier ne filtre pas). */
const FILTRES = (filtres: PetitionsFiltres | undefined) => {
  const compte = (etape: string) => {
    const total = filtres?.etapes.find((e) => e.etape === etape)?.total;
    return total === undefined ? "" : ` (${total})`;
  };
  return {
    suivies: [
      { value: "", label: "Toutes les pétitions" },
      {
        value: "true",
        label: `Suivies : ${SEUIL_SUIVIE.toLocaleString("fr-FR")} signatures ou en commission${filtres ? ` (${filtres.suivies})` : ""}`,
      },
    ],
    etape: [
      { value: "", label: "Toutes les étapes" },
      ...ETAPES_FILTRABLES.map((etape) => ({
        value: etape,
        label: `${LIBELLE_ETAPE[etape]}${compte(etape)}`,
      })),
      { value: "aucune", label: "Aucune étape" },
    ],
    commission: (filtres?.commissions ?? []).map(({ slug, nom, total }) => ({
      value: slug,
      label: `${nom} (${total})`,
    })),
  };
};

/** Filtres actifs, retirables un par un au clavier. */
const filtresActifs = (
  params: PetitionsListeParams,
  commissions: PetitionsFiltres["commissions"],
  update: (patch: Partial<PetitionsListeParams>) => void,
): ActiveFilter[] => {
  const etape =
    params.etape === "aucune" ? "Aucune étape" : params.etape && LIBELLE_ETAPE[params.etape];
  const commission =
    commissions.find(({ slug }) => slug === params.commission)?.nom ?? params.commission;
  const libelles: [keyof PetitionsListeParams, string][] = [
    ["suivies", params.suivies ? "Pétitions suivies" : ""],
    ["chambre", params.chambre && `Chambre : ${LIBELLE_CHAMBRE[params.chambre]}`],
    ["etape", etape && `Étape : ${etape}`],
    ["commission", commission && `Commission : ${commission}`],
    ["collecte", params.collecte && LIBELLE_COLLECTE[params.collecte]],
  ];
  return libelles
    .filter(([, label]) => label)
    .map(([cle, label]) => ({ id: cle, label, onRemove: () => update(choix(cle, "")) }));
};

/**
 * Pétitions citoyennes (`/petitions`) : les dernières étapes au Parlement, puis la liste filtrable à
 * défilement continu, doublée de liens de pages. L'état vit dans l'URL, avec les clés de apps/web.
 */
export const PetitionsListeScreen = ({
  params: rawParams,
  initialData,
  maintenant,
}: PetitionsListeScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const jour = jourAParis(useMaintenant(maintenant));
  const params = parsePetitionsListeParams(rawParams);
  const liste = useListeContinue<PetitionResume>(
    "/petitions",
    { ...petitionsQueryOf(params), page: params.page },
    { initialData, cle: ({ chambre, numero }) => `${chambre}-${numero}` },
  );
  const { data: filtres } = useApiQuery<PetitionsFiltres>("/petitions/filtres");
  const options = FILTRES(filtres);
  const { elements: petitions, total } = liste;

  const hrefDe = (patch: Partial<PetitionsListeParams>) =>
    buildHref(pathname, petitionsListeParamsOf({ ...params, page: 1, ...patch }));
  const update = (patch: Partial<PetitionsListeParams>) => navigate(hrefDe(patch));
  const hrefFor = (page: number) => hrefDe({ page });

  return (
    <Container className={classes.page}>
      <PageHeader
        breadcrumb={[{ label: "Accueil", href: "/" }, { label: "Pétitions" }]}
        title="Pétitions citoyennes"
        description={
          <>
            <p className={classes.chapo}>
              Les pétitions déposées à l'Assemblée nationale et au Sénat, et ce qu'elles deviennent
              : rapporteur nommé, décision de la commission, rapport. Le parcours est lu dans
              l'agenda des commissions et les dossiers parlementaires, pas seulement dans le statut
              affiché par les plateformes.
            </p>
            <p className={classes.sources}>
              Sources : jeux « Pétitions de l'Assemblée nationale » et « Pétitions du Sénat » de{" "}
              <Link
                href="https://www.data.gouv.fr/datasets/petitions-de-lassemblee-nationale"
                external
              >
                data.gouv.fr
              </Link>{" "}
              (Licence Ouverte), mis à jour chaque semaine ; agenda et dossiers de{" "}
              <Link href="https://data.assemblee-nationale.fr" external>
                data.assemblee-nationale.fr
              </Link>
              .
            </p>
          </>
        }
      />

      <DernieresEtapes jour={jour} toutesHref={`${hrefDe({ sort: "etape" })}#liste-petitions`} />

      <div id="liste-petitions" className={classes.ancre}>
        <FilterBar
          label="Filtrer les pétitions"
          search={
            <SearchInput
              aria-label="Rechercher un titre ou un numéro"
              placeholder="Rechercher un titre ou un numéro…"
              value={params.search}
              debounceMs={300}
              onChange={(search) => update({ search })}
            />
          }
          activeFilters={filtresActifs(params, filtres?.commissions ?? [], update)}
          onReset={() => update(SANS_FILTRE)}
        >
          <NativeSelect
            label="Pétitions suivies"
            className={classes.choix}
            value={params.suivies ? "true" : ""}
            onChange={(event) => update({ suivies: event.currentTarget.value === "true" })}
            data={options.suivies}
          />
          <ChambreScrutinSelect
            value={params.chambre}
            chambres={["assemblee", "senat"] as const}
            toutes="Les deux chambres"
            className={classes.choix}
            onChange={(chambre) => update({ chambre })}
          />
          <NativeSelect
            label="Dernière étape"
            className={classes.choix}
            value={params.etape}
            onChange={(event) => update(choix("etape", event.currentTarget.value))}
            data={options.etape}
          />
          {options.commission.length > 0 ? (
            <NativeSelect
              label="Commission"
              className={classes.choix}
              value={params.commission}
              onChange={(event) => update({ commission: event.currentTarget.value })}
              data={[{ value: "", label: "Toutes les commissions" }, ...options.commission]}
            />
          ) : null}
          <NativeSelect
            label="Collecte"
            className={classes.choix}
            value={params.collecte}
            onChange={(event) => update(choix("collecte", event.currentTarget.value))}
            data={[
              { value: "", label: "Collecte ouverte ou close" },
              { value: "ouverte", label: LIBELLE_COLLECTE.ouverte },
              { value: "close", label: LIBELLE_COLLECTE.close },
            ]}
          />
          <NativeSelect
            label="Tri"
            className={classes.choix}
            value={params.sort}
            onChange={(event) => update(choix("sort", event.currentTarget.value))}
            data={OPTIONS_TRI_PETITIONS}
          />
        </FilterBar>
      </div>

      <section aria-label="Résultats" className={classes.resultats}>
        <ResultatsDeListe
          liste={liste}
          hrefFor={hrefFor}
          textes={{
            chargement: "Chargement des pétitions…",
            erreur: "Une erreur est survenue lors du chargement des pétitions.",
            fin: "Toutes les pétitions ont été chargées",
            affiches: ["pétition affichée", "pétitions affichées"],
          }}
          pages={!aDesFiltresPetitions(params) && !params.sort && "Pages de pétitions"}
          compte={pluriel(total, "pétition")}
          vide={
            <EmptyState
              title="Aucune pétition ne correspond à ces filtres."
              action={
                aDesFiltresPetitions(params) ? (
                  <Button
                    variant="secondaire"
                    onClick={() => update({ ...SANS_FILTRE, search: "" })}
                  >
                    Effacer les filtres
                  </Button>
                ) : undefined
              }
            />
          }
        >
          {petitions.map((petition) => (
            <li key={`${petition.chambre}-${petition.numero}`}>
              <PetitionCard petition={petition} jour={jour} titreAs="h2" />
            </li>
          ))}
        </ResultatsDeListe>
      </section>
    </Container>
  );
};
