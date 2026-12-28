import { useNavigation } from "@clair/ui";
import { Fragment } from "react";
import classes from "./LigneSources.module.css";

export type SourceCitee = { libelle: string; url: string };

export const SOURCE_ASSEMBLEE: SourceCitee = {
  libelle: "data.assemblee-nationale.fr",
  url: "https://data.assemblee-nationale.fr",
};
export const SOURCE_SENAT: SourceCitee = { libelle: "data.senat.fr", url: "https://data.senat.fr" };
/** Gouvernements de 1959 à 2007 : le relevé des décrets publié sur data.gouv.fr. */
export const SOURCE_HISTORIQUE: SourceCitee = {
  libelle: "data.gouv.fr",
  url: "https://www.data.gouv.fr/datasets/historique-des-gouvernements-de-la-veme-republique",
};
/** Baromètre de l'application des lois (`source.url` de l'API). */
export const sourceLexImpact = (url: string): SourceCitee => ({ libelle: "LexImpact", url });
/** Source d'une composition, d'après son adresse : l'Assemblée depuis 2007, data.gouv.fr avant. */
export const sourceComposition = (url: string): SourceCitee => ({
  libelle: (url.includes("data.gouv.fr") ? SOURCE_HISTORIQUE : SOURCE_ASSEMBLEE).libelle,
  url,
});

/**
 * Ligne de sources d'une page du Gouvernement : chaque source une fois, la méthodologie, puis des
 * liens secondaires (« Tous les ministres »). Reprise de `ligne-sources.tsx`, apps/web.
 */
export const LigneSources = ({
  sources,
  methodologie,
  liens = [],
}: {
  sources: readonly SourceCitee[];
  /** Page qui explique les blocs sans note ; absente d'une fiche sans fonction au Gouvernement. */
  methodologie?: string;
  liens?: ReadonlyArray<{ libelle: string; href: string }>;
}) => {
  const { Link } = useNavigation();
  const uniques = sources.filter(
    (s, rang) => sources.findIndex(({ libelle }) => libelle === s.libelle) === rang,
  );
  return (
    <p className={classes.sources}>
      {uniques.length > 1 ? "Sources" : "Source"} :{" "}
      {uniques.map(({ libelle, url }, rang) => (
        <Fragment key={libelle}>
          {rang > 0 ? ", " : ""}
          <a href={url} target="_blank" rel="noopener noreferrer">
            {libelle}
            <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
          </a>
        </Fragment>
      ))}
      {[...(methodologie ? [{ libelle: "Méthodologie", href: methodologie }] : []), ...liens].map(
        ({ libelle, href }) => (
          <Fragment key={href}>
            {" · "}
            <Link href={href}>{libelle}</Link>
          </Fragment>
        ),
      )}
    </p>
  );
};
