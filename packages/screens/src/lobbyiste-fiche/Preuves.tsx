import type {
  AmendementCitant,
  AmendementCite,
  AmendementConcordant,
  RelationSource,
} from "@clair/data";
import { SortAmendement, useNavigation } from "@clair/ui";
import { dossierTitreCourtLisible } from "../shared/fiche/titres.ts";
import { jourLocal } from "../shared/lobbying/lobbying.ts";
import { ConcordancesFaceAFace } from "../shared/origine-texte/Concordances.tsx";
import {
  amendementHref,
  premierSignataire,
  RESERVE_CONCORDANCE,
} from "../shared/origine-texte/origine-texte.ts";
import classes from "./Fiche.module.css";
import { Introduction, ListeASuite } from "./ListeASuite.tsx";

/** Les formulations de `autourDesActeurs`, sans redire le nom de l'organisation dont on lit la fiche. */
const SUR_SA_FICHE: Record<RelationSource, string> = {
  source: "L’auteur la cite comme source de cet amendement.",
  soutenu: "L’auteur indique son soutien.",
  demande: "L’auteur dit répondre à sa demande.",
};

/** Sort de l'amendement ; il mène à l'explication des sorts, comme dans apps/web. */
const Sort = ({ sort }: { sort: string }) => {
  const { Link } = useNavigation();
  return (
    <Link href="/comprendre/dossier-legislatif#amendements-sort" className={classes.sort}>
      <SortAmendement sort={sort} />
    </Link>
  );
};

const EnTete = ({ amendement: a }: { amendement: AmendementCite }) => {
  const { Link } = useNavigation();
  const auteur = premierSignataire(a.auteurLibelle);
  const titre = `Amendement n°${a.numero}`;
  return (
    <div>
      <div className={classes.entete}>
        <h3 className={classes.amendement}>
          {a.dossier ? <Link href={amendementHref(a.dossier.uid, a.uid)}>{titre}</Link> : titre}
          {auteur ? <span className={classes.signataire}> de {auteur}</span> : null}
        </h3>
        {a.sort ? <Sort sort={a.sort} /> : null}
      </div>
      <p className={classes.contexte}>
        {[
          a.chambre === "senat" ? "Sénat" : "Assemblée nationale",
          a.dossier && (dossierTitreCourtLisible(a.dossier.titreCourt) || a.dossier.titre),
          a.articleVise,
          a.dateDepot && `déposé le ${jourLocal(a.dateDepot)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </div>
  );
};

/** Amendements dont l'auteur nomme l'organisation dans son exposé. */
export const AmendementsCitants = ({ id }: { id: string }) => (
  <ListeASuite<AmendementCitant>
    chemin={`/lobbying/${encodeURIComponent(id)}/amendements-citants`}
    cle={(citation) => citation.amendement.uid}
    introduction={
      <Introduction>
        Amendements dont l'auteur nomme cette organisation dans l'exposé sommaire. CLAIR ne
        reconnaît pas toutes les formulations : la liste peut être incomplète.
      </Introduction>
    }
  >
    {(citations) =>
      citations.map(({ amendement, relation, phrase }) => (
        <article key={amendement.uid} className={classes.carte}>
          <EnTete amendement={amendement} />
          <p className={classes.citation}>
            {SUR_SA_FICHE[relation]}
            <span>« {phrase} »</span>
          </p>
        </article>
      ))
    }
  </ListeASuite>
);

/** Amendements qui partagent un passage avec une activité déclarée par l'organisation. */
export const Concordances = ({ id }: { id: string }) => (
  <ListeASuite<AmendementConcordant>
    chemin={`/lobbying/${encodeURIComponent(id)}/concordances`}
    cle={(concordance) => concordance.amendement.uid}
    introduction={
      <Introduction>
        Un passage de ses déclarations à la HATVP se retrouve dans ces amendements, déposés pendant
        l'exercice déclaré. {RESERVE_CONCORDANCE}
      </Introduction>
    }
  >
    {(lignes) =>
      lignes.map(({ amendement, concordances }) => (
        <article key={amendement.uid} className={classes.carte}>
          <EnTete amendement={amendement} />
          <ConcordancesFaceAFace blocs={concordances} reserve={false} />
        </article>
      ))
    }
  </ListeASuite>
);
