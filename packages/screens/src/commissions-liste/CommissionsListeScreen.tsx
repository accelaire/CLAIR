"use client";

import { useApiQuery } from "@clair/api-client";
import {
  COMMISSION_TYPES,
  type CommissionListItem,
  type CommissionsPage,
  pageOf,
} from "@clair/data";
import {
  type ActiveFilter,
  buildHref,
  ChambreBadge,
  Container,
  EmptyState,
  ErrorState,
  FilterBar,
  Link,
  LoadingState,
  SearchInput,
  useNavigation,
} from "@clair/ui";
import { Checkbox, NativeSelect } from "@mantine/core";
import { Building2, Calendar, Users } from "lucide-react";
import carte from "../shared/CarteLien.module.css";
import { EnTeteIcone } from "../shared/EnTeteIcone.tsx";
import { ChambreSelect } from "../shared/filtres/ChambreSelect.tsx";
import type { ScreenProps } from "../shared/types.ts";
import classes from "./CommissionsListeScreen.module.css";
import { TYPES_COMMISSION, typeCommission } from "./libelles.ts";
import {
  aDesFiltres,
  type CommissionsListeParams,
  commissionsListeParamsOf,
  commissionsQueryOf,
  estVueParDefaut,
  parseCommissionsListeParams,
} from "./params.ts";

export type CommissionsListeScreenProps = ScreenProps<CommissionsPage>;

const CHAMBRE_LIBELLE = { assemblee: "Assemblée nationale", senat: "Sénat" } as const;

/** Ignore la casse et les accents : « defense » trouve « Défense ». */
const normaliser = (texte: string) => texte.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const filtrer = (commissions: CommissionListItem[], search: string) => {
  const cherche = normaliser(search);
  return cherche
    ? commissions.filter((c) => normaliser(`${c.nom} ${c.nomCourt ?? ""}`).includes(cherche))
    : commissions;
};

/** Sections par type d'organe, dans l'ordre institutionnel (permanentes d'abord). */
const parType = (commissions: CommissionListItem[]) => {
  const connus = COMMISSION_TYPES.map((type) => ({
    type: String(type),
    items: commissions.filter((c) => c.type === type),
  }));
  const autres = commissions.filter((c) => !COMMISSION_TYPES.some((type) => type === c.type));
  return [...connus, { type: "inconnu", items: autres }].filter((s) => s.items.length > 0);
};

const moisAnnee = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(iso),
  );

const CommissionCarte = ({ commission }: { commission: CommissionListItem }) => (
  <li className={`${carte.carte} ${classes.carte}`}>
    <div className={classes.carteTete}>
      <h3 className={classes.carteTitre}>
        <Link href={`/commissions/${encodeURIComponent(commission.slug)}`} className={carte.lien}>
          {commission.nom}
        </Link>
      </h3>
      <ChambreBadge chambre={commission.chambre} short size="sm" />
    </div>
    {/* Toujours affiché, comme apps/web (décision du 14/11/2026), même quand c'est un code. */}
    {commission.nomCourt ? <p className={classes.nomCourt}>{commission.nomCourt}</p> : null}
    <p className={classes.chiffres}>
      <span>
        <Users aria-hidden="true" />
        {commission.nbMembres} membre{commission.nbMembres > 1 ? "s" : ""}
      </span>
      <span>
        <Calendar aria-hidden="true" />
        {commission.nbReunions} réunion{commission.nbReunions > 1 ? "s" : ""}
      </span>
    </p>
    {commission.dateDebut ? (
      <p className={classes.mention}>Depuis {moisAnnee(commission.dateDebut)}</p>
    ) : null}
    {commission.actif ? null : <p className={classes.inactive}>Inactive</p>}
  </li>
);

/**
 * Liste des commissions et autres organes du Parlement, rangés par type : recherche (sur la
 * page), chambre, type et organes passés. Tout l'état vit dans l'URL (`search`, `chambre`,
 * `type`, `historique=1`).
 */
export const CommissionsListeScreen = ({
  params: rawParams,
  initialData,
}: CommissionsListeScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const params = parseCommissionsListeParams(rawParams);
  const query = useApiQuery<CommissionsPage>("/commissions", commissionsQueryOf(params), {
    initialData: estVueParDefaut(params) ? initialData : undefined,
  });

  const update = (patch: Partial<CommissionsListeParams>) =>
    navigate(buildHref(pathname, commissionsListeParamsOf({ ...params, ...patch })));

  const actifs: ActiveFilter[] = [
    params.chambre
      ? {
          id: `chambre=${params.chambre}`,
          label: `Chambre : ${CHAMBRE_LIBELLE[params.chambre]}`,
          onRemove: () => update({ chambre: "" }),
        }
      : null,
    params.type
      ? {
          id: `type=${params.type}`,
          label: `Type : ${TYPES_COMMISSION[params.type].filtre}`,
          onRemove: () => update({ type: "" }),
        }
      : null,
    params.historique
      ? {
          id: "historique=1",
          label: "Organes passés inclus",
          onRemove: () => update({ historique: false }),
        }
      : null,
  ].filter((filtre): filtre is ActiveFilter => filtre !== null);

  const commissions = query.data ? filtrer(pageOf(query.data).items, params.search) : [];
  const sections = parType(commissions);

  return (
    <Container className={classes.page}>
      <EnTeteIcone
        icone={<Building2 />}
        titre="Commissions parlementaires"
        description={
          <>
            {commissions.length > 0
              ? `${commissions.length} commission${commissions.length > 1 ? "s" : ""}`
              : "—"}
            {params.historique ? " (toutes, incl. passées)" : " actives"} — Assemblée nationale &
            Sénat
          </>
        }
        sources={
          <>
            Source :{" "}
            <Link href="https://data.assemblee-nationale.fr" external>
              data.assemblee-nationale.fr
            </Link>{" "}
            · <Link href="/comprendre/commissions">Comprendre les commissions</Link>
          </>
        }
      />

      <FilterBar
        label="Filtrer les commissions"
        search={
          <SearchInput
            aria-label="Rechercher une commission"
            placeholder="Rechercher une commission…"
            value={params.search}
            debounceMs={300}
            onChange={(search) => update({ search })}
          />
        }
        activeFilters={actifs}
        onReset={() => update({ chambre: "", type: "", historique: false })}
      >
        <ChambreSelect value={params.chambre} onChange={(chambre) => update({ chambre })} />
        <NativeSelect
          label="Type d'organe"
          value={params.type}
          onChange={(event) => {
            const type = event.currentTarget.value;
            update({ type: COMMISSION_TYPES.find((valeur) => valeur === type) ?? "" });
          }}
          data={[
            { value: "", label: "Tous les types" },
            ...COMMISSION_TYPES.map((type) => ({
              value: type,
              label: TYPES_COMMISSION[type].filtre,
            })),
          ]}
        />
        <Checkbox
          className={classes.historique}
          label="Inclure les passées"
          checked={params.historique}
          onChange={(event) => update({ historique: event.currentTarget.checked })}
        />
      </FilterBar>

      <section aria-label="Résultats" className={classes.results}>
        {query.isPending ? (
          <LoadingState label="Chargement des commissions…" variant="cards">
            <div className={classes.grille}>
              {Array.from({ length: 9 }, (_, index) => (
                <div key={index} className={classes.fantome}>
                  <span />
                  <span />
                  <span />
                </div>
              ))}
            </div>
          </LoadingState>
        ) : query.isError ? (
          <ErrorState
            message="Une erreur est survenue lors du chargement des commissions."
            onRetry={() => query.refetch()}
          />
        ) : sections.length > 0 ? (
          <>
            <p className="clair-visually-hidden" aria-live="polite">
              {commissions.length.toLocaleString("fr-FR")} organe
              {commissions.length > 1 ? "s" : ""}
              {params.historique ? " (actifs et passés)" : " actifs"}
              {aDesFiltres(params) ? " correspondant aux filtres" : ""}
            </p>
            {sections.map(({ type, items }) => (
              <section key={type} className={classes.section} aria-labelledby={`type-${type}`}>
                <div className={classes.sectionTete}>
                  <h2 id={`type-${type}`} className={classes.sectionTitre}>
                    {typeCommission(type).section}
                  </h2>
                  <span className={classes.sectionCompte}>({items.length})</span>
                </div>
                <ul className={classes.grille}>
                  {items.map((commission) => (
                    <CommissionCarte key={commission.id} commission={commission} />
                  ))}
                </ul>
              </section>
            ))}
          </>
        ) : (
          <EmptyState title="Aucune commission ne correspond à vos filtres." />
        )}
      </section>
    </Container>
  );
};
