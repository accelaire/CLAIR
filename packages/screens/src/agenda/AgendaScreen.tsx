"use client";

import { useApiQuery } from "@clair/api-client";
import type { AgendaResponse, AgendaReunion } from "@clair/data";
import {
  type ActiveFilter,
  buildHref,
  Container,
  ErrorState,
  FilterBar,
  LoadingState,
  MultiSelectFilter,
  SearchInput,
  useNavigation,
} from "@clair/ui";
import { useId, useState } from "react";
import { ChambreSelect } from "../shared/filtres/ChambreSelect.tsx";
import { pluriel } from "../shared/reunions/reunions.ts";
import type { ScreenProps } from "../shared/types.ts";
import classes from "./AgendaScreen.module.css";
import { CalendrierDuMois } from "./CalendrierDuMois.tsx";
import { DetailDuJour } from "./DetailDuJour.tsx";
import { joursCouverts } from "./evenements.ts";
import {
  actePasse,
  categorieDeReunion,
  evenementPasse,
  nombreDeFiltres,
  optionsOrganes,
  reunionPasse,
} from "./filtres.ts";
import { decalerJour, estAnnulee, jourAParis, reunionsParJour } from "./lecture.ts";
import {
  type AgendaParams,
  agendaParamsOf,
  agendaQueryOf,
  CATEGORIES,
  type CategorieAgenda,
  categoriesDe,
  decalerMois,
  jourChoisi,
  jourParis,
  moisAffiche,
  parseAgendaParams,
} from "./params.ts";
import { SemaineMobile } from "./SemaineMobile.tsx";

export type AgendaScreenProps = ScreenProps<AgendaResponse> & {
  /**
   * Aujourd'hui (`YYYY-MM-DD`, heure de Paris), fixé par la route : le serveur et le navigateur
   * affichent alors le même mois. Calculé à défaut.
   */
  aujourdhui?: string;
};

const CHAMBRE_LIBELLE = { assemblee: "Assemblée nationale", senat: "Sénat" } as const;

const SANS_FILTRE = {
  q: "",
  chambre: "",
  types: [],
  organes: [],
  video: false,
} satisfies Partial<AgendaParams>;

type ParJour = Record<string, AgendaReunion[]>;

/** Réunions non annulées d'un mois, comptées une fois même sur plusieurs jours. */
const compterDuMois = (parJour: ParJour, mois: string) => {
  const ids = new Set<string>();
  for (const [jour, reunions] of Object.entries(parJour)) {
    if (!jour.startsWith(mois)) continue;
    for (const reunion of reunions) if (!estAnnulee(reunion)) ids.add(reunion.id);
  }
  return ids.size;
};

const nomDuMois = (mois: string) =>
  new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: "UTC" }).format(
    new Date(`${mois}-15T12:00:00Z`),
  );

/**
 * Agenda parlementaire : calendrier du mois (qui siège, repères institutionnels, actes du
 * Gouvernement) et détail du jour choisi ; sur téléphone, la semaine en bande et le mois à la
 * demande. Le mois se charge en une requête sans filtre ; recherche, chambre, types, organes et
 * réunions filmées filtrent dans le navigateur et vivent dans l'URL.
 */
export const AgendaScreen = ({ params: rawParams, initialData, aujourdhui }: AgendaScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const idMois = useId();
  const [moisOuvert, setMoisOuvert] = useState(false);
  const params = parseAgendaParams(rawParams);
  const maintenant = new Date();
  const today = aujourdhui ?? jourParis(maintenant);
  const mois = moisAffiche(params, today);
  const requete = agendaQueryOf(params, today);
  const query = useApiQuery<AgendaResponse>("/agenda", requete, {
    initialData: initialData?.dateFrom.startsWith(requete.dateFrom) ? initialData : undefined,
  });

  const update = (patch: Partial<AgendaParams>) =>
    navigate(buildHref(pathname, agendaParamsOf({ ...params, ...patch })));

  const data = query.data;
  const toutes = Object.values(data?.byDay ?? {}).flat();
  const parJour: ParJour = reunionsParJour(toutes.filter((r) => reunionPasse(r, params)));
  // La requête déborde du mois : un repère de la marge n'y compte pas.
  const reperes = (data?.evenements ?? []).filter((e) =>
    joursCouverts(e).some((date) => date.startsWith(mois)),
  );
  const evenements = reperes.filter((e) => evenementPasse(e, params));
  const actes = (data?.gouvernement ?? []).filter((acte) => actePasse(acte, params));

  // Un mois sans jour choisi s'ouvre sur son premier jour de réunion.
  const jour =
    jourChoisi(params, today) ||
    (Object.keys(parJour)
      .filter((cle) => cle.startsWith(mois))
      .sort()[0] ??
      "");
  const choisir = (date: string) => update({ date });
  const allerAuMois = (suivant: string) =>
    update({ date: today.startsWith(suivant) ? today : "", mois: suivant });

  const nombreFiltres = nombreDeFiltres(params);
  const duMois = toutes.filter((r) => jourAParis(r.dateDebut).startsWith(mois));
  const organes = optionsOrganes(duMois, params.chambre);

  const compteDuType = (type: CategorieAgenda) => {
    const tenues = duMois.filter((r) => !estAnnulee(r));
    if (type === "reperes") return reperes.length;
    if (type === "gouvernement")
      return (
        tenues.filter((r) => (r.membresGouvernement?.length ?? 0) > 0).length +
        (data?.gouvernement ?? []).filter((acte) => acte.date.startsWith(mois)).length
      );
    return tenues.filter((r) => categorieDeReunion(r) === type).length;
  };

  const nombreReunions = compterDuMois(parJour, mois);
  const nombreSansFiltre = compterDuMois(reunionsParJour(toutes), mois);
  const nombreActes = actes.filter((acte) => acte.date.startsWith(mois)).length;
  const resume =
    [
      nombreReunions > 0
        ? nombreFiltres > 0
          ? `${nombreReunions} sur ${pluriel(nombreSansFiltre, "réunion")} en ${nomDuMois(mois)}`
          : `${pluriel(nombreReunions, "réunion")} en ${nomDuMois(mois)}`
        : null,
      nombreActes > 0 ? `${pluriel(nombreActes, "acte")} du Gouvernement` : null,
      evenements.length > 0 ? pluriel(evenements.length, "événement") : null,
    ]
      .filter(Boolean)
      .join(" · ") || (nombreFiltres > 0 ? "Rien ce mois avec ces filtres" : "Rien ce mois");

  const actifs: ActiveFilter[] = [
    ...(params.q
      ? [{ id: "q", label: `Recherche : ${params.q}`, onRemove: () => update({ q: "" }) }]
      : []),
    ...(params.chambre
      ? [
          {
            id: `chambre=${params.chambre}`,
            label: `Chambre : ${CHAMBRE_LIBELLE[params.chambre]}`,
            onRemove: () => update({ chambre: "", organes: [] }),
          },
        ]
      : []),
    ...CATEGORIES.filter(({ value }) => params.types.includes(value)).map(({ value, label }) => ({
      id: `types=${value}`,
      label: `Type : ${label}`,
      onRemove: () => update({ types: params.types.filter((autre) => autre !== value) }),
    })),
    ...params.organes.map((organe) => ({
      id: `organes=${organe}`,
      label: `Organe : ${organes.find(({ value }) => value === organe)?.label ?? organe}`,
      onRemove: () => update({ organes: params.organes.filter((autre) => autre !== organe) }),
    })),
    ...(params.video
      ? [{ id: "video", label: "Réunions filmées", onRemove: () => update({ video: false }) }]
      : []),
  ];

  return (
    <Container className={classes.page}>
      <header className={classes.tete}>
        <h1 className={classes.titre}>Agenda parlementaire</h1>
        <p className={classes.lead}>
          {data ? resume : query.isError ? "Agenda indisponible" : "Chargement..."} — Assemblée
          nationale & Sénat
        </p>
        <FilterBar
          label="Filtrer l'agenda"
          searchLimited
          search={
            <SearchInput
              aria-label="Rechercher dans l’ordre du jour, les organes et les ministres entendus"
              placeholder="Rechercher dans l’agenda"
              value={params.q}
              debounceMs={300}
              onChange={(q) => update({ q })}
            />
          }
          activeFilters={actifs}
          activeCount={nombreFiltres}
          onReset={() => update(SANS_FILTRE)}
        >
          <ChambreSelect
            className={classes.chambre}
            value={params.chambre}
            onChange={(chambre) => update({ chambre, organes: [] })}
          />
          <MultiSelectFilter
            label="Types"
            placeholder="Tous les types"
            plural="types"
            options={CATEGORIES.map((categorie) => ({
              ...categorie,
              count: compteDuType(categorie.value),
            }))}
            value={params.types}
            onChange={(types) => update({ types: categoriesDe(types) })}
          />
          <MultiSelectFilter
            label="Organes"
            placeholder="Tous les organes"
            plural="organes"
            options={organes}
            value={params.organes}
            onChange={(choisis) => update({ organes: choisis })}
          />
          <label className={classes.filmees}>
            <input
              type="checkbox"
              checked={params.video}
              onChange={(event) => update({ video: event.currentTarget.checked })}
            />
            Filmées
          </label>
        </FilterBar>
      </header>

      {query.isError ? (
        <div className={classes.erreur}>
          <ErrorState
            message="Erreur lors du chargement de l'agenda."
            onRetry={() => query.refetch()}
          />
        </div>
      ) : null}

      <div className={classes.disposition}>
        <div className={classes.semaine}>
          <SemaineMobile
            selection={jour}
            reunionsParJour={parJour}
            aujourdhui={today}
            onSelect={choisir}
            moisOuvert={moisOuvert}
            idMois={idMois}
            onMois={() => setMoisOuvert((ouvert) => !ouvert)}
          />
        </div>
        <section
          id={idMois}
          className={classes.calendrier}
          data-ouvert={moisOuvert || undefined}
          aria-label="Calendrier"
        >
          <CalendrierDuMois
            key={mois}
            mois={mois}
            reunionsParJour={parJour}
            evenements={evenements}
            joursActes={new Set(actes.map((acte) => acte.date))}
            selection={jour}
            aujourdhui={today}
            onSelect={choisir}
            onMois={(ecart) => allerAuMois(decalerMois(mois, ecart))}
          />
        </section>
        <div className={classes.detail}>
          {query.isPending ? (
            <LoadingState label="Chargement de l'agenda…" variant="skeleton" lines={5} />
          ) : data ? (
            <DetailDuJour
              jour={jour}
              aujourdhui={today}
              reunions={parJour[jour] ?? []}
              // Après minuit, la séance de 21 h 30 dure souvent encore.
              veille={jour === today ? (parJour[decalerJour(jour, -1)] ?? []) : []}
              evenements={jour ? evenements.filter((e) => joursCouverts(e).includes(jour)) : []}
              actes={actes.filter((acte) => acte.date === jour)}
              replierAutres={!params.types.includes("autres")}
              filtre={nombreFiltres > 0}
              maintenant={maintenant}
              onNavigate={choisir}
            />
          ) : null}
        </div>
      </div>
    </Container>
  );
};
