"use client";

import { type Query, useApiQuery } from "@clair/api-client";
import type { InterventionScrutin, InterventionsScrutinResponse, ScrutinDetail } from "@clair/data";
import { ErrorState, LoadingState, SearchInput, useNavigation } from "@clair/ui";
import { ArrowDown, ArrowRight, ExternalLink, Landmark, Search } from "lucide-react";
import { useState } from "react";
import { passagesDuDebat } from "../shared/fiche/debats.ts";
import { SuiteDeListe } from "../shared/liste-continue/SuiteDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import { pluriel, scrutinQuery } from "../shared/scrutins.ts";
import classes from "./DebatsOnglet.module.css";
import { Intervention } from "./Intervention.tsx";
import { NATURES_PAROLE, type NatureDebat, type ScrutinFicheParams } from "./params.ts";
import { seanceHref } from "./ScrutinInfos.tsx";

/** Prises de parole par page, comme apps/web. */
const PAR_PAGE = 10;

type DebatsOngletProps = {
  scrutin: ScrutinDetail;
  params: ScrutinFicheParams;
  update: (patch: Partial<ScrutinFicheParams>) => void;
  hrefFor: (page: number) => string;
};

/** Ce que montre le débat, selon la finesse de son rattachement au vote. */
const Rattachement = ({
  meta,
  seance,
}: {
  meta: InterventionsScrutinResponse["meta"] | undefined;
  seance: string | null;
}) => {
  const { Link } = useNavigation();
  if (meta?.rattachement === "journee") {
    return (
      <p className={classes.avis}>
        Ce vote n'a pas pu être relié à un moment précis du compte rendu : voici les débats de la
        journée, qui peuvent porter sur d'autres textes.
      </p>
    );
  }
  if (meta?.rattachement !== "scrutin") return null;
  if (meta.precision === "fenetre" || meta.precision === "finances") {
    return (
      <p className={classes.avis}>
        {meta.precision === "fenetre"
          ? "Voici le débat qui a précédé ce vote sur ce texte."
          : "Voici la discussion de la partie du budget où ce vote est intervenu."}{" "}
        Le compte rendu ne permet pas de le resserrer davantage.
      </p>
    );
  }
  return (
    <p className={classes.mention}>
      Les prises de parole qui ont précédé ce vote, extraites de la séance.
      {seance ? (
        <>
          {" "}
          <Link href={seance} className={classes.lien}>
            Voir le débat complet
          </Link>
        </>
      ) : null}
    </p>
  );
};

/**
 * Onglet « Débats » : prises de parole qui ont précédé le vote (ou, faute de rattachement, celles
 * de la journée, signalées comme telles), par sujet, dans un cadre à défilement continu. Nature,
 * ordre, recherche et page vivent dans l'URL ; les explications de vote passent devant quand il y
 * en a, sauf choix contraire du lecteur.
 */
export const DebatsOnglet = ({ scrutin, params, update, hrefFor }: DebatsOngletProps) => {
  const [recherche, setRecherche] = useState(params.q !== "");
  const path = `/scrutins/${scrutin.numero}/interventions`;
  const base = { ...scrutinQuery(scrutin), sort: params.ordre, search: params.q, limit: PAR_PAGE };
  // Le décompte par nature arrive avec la première page sans filtre de nature : les explications
  // de vote passent devant quand il y en a, sauf choix explicite du lecteur (`toutes`, une nature).
  const compteur = useApiQuery<InterventionsScrutinResponse>(path, { ...base, type: "", page: 1 });
  const parType = compteur.data?.meta.parType ?? {};
  const nature: NatureDebat =
    params.nature === "toutes"
      ? ""
      : params.nature !== ""
        ? params.nature
        : (parType.explication_vote ?? 0) > 0
          ? "explication_vote"
          : "";
  const pret = params.nature !== "" || !compteur.isPending;
  const seance = seanceHref(scrutin);
  const naturesPresentes = NATURES_PAROLE.filter((item) => (parType[item.valeur] ?? 0) > 0);
  const totalNatures = Object.values(parType).reduce((total, n) => total + n, 0);
  const croissant = params.ordre === "asc";

  return (
    <div>
      <Rattachement meta={compteur.data?.meta} seance={seance} />
      <div className={classes.barre}>
        <button
          type="button"
          className={classes.loupe}
          aria-expanded={recherche}
          aria-label="Chercher dans les débats"
          data-active={params.q !== "" || undefined}
          onClick={() => setRecherche((ouverte) => !ouverte)}
        >
          <Search aria-hidden="true" />
        </button>
        {naturesPresentes.length > 1 ? (
          <select
            className={classes.nature}
            aria-label="Nature des prises de parole"
            value={nature === "" ? "toutes" : nature}
            onChange={(event) => {
              const valeur = event.currentTarget.value;
              update({
                nature: NATURES_PAROLE.find((item) => item.valeur === valeur)?.valeur ?? "toutes",
                page: 1,
              });
            }}
          >
            <option value="toutes">Toutes les prises de parole ({totalNatures})</option>
            {naturesPresentes.map((item) => (
              <option key={item.valeur} value={item.valeur}>
                {item.libelle} ({parType[item.valeur]})
              </option>
            ))}
          </select>
        ) : null}
        <button
          type="button"
          className={classes.ordre}
          title={croissant ? "Plus anciens d'abord" : "Plus récents d'abord"}
          onClick={() => update({ ordre: croissant ? "desc" : "asc", page: 1 })}
        >
          <span className={classes.libelleOrdre}>
            {croissant ? "Plus anciens d'abord" : "Plus récents d'abord"}
          </span>
          <ArrowDown data-inverse={croissant ? undefined : ""} aria-hidden="true" />
        </button>
      </div>
      {recherche ? (
        <div className={classes.recherche}>
          <SearchInput
            aria-label="Texte à chercher dans les débats"
            placeholder="Chercher dans les débats"
            value={params.q}
            debounceMs={300}
            onChange={(q) => update({ q, page: 1 })}
          />
        </div>
      ) : null}
      {pret ? (
        <Prises
          key={`${nature}|${params.ordre}|${params.q}`}
          path={path}
          query={{ ...base, type: nature, page: params.page }}
          scrutin={scrutin}
          recherche={params.q}
          hrefFor={hrefFor}
          seance={seance}
          relancer={() => {
            if (compteur.isError) compteur.refetch();
          }}
        />
      ) : (
        <LoadingState label="Chargement des débats…" variant="skeleton" lines={5} />
      )}
    </div>
  );
};

type PrisesProps = {
  path: string;
  query: Query & { page: number };
  scrutin: ScrutinDetail;
  recherche: string;
  hrefFor: (page: number) => string;
  seance: string | null;
  /** Relance aussi le décompte par nature, s'il a échoué. */
  relancer: () => void;
};

/** Les prises de parole dans leur cadre, puis les liens vers la séance et le compte rendu. */
const Prises = ({ path, query, scrutin, recherche, hrefFor, seance, relancer }: PrisesProps) => {
  const { Link } = useNavigation();
  const liste = useListeContinue<InterventionScrutin, InterventionsScrutinResponse>(path, query);
  if (liste.enAttente) {
    return <LoadingState label="Chargement des débats…" variant="skeleton" lines={5} />;
  }
  if (liste.enErreur) {
    return (
      <ErrorState
        message="Les débats n'ont pas pu être chargés."
        onRetry={() => {
          relancer();
          liste.recharger();
        }}
      />
    );
  }
  const sourceUrl = liste.elements
    .find((prise) => prise.sourceUrl)
    ?.sourceUrl?.replace(/#par_\d+$/, "");
  const defenses = new Map(
    scrutin.amendements.flatMap(({ defense, numero }) =>
      defense ? [[defense.id, numero] as const] : [],
    ),
  );
  return (
    <>
      {liste.elements.length === 0 ? (
        <p className={classes.vide} role="status">
          {recherche ? `Aucun résultat pour « ${recherche} »` : "Aucune intervention"}
        </p>
      ) : (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: zone défilante, à faire défiler au clavier
        <section className={classes.cadre} aria-label="Prises de parole" tabIndex={0}>
          {passagesDuDebat(liste.elements).map((passage) => (
            <div key={passage.cle} className={classes.passage}>
              {passage.sousTitre ? <h3 className={classes.sujet}>{passage.sousTitre}</h3> : null}
              {passage.prises.map((prise) => (
                <Intervention
                  key={prise.id}
                  intervention={prise}
                  chambre={scrutin.chambre}
                  defend={defenses.get(prise.id)}
                />
              ))}
            </div>
          ))}
          <SuiteDeListe
            suite={liste.suite}
            hrefFor={hrefFor}
            fin={
              liste.elements.length >= PAR_PAGE ? "Toutes les interventions ont été chargées" : ""
            }
            avancement={`${pluriel(liste.elements.length, "prise")} de parole sur ${liste.total}`}
          />
        </section>
      )}
      {seance || sourceUrl ? (
        <div className={classes.pied}>
          {seance ? (
            <Link href={seance} className={classes.lienSeance}>
              <Landmark aria-hidden="true" />
              Lire ce passage dans toute la séance
              <ArrowRight aria-hidden="true" />
            </Link>
          ) : null}
          {sourceUrl ? (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={classes.source}
            >
              Compte rendu officiel sur{" "}
              {scrutin.chambre === "senat" ? "senat.fr" : "assemblee-nationale.fr"}
              <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
              <ExternalLink aria-hidden="true" />
            </a>
          ) : null}
        </div>
      ) : null}
    </>
  );
};
