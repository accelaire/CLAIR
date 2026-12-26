"use client";

import { useApiQuery } from "@clair/api-client";
import type { AmendementDuDossier, DossierDetail, PageMeta } from "@clair/data";
import { AmendementCard, ErrorState, FilterBar, LoadingState } from "@clair/ui";
import { NativeSelect } from "@mantine/core";
import { Filter, Users, Vote } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DiscussionsEtSousAmendements } from "../shared/amendement-seance/AmendementSeance.tsx";
import { BoutonFiltre } from "../shared/filtres/BoutonFiltre.tsx";
import { SuiteDeListe } from "../shared/liste-continue/SuiteDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import { OrigineDuTexte } from "../shared/origine-texte/OrigineDuTexte.tsx";
import { amendementHref } from "../shared/origine-texte/origine-texte.ts";
import { scrutinHref } from "../shared/scrutins.ts";
import styles from "./AmendementsDossier.module.css";
import classes from "./DossierFicheScreen.module.css";
import { type DossierFicheParams, filtreAmendementActif } from "./params.ts";

const PAR_PAGE = 20;

/** Amène un élément en haut de l'écran, sans mouvement pour qui n'en veut pas. */
const defilerVers = (element: HTMLElement | null) =>
  element?.scrollIntoView?.({
    behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    block: "start",
  });

/** Ancre d'un amendement dans la page (`#amendement-<uid>`). */
export const ancreAmendement = (uid: string) => `amendement-${uid}`;

export type AmendementsDossierProps = {
  dossier: DossierDetail;
  params: DossierFicheParams;
  onChange: (patch: Partial<DossierFicheParams>) => void;
  hrefFor: (page: number) => string;
};

const Carte = ({
  amendement,
  dossierUid,
  highlighted = false,
}: {
  amendement: AmendementDuDossier;
  dossierUid: string;
  highlighted?: boolean;
}) => (
  <AmendementCard
    as="li"
    id={ancreAmendement(amendement.uid)}
    highlighted={highlighted}
    amendement={amendement}
    parentHref={
      amendement.amendementParent
        ? amendementHref(dossierUid, amendement.amendementParent.uid)
        : undefined
    }
    origine={<OrigineDuTexte amendement={amendement} />}
    seance={<DiscussionsEtSousAmendements amendement={amendement} dossierUid={dossierUid} />}
    scrutins={amendement.scrutins.map((scrutin) => ({
      numero: scrutin.numero,
      href: scrutinHref(scrutin),
    }))}
  />
);

/** L'amendement visé par un lien (`?amendement=<uid>`), chargé seul et épinglé en tête. */
const AmendementEpingle = ({
  dossierUid,
  uid,
  onForget,
}: {
  dossierUid: string;
  uid: string;
  onForget: () => void;
}) => {
  const query = useApiQuery<PageMeta<AmendementDuDossier>>(
    `/dossiers/${encodeURIComponent(dossierUid)}/amendements`,
    { amendement: uid, limit: 1 },
  );
  const amendement = query.data?.data[0];
  const bloc = useRef<HTMLElement>(null);
  const { isPending } = query;
  useEffect(() => {
    if (!isPending) defilerVers(bloc.current);
  }, [isPending]);
  return (
    <section ref={bloc} className={styles.epingle} aria-labelledby="amendement-demande">
      <div className={styles.epingleEnTete}>
        <h3 id="amendement-demande" className={styles.epingleTitre}>
          L'amendement demandé
        </h3>
        <button type="button" className={styles.oublier} onClick={onForget}>
          Revenir à la liste seule
        </button>
      </div>
      {isPending ? (
        <LoadingState label="Chargement de l'amendement…" variant="skeleton" />
      ) : amendement ? (
        <ul className={styles.amendements}>
          <Carte amendement={amendement} dossierUid={dossierUid} highlighted />
        </ul>
      ) : (
        <p className={styles.introuvable} role="status">
          Cet amendement n'est pas rangé dans ce dossier.
        </p>
      )}
    </section>
  );
};

/**
 * Amendements du dossier, du plus récent au plus ancien, chargés au défilement : filtres « votes
 * publics », groupe de l'auteur et sort (dans l'URL), amendement épinglé. La première page sans
 * filtre vient du détail du dossier.
 */
export const AmendementsDossier = ({
  dossier,
  params,
  onChange,
  hrefFor,
}: AmendementsDossierProps) => {
  const filtre = filtreAmendementActif(params);
  const chemin = `/dossiers/${encodeURIComponent(dossier.uid)}/amendements`;
  const liste = useListeContinue<AmendementDuDossier>(
    chemin,
    {
      page: params.page,
      limit: PAR_PAGE,
      voted: params.voted,
      groupe: params.groupe,
      sort: params.sort,
    },
    {
      initialData:
        params.page === 1 && !filtre
          ? {
              data: dossier.amendements,
              meta: {
                total: dossier.amendementsCount,
                page: 1,
                limit: PAR_PAGE,
                totalPages: Math.ceil(dossier.amendementsCount / PAR_PAGE),
              },
            }
          : undefined,
    },
  );
  // Un groupe choisi : le bouton « Votes publics » compte ceux de ce groupe.
  const votesDuGroupe = useApiQuery<PageMeta<AmendementDuDossier>>(
    chemin,
    { page: 1, limit: 1, voted: true, groupe: params.groupe },
    { enabled: params.groupe !== "" && !params.voted },
  );
  // Un sous-amendement dont le parent est chargé se lit sous lui (« N sous-amendements ») ; les
  // autres restent dans la liste, avec la mention de leur parent.
  const charges = new Set(liste.elements.map((a) => a.id));
  const affiches = liste.elements.filter(
    (a) => !a.amendementParentId || !charges.has(a.amendementParentId),
  );
  // L'amendement visé par un lien : déjà dans la liste, la page défile jusqu'à lui ; sinon il est
  // chargé seul et épinglé en tête. Décidé une fois par cible, pour qu'il ne change pas de place
  // quand la liste s'allonge.
  const cible = params.amendement;
  const [choix, setChoix] = useState({ cible: "", epinglee: false });
  if (choix.cible !== cible && (cible === "" || !liste.enAttente)) {
    setChoix({ cible, epinglee: cible !== "" && !affiches.some((a) => a.uid === cible) });
  }
  const epinglee = choix.epinglee && choix.cible === cible;
  const dansLaListe = choix.cible === cible && !choix.epinglee ? cible : "";
  useEffect(() => {
    if (dansLaListe) defilerVers(document.getElementById(ancreAmendement(dansLaListe)));
  }, [dansLaListe]);
  const items = epinglee ? affiches.filter((a) => a.uid !== cible) : affiches;
  const sorts = [
    ...new Set(
      [...dossier.amendements, ...liste.elements]
        .map((a) => a.sort)
        .filter((sort): sort is string => Boolean(sort)),
    ),
  ];
  if (params.sort && !sorts.includes(params.sort)) sorts.push(params.sort);
  sorts.sort((a, b) => a.localeCompare(b, "fr"));
  const groupe = dossier.amendementsGroupes.find((g) => g.slug === params.groupe);
  const actifs = [
    params.groupe
      ? {
          id: `groupe=${params.groupe}`,
          label: `Groupe : ${groupe?.nom ?? params.groupe}`,
          onRemove: () => onChange({ groupe: "" }),
        }
      : null,
    params.sort
      ? {
          id: `sort=${params.sort}`,
          label: `Sort : ${params.sort}`,
          onRemove: () => onChange({ sort: "" }),
        }
      : null,
  ].filter((actif) => actif !== null);
  const compteVotes =
    params.voted && !liste.enAttente && !liste.enErreur
      ? liste.total
      : ((params.groupe ? votesDuGroupe.data?.meta.total : undefined) ??
        dossier.votedAmendementsCount);

  return (
    <div className={classes.onglet}>
      <div className={styles.filtres}>
        <FilterBar
          label="Filtrer les amendements"
          activeFilters={actifs}
          onReset={() => onChange({ groupe: "", sort: "" })}
          search={
            dossier.votedAmendementsCount > 0 ? (
              <BoutonFiltre
                actif={params.voted}
                ton="indigo"
                icone={<Vote aria-hidden="true" />}
                compte={compteVotes}
                onClick={() => onChange({ voted: !params.voted })}
              >
                Votes publics
              </BoutonFiltre>
            ) : undefined
          }
        >
          {dossier.amendementsGroupes.length > 0 ? (
            <NativeSelect
              label="Groupe de l'auteur"
              className={styles.liste}
              data-ton={params.groupe ? "violet" : undefined}
              leftSection={<Users aria-hidden="true" />}
              value={params.groupe}
              onChange={(event) => onChange({ groupe: event.currentTarget.value })}
              data={[
                { value: "", label: "Tous les groupes" },
                ...dossier.amendementsGroupes.map((g) => ({
                  value: g.slug,
                  label: `${g.nom} (${g.count})`,
                })),
              ]}
            />
          ) : null}
          {sorts.length > 0 ? (
            <NativeSelect
              label="Sort"
              className={styles.liste}
              data-ton={params.sort ? "orange" : undefined}
              leftSection={<Filter aria-hidden="true" />}
              value={params.sort}
              onChange={(event) => onChange({ sort: event.currentTarget.value })}
              data={[{ value: "", label: "Tous les sorts" }, ...sorts]}
            />
          ) : null}
        </FilterBar>
      </div>

      {epinglee ? (
        <AmendementEpingle
          key={cible}
          dossierUid={dossier.uid}
          uid={cible}
          onForget={() => onChange({ amendement: "" })}
        />
      ) : null}

      {liste.enAttente ? (
        <LoadingState label="Chargement des amendements…" variant="skeleton" lines={5} />
      ) : liste.enErreur ? (
        <ErrorState onRetry={liste.recharger} />
      ) : items.length > 0 ? (
        <div>
          <ul className={styles.amendements}>
            {items.map((amendement) => (
              <Carte
                key={amendement.id}
                amendement={amendement}
                dossierUid={dossier.uid}
                highlighted={amendement.uid === cible}
              />
            ))}
          </ul>
          {filtre || dossier.amendementsCount > PAR_PAGE ? (
            <SuiteDeListe
              suite={liste.suite}
              hrefFor={hrefFor}
              fin="Tous les amendements ont été chargés"
              avancement={`${charges.size} amendement${charges.size > 1 ? "s" : ""} sur ${liste.total}`}
            />
          ) : null}
        </div>
      ) : cible && liste.elements.length > 0 ? null : (
        <p className={styles.vide} role="status">
          {filtre
            ? "Aucun amendement correspondant aux filtres."
            : "Aucun amendement associé à ce dossier."}
        </p>
      )}
    </div>
  );
};
