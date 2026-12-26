"use client";

import type { BlocDeConcordance, DeclarationConcordante, PassageEnContexte } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { exerciceEnLettres, retraitEnLettres } from "../lobbying/lobbying.ts";
import classes from "./Concordances.module.css";
import { autresDeclarants, nomLisible, RESERVE_CONCORDANCE, separateur } from "./origine-texte.ts";

const CHAMP_HATVP = {
  objet: "Objet de l’activité",
  observation: "Observation de l’organisation",
} as const;
const CHAMP_AMENDEMENT = {
  expose: "Exposé sommaire",
  dispositif: "Texte de l’amendement",
} as const;

const Organisation = ({ declaration: d }: { declaration: DeclarationConcordante }) => {
  const { Link } = useNavigation();
  return (
    <Link href={`/lobbying/${d.organisation.id}`} className={classes.organisation}>
      {nomLisible(d.organisation)}
    </Link>
  );
};

const PourLeCompteDe = ({ declaration: d }: { declaration: DeclarationConcordante }) => {
  if (d.tiersCount === 0) return null;
  const reste = d.tiersCount - d.tiers.length;
  return (
    <p className={classes.tiers}>
      Déclaré par {nomLisible(d.organisation)} pour le compte de {d.tiers.join(" ; ")}
      {reste > 0 ? ` et ${reste.toLocaleString("fr-FR")} ${reste > 1 ? "autres" : "autre"}` : null}
      {d.enPropre ? ", et en son nom propre" : null}.
    </p>
  );
};

const Passage = ({
  titre,
  champ,
  passage: p,
}: {
  titre: string;
  champ: string;
  passage: PassageEnContexte;
}) => (
  <figure className={classes.passage}>
    <figcaption>
      {titre}
      <span className={classes.champ}> · {champ}</span>
    </figcaption>
    <blockquote>
      {p.avant}
      <mark>
        <span className="clair-visually-hidden">Passage commun : </span>
        {p.passage}
        <span className="clair-visually-hidden"> (fin du passage commun)</span>
      </mark>
      {p.apres}
    </blockquote>
  </figure>
);

const minuscule = (texte: string) => texte.charAt(0).toLowerCase() + texte.slice(1);

const Bloc = ({
  bloc,
  premiere,
}: {
  bloc: BlocDeConcordance;
  premiere: DeclarationConcordante;
}) => {
  const autres = autresDeclarants(bloc.declarations);
  const memeOrganisation =
    bloc.declarations.filter((d) => d.organisation.id === premiere.organisation.id).length - 1;
  return (
    <div className={classes.bloc}>
      <p>
        Ce passage figure aussi dans une activité déclarée par{" "}
        <Organisation declaration={premiere} /> à la HATVP pour l'
        {exerciceEnLettres(premiere.exerciceDebut, premiere.exerciceFin)}
        {memeOrganisation > 0
          ? `, et dans ${memeOrganisation > 1 ? `${memeOrganisation} autres` : "une autre"} de ses activités`
          : null}
        .
      </p>
      <PourLeCompteDe declaration={premiere} />
      {premiere.retireeLe ? (
        <p className={classes.retrait}>
          La HATVP ne publie plus cette déclaration :{" "}
          {minuscule(retraitEnLettres(premiere.retireeLe, premiere.dernierePresenceLe))}.
        </p>
      ) : null}
      <div className={classes.faceAFace}>
        <Passage
          titre="Déclaration à la HATVP"
          champ={CHAMP_HATVP[premiere.champHatvp]}
          passage={premiere.passageHatvp}
        />
        <Passage
          titre="Amendement"
          champ={CHAMP_AMENDEMENT[bloc.champAmendement]}
          passage={bloc.passageAmendement}
        />
      </div>
      {autres.length > 0 ? (
        <p>
          Déclaré aussi, en tout ou partie, par{" "}
          {autres.map((d, i) => (
            <span key={d.fiche}>
              {separateur(i, autres.length)}
              <Organisation declaration={d} />
            </span>
          ))}
          .
        </p>
      ) : null}
    </div>
  );
};

/**
 * Passages communs, la déclaration d'un côté, l'amendement de l'autre, et la réserve une fois
 * pour tous. Reprend `components/lobbying/Concordance.tsx` de apps/web.
 */
export const ConcordancesFaceAFace = ({
  blocs,
  reserve = true,
}: {
  blocs: readonly BlocDeConcordance[];
  reserve?: boolean;
}) => {
  const lisibles = blocs.flatMap((bloc) => {
    const [premiere] = bloc.declarations;
    return premiere ? [{ bloc, premiere }] : [];
  });
  if (lisibles.length === 0) return <p className={classes.message}>Passages indisponibles.</p>;
  return (
    <div className={classes.blocs}>
      {lisibles.map(({ bloc, premiere }) => (
        <Bloc key={`${bloc.champAmendement}${premiere.fiche}`} bloc={bloc} premiere={premiere} />
      ))}
      {reserve ? <p className={classes.reserve}>{RESERVE_CONCORDANCE}</p> : null}
    </div>
  );
};
