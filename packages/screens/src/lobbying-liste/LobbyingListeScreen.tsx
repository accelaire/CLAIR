"use client";

import { useApiQuery } from "@clair/api-client";
import {
  type ActiviteListee,
  LOBBYISTE_TYPE_LIBELLES,
  LOBBYISTE_TYPES,
  type LobbyingSecteur,
  type LobbyingStats,
  type LobbyisteListItem,
  type LobbyistesPage,
} from "@clair/data";
import {
  type ActiveFilter,
  Aide,
  Button,
  buildHref,
  Container,
  EmptyState,
  FilterBar,
  Link,
  MultiSelectFilter,
  PageHeader,
  SearchInput,
  useNavigation,
} from "@clair/ui";
import { NativeSelect } from "@mantine/core";
import { ArrowRight, Briefcase, Building2, Users } from "lucide-react";
import cadre from "../shared/liste-continue/PageDeListe.module.css";
import { ResultatsDeListe } from "../shared/liste-continue/ResultatsDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import type { ScreenProps } from "../shared/types.ts";
import { ActiviteRecente } from "./ActiviteRecente.tsx";
import classes from "./LobbyingListeScreen.module.css";
import { LobbyisteItem } from "./LobbyisteItem.tsx";
import {
  aDesFiltres,
  type LobbyingListeParams,
  lobbyingListeParamsOf,
  lobbyistesQueryOf,
  type Ordre,
  parseLobbyingListeParams,
  TRIS_LOBBYISTES,
  type TriLobbyistes,
} from "./params.ts";

export type LobbyingListeScreenProps = ScreenProps<LobbyistesPage>;

const TRIS = [
  { value: "nom-asc", label: "Nom (A → Z)" },
  { value: "nom-desc", label: "Nom (Z → A)" },
  { value: "budget-asc", label: "Dépenses déclarées (croissant)" },
  { value: "budget-desc", label: "Dépenses déclarées (décroissant)" },
  { value: "actions-asc", label: "Nombre d'activités (croissant)" },
  { value: "actions-desc", label: "Nombre d'activités (décroissant)" },
];

const lireTri = (value: string): { sort: TriLobbyistes; order: Ordre } => {
  const [sort = "", order = ""] = value.split("-");
  const tri = TRIS_LOBBYISTES.find((item) => item === sort) ?? "nom";
  return { sort: tri, order: order === "desc" ? "desc" : "asc" };
};

const SANS_FILTRE: Partial<LobbyingListeParams> = { search: "", type: "", secteurs: [] };

/** Chiffres globaux du répertoire, masqués tant que l'API n'en a pas. */
const ChiffresLobbying = () => {
  const stats = useApiQuery<{ data: LobbyingStats }>("/lobbying/stats");
  const chiffres = stats.data?.data;
  if (!chiffres || chiffres.totalLobbyistes === 0) return null;
  const cartes = [
    {
      label: "Organisations inscrites",
      Icone: Building2,
      valeur: chiffres.totalLobbyistes.toLocaleString("fr-FR"),
      aide: "Représentants d'intérêts enregistrés auprès de la HATVP.",
    },
    {
      label: "Activités déclarées",
      Icone: Briefcase,
      valeur: chiffres.totalActions.toLocaleString("fr-FR"),
      aide: "Fiches d'activité publiées par la HATVP pour les organisations inscrites. Chaque organisation en remplit une par activité et par exercice.",
    },
    {
      label: "Secteurs d'activité",
      Icone: Users,
      valeur: chiffres.totalSecteurs.toLocaleString("fr-FR"),
      aide: "Secteurs distincts déclarés par les représentants d'intérêts.",
    },
  ];
  return (
    <section aria-labelledby="lobbying-chiffres" className={classes.section}>
      <h2 id="lobbying-chiffres" className="clair-visually-hidden">
        Chiffres clés, calculés par CLAIR à partir des déclarations faites à la HATVP
      </h2>
      <ul className={classes.stats}>
        {cartes.map(({ label, Icone, valeur, aide }) => (
          <li key={label} className={classes.stat}>
            <div className={classes.statLabel}>
              <Icone aria-hidden="true" />
              <span>{label}</span>
              <span className={classes.statAide}>
                <Aide label={label} learnMoreHref="/comprendre/lobbying">
                  {aide}
                </Aide>
              </span>
            </div>
            <p className={classes.statValeur}>{valeur}</p>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** Les trois dernières activités publiées, avec un lien vers toutes les activités. */
const DernieresActivites = () => {
  const recentes = useApiQuery<{ data: ActiviteListee[] }>("/lobbying/activites/recentes", {
    limit: 3,
  });
  const activites = recentes.data?.data ?? [];
  if (activites.length === 0) return null;
  return (
    <section aria-labelledby="lobbying-recentes" className={classes.section}>
      <div className={classes.sectionTete}>
        <h2 id="lobbying-recentes" className={classes.sectionTitre}>
          <Briefcase aria-hidden="true" />
          Dernières activités publiées
        </h2>
        <Link href="/lobbying/actions" className={classes.toutes}>
          Voir toutes les activités
          <ArrowRight aria-hidden="true" />
        </Link>
      </div>
      <ul className={classes.recentes}>
        {activites.map((activite) => (
          <ActiviteRecente key={activite.id} activite={activite} />
        ))}
      </ul>
    </section>
  );
};

/**
 * Lobbying : chiffres du répertoire de la HATVP, dernières activités publiées et liste des
 * représentants d'intérêts (recherche, type, secteurs, tri, défilement continu doublé de liens
 * de pages). L'état vit dans l'URL avec les clés de apps/web (`search`, `type`, `secteurs`, `sort`, `order`, `page`).
 * Remplace `app/lobbying/PageClient.tsx` de apps/web.
 */
export const LobbyingListeScreen = ({
  params: rawParams,
  initialData,
}: LobbyingListeScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const params = parseLobbyingListeParams(rawParams);
  const liste = useListeContinue<LobbyisteListItem, LobbyistesPage>(
    "/lobbying",
    lobbyistesQueryOf(params),
    { initialData },
  );
  const { elements: lobbyistes, total } = liste;
  const secteursQuery = useApiQuery<{ data: LobbyingSecteur[] }>("/lobbying/secteurs");
  const secteurs = (secteursQuery.data?.data ?? []).filter(
    (secteur) => secteur.lobbyistesCount > 0,
  );
  const nomSecteur = (slug: string) => secteurs.find((item) => item.slug === slug)?.name ?? slug;

  const update = (patch: Partial<LobbyingListeParams>) =>
    navigate(buildHref(pathname, lobbyingListeParamsOf({ ...params, page: 1, ...patch })));
  const hrefFor = (page: number) => buildHref(pathname, lobbyingListeParamsOf({ ...params, page }));

  const actifs: ActiveFilter[] = [
    ...(params.type
      ? [
          {
            id: `type=${params.type}`,
            label: `Type : ${LOBBYISTE_TYPE_LIBELLES[params.type]}`,
            onRemove: () => update({ type: "" }),
          },
        ]
      : []),
    ...params.secteurs.map((slug) => ({
      id: `secteurs=${slug}`,
      label: `Secteur : ${nomSecteur(slug)}`,
      onRemove: () => update({ secteurs: params.secteurs.filter((item) => item !== slug) }),
    })),
  ];

  const filtre = aDesFiltres(params);
  // Les liens de pages n'existent que sur la liste sans filtre ni tri, comme dans apps/web.
  const vueCanonique = !filtre && params.sort === "nom" && params.order === "asc";

  return (
    <Container className={cadre.page}>
      <PageHeader
        breadcrumb={[{ label: "Accueil", href: "/" }, { label: "Lobbying" }]}
        title="Lobbying"
        description={
          <>
            <p className={cadre.chapo}>Représentants d'intérêts enregistrés auprès de la HATVP</p>
            <p className={cadre.sources}>
              Source :{" "}
              <Link href="https://www.hatvp.fr/le-repertoire/" external>
                hatvp.fr
              </Link>{" "}
              · <Link href="/methodologie#hatvp">Méthodologie</Link> ·{" "}
              <Link href="/comprendre/lobbying">Comprendre le lobbying</Link> ·{" "}
              <Link href="/guide/comprendre-le-lobbying">Guide</Link>
            </p>
          </>
        }
      />

      <ChiffresLobbying />
      <DernieresActivites />

      <section aria-labelledby="lobbying-representants">
        <h2
          id="lobbying-representants"
          className={`${classes.sectionTitre} ${classes.representants}`}
        >
          <Building2 aria-hidden="true" />
          Représentants d'intérêts
        </h2>
        <FilterBar
          label="Filtrer les représentants d'intérêts"
          search={
            <SearchInput
              aria-label="Rechercher un représentant d'intérêts"
              placeholder="Rechercher par nom ou par sigle..."
              value={params.search}
              debounceMs={300}
              onChange={(search) => update({ search })}
            />
          }
          activeFilters={actifs}
          onReset={() => update({ type: "", secteurs: [] })}
        >
          <NativeSelect
            label="Type"
            value={params.type}
            onChange={(event) => {
              const type = event.currentTarget.value;
              update({ type: LOBBYISTE_TYPES.find((valeur) => valeur === type) ?? "" });
            }}
            data={[
              { value: "", label: "Tous les types" },
              ...LOBBYISTE_TYPES.map((type) => ({
                value: type,
                label: LOBBYISTE_TYPE_LIBELLES[type],
              })),
            ]}
          />
          {secteurs.length > 0 ? (
            <MultiSelectFilter
              label="Secteurs"
              placeholder="Tous les secteurs"
              plural="secteurs"
              options={secteurs.map((secteur) => ({
                value: secteur.slug,
                label: secteur.name,
                count: secteur.lobbyistesCount,
              }))}
              value={params.secteurs}
              onChange={(valeurs) => update({ secteurs: valeurs })}
              countLabel={(count) =>
                `${count} secteur${count > 1 ? "s" : ""} choisi${count > 1 ? "s" : ""}`
              }
            />
          ) : null}
          <NativeSelect
            label="Trier par"
            value={`${params.sort}-${params.order}`}
            data={TRIS}
            onChange={({ currentTarget: { value } }) => update(lireTri(value))}
          />
        </FilterBar>

        <div className={cadre.resultats}>
          <ResultatsDeListe
            liste={liste}
            hrefFor={hrefFor}
            textes={{
              chargement: "Chargement des représentants d'intérêts…",
              erreur: "Une erreur est survenue lors du chargement des lobbyistes.",
              fin: "Tous les lobbyistes ont été chargés",
              affiches: ["représentant affiché", "représentants affichés"],
            }}
            pages={vueCanonique && liste.totalPages > 1 && "Pages de représentants d'intérêts"}
            compte={
              <>
                {total.toLocaleString("fr-FR")} représentant{total > 1 ? "s" : ""} d'intérêts
                {filtre ? (
                  <span className="clair-visually-hidden"> correspondant aux filtres</span>
                ) : null}
              </>
            }
            serree
            vide={
              <EmptyState
                title="Aucun représentant d'intérêts trouvé"
                description={
                  filtre
                    ? "Aucun représentant ne correspond à ces critères. Modifiez ou retirez des filtres."
                    : "Le répertoire n'est pas encore disponible."
                }
                action={
                  filtre ? (
                    <Button variant="secondaire" onClick={() => update(SANS_FILTRE)}>
                      Effacer les filtres
                    </Button>
                  ) : undefined
                }
              />
            }
          >
            {lobbyistes.map((lobbyiste) => (
              <LobbyisteItem key={lobbyiste.id} lobbyiste={lobbyiste} />
            ))}
          </ResultatsDeListe>
        </div>
      </section>
    </Container>
  );
};
