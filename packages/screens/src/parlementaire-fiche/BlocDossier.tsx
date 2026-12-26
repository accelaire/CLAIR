"use client";

import { type Query, useApiPages } from "@clair/api-client";
import { type PageMeta, pageOf } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { ArrowRight } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Bascule, ChevronBascule } from "../shared/bascule/Bascule.tsx";
import { dossierTitreCourtLisible } from "../shared/fiche/titres.ts";
import classes from "./BlocDossier.module.css";

/** Part d'une barre empilée ; `teinte` : clé de couleur du module CSS. */
export type PartBarre = { teinte: string; nombre: number };

/** Barre empilée décorative : la légende écrite à côté dit la même chose. */
export const BarreEmpilee = ({ parts, total }: { parts: PartBarre[]; total: number }) => (
  <div className={classes.barre} aria-hidden="true">
    {parts
      .filter((part) => part.nombre > 0)
      .map((part) => (
        <span
          key={part.teinte}
          data-teinte={part.teinte}
          style={{ width: `${(100 * part.nombre) / total}%` }}
        />
      ))}
  </div>
);

export type BlocDossierProps = {
  dossier: { uid: string; titre: string | null; titreCourt: string | null } | null;
  /** Titre du bloc sans dossier. */
  sansDossier: string;
  /** « 12 votes · dernier le 4 févr. 2026 ». */
  volume: string;
  /** Barre et légende, dans l'en-tête. */
  repartition: ReactNode;
  /** Sous l'en-tête, visible replié (lien vers le vote sur l'ensemble). */
  enVue?: ReactNode;
  lienDossier: string;
  /** En tête du contenu déplié. */
  filtres?: ReactNode;
  /** Liste, rendue (et chargée) à l'ouverture seulement. */
  children: ReactNode;
};

/** Votes ou amendements d'un parlementaire sur un texte : en-tête repliable, liste à l'ouverture. */
export const BlocDossier = ({
  dossier,
  sansDossier,
  volume,
  repartition,
  enVue,
  lienDossier,
  filtres,
  children,
}: BlocDossierProps) => {
  const { Link } = useNavigation();
  const [ouvert, setOuvert] = useState(false);
  const id = useId();
  const titre = dossier
    ? (dossierTitreCourtLisible(dossier.titreCourt) ?? dossier.titre ?? dossier.uid)
    : sansDossier;
  return (
    <section className={classes.bloc} aria-label={titre}>
      <div className={classes.entete}>
        <div className={classes.texte}>
          <h3 className={classes.titre} data-sans-dossier={dossier ? undefined : true}>
            <Bascule
              ouvert={ouvert}
              controle={id}
              onBascule={() => setOuvert((valeur) => !valeur)}
              className={classes.bascule}
            >
              <span className={classes.intitule}>{titre}</span>
            </Bascule>
          </h3>
          <p className={classes.volume}>{volume}</p>
          {repartition}
        </div>
        <ChevronBascule ouvert={ouvert} />
      </div>
      {enVue}
      <div id={id} hidden={!ouvert} className={classes.contenu}>
        {ouvert ? (
          <>
            {filtres}
            {dossier ? (
              <Link href={`/dossiers/${dossier.uid}`} className={classes.lienDossier}>
                {lienDossier}
                <ArrowRight aria-hidden="true" />
              </Link>
            ) : null}
            {children}
          </>
        ) : null}
      </div>
    </section>
  );
};

/** Liste d'un bloc, chargée à l'ouverture ; la suite vient au bouton. */
export const ListeDuBloc = <T extends { id: string }>({
  path,
  query,
  parPage,
  vide,
  renderItem,
}: {
  path: string;
  query: Query;
  parPage: number;
  vide: string;
  renderItem: (item: T) => ReactNode;
}) => {
  const liste = useApiPages<PageMeta<T>>(
    path,
    { ...query, limit: String(parPage) },
    {
      suivante: (reponse) => {
        const { page, totalPages } = pageOf(reponse);
        return page < totalPages ? page + 1 : null;
      },
    },
  );
  if (liste.isPending) {
    return (
      <p className={classes.message} role="status">
        Chargement…
      </p>
    );
  }
  if (liste.isError && !liste.data) {
    return (
      <p className={classes.message} role="alert">
        La liste n'a pas pu être chargée.{" "}
        <button type="button" className={classes.reessayer} onClick={() => liste.refetch()}>
          Réessayer
        </button>
      </p>
    );
  }
  const items = liste.data.pages.flatMap((page) => page.data);
  if (items.length === 0) return <p className={classes.message}>{vide}</p>;
  const reste = (liste.data.pages[0]?.meta.total ?? 0) - items.length;
  return (
    <>
      <ul className={classes.lignes}>
        {items.map((item) => (
          <li key={item.id}>{renderItem(item)}</li>
        ))}
      </ul>
      {reste > 0 && liste.hasNextPage ? (
        <button
          type="button"
          className={classes.suivants}
          disabled={liste.isFetchingNextPage}
          onClick={() => liste.fetchNextPage()}
        >
          {liste.isFetchingNextPage
            ? "Chargement…"
            : `Afficher les ${Math.min(reste, parPage)} suivants (${reste} restants)`}
        </button>
      ) : null}
    </>
  );
};
