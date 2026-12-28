"use client";

import { useApiQuery } from "@clair/api-client";
import {
  type ApiData,
  type GroupeOption,
  type HistoriqueCarriere,
  type PageMeta,
  type ParlementaireListItem,
  PRESENCE_SENAT_EXPLICATION,
  pageOf,
  presenceDe,
  type RangClassement,
} from "@clair/data";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  TopFlop,
  type TopFlopItem,
  useNavigation,
} from "@clair/ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { formatNombre } from "../groupes-liste/format.ts";
import classes from "./ClassementsScreen.module.css";
import {
  ChoixChambre,
  ChoixDefilants,
  ChoixGroupe,
  ListeChoix,
  PanneauFiltres,
} from "./FiltresClassement.tsx";
import {
  type ClassementsParams,
  type CritereParlementaire,
  classementQueryOf,
  PAR_PAGE,
  type PeriodeStats,
  pageEffective,
} from "./params.ts";
import {
  CRITERES,
  ficheHref,
  type Statistique,
  TableauClassement,
  valeurDe,
} from "./TableauClassement.tsx";

const OPTIONS_TRI: { value: CritereParlementaire; label: string }[] = [
  { value: "presence", label: "Présence" },
  { value: "loyaute", label: "Loyauté" },
  { value: "amendements", label: "Amendements" },
  { value: "interventions", label: "Interventions" },
  { value: "nom", label: "Alphabétique" },
];

/**
 * « Mandat en cours » est le défaut : seul choix qui compare les élus à dénominateur égal ; la
 * carrière cumule tous les mandats et avantage mécaniquement les réélus.
 */
const OPTIONS_PERIODE: { value: PeriodeStats; label: string }[] = [
  { value: "mandat", label: "Mandat en cours" },
  { value: "carriere", label: "Carrière complète" },
];

/** Un parlementaire sans aucune statistique n'a pas sa place dans un top ou un flop. */
const aDesDonnees = (item: ParlementaireListItem) =>
  item.stats !== null &&
  [
    presenceDe(item.chambre, item.stats),
    item.stats.loyaute,
    item.stats.amendements,
    item.stats.interventions,
  ].some((nombre) => nombre !== null && nombre > 0);

const versTopFlop = (
  item: ParlementaireListItem,
  critere: Statistique,
  rank: number,
): TopFlopItem => ({
  id: item.id,
  name: `${item.prenom} ${item.nom}`,
  href: ficheHref(item),
  value: valeurDe(item, critere),
  rank,
  detail: item.groupe?.nom ?? "Non inscrit",
  couleur: item.groupe?.couleur ?? null,
  photoUrl: item.photoUrl,
});

const endpointGroupes = (chambre: ClassementsParams["chambre"]) =>
  chambre === "assemblee" ? "/deputes" : chambre === "senat" ? "/senateurs" : "/parlementaires";

/** « Précédent », « Page n / N », « Suivant » : la pagination des classements de apps/web. */
const PagesClassement = ({
  page,
  total,
  hrefFor,
}: {
  page: number;
  total: number;
  hrefFor: (page: number) => string;
}) => {
  const { Link: RouterLink } = useNavigation();
  if (total <= 1) return null;
  const lien = (cible: number, rel: "prev" | "next", contenu: ReactNode) =>
    cible < 1 || cible > total ? (
      // biome-ignore lint/a11y/useFocusableInteractive: lien désactivé, volontairement hors tabulation
      // biome-ignore lint/a11y/useSemanticElements: un lien désactivé n'a pas de href
      <span role="link" aria-disabled="true" className={classes.lienPage}>
        {contenu}
      </span>
    ) : (
      <RouterLink href={hrefFor(cible)} rel={rel} className={classes.lienPage}>
        {contenu}
      </RouterLink>
    );
  return (
    <nav aria-label="Pages du classement" className={classes.pages}>
      {lien(
        page - 1,
        "prev",
        <>
          <ChevronLeft aria-hidden="true" />
          <span>Précédent</span>
        </>,
      )}
      <span className={classes.numero}>
        Page {page} / {total}
      </span>
      {lien(
        page + 1,
        "next",
        <>
          <span>Suivant</span>
          <ChevronRight aria-hidden="true" />
        </>,
      )}
    </nav>
  );
};

type OngletParlementairesProps = {
  params: ClassementsParams;
  update: (patch: Partial<ClassementsParams>) => void;
  hrefFor: (patch: Partial<ClassementsParams>) => string;
};

/**
 * Classement des parlementaires : chambre, groupe, critère et période ; top et flop du critère
 * (première page, tous groupes), tableau triable et pagination en liens. Un parlementaire mis en
 * avant (`highlight`) est retrouvé sur sa page grâce à son rang.
 */
export const OngletParlementaires = ({ params, update, hrefFor }: OngletParlementairesProps) => {
  const attendreRang = Boolean(params.highlight) && params.rank === null;
  const rangQuery = useApiQuery<ApiData<RangClassement>>(
    `/parlementaires/${encodeURIComponent(params.highlight)}/rank`,
    {
      sort: params.sort,
      order: params.order,
      periode: params.periode,
      chambre: params.chambre,
      groupe: params.groupe,
    },
    { enabled: attendreRang },
  );
  const rang = params.rank ?? rangQuery.data?.data.rank ?? null;
  const rangEnAttente = attendreRang && rangQuery.isPending;
  const page = pageEffective(params, rang);

  const query = useApiQuery<PageMeta<ParlementaireListItem>>(
    "/parlementaires",
    classementQueryOf(params, page),
    { enabled: !rangEnAttente },
  );
  const critere: Statistique | null = params.sort === "nom" ? null : params.sort;
  const avecTopFlop =
    !rangEnAttente && page === 1 && !params.groupe && params.order === "desc" && critere !== null;
  const flopQuery = useApiQuery<PageMeta<ParlementaireListItem>>(
    "/parlementaires",
    {
      chambre: params.chambre,
      sort: params.sort,
      order: "asc",
      periode: params.periode,
      page: 1,
      limit: 5,
    },
    { enabled: avecTopFlop },
  );
  const groupesQuery = useApiQuery<ApiData<GroupeOption[]>>(
    `${endpointGroupes(params.chambre)}/groupes`,
  );
  const historiqueQuery = useApiQuery<ApiData<HistoriqueCarriere>>(
    `${endpointGroupes(params.chambre)}/historique-carriere`,
  );
  const avecPeriode =
    (params.sort === "presence" || params.sort === "loyaute") &&
    (historiqueQuery.data?.data.present ?? false);

  const resultats = query.data ? pageOf(query.data) : null;
  const premier = (page - 1) * PAR_PAGE;

  const groupes = groupesQuery.data?.data ?? [];

  return (
    <div className={classes.onglet}>
      <PanneauFiltres label="Filtrer le classement des parlementaires">
        <ChoixDefilants>
          <ChoixChambre
            value={params.chambre}
            onChange={(chambre) => update({ chambre, groupe: "", highlight: "", rank: null })}
          />
          <ListeChoix
            label="Critère"
            value={params.sort}
            options={OPTIONS_TRI}
            onChange={(sort) =>
              update({ sort, order: sort === "nom" ? "asc" : "desc", rank: null })
            }
          />
          {avecPeriode ? (
            <ListeChoix
              label="Période"
              value={params.periode}
              options={OPTIONS_PERIODE}
              onChange={(periode) => update({ periode, rank: null })}
            />
          ) : null}
        </ChoixDefilants>
        <ChoixGroupe
          value={params.groupe}
          groupes={groupes}
          onChange={(groupe) => update({ groupe, highlight: "", rank: null })}
        />
      </PanneauFiltres>

      {avecTopFlop &&
      critere &&
      resultats &&
      flopQuery.data &&
      resultats.items.some(aDesDonnees) ? (
        <div className={classes.topFlop}>
          <TopFlop
            criterion={CRITERES[critere].label}
            top={resultats.items
              .filter(aDesDonnees)
              .slice(0, 5)
              .map((item, index) => versTopFlop(item, critere, index + 1))}
            flop={flopQuery.data.data
              .filter(aDesDonnees)
              .map((item, index) => versTopFlop(item, critere, index + 1))
              .reverse()}
            formatValue={CRITERES[critere].format}
            headingLevel={2}
            provenance="calculee"
          />
        </div>
      ) : null}

      {query.isPending ? (
        <LoadingState label="Chargement du classement…" />
      ) : query.isError ? (
        <ErrorState
          message="Le classement n'a pas pu être chargé. Vérifiez votre connexion puis réessayez."
          onRetry={() => query.refetch()}
        />
      ) : resultats ? (
        <>
          <p className={classes.count} aria-live="polite">
            {formatNombre(resultats.total)} parlementaire{resultats.total > 1 ? "s" : ""}
          </p>
          {critere === "presence" || critere === "loyaute" ? (
            <div className={classes.note}>
              {critere === "presence" && params.chambre !== "assemblee" ? (
                <p>
                  {params.chambre === "senat"
                    ? `Sénateurs classés sur leur présence aux votes solennels. ${PRESENCE_SENAT_EXPLICATION}`
                    : "Classement des députés. Au Sénat, les scrutins ordinaires sont votés par groupe : choisissez le Sénat pour classer les sénateurs sur leur présence aux votes solennels."}
                </p>
              ) : null}
              <p>
                {params.periode === "carriere"
                  ? "Taux calculés sur toute la carrière parlementaire : ce sont ceux de la fiche de chaque élu."
                  : `Taux calculés sur le mandat en cours, pour comparer les élus sur la même période. La fiche d’un élu présente sa carrière entière${avecPeriode ? " : choisissez « Carrière complète » pour retrouver ses chiffres." : "."}`}
              </p>
            </div>
          ) : null}
          {resultats.items.length === 0 ? (
            <EmptyState title="Aucun parlementaire ne correspond à ces filtres" />
          ) : (
            <TableauClassement
              items={resultats.items}
              params={params}
              premierRang={premier + 1}
              caption={`Classement des parlementaires par ${critere ? CRITERES[critere].label.toLowerCase() : "alphabétique"}, page ${resultats.page}`}
              onSort={(sort, order) => update({ sort, order, rank: null })}
            />
          )}
          <PagesClassement
            page={resultats.page}
            total={resultats.totalPages}
            hrefFor={(numero) => hrefFor({ page: numero })}
          />
        </>
      ) : null}
    </div>
  );
};
