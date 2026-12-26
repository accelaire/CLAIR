"use client";

import { useApiQuery } from "@clair/api-client";
import type {
  ActeurCite,
  JumeauCitant,
  OrigineDuTexte as Origine,
  OrigineAmendement,
  SourceCitee,
} from "@clair/data";
import { type CardHeading, useNavigation } from "@clair/ui";
import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { ConcordancesFaceAFace } from "./Concordances.tsx";
import classes from "./OrigineDuTexte.module.css";
import {
  amendementHref,
  autourDesActeurs,
  parPhrase,
  premierSignataire,
  separateur,
} from "./origine-texte.ts";

/** Détail des preuves d'un amendement, chargé à la demande et partagé par ses blocs. */
export const useOrigineDuTexte = (uid: string | undefined, enabled: boolean) =>
  useApiQuery<{ data: Origine }>(
    `/lobbying/amendements/${encodeURIComponent(uid ?? "")}`,
    {},
    { enabled: enabled && Boolean(uid) },
  );

/** Les acteurs d'une phrase, chacun vers sa fiche s'il est au répertoire. */
const Acteurs = ({ acteurs }: { acteurs: readonly ActeurCite[] }) => {
  const { Link } = useNavigation();
  return acteurs.map((a, i) => (
    <span key={a.slug ?? a.nom}>
      {separateur(i, acteurs.length)}
      {a.lobbyisteId ? (
        <Link href={`/lobbying/${a.lobbyisteId}`} className={classes.acteur}>
          {a.nom}
        </Link>
      ) : (
        <span className={classes.acteur}>{a.nom}</span>
      )}
    </span>
  ));
};

const Phrase = ({ children }: { children: string }) => (
  <span className={classes.phrase}>« {children} »</span>
);

/** Ce qu'un amendement servi par l'API dit de son origine. */
export type AmendementAvecOrigine = OrigineAmendement & { uid?: string };

/**
 * « D'où vient ce texte ? » : ce que l'auteur écrit lui-même de ses sources, et les passages
 * communs avec des déclarations HATVP. Rien à montrer, rien d'affiché : une absence ne prouve rien.
 * Les jumeaux qui citent une source se lisent avec les amendements identiques. Reprend
 * `components/lobbying/OrigineDuTexte.tsx` de apps/web.
 */
export const OrigineDuTexte = ({
  amendement,
  titleAs: Titre = "h4",
}: {
  amendement: AmendementAvecOrigine;
  titleAs?: CardHeading;
}) => {
  const [ouvert, setOuvert] = useState(false);
  const id = useId();
  const sources = amendement.sources ?? [];
  const nb = amendement.concordancesCount ?? 0;
  const { data, isError } = useOrigineDuTexte(amendement.uid, ouvert);
  if (sources.length === 0 && nb === 0) return null;

  return (
    <section className={classes.bloc} aria-labelledby={`${id}-titre`}>
      <div className={classes.entete}>
        <Titre id={`${id}-titre`} className={classes.titre}>
          D'où vient ce texte ?
        </Titre>
        <a href="mailto:contact@clair.vote" className={classes.signaler}>
          Signaler une erreur
        </a>
      </div>
      {sources.length > 0 ? (
        <ul className={classes.sources}>
          {parPhrase(sources).map(({ relation, phrase, acteurs }) => {
            const { avant, apres } = autourDesActeurs(relation, acteurs.length);
            return (
              <li key={`${relation}${phrase}`}>
                L'auteur {avant}
                <Acteurs acteurs={acteurs} />
                {relation === "source" ? `${apres} de cet amendement.` : "."}
                <Phrase>{phrase}</Phrase>
              </li>
            );
          })}
        </ul>
      ) : null}
      {nb > 0 ? (
        <div className={classes.concordances}>
          <button
            type="button"
            className={classes.bascule}
            onClick={() => setOuvert(!ouvert)}
            aria-expanded={ouvert}
            aria-controls={`${id}-passages`}
          >
            Un passage de cet amendement figure aussi dans{" "}
            {nb > 1 ? `${nb} activités déclarées` : "une activité déclarée"} à la HATVP
            <ChevronDown aria-hidden="true" />
          </button>
          <div id={`${id}-passages`} className={classes.passages} hidden={!ouvert}>
            {data ? (
              <ConcordancesFaceAFace blocs={data.data.concordances} />
            ) : (
              <p className={classes.message}>
                {isError || !amendement.uid ? "Passages indisponibles." : "Chargement…"}
              </p>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
};

/** Ce que l'auteur d'un jumeau écrit de ses sources, sur la ligne de ce jumeau. */
export const CitationsDuJumeau = ({ sources }: { sources: readonly SourceCitee[] }) =>
  parPhrase(sources).map(({ relation, phrase, acteurs }) => {
    const { avant, apres } = autourDesActeurs(relation, acteurs.length);
    return (
      <p key={`${relation}${phrase}`} className={classes.citation}>
        L'auteur {avant}
        <Acteurs acteurs={acteurs} />
        {apres}.<Phrase>{phrase}</Phrase>
      </p>
    );
  });

/** Début de la première phrase d'un jumeau : quel amendement, déposé par qui. */
const Presentation = ({ jumeau: j }: { jumeau: JumeauCitant }) => {
  const { Link } = useNavigation();
  const auteur = j.memeAuteur ? "le même auteur" : premierSignataire(j.auteurLibelle);
  const mesure = j.niveau === "mesure";
  return (
    <>
      {mesure ? "Même mesure, exposé différent : l’amendement " : "Un amendement identique, "}
      {j.dossier ? (
        <Link href={amendementHref(j.dossier.uid, j.uid)} className={classes.acteur}>
          n°{j.numero}
        </Link>
      ) : (
        <span className={classes.acteur}>n°{j.numero}</span>
      )}
      {auteur ? `, déposé par ${auteur}, ` : mesure ? " " : ", "}
    </>
  );
};

/**
 * Amendements de même texte dont l'auteur cite une source : le fait porte sur eux, pas sur celui
 * qu'on lit. `seulement` : les `uid` à garder, quand la page en montre déjà d'autres.
 */
export const JumeauxCitants = ({
  uid,
  seulement,
}: {
  uid: string;
  seulement?: readonly string[];
}) => {
  const { data, isPending } = useOrigineDuTexte(uid, true);
  const jumeaux = (data?.data.jumeauxCitants ?? []).filter(
    (j) => !seulement || seulement.includes(j.uid),
  );
  if (jumeaux.length === 0) {
    return (
      <p className={`${classes.message} ${classes.jumeauxMessage}`}>
        {isPending ? "Chargement…" : "Liste indisponible."}
      </p>
    );
  }
  return (
    <ul className={classes.jumeaux}>
      {jumeaux.map((j) => (
        <li key={j.uid}>
          {parPhrase(j.sources).map(({ relation, phrase, acteurs }, i) => {
            const { avant, apres } = autourDesActeurs(relation, acteurs.length);
            return (
              <p key={`${relation}${phrase}`} className={classes.citation}>
                {i === 0 ? <Presentation jumeau={j} /> : "Son auteur "}
                {avant}
                <Acteurs acteurs={acteurs} />
                {apres}.<Phrase>{phrase}</Phrase>
              </p>
            );
          })}
        </li>
      ))}
    </ul>
  );
};
