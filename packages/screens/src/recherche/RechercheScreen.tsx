"use client";

import { useApiQuery } from "@clair/api-client";
import type { SearchAllResponse, SearchCounts, SearchPageResponse, SearchRole } from "@clair/data";
import {
  buildHref,
  Container,
  ErrorState,
  LoadingState,
  SearchInput,
  useNavigation,
} from "@clair/ui";
import { ChevronRight, Search, Star } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { issueRecherche } from "../shared/mesure/mesure.ts";
import { useMesureRecherche } from "../shared/mesure/useMesureRecherche.ts";
import type { ScreenProps } from "../shared/types.ts";
import {
  CATEGORIES,
  type FiltreRecherche,
  LONGUEUR_MIN,
  parseRechercheParams,
  type RechercheParams,
  rechercheParamsOf,
  rechercheValide,
  searchQueryOf,
} from "./params.ts";
import classes from "./RechercheScreen.module.css";
import { type OuvrirResultat, ResultatCard } from "./ResultatCard.tsx";
import { CATEGORIE, cleDe } from "./resultats.ts";
import teintes from "./teintes.module.css";

/** Réponse de `/search` : aperçu de toutes les catégories, ou une catégorie paginée. */
export type RechercheReponse = SearchAllResponse | SearchPageResponse;

export type RechercheScreenProps = ScreenProps<RechercheReponse>;

const nombre = (n: number) => n.toLocaleString("fr-FR");

/** Message centré, sans cadre, sous une loupe estompée (décorative). */
const Message = ({
  titre,
  aide,
  loupe = true,
}: {
  titre: string;
  aide?: string;
  loupe?: boolean;
}) => (
  <div className={classes.message}>
    {loupe ? <Search aria-hidden="true" /> : null}
    <p>{titre}</p>
    {aide ? <p className={classes.messageAide}>{aide}</p> : null}
  </div>
);

const AucunResultat = () => (
  <Message titre="Aucun résultat trouvé" aide="Essayez avec d'autres termes" />
);

/** Rien ne correspond exactement : l'API propose des noms approchants. */
const Approximatif = ({ q, meta }: { q: string; meta: { approximatif?: boolean } }) =>
  meta.approximatif ? (
    <p className={classes.approximatif}>
      Aucun résultat exact pour « {q} ». Vous cherchiez peut-être :
    </p>
  ) : null;

/** Résultat que l'API met en tête, retiré ensuite de sa section. */
const meilleurDe = ({ sections, meta }: SearchAllResponse) => {
  const meilleur = meta.meilleurResultat;
  if (!meilleur) return undefined;
  return sections[meilleur.categorie]?.find((resultat) =>
    resultat._type === "personne"
      ? resultat.cle === meilleur.cle
      : resultat._type === "gouvernement" && resultat.slug === meilleur.cle,
  );
};

/** Données de la route, reprises seulement si elles répondent à la recherche affichée. */
const initialPour = (params: RechercheParams, initialData?: RechercheReponse) => {
  if (!initialData || initialData.meta.query !== params.q) return undefined;
  const type = "sections" in initialData ? "all" : initialData.meta.type;
  if (type !== params.type) return undefined;
  if (!("sections" in initialData) && (initialData.meta.role ?? null) !== params.role) {
    return undefined;
  }
  return "sections" in initialData || initialData.meta.page === 1 ? initialData : undefined;
};

/** Aperçu : cinq résultats au plus par catégorie, et l'accès à tous ceux d'une catégorie. */
const Apercu = ({
  data,
  onVoirTout,
  onOuvrir,
}: {
  data: SearchAllResponse;
  onOuvrir: OuvrirResultat;
  onVoirTout: (type: FiltreRecherche) => void;
}) => {
  if (data.meta.counts.total === 0) return <AucunResultat />;
  const meilleur = meilleurDe(data);
  return (
    <div className={classes.sections}>
      <Approximatif q={data.meta.query} meta={data.meta} />
      {meilleur ? (
        <section aria-labelledby="recherche-meilleur">
          <h2
            id="recherche-meilleur"
            className={`${classes.sectionTitre} ${classes.sectionEntete} ${classes.etoile}`}
          >
            <Star aria-hidden="true" />
            Meilleur résultat
          </h2>
          <ul className={classes.liste}>
            <ResultatCard resultat={meilleur} enAvant onOuvrir={onOuvrir} />
          </ul>
        </section>
      ) : null}
      {CATEGORIES.map((categorie) => {
        const recus = data.sections[categorie] ?? [];
        const resultats = recus.filter((resultat) => resultat !== meilleur);
        if (resultats.length === 0) return null;
        const { pluriel, icone: Icone } = CATEGORIE[categorie];
        const total = data.meta.counts[categorie];
        const id = `recherche-${categorie}`;
        return (
          <section key={categorie} aria-labelledby={id} className={classes.section}>
            <div className={classes.sectionEntete}>
              <h2 id={id} className={classes.sectionTitre}>
                <span
                  className={`${classes.sectionIcone} ${teintes.teinte}`}
                  data-categorie={categorie}
                  aria-hidden="true"
                >
                  <Icone />
                </span>
                {pluriel}
                <span className={classes.compte}>({nombre(total)})</span>
              </h2>
              {total > recus.length ? (
                <button
                  type="button"
                  className={classes.voirTout}
                  onClick={() => onVoirTout(categorie)}
                >
                  Voir les {nombre(total)} résultats
                  <span className="clair-visually-hidden"> : {pluriel}</span>
                  <ChevronRight aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <ul className={classes.liste}>
              {resultats.map((resultat) => (
                <ResultatCard key={cleDe(resultat)} resultat={resultat} onOuvrir={onOuvrir} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
};

/** Résultats d'une page suivante, lus dans le cache de requêtes (chargés par la liste). */
const PageSuivante = ({
  params,
  page,
  onOuvrir,
}: {
  params: RechercheParams;
  page: number;
  onOuvrir: OuvrirResultat;
}) => {
  const { data } = useApiQuery<SearchPageResponse>("/search", searchQueryOf(params, page));
  return data
    ? data.data.map((resultat) => (
        <ResultatCard key={cleDe(resultat)} resultat={resultat} titleAs="h2" onOuvrir={onOuvrir} />
      ))
    : null;
};

/** Distance au bas de la liste, en pixels, à partir de laquelle la suite se charge. */
const AVANCE = 200;

/**
 * Une catégorie : trente résultats, puis les suivants à mesure que le bas approche, comme dans
 * apps/web. Le bouton « Afficher plus de résultats » fait de même au clavier : il ne se montre
 * qu'au focus.
 */
const ResultatsFiltres = ({
  params,
  premiere,
  onOuvrir,
}: {
  onOuvrir: OuvrirResultat;
  params: RechercheParams;
  premiere: SearchPageResponse;
}) => {
  const [pages, setPages] = useState(1);
  const derniere = useApiQuery<SearchPageResponse>("/search", searchQueryOf(params, pages), {
    enabled: pages > 1,
  });

  const meta = pages === 1 ? premiere.meta : derniere.data?.meta;
  const suite = meta?.hasNext === true;
  const observateur = useRef<IntersectionObserver | null>(null);
  const repere = useCallback(
    (element: HTMLElement | null) => {
      observateur.current?.disconnect();
      observateur.current = null;
      if (!element || !suite || typeof IntersectionObserver === "undefined") return;
      observateur.current = new IntersectionObserver(
        ([entree]) => {
          if (entree?.isIntersecting) setPages(pages + 1);
        },
        { rootMargin: `${AVANCE}px` },
      );
      observateur.current.observe(element);
    },
    [suite, pages],
  );

  if (premiere.data.length === 0) return <AucunResultat />;

  const suivantes = Array.from({ length: pages - 1 }, (_, index) => index + 2);
  // Les pages précédant la dernière sont pleines (l'API pagine par `limit`).
  const affiches = Math.min(
    pages === 1
      ? premiere.data.length
      : (pages - 1) * premiere.meta.limit + (derniere.data?.data.length ?? 0),
    premiere.meta.total,
  );

  return (
    <>
      <p className="clair-visually-hidden" aria-live="polite">
        {nombre(affiches)} résultat{affiches > 1 ? "s" : ""} affiché{affiches > 1 ? "s" : ""} sur{" "}
        {nombre(premiere.meta.total)}
      </p>
      <Approximatif q={params.q} meta={premiere.meta} />
      <ul className={`${classes.liste} ${classes.listeSeule}`}>
        {premiere.data.map((resultat) => (
          <ResultatCard
            key={cleDe(resultat)}
            resultat={resultat}
            titleAs="h2"
            onOuvrir={onOuvrir}
          />
        ))}
        {suivantes.map((page) => (
          <PageSuivante key={page} params={params} page={page} onOuvrir={onOuvrir} />
        ))}
      </ul>
      <div ref={repere} className={classes.suite}>
        {pages > 1 && derniere.isPending ? (
          <LoadingState label="Chargement des résultats suivants…" />
        ) : pages > 1 && derniere.isError ? (
          <ErrorState
            message="Les résultats suivants n'ont pas pu être chargés."
            onRetry={() => void derniere.refetch()}
          />
        ) : suite ? (
          <button
            type="button"
            className={`${classes.voirTout} ${classes.plus}`}
            onClick={() => setPages(pages + 1)}
          >
            Afficher plus de résultats
          </button>
        ) : (
          <p className={classes.fin}>Tous les résultats ont été chargés</p>
        )}
      </div>
    </>
  );
};

const FILTRES: { valeur: FiltreRecherche; label: string }[] = [
  { valeur: "all", label: "Tout" },
  ...CATEGORIES.map((categorie) => ({ valeur: categorie, label: CATEGORIE[categorie].pluriel })),
];

const compteDe = (counts: SearchCounts | undefined, filtre: FiltreRecherche) =>
  counts === undefined ? undefined : filtre === "all" ? counts.total : counts[filtre];

/** Sous-filtres des personnes : qui est passé par plusieurs rôles est dans chacun. */
const FILTRES_ROLE: { valeur: SearchRole | null; label: string }[] = [
  { valeur: null, label: "Toutes" },
  { valeur: "deputes", label: "Députés" },
  { valeur: "senateurs", label: "Sénateurs" },
  { valeur: "gouvernement", label: "Gouvernement" },
];

const Compte = ({ n }: { n: number | undefined }) =>
  n === undefined ? null : <span> ({nombre(n)})</span>;

/**
 * Recherche globale : personnes (parlementaires et membres du Gouvernement, anciens compris),
 * gouvernements, groupes, commissions, scrutins, sujets, lobbyistes, dossiers et pétitions. Le terme
 * (`q`), la catégorie (`type`) et le rôle d'une personne (`role`) vivent dans l'URL. Remplace
 * `app/recherche/page.tsx` de apps/web.
 */
export const RechercheScreen = ({ params: rawParams, initialData }: RechercheScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const params = parseRechercheParams(rawParams);
  const valide = rechercheValide(params);
  const { data, isPending, isError, refetch } = useApiQuery<RechercheReponse>(
    "/search",
    searchQueryOf(params),
    { initialData: initialPour(params, initialData), enabled: valide },
  );

  const mesurerOuverture = useMesureRecherche(
    params.q,
    valide && data ? issueRecherche(data.meta) : undefined,
  );

  const update = (patch: Partial<RechercheParams>) =>
    navigate(buildHref(pathname, rechercheParamsOf({ ...params, ...patch })));

  const counts = valide ? data?.meta.counts : undefined;

  const contenu = () => {
    if (!params.q) {
      return (
        <Message
          titre="Commencez à taper pour rechercher"
          aide={`Minimum ${LONGUEUR_MIN} caractères`}
        />
      );
    }
    if (!valide)
      return <Message titre={`Minimum ${LONGUEUR_MIN} caractères requis`} loupe={false} />;
    if (isPending) return <LoadingState label="Recherche en cours…" variant="skeleton" />;
    if (isError) {
      return (
        <ErrorState
          message="Une erreur est survenue lors de la recherche. Vérifiez votre connexion puis réessayez."
          onRetry={() => void refetch()}
        />
      );
    }
    if ("sections" in data)
      return (
        <Apercu
          data={data}
          onOuvrir={mesurerOuverture}
          onVoirTout={(type) => update({ type, role: null })}
        />
      );
    return (
      <ResultatsFiltres
        key={`${params.q}|${params.type}|${params.role}`}
        params={params}
        premiere={data}
        onOuvrir={mesurerOuverture}
      />
    );
  };

  return (
    <Container className={classes.page}>
      <header className={classes.entete}>
        <h1>Recherche</h1>
        <p>
          Trouvez des parlementaires et des membres du Gouvernement, d'hier et d'aujourd'hui, des
          gouvernements, groupes, commissions, scrutins, sujets, lobbyistes, dossiers et pétitions
        </p>
      </header>

      <search className={classes.champ}>
        <SearchInput
          aria-label="Rechercher sur CLAIR"
          placeholder="Rechercher..."
          value={params.q}
          debounceMs={300}
          onChange={(q) => update({ q })}
        />
      </search>

      <fieldset className={classes.groupe}>
        <legend className="clair-visually-hidden">Type de résultat</legend>
        <div className={classes.filtres}>
          {FILTRES.map(({ valeur, label }) => (
            <button
              key={valeur}
              type="button"
              className={classes.filtre}
              aria-pressed={params.type === valeur}
              onClick={() => update({ type: valeur, role: null })}
            >
              {label}
              <Compte n={compteDe(counts, valeur)} />
            </button>
          ))}
        </div>
      </fieldset>

      {params.type === "personnes" ? (
        <fieldset className={`${classes.groupe} ${classes.roles}`}>
          <legend className="clair-visually-hidden">Rôle de la personne</legend>
          {FILTRES_ROLE.map(({ valeur, label }) => (
            <button
              key={label}
              type="button"
              className={classes.role}
              aria-pressed={params.role === valeur}
              onClick={() => update({ role: valeur })}
            >
              {label}
              <Compte n={valeur ? counts?.personnesParRole?.[valeur] : counts?.personnes} />
            </button>
          ))}
        </fieldset>
      ) : null}

      {contenu()}
    </Container>
  );
};
