"use client";

import type { DossierDetail, ScrutinDuDossier } from "@clair/data";
import { ErrorState, LoadingState, useNavigation } from "@clair/ui";
import { CircleCheck, CircleX, Filter, Gavel, Scale } from "lucide-react";
import { BoutonFiltre } from "../shared/filtres/BoutonFiltre.tsx";
import { SuiteDeListe } from "../shared/liste-continue/SuiteDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import { Pastille, PastilleChambre, PastilleSort } from "../shared/pastille/Pastille.tsx";
import { jourCourt } from "../shared/reunions/reunions.ts";
import { NATURES_VOTE, scrutinHref } from "../shared/scrutins.ts";
import classes from "./DossierFicheScreen.module.css";
import lignes from "./ScrutinsDossier.module.css";

const PAR_PAGE = 20;

export type ScrutinsDossierProps = {
  dossier: DossierDetail;
  nature: string;
  page: number;
  onNatureChange: (nature: string) => void;
  hrefFor: (page: number) => string;
};

/** Un scrutin : date, numéro, chambre, titre, part des voix, puis les voix et l'issue. */
const LigneScrutin = ({ scrutin }: { scrutin: ScrutinDuDossier }) => {
  const { Link } = useNavigation();
  const { nombrePour: pour, nombreContre: contre, amendements = [] } = scrutin;
  const total = pour + contre + scrutin.nombreAbstention;
  const part = (voix: number) => `${total > 0 ? (voix / total) * 100 : 0}%`;
  return (
    <li>
      <Link href={scrutinHref(scrutin)} className={lignes.scrutin}>
        <div className={lignes.corps}>
          <div className={lignes.reperes}>
            <time dateTime={scrutin.date}>{jourCourt(scrutin.date)}</time>
            <span className={lignes.numero}>n°{scrutin.numero}</span>
            <PastilleChambre chambre={scrutin.chambre} taille="sm" />
            {amendements.length > 0 ? (
              <Pastille ton="avertissement" taille="sm">
                {amendements.length} amdt{amendements.length > 1 ? "s" : ""}
              </Pastille>
            ) : null}
          </div>
          <h3 className={lignes.titre}>{scrutin.titre}</h3>
          <div className={lignes.barre} aria-hidden="true">
            <span className={lignes.partPour} style={{ width: part(pour) }} />
            <span className={lignes.partContre} style={{ width: part(contre) }} />
          </div>
        </div>
        <div className={lignes.issue}>
          <span className={lignes.pour}>
            <CircleCheck aria-hidden="true" />
            {pour}
            <span className="clair-visually-hidden"> pour</span>
          </span>
          <span className={lignes.contre}>
            <CircleX aria-hidden="true" />
            {contre}
            <span className="clair-visually-hidden"> contre</span>
          </span>
          <span className={lignes.sort}>
            <PastilleSort sort={scrutin.sort} taille="sm" />
          </span>
        </div>
      </Link>
    </li>
  );
};

/**
 * Scrutins du dossier, du plus récent au plus ancien, chargés au défilement et filtrables par
 * objet du vote (les compteurs portent sur tout le dossier). La première page sans filtre vient du
 * détail du dossier ; les suivantes de `/dossiers/:uid/scrutins`.
 */
export const ScrutinsDossier = ({
  dossier,
  nature,
  page,
  onNatureChange,
  hrefFor,
}: ScrutinsDossierProps) => {
  const liste = useListeContinue<ScrutinDuDossier>(
    `/dossiers/${encodeURIComponent(dossier.uid)}/scrutins`,
    { page, limit: PAR_PAGE, nature },
    {
      initialData:
        page === 1 && nature === ""
          ? {
              data: dossier.scrutins,
              meta: {
                total: dossier.scrutinsCount,
                page: 1,
                limit: PAR_PAGE,
                totalPages: Math.ceil(dossier.scrutinsCount / PAR_PAGE),
              },
            }
          : undefined,
    },
  );
  const naturesCount = dossier.naturesCount ?? {};
  const natures = Object.keys(NATURES_VOTE).filter((cle) => (naturesCount[cle] ?? 0) > 0);

  return (
    <>
      {natures.length > 1 ? (
        <fieldset className={lignes.natures}>
          <legend className="clair-visually-hidden">Filtrer par objet du vote</legend>
          <BoutonFiltre
            actif={nature === ""}
            ton="indigo"
            icone={<Filter aria-hidden="true" />}
            compte={dossier.scrutinsCount}
            onClick={() => onNatureChange("")}
          >
            Tous les votes
          </BoutonFiltre>
          {natures.map((cle) => (
            <BoutonFiltre
              key={cle}
              actif={nature === cle}
              ton="indigo"
              icone={cle === "motion" ? <Gavel aria-hidden="true" /> : <Scale aria-hidden="true" />}
              compte={naturesCount[cle]}
              onClick={() => onNatureChange(nature === cle ? "" : cle)}
            >
              {NATURES_VOTE[cle]}
            </BoutonFiltre>
          ))}
        </fieldset>
      ) : null}
      {liste.enAttente ? (
        <LoadingState label="Chargement des scrutins…" variant="skeleton" lines={5} />
      ) : liste.enErreur ? (
        <ErrorState onRetry={liste.recharger} />
      ) : liste.elements.length === 0 ? (
        <p className={classes.absence} role="status">
          {nature
            ? "Aucun scrutin de ce type pour ce dossier."
            : "Aucun scrutin associé à ce dossier."}
        </p>
      ) : (
        <>
          <ul className={lignes.liste}>
            {liste.elements.map((scrutin) => (
              <LigneScrutin key={scrutin.id} scrutin={scrutin} />
            ))}
          </ul>
          {dossier.scrutinsCount > PAR_PAGE ? (
            <SuiteDeListe
              suite={liste.suite}
              hrefFor={hrefFor}
              fin="Tous les scrutins ont été chargés"
              avancement={`${liste.elements.length} scrutins affichés sur ${liste.total}`}
            />
          ) : null}
        </>
      )}
    </>
  );
};
