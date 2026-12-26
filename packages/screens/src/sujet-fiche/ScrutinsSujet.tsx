"use client";

import type { SujetScrutin } from "@clair/data";
import {
  type ChambreSwitchValue,
  EmptyState,
  ErrorState,
  LoadingState,
  useNavigation,
} from "@clair/ui";
import { Vote } from "lucide-react";
import { SuiteDeListe } from "../shared/liste-continue/SuiteDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import { MenuPanneau, Panneau } from "../shared/panneau/Panneau.tsx";
import { PastilleChambre, PastilleSort } from "../shared/pastille/Pastille.tsx";
import { jourCourt } from "../shared/reunions/reunions.ts";
import { scrutinHref } from "../shared/scrutins.ts";
import classes from "./SujetFicheScreen.module.css";

const PAR_PAGE = 20;

export const CHAMBRES_PANNEAU: { value: ChambreSwitchValue; label: string }[] = [
  { value: "", label: "Chambre" },
  { value: "assemblee", label: "Assemblée nationale" },
  { value: "senat", label: "Sénat" },
];

const NATURES = [
  { value: "", label: "Objet du vote" },
  { value: "ensemble", label: "Ensemble du texte" },
  { value: "article", label: "Article" },
  { value: "amendement", label: "Amendement" },
  { value: "credits", label: "Crédits" },
  { value: "motion", label: "Motion" },
  { value: "declaration", label: "Déclaration" },
];

type ScrutinsSujetProps = {
  slug: string;
  totalSujet: number;
  chambre: ChambreSwitchValue;
  nature: string;
  page: number;
  /** Adresse de la fiche pour d'autres filtres de scrutins (la page repart à 1). */
  hrefFor: (filtres: { chambre: ChambreSwitchValue; nature: string; page: number }) => string;
  navigate: (href: string) => void;
};

/** Un scrutin : date, chambre, issue, titre, puis la part des voix pour et contre. */
const LigneScrutin = ({ scrutin }: { scrutin: SujetScrutin }) => {
  const { Link } = useNavigation();
  const { nombrePour: pour, nombreContre: contre } = scrutin;
  const total = pour + contre + scrutin.nombreAbstention;
  const part = (voix: number) => `${total > 0 ? (voix / total) * 100 : 0}%`;
  return (
    <li>
      <Link href={scrutinHref(scrutin)} className={classes.scrutin}>
        <span className={classes.scrutinReperes}>
          <time dateTime={scrutin.date}>{jourCourt(scrutin.date)}</time>
          <PastilleChambre chambre={scrutin.chambre} entier />
          <span className={classes.scrutinSort}>
            <PastilleSort sort={scrutin.sort} />
          </span>
        </span>
        <span className={classes.titreLigne}>{scrutin.titre}</span>
        <span className={classes.voix}>
          <span className={classes.barre} aria-hidden="true">
            <span className={classes.barrePour} style={{ width: part(pour) }} />
            <span className={classes.barreContre} style={{ width: part(contre) }} />
          </span>
          <span className={classes.compteVoix}>
            <strong className={classes.pour}>
              {pour}
              <span className="clair-visually-hidden"> pour</span>
            </strong>
            <span>/</span>
            <strong className={classes.contre}>
              {contre}
              <span className="clair-visually-hidden"> contre</span>
            </strong>
          </span>
        </span>
      </Link>
    </li>
  );
};

/**
 * Scrutins du sujet, filtrés côté serveur par chambre et objet du vote, chargés à mesure du
 * défilement dans un cadre borné, comme dans apps/web.
 */
export const ScrutinsSujet = ({
  slug,
  totalSujet,
  chambre,
  nature,
  page,
  hrefFor,
  navigate,
}: ScrutinsSujetProps) => {
  const { elements, total, suite, enAttente, enErreur, recharger } = useListeContinue<SujetScrutin>(
    `/sujets/${encodeURIComponent(slug)}/scrutins`,
    { page, limit: PAR_PAGE, chambre: chambre || undefined, nature: nature || undefined },
  );
  const filtre = chambre !== "" || nature !== "";
  const charge = !enAttente && !enErreur;

  return (
    <Panneau
      titre="Scrutins"
      icone={Vote}
      compte={filtre && charge && total !== totalSujet ? `${total} sur ${totalSujet}` : totalSujet}
      filtres={
        <>
          <MenuPanneau
            label="Filtrer par chambre"
            value={chambre}
            options={CHAMBRES_PANNEAU}
            onChange={(valeur) => navigate(hrefFor({ chambre: valeur, nature, page: 1 }))}
          />
          <MenuPanneau
            label="Filtrer par objet du vote"
            value={nature}
            options={NATURES}
            onChange={(valeur) => navigate(hrefFor({ chambre, nature: valeur, page: 1 }))}
          />
        </>
      }
    >
      {enAttente ? (
        <div className={classes.etat}>
          <LoadingState label="Chargement des scrutins…" variant="skeleton" />
        </div>
      ) : null}
      {enErreur ? (
        <div className={classes.etat}>
          <ErrorState
            message="Les scrutins de ce sujet n'ont pas pu être chargés."
            onRetry={() => void recharger()}
          />
        </div>
      ) : null}
      {charge && elements.length === 0 ? (
        <div className={classes.etat}>
          <EmptyState
            title="Aucun scrutin"
            description={filtre ? "Aucun scrutin ne correspond à ces filtres." : undefined}
          />
        </div>
      ) : null}
      {elements.length > 0 ? (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: cadre défilant, atteignable au clavier.
        <section className={classes.cadre} tabIndex={0} aria-label="Liste des scrutins">
          <ul className={classes.lignes}>
            {elements.map((scrutin) => (
              <LigneScrutin key={scrutin.id} scrutin={scrutin} />
            ))}
          </ul>
          <div className={classes.suite} data-fin={suite.prochaine === null}>
            <SuiteDeListe
              suite={suite}
              hrefFor={(cible) => hrefFor({ chambre, nature, page: cible })}
              fin=""
              avancement={`${elements.length} scrutins affichés sur ${total}`}
            />
          </div>
        </section>
      ) : null}
    </Panneau>
  );
};
