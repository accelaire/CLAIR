"use client";

import { useApiQuery } from "@clair/api-client";
import type { PageMeta, SujetListItem } from "@clair/data";
import {
  buildHref,
  Container,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  SearchInput,
  useNavigation,
} from "@clair/ui";
import { Layers } from "lucide-react";
import type { ScreenProps } from "../shared/types.ts";
import { parseSujetsListeParams, sujetsListeParamsOf } from "./params.ts";
import classes from "./SujetsListeScreen.module.css";
import { SujetsSections } from "./SujetsSections.tsx";

/** L'API sert au plus 100 sujets par page ; la liste les rassemble tous (moins de 700). */
const PAR_PAGE = 100;
/** Garde-fou contre une réponse aberrante qui ferait boucler le chargement. */
const PAGES_MAX = 20;

/** Pages de `/sujets` chargées par la route (vue sans recherche). */
export type SujetsListeInitial = PageMeta<SujetListItem>[];

export type SujetsListeScreenProps = ScreenProps<SujetsListeInitial> & {
  /** Instant du rendu serveur (ms), passé par la route. */
  maintenant?: number;
};

type ChargeurProps = {
  page: number;
  search: string;
  precedents: SujetListItem[];
  initialData?: SujetsListeInitial;
  maintenant?: number;
};

/**
 * Charge une page de sujets, puis la suivante tant qu'il en reste : chaque page est une requête
 * mise en cache (`useApiQuery`), et la dernière affiche l'ensemble.
 */
const ChargeurSujets = ({ page, search, precedents, initialData, maintenant }: ChargeurProps) => {
  const { data, isPending, isError, refetch } = useApiQuery<PageMeta<SujetListItem>>(
    "/sujets",
    { page, limit: PAR_PAGE, search: search || undefined },
    { initialData: search ? undefined : initialData?.[page - 1] },
  );

  if (isPending) return <LoadingState label="Chargement des sujets…" />;
  if (isError) {
    return (
      <ErrorState
        message="Une erreur est survenue lors du chargement des sujets."
        onRetry={() => void refetch()}
      />
    );
  }

  const sujets = [...precedents, ...data.data];
  if (data.meta.hasNext && page < PAGES_MAX) {
    return (
      <ChargeurSujets
        page={page + 1}
        search={search}
        precedents={sujets}
        initialData={initialData}
        maintenant={maintenant}
      />
    );
  }

  if (sujets.length === 0) {
    return (
      <div className={classes.vide}>
        <EmptyState
          icon={<Layers />}
          title="Aucun sujet trouvé"
          description={
            search
              ? "Essayez de modifier votre recherche."
              : "Aucun sujet n'est encore suivi. Les grands textes apparaîtront ici dès leur dépôt."
          }
        />
      </div>
    );
  }

  return <SujetsSections sujets={sujets} recherche={search !== ""} maintenant={maintenant} />;
};

/**
 * Liste des sujets : chaque grand texte de loi suivi de son dépôt à son issue. Recherche dans
 * l'URL (`?search=`), sujet « À la une », récemment promulgués, puis sections par issue.
 * Remplace `app/sujets/PageClient.tsx` de apps/web.
 */
export const SujetsListeScreen = ({ params, initialData, maintenant }: SujetsListeScreenProps) => {
  const { navigate, pathname } = useNavigation();
  const { search } = parseSujetsListeParams(params);
  // Même requête que le chargeur, donc même entrée de cache : elle donne le total du sous-titre.
  const premiere = useApiQuery<PageMeta<SujetListItem>>(
    "/sujets",
    { page: 1, limit: PAR_PAGE, search: search || undefined },
    { initialData: search ? undefined : initialData?.[0] },
  );
  const total = premiere.data?.meta.total ?? 0;

  return (
    <Container className={classes.page}>
      <PageHeader
        title="Sujets parlementaires"
        breadcrumb={[{ label: "Accueil", href: "/" }, { label: "Sujets" }]}
        description={`${
          total > 0 ? total.toLocaleString("fr-FR") : "—"
        } grands textes de loi suivis de bout en bout, du dépôt au vote final — côté Assemblée comme côté Sénat`}
      />

      <div className={classes.search}>
        <SearchInput
          aria-label="Rechercher un sujet"
          placeholder="Rechercher un sujet..."
          value={search}
          debounceMs={300}
          onChange={(value) =>
            navigate(buildHref(pathname, sujetsListeParamsOf({ search: value })))
          }
        />
      </div>

      <ChargeurSujets
        page={1}
        search={search}
        precedents={[]}
        initialData={initialData}
        maintenant={maintenant}
      />
    </Container>
  );
};
