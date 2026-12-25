"use client";

import { useApiPages } from "@clair/api-client";
import type { AmendementParlementaire, PageAmendements, ParlementaireCompare } from "@clair/data";
import { ErrorState, Link, LoadingState, SortAmendement } from "@clair/ui";
import { Calendar, ChevronDown, ChevronUp, FileText } from "lucide-react";
import { useId, useState } from "react";
import { formatNombre } from "../shared/parlementaires/chambre.ts";
import classes from "./ComparateurScreen.module.css";

/** Amendements chargés à chaque « Voir plus » (comme apps/web). */
export const AMENDEMENTS_PAR_PAGE = 10;

/** Taux d'adoption en pourcentage entier ; 0 sans amendement déposé, comme dans apps/web. */
export const tauxAdoption = (proposes: number, adoptes: number) =>
  proposes > 0 ? Math.round((adoptes / proposes) * 100) : 0;

const jourCourt = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });

const Amendement = ({ amendement }: { amendement: AmendementParlementaire }) => {
  return (
    <li className={classes.amendement}>
      <div className={classes.amendementCorps}>
        <p className={classes.amendementTete}>
          <strong>N° {amendement.numero}</strong>
          {amendement.articleVise ? <span>Art. {amendement.articleVise}</span> : null}
        </p>
        {amendement.exposeSommaire ? (
          <p className={classes.expose}>{amendement.exposeSommaire}</p>
        ) : null}
        {amendement.dateDepot ? (
          <p className={classes.depot}>
            <Calendar aria-hidden="true" />
            <time dateTime={amendement.dateDepot}>{jourCourt(amendement.dateDepot)}</time>
          </p>
        ) : null}
      </div>
      {amendement.sort ? (
        <Link
          href="/comprendre/dossier-legislatif#amendements-sort"
          className={classes.amendementSort}
        >
          <SortAmendement sort={amendement.sort} />
        </Link>
      ) : null}
    </li>
  );
};

/** Derniers amendements d'un élu (déposés ou cosignés), dix par dix. */
const ListeAmendements = ({ chemin, slug, nom }: { chemin: string; slug: string; nom: string }) => {
  const query = useApiPages<PageAmendements>(
    `${chemin}/${encodeURIComponent(slug)}/amendements`,
    { limit: String(AMENDEMENTS_PAR_PAGE) },
    {
      suivante: ({ meta }) =>
        (meta.hasNext ?? meta.page < meta.totalPages) ? meta.page + 1 : null,
    },
  );
  const amendements = query.data?.pages.flatMap((page) => page.data) ?? [];

  if (query.isPending) {
    return (
      <div className={classes.amendementsEtat}>
        <LoadingState label="Chargement des amendements…" variant="skeleton" lines={3} />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className={classes.amendementsEtat}>
        <ErrorState
          message="Les amendements n'ont pas pu être chargés."
          onRetry={() => (query.data ? query.fetchNextPage() : query.refetch())}
        />
      </div>
    );
  }
  if (amendements.length === 0) {
    return <p className={classes.amendementsVide}>Aucun amendement trouvé</p>;
  }
  return (
    <>
      <ul className={classes.amendementsListe} aria-label={`Amendements de ${nom}`}>
        {amendements.map((amendement) => (
          <Amendement key={amendement.id} amendement={amendement} />
        ))}
      </ul>
      {query.hasNextPage ? (
        <div className={classes.amendementsSuite}>
          <button
            type="button"
            disabled={query.isFetchingNextPage}
            onClick={() => query.fetchNextPage()}
          >
            {query.isFetchingNextPage ? "Chargement..." : "Voir plus"}
          </button>
        </div>
      ) : null}
    </>
  );
};

/** Carte d'un élu : proposés, adoptés, taux d'adoption ; dépliée, elle liste ses amendements. */
const AmendementsElu = ({ chemin, elu }: { chemin: string; elu: ParlementaireCompare }) => {
  const [ouvert, setOuvert] = useState(false);
  const listeId = useId();
  const nom = `${elu.prenom} ${elu.nom}`;
  const { proposes, adoptes } = elu.stats?.amendements ?? { proposes: 0, adoptes: 0 };
  const taux = tauxAdoption(proposes, adoptes);
  const Chevron = ouvert ? ChevronUp : ChevronDown;

  return (
    <li className={classes.amendementsElu}>
      <div className={classes.amendementsTete}>
        <div>
          <h3>
            {/* Le bouton s'étend à tout l'en-tête : la carte se déplie d'un clic, comme dans apps/web. */}
            <button
              type="button"
              aria-expanded={ouvert}
              aria-controls={ouvert ? listeId : undefined}
              onClick={() => setOuvert(!ouvert)}
            >
              <span className="clair-visually-hidden">Amendements de </span>
              {nom}
            </button>
          </h3>
          {elu.stats ? (
            <p className={classes.amendementsChiffres}>
              <span>
                {formatNombre(proposes)} proposé{proposes > 1 ? "s" : ""}
              </span>
              <span className={classes.adoptes}>
                {formatNombre(adoptes)} adopté{adoptes > 1 ? "s" : ""}
              </span>
              <span className={classes.taux}>({taux}% adoption)</span>
            </p>
          ) : (
            <p className={classes.amendementsChiffres}>Statistiques non disponibles</p>
          )}
        </div>
        <Chevron aria-hidden="true" />
        {/* Barre décorative : le taux est écrit juste au-dessus. */}
        <div className={classes.amendementsBarre} aria-hidden="true">
          <div style={{ inlineSize: `${taux}%` }} />
        </div>
      </div>
      {ouvert ? (
        <div id={listeId} className={classes.amendementsDetail}>
          <ListeAmendements chemin={chemin} slug={elu.slug} nom={nom} />
        </div>
      ) : null}
    </li>
  );
};

/**
 * Amendements des élus comparés (bloc `ComparisonAmendements` de apps/web) : proposés, adoptés et
 * taux d'adoption de chacun, puis ses derniers amendements, dix par dix.
 */
export const AmendementsCompares = ({
  chemin,
  elus,
}: {
  chemin: string;
  elus: ParlementaireCompare[];
}) => (
  <section className={classes.section} aria-labelledby="amendements-compares">
    <h2 id="amendements-compares" className={classes.titre}>
      <FileText aria-hidden="true" />
      Amendements
    </h2>
    <p className="clair-visually-hidden">Taux d'adoption calculés par CLAIR.</p>
    <ul className={classes.amendements}>
      {elus.map((elu) => (
        <AmendementsElu key={elu.slug} chemin={chemin} elu={elu} />
      ))}
    </ul>
  </section>
);
