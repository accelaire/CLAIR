"use client";

import { useApiQuery } from "@clair/api-client";
import type {
  DossierTrending,
  PageMeta,
  PeriodeScrutins,
  ScrutinListItem,
  ScrutinTag,
} from "@clair/data";
import {
  type ActiveFilter,
  Button,
  buildDateRangePresets,
  buildHref,
  Container,
  DateRangePicker,
  type DateRangePreset,
  EmptyState,
  FilterBar,
  Link,
  PageHeader,
  ScrutinCard,
  SearchInput,
  useNavigation,
} from "@clair/ui";
import { NativeSelect } from "@mantine/core";
import { ChambreScrutinSelect } from "../shared/filtres/ChambreSelect.tsx";
import cadre from "../shared/liste-continue/PageDeListe.module.css";
import { ResultatsDeListe } from "../shared/liste-continue/ResultatsDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import {
  legislatureLabel,
  NATURES_VOTE,
  periodeCourte,
  scrutinHref,
  sessionLabel,
  TYPES_VOTE,
} from "../shared/scrutins.ts";
import type { ScreenProps } from "../shared/types.ts";
import { DossiersEnCours } from "./DossiersEnCours.tsx";
import {
  aDesFiltres,
  CENSURE_LIBELLES,
  CENSURES_FILTRABLES,
  CHAMBRES_SCRUTIN,
  NATURES_FILTRABLES,
  parseScrutinsListeParams,
  type ScrutinsListeParams,
  scrutinsListeParamsOf,
  scrutinsQueryOf,
  TYPES_FILTRABLES,
} from "./params.ts";
import classes from "./ScrutinsListeScreen.module.css";

export type ScrutinsListeScreenProps = ScreenProps<PageMeta<ScrutinListItem>>;

const CHAMBRE_LIBELLE = {
  assemblee: "Assemblée nationale",
  senat: "Sénat",
  congres: "Congrès du Parlement",
} as const;

/** Fin du sous-titre, selon la chambre filtrée (sans filtre, la liste contient aussi le Congrès). */
const PORTEE = {
  "": "de l'Assemblée nationale et du Sénat",
  assemblee: "de l'Assemblée nationale",
  senat: "du Sénat",
  congres: "du Congrès du Parlement",
} as const;

const SANS_FILTRE: Partial<ScrutinsListeParams> = {
  chambre: "",
  type: "",
  nature: "",
  tag: "",
  censure: "",
  dateFrom: "",
  dateTo: "",
};

const majuscule = (texte: string) => texte.charAt(0).toUpperCase() + texte.slice(1);

const formatJour = (jour: string) =>
  new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" }).format(
    new Date(`${jour}T12:00:00`),
  );

type PresetPeriode = DateRangePreset & { chambre: "assemblee" | "senat" };

/** Législatures (Assemblée) et sessions (Sénat) présentes en base, en raccourcis de période. */
const presetsPeriodes = (periodes: PeriodeScrutins[]): PresetPeriode[] =>
  periodes.map((periode) => ({
    chambre: periode.chambre,
    label:
      periode.chambre === "senat"
        ? `${sessionLabel(periode.session)} (Sénat)`
        : `${legislatureLabel(periode.legislature ?? Number(periode.session))} (Assemblée)`,
    from: periode.dateDebut,
    to: periode.dateFin,
  }));

/**
 * Liste des scrutins publics des deux chambres : dossiers en cours, recherche, filtres (chambre,
 * mode de scrutin, objet du vote, motions de censure, thématique, période) et liste à défilement
 * continu, doublée de liens de pages. Tout l'état vit dans l'URL, avec les mêmes clés que apps/web (`search`, `chambre`, `type`, `nature`, `tag`,
 * `censure`, `dateFrom`, `dateTo`, `page`).
 */
export const ScrutinsListeScreen = ({
  params: rawParams,
  initialData,
}: ScrutinsListeScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const params = parseScrutinsListeParams(rawParams);
  const liste = useListeContinue<ScrutinListItem>(
    "/scrutins",
    { ...scrutinsQueryOf(params), page: params.page },
    { initialData },
  );
  const tags = useApiQuery<{ data: ScrutinTag[] }>("/scrutins/tags");
  const periodes = useApiQuery<{ data: PeriodeScrutins[] }>("/scrutins/periodes", {
    chambre: params.chambre,
  });
  const trending = useApiQuery<{ data: DossierTrending[] }>("/dossiers/trending", { limit: 6 });

  /** Nouveau filtre : retour en page 1. */
  const update = (patch: Partial<ScrutinsListeParams>) =>
    navigate(buildHref(pathname, scrutinsListeParamsOf({ ...params, page: 1, ...patch })));
  const hrefFor = (page: number) => buildHref(pathname, scrutinsListeParamsOf({ ...params, page }));

  const periodesPresets = presetsPeriodes(periodes.data?.data ?? []);
  /** Une législature ou une session implique sa chambre : les deux s'écrivent en une fois. */
  const changePeriode = ({ from, to }: { from: string | null; to: string | null }) => {
    const periode = periodesPresets.find((preset) => preset.from === from && preset.to === to);
    update({
      dateFrom: from ?? "",
      dateTo: to ?? "",
      ...(periode ? { chambre: periode.chambre } : {}),
    });
  };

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
          label: `Mode : ${TYPES_VOTE[params.type] ?? params.type}`,
          onRemove: () => update({ type: "" }),
        }
      : null,
    params.nature
      ? {
          id: `nature=${params.nature}`,
          label: `Objet : ${NATURES_VOTE[params.nature] ?? params.nature}`,
          onRemove: () => update({ nature: "" }),
        }
      : null,
    params.tag
      ? {
          id: `tag=${params.tag}`,
          label: `Thématique : ${majuscule(params.tag)}`,
          onRemove: () => update({ tag: "" }),
        }
      : null,
    params.censure
      ? {
          id: `censure=${params.censure}`,
          label: `Motions de censure : ${CENSURE_LIBELLES[params.censure]}`,
          onRemove: () => update({ censure: "" }),
        }
      : null,
    params.dateFrom || params.dateTo
      ? {
          id: "periode",
          label: `Période : ${params.dateFrom ? `du ${formatJour(params.dateFrom)}` : ""}${
            params.dateTo ? ` au ${formatJour(params.dateTo)}` : ""
          }`,
          onRemove: () => update({ dateFrom: "", dateTo: "" }),
        }
      : null,
  ].filter((filtre): filtre is ActiveFilter => filtre !== null);

  const { elements: scrutins, total } = liste;
  const dossiers = trending.data?.data ?? [];

  return (
    <Container className={cadre.page}>
      <PageHeader
        breadcrumb={[{ label: "Accueil", href: "/" }, { label: "Scrutins" }]}
        title="Scrutins"
        description={
          <>
            <p className={cadre.chapo}>
              {total > 0 ? total.toLocaleString("fr-FR") : "—"}{" "}
              {total === 1 ? "vote public" : "votes publics"} {PORTEE[params.chambre]}
            </p>
            <p className={cadre.sources}>
              Sources :{" "}
              <Link href="https://data.assemblee-nationale.fr" external>
                data.assemblee-nationale.fr
              </Link>
              ,{" "}
              <Link href="https://data.senat.fr" external>
                data.senat.fr
              </Link>{" "}
              · <Link href="/comprendre/scrutin">Qu'est-ce qu'un scrutin ?</Link> ·{" "}
              <Link href="/guide/decrypter-un-scrutin">Guide</Link> ·{" "}
              <Link href="/votes">Archives par année</Link>
            </p>
          </>
        }
      />

      {dossiers.length > 0 ? <DossiersEnCours dossiers={dossiers} /> : null}

      <FilterBar
        label="Filtrer les scrutins"
        searchLimited
        search={
          <SearchInput
            aria-label="Rechercher un scrutin"
            placeholder="Rechercher un scrutin"
            value={params.search}
            debounceMs={300}
            onChange={(search) => update({ search })}
          />
        }
        activeFilters={actifs}
        onReset={() => update(SANS_FILTRE)}
      >
        <ChambreScrutinSelect
          chambres={CHAMBRES_SCRUTIN}
          className={classes.filtre}
          value={params.chambre}
          onChange={(chambre) => update({ chambre })}
          toutes="Chambre"
        />
        <NativeSelect
          className={classes.filtre}
          label="Type de vote"
          value={params.type}
          onChange={(event) => {
            const valeur = event.currentTarget.value;
            update({ type: TYPES_FILTRABLES.find((type) => type === valeur) ?? "" });
          }}
          data={[
            { value: "", label: "Type de vote" },
            ...TYPES_FILTRABLES.map((type) => ({ value: type, label: TYPES_VOTE[type] ?? type })),
          ]}
        />
        <NativeSelect
          className={classes.filtre}
          label="Objet du vote"
          value={params.nature}
          onChange={(event) => {
            const valeur = event.currentTarget.value;
            update({ nature: NATURES_FILTRABLES.find((nature) => nature === valeur) ?? "" });
          }}
          data={[
            { value: "", label: "Objet du vote" },
            ...NATURES_FILTRABLES.map((nature) => ({
              value: nature,
              label: NATURES_VOTE[nature] ?? nature,
            })),
          ]}
        />
        <NativeSelect
          className={classes.filtre}
          label="Motions de censure"
          value={params.censure}
          onChange={(event) => {
            const valeur = event.currentTarget.value;
            update({ censure: CENSURES_FILTRABLES.find((censure) => censure === valeur) ?? "" });
          }}
          data={[
            { value: "", label: "Motions de censure" },
            ...CENSURES_FILTRABLES.map((censure) => ({
              value: censure,
              label: CENSURE_LIBELLES[censure],
            })),
          ]}
        />
        <NativeSelect
          className={classes.filtre}
          label="Thématique"
          value={params.tag}
          onChange={(event) => update({ tag: event.currentTarget.value })}
          data={[
            { value: "", label: "Thématique" },
            ...(tags.data?.data ?? []).map((tag) => ({
              value: tag.name,
              label: `${majuscule(tag.name)} (${tag.count.toLocaleString("fr-FR")})`,
            })),
            ...(params.tag && !tags.data?.data.some((tag) => tag.name === params.tag)
              ? [{ value: params.tag, label: majuscule(params.tag) }]
              : []),
          ]}
        />
        <DateRangePicker
          label="Période"
          placeholder="Période"
          value={{ from: params.dateFrom || null, to: params.dateTo || null }}
          onChange={changePeriode}
          presets={[...periodesPresets, ...buildDateRangePresets()]}
        />
      </FilterBar>

      <section aria-label="Résultats" className={cadre.resultats}>
        <ResultatsDeListe
          liste={liste}
          hrefFor={hrefFor}
          textes={{
            chargement: "Chargement des scrutins…",
            erreur: "Une erreur est survenue lors du chargement des scrutins.",
            fin: "Tous les scrutins ont été chargés",
            affiches: ["scrutin affiché", "scrutins affichés"],
          }}
          pages={!aDesFiltres(params) && "Pages de scrutins"}
          vide={
            <EmptyState
              title="Aucun scrutin trouvé"
              description={
                aDesFiltres(params)
                  ? "Aucun scrutin ne correspond à ces critères. Modifiez ou retirez des filtres."
                  : "Aucun scrutin n'est disponible pour le moment."
              }
              action={
                aDesFiltres(params) ? (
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
          {scrutins.map((scrutin) => (
            <ScrutinCard
              key={scrutin.id}
              as="li"
              titleAs="h2"
              scrutin={scrutin}
              href={scrutinHref(scrutin)}
              periode={periodeCourte(scrutin)}
            />
          ))}
        </ResultatsDeListe>
      </section>
    </Container>
  );
};
