"use client";

import { useApiQuery } from "@clair/api-client";
import type { GouvernementsReponse, MembresReponse } from "@clair/data";
import {
  type ActiveFilter,
  buildHref,
  Container,
  ErrorState,
  FilterBar,
  LoadingState,
  SearchInput,
  useNavigation,
} from "@clair/ui";
import { NativeSelect } from "@mantine/core";
import { useCallback, useRef, useState } from "react";
import {
  BandeauComparaison,
  BarreComparaison,
  BoutonComparaison,
  CarteACocher,
  type EtatComparaison,
  useModeComparaison,
} from "../shared/comparaison/ModeComparaison.tsx";
import { nomPersonne } from "../shared/gouvernements/gouvernements.ts";
import {
  LigneSources,
  SOURCE_ASSEMBLEE,
  SOURCE_HISTORIQUE,
} from "../shared/gouvernements/LigneSources.tsx";
import { PortraitImage } from "../shared/gouvernements/Portrait.tsx";
import { SuiteDeListe } from "../shared/liste-continue/SuiteDeListe.tsx";
import { formatNombre } from "../shared/parlementaires/chambre.ts";
import type { ScreenProps } from "../shared/types.ts";
import classes from "./MinistresListeScreen.module.css";
import {
  filtrerMinistres,
  type GouvernementOption,
  type Ministre,
  type Ministres,
  ministresDe,
  optionsGouvernements,
  posteAffiche,
} from "./ministres.ts";
import {
  type MinistresFiltres,
  ministresParamsOf,
  PAR_PAGE,
  parseMinistresParams,
} from "./params.ts";

/** Données chargées par la route, déjà réduites à ce que l'écran affiche. */
export type MinistresListeInitialData = {
  ministres?: Ministres;
  /** Du plus récent au plus ancien. */
  gouvernements?: GouvernementOption[];
};

export type MinistresListeScreenProps = ScreenProps<MinistresListeInitialData>;

const CarteMinistre = ({
  ministre,
  filtres,
  mode,
}: {
  ministre: Ministre;
  filtres: MinistresFiltres;
  mode: EtatComparaison;
}) => {
  const { Link } = useNavigation();
  const poste = posteAffiche(ministre, filtres);
  const contenu = (
    <>
      <PortraitImage
        personne={ministre}
        photo={ministre.photo}
        credit={ministre.credit}
        taille="carte"
      />
      <span className={classes.texte}>
        <span className={classes.nom}>{nomPersonne(ministre)}</span>
        {poste ? (
          <>
            {/* Tronqué sur la carte : l'intitulé entier en infobulle. */}
            <span className={classes.poste} title={poste.libelle}>
              {poste.libelle}
            </span>
            <span className={classes.periode}>
              {poste.gouvernement ? `${poste.gouvernement.nom} · ` : null}
              {poste.fin ? `${poste.debut} → ${poste.fin}` : `en fonction depuis ${poste.debut}`}
            </span>
          </>
        ) : null}
      </span>
    </>
  );
  if (mode.actif) {
    return (
      <li className={classes.aCocher}>
        <CarteACocher mode={mode} slug={ministre.slug}>
          {contenu}
        </CarteACocher>
      </li>
    );
  }
  return (
    <li>
      {ministre.lien ? (
        <Link href={ministre.lien} className={classes.carte}>
          {contenu}
        </Link>
      ) : (
        <div className={classes.carte}>{contenu}</div>
      )}
    </li>
  );
};

/** Cartes affichées : la page de l'URL, puis une page de plus chaque fois que le bas approche. */
const usePagesAffichees = (depart: number, cle: string, total: number) => {
  const [etat, setEtat] = useState({ cle, pages: depart });
  // Un autre filtre repart de la page de l'URL.
  const pages = etat.cle === cle ? Math.max(etat.pages, depart) : depart;
  const reste = pages * PAR_PAGE < total;
  const observateur = useRef<IntersectionObserver | null>(null);
  const charger = useCallback(() => setEtat({ cle, pages: pages + 1 }), [cle, pages]);
  const repere = useCallback(
    (element: HTMLElement | null) => {
      observateur.current?.disconnect();
      observateur.current = null;
      if (!element || !reste || typeof IntersectionObserver === "undefined") return;
      observateur.current = new IntersectionObserver(
        ([entree]) => {
          if (entree?.isIntersecting) charger();
        },
        { rootMargin: "200px" },
      );
      observateur.current.observe(element);
    },
    [charger, reste],
  );
  return {
    affiches: Math.min(pages * PAR_PAGE, total),
    suite: { repere, enCours: false, enEchec: false, prochaine: reste ? pages + 1 : null, charger },
  };
};

/**
 * Tous les membres du Gouvernement depuis 1959 : recherche, filtres (portefeuille, gouvernement),
 * et sélection de deux à quatre ministres pour le comparateur. La liste entière arrive avec la
 * page : recherche et filtres ne font aucun appel ; les cartes s'affichent par pages de 48.
 * Reprise de `/gouvernements/membres`, apps/web.
 */
export const MinistresListeScreen = ({
  params = {},
  initialData = {},
}: MinistresListeScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const filtres = parseMinistresParams(params);
  const membres = useApiQuery<MembresReponse>(
    "/gouvernements/membres",
    {},
    { enabled: !initialData.ministres },
  );
  const gouvernements = useApiQuery<GouvernementsReponse>(
    "/gouvernements",
    {},
    { enabled: !initialData.gouvernements },
  );
  const ministres = initialData.ministres ?? (membres.data ? ministresDe(membres.data) : null);
  const options =
    initialData.gouvernements ??
    (gouvernements.data ? optionsGouvernements(gouvernements.data) : []);

  const aller = (suivants: Partial<MinistresFiltres>) =>
    navigate(buildHref(pathname, ministresParamsOf({ ...filtres, ...suivants })));
  /** Un changement de filtre repart de la première page ; la sélection reste. */
  const filtrer = (suivants: Partial<MinistresFiltres>) => aller({ ...suivants, page: 1 });
  const mode = useModeComparaison(
    params.compare,
    ministres
      ? filtres.comparer.filter((slug) => ministres.membres.some((m) => m.slug === slug))
      : [],
    (comparer) => aller({ comparer }),
  );

  const resultats = ministres ? filtrerMinistres(ministres.membres, filtres) : [];
  const { recherche, portefeuille, gouvernement } = filtres;
  const { affiches, suite } = usePagesAffichees(
    filtres.page,
    `${recherche}|${portefeuille}|${gouvernement}`,
    resultats.length,
  );
  const domaine = ministres?.domaines.find(({ cle }) => cle === portefeuille);
  const choisi = options.find(({ slug }) => slug === gouvernement);
  const actifs: ActiveFilter[] = [
    ...(portefeuille
      ? [
          {
            id: "portefeuille",
            label: `Portefeuille : ${domaine?.libelle ?? portefeuille}`,
            onRemove: () => filtrer({ portefeuille: "" }),
          },
        ]
      : []),
    ...(gouvernement
      ? [
          {
            id: "gouvernement",
            label: `Gouvernement : ${choisi?.nom ?? gouvernement}`,
            onRemove: () => filtrer({ gouvernement: "" }),
          },
        ]
      : []),
  ];

  const total = ministres?.membres.length ?? 0;
  const depuis = options.at(-1)?.debut;
  const membresDepuis = `membre${total > 1 ? "s" : ""} du Gouvernement${depuis ? ` depuis ${depuis}` : ""}`;
  const filtree = recherche !== "" || actifs.length > 0;

  return (
    <Container className={classes.page} data-selection={mode.choisis.length > 0 || undefined}>
      <div className={classes.entete}>
        <header>
          <h1>Ministres</h1>
          {ministres ? (
            <>
              <p className={classes.phrase}>
                {filtree
                  ? `${formatNombre(resultats.length)} sur ${formatNombre(total)} ${membresDepuis}`
                  : `${formatNombre(total)} ${membresDepuis} : ministres, ministres délégués et secrétaires d’État`}
              </p>
              <LigneSources
                sources={[
                  { ...SOURCE_ASSEMBLEE, url: ministres.source },
                  ...(ministres.sourceHistorique
                    ? [{ ...SOURCE_HISTORIQUE, url: ministres.sourceHistorique }]
                    : []),
                ]}
                methodologie="/methodologie#gouvernements"
                liens={[{ libelle: "Tous les gouvernements", href: "/gouvernements" }]}
              />
            </>
          ) : null}
        </header>
        <BoutonComparaison mode={mode} libelle="Comparer des ministres" />
      </div>

      {mode.actif ? <BandeauComparaison pluriel="ministres" /> : null}

      <FilterBar
        label="Filtrer les ministres"
        activeFilters={actifs}
        onReset={() => filtrer({ recherche: "", portefeuille: "", gouvernement: "" })}
        search={
          <SearchInput
            aria-label="Rechercher un ministre"
            placeholder="Rechercher un ministre..."
            value={recherche}
            debounceMs={300}
            onChange={(saisie) => filtrer({ recherche: saisie.trim() })}
          />
        }
      >
        <NativeSelect
          label="Portefeuille"
          value={portefeuille}
          onChange={(event) => filtrer({ portefeuille: event.currentTarget.value })}
          data={[
            { value: "", label: "Tous les portefeuilles" },
            ...(ministres?.domaines ?? []).map(({ cle, libelle }) => ({
              value: cle,
              label: libelle,
            })),
          ]}
        />
        <NativeSelect
          label="Gouvernement"
          value={gouvernement}
          onChange={(event) => filtrer({ gouvernement: event.currentTarget.value })}
          data={[
            { value: "", label: "Tous les gouvernements" },
            ...options.map(({ slug, nom }) => ({ value: slug, label: nom })),
          ]}
        />
      </FilterBar>

      <section aria-label="Liste des ministres">
        {membres.isError ? (
          <ErrorState
            message="Une erreur est survenue lors du chargement des ministres."
            onRetry={() => membres.refetch()}
          />
        ) : !ministres ? (
          <LoadingState label="Chargement des ministres…" variant="cards" lines={12} />
        ) : resultats.length === 0 ? (
          <p className={classes.vide} role="status">
            Aucun membre du Gouvernement ne correspond à ces critères.
          </p>
        ) : (
          <>
            <ul className={classes.grille}>
              {resultats.slice(0, affiches).map((m) => (
                <CarteMinistre key={m.slug} ministre={m} filtres={filtres} mode={mode} />
              ))}
            </ul>
            <SuiteDeListe
              suite={suite}
              hrefFor={(page) => buildHref(pathname, ministresParamsOf({ ...filtres, page }))}
              fin="Tous les membres ont été chargés"
              avancement={`${formatNombre(affiches)} ministres affichés sur ${formatNombre(resultats.length)}`}
            />
          </>
        )}
      </section>

      <BarreComparaison
        mode={mode}
        chemin="/gouvernements/membres/comparer"
        noun={["ministre", "ministres"]}
        elements={(ministres?.membres ?? [])
          .filter((m) => mode.choisis.includes(m.slug))
          .map((m) => ({ id: m.slug, name: nomPersonne(m), photoUrl: m.photo ?? undefined }))}
      />
    </Container>
  );
};
