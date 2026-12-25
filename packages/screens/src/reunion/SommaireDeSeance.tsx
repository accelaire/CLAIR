"use client";

import type { EntreeDuSommaire, ScrutinDeSeance } from "@clair/data";
import { formatDossierTitre, useNavigation } from "@clair/ui";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import { PastilleSort } from "../shared/pastille/Pastille.tsx";
import { libelleCourtDuVote } from "../shared/reunions/libelle-vote.ts";
import { pluriel } from "../shared/reunions/reunions.ts";
import { scrutinHref } from "../shared/scrutins.ts";
import commun from "./ReunionScreen.module.css";
import classes from "./SommaireDeSeance.module.css";

/** Au-delà, le sommaire reste replié : la liste ne tient plus sur un écran. */
const VOTES_OUVERTS_D_OFFICE = 12;

const titreDe = (entree: EntreeDuSommaire) => {
  const dossier = entree.dossiers[0];
  return entree.source === "dossier" && dossier
    ? formatDossierTitre(dossier.titre, dossier.procedureLibelle)
    : entree.titre;
};

/** Une motion de censure ne compte que les voix pour : « 0 contre » y laisserait croire à un vote unanime. */
const voixDe = (scrutin: ScrutinDeSeance) =>
  /^(?:sur )?la motion de censure\b/i.test(scrutin.titre.trim())
    ? `${scrutin.nombrePour} voix pour`
    : `${scrutin.nombrePour} pour · ${scrutin.nombreContre} contre`;

/** Un vote du sommaire : verdict, objet en court, voix pour et contre. */
const LigneDeVote = ({ scrutin }: { scrutin: ScrutinDeSeance }) => {
  const { Link } = useNavigation();
  return (
    <li>
      <Link href={scrutinHref(scrutin)} title={scrutin.titre} className={classes.vote}>
        <span className={classes.verdict}>
          <PastilleSort sort={scrutin.sort} taille="sm" />
        </span>
        <span className={classes.objet}>{libelleCourtDuVote(scrutin.titre)}</span>
        <span className={classes.voix}>{voixDe(scrutin)}</span>
      </Link>
    </li>
  );
};

const Point = ({
  entree,
  ouvertDOffice,
  hrefDuRang,
}: {
  entree: EntreeDuSommaire;
  ouvertDOffice: boolean;
  hrefDuRang: ((rang: number) => string) | null;
}) => {
  const { Link } = useNavigation();
  const [ouvert, setOuvert] = useState(ouvertDOffice && entree.scrutins.length > 0);
  const id = useId();
  const depliable = entree.scrutins.length > 0 || entree.dossiers.length > 0;
  const Chevron = ouvert ? ChevronDown : ChevronRight;
  const prises =
    entree.nbPrises !== null && entree.nbPrises > 0
      ? pluriel(entree.nbPrises, "prise de parole", "prises de parole")
      : null;
  return (
    <li className={classes.point}>
      <div className={classes.ligne} data-depliable={depliable || undefined}>
        {depliable ? (
          <button
            type="button"
            className={classes.bouton}
            aria-expanded={ouvert}
            aria-controls={id}
            onClick={() => setOuvert((etat) => !etat)}
          >
            <Chevron className={classes.chevron} aria-hidden="true" />
            <span className={classes.titre}>{titreDe(entree)}</span>
          </button>
        ) : (
          <>
            <span className={classes.sansChevron} aria-hidden="true" />
            <span className={classes.titre}>{titreDe(entree)}</span>
          </>
        )}
        <span className={classes.annexes}>
          {entree.scrutins.length > 0 ? (
            <span className={classes.compte}>{pluriel(entree.scrutins.length, "vote")}</span>
          ) : null}
          {prises && entree.ordre !== null && hrefDuRang ? (
            <Link href={hrefDuRang(entree.ordre)} className={classes.prises}>
              {prises}
              <span className="clair-visually-hidden"> : {titreDe(entree)}</span>
            </Link>
          ) : prises ? (
            <span className={classes.prisesSansLien}>{prises}</span>
          ) : null}
        </span>
      </div>
      {depliable ? (
        <div id={id} hidden={!ouvert} className={classes.detail}>
          {entree.dossiers.length > 0 ? (
            <ul className={classes.textes}>
              {(entree.source === "dossier" ? entree.dossiers.slice(0, 1) : entree.dossiers).map(
                (dossier) => (
                  <li key={dossier.id}>
                    <Link
                      href={`/dossiers/${encodeURIComponent(dossier.uid)}`}
                      className={classes.texte}
                    >
                      {entree.source === "dossier"
                        ? "Voir le dossier législatif"
                        : formatDossierTitre(dossier.titre, dossier.procedureLibelle)}
                    </Link>
                  </li>
                ),
              )}
            </ul>
          ) : null}
          {entree.scrutins.length > 0 ? (
            <ul className={classes.votes}>
              {entree.scrutins.map((scrutin) => (
                <LigneDeVote key={scrutin.id} scrutin={scrutin} />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </li>
  );
};

/**
 * Sommaire d'une séance : les points annoncés par la présidence (ou, au Sénat, les textes mis
 * aux voix), dépliables sur leurs textes et leurs votes, ouverts d'office jusqu'à douze votes ; le
 * nombre de prises de parole mène au passage du débat.
 */
export const SommaireDeSeance = ({
  entrees,
  votesDuJour,
  hrefDuRang,
}: {
  entrees: EntreeDuSommaire[];
  votesDuJour: boolean;
  /** Adresse d'un passage du débat ; `null` si la séance n'a pas de débat en base. */
  hrefDuRang: ((rang: number) => string) | null;
}) => {
  if (entrees.length === 0) return null;
  const annonce = entrees.some((entree) => entree.source === "annonce");
  const nbVotes = entrees.reduce((total, entree) => total + entree.scrutins.length, 0);
  const toutOuvert = nbVotes > 0 && nbVotes <= VOTES_OUVERTS_D_OFFICE;
  return (
    <section className={commun.section} aria-labelledby="points-de-seance">
      <h2 id="points-de-seance" className={commun.titreSection} data-aide="">
        {annonce ? "Ordre du jour" : "Textes examinés"}
      </h2>
      <p className={commun.aide}>
        {annonce
          ? `Les points tels que la présidence les a appelés en séance.${toutOuvert ? "" : " Dépliez-en un pour voir ce qui y a été voté."}`
          : `Les textes mis aux voix ce jour-là${toutOuvert ? ", et leurs votes." : ". Dépliez-en un pour voir ses votes."}`}
        {votesDuJour
          ? " Le compte rendu ne nomme pas la séance à laquelle chaque scrutin se rattache : ceux-ci sont les votes de la journée."
          : null}
      </p>
      <ul className={classes.sommaire}>
        {entrees.map((entree) => (
          <Point
            key={entree.cle}
            entree={entree}
            ouvertDOffice={toutOuvert}
            hrefDuRang={hrefDuRang}
          />
        ))}
      </ul>
    </section>
  );
};
