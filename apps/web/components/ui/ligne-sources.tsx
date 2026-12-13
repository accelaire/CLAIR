import { Fragment } from 'react';
import Link from 'next/link';

// La ligne de sources de l'en-tête d'une fiche ou de la page d'un membre du
// Gouvernement : les blocs n'ont pas de note (comme une fiche de parlementaire
// pure), cette ligne nomme donc toutes les sources des chiffres de la page.
// Les onglets qui ont leur propre source (déclarations HATVP) n'y sont pas.

export interface SourceLigne {
  libelle: string;
  url: string;
}

export const SOURCE_AN: SourceLigne = { libelle: 'data.assemblee-nationale.fr', url: 'https://data.assemblee-nationale.fr' };
export const SOURCE_SENAT: SourceLigne = { libelle: 'data.senat.fr', url: 'https://data.senat.fr' };
/** Les gouvernements de 1959 à 2007 : le relevé des décrets publié sur data.gouv.fr (G6, #171). */
export const SOURCE_HISTORIQUE: SourceLigne = {
  libelle: 'data.gouv.fr',
  url: 'https://www.data.gouv.fr/datasets/historique-des-gouvernements-de-la-veme-republique',
};
/**
 * La source de la composition d'un gouvernement ou des postes d'un membre, d'après
 * son adresse (`source.url` de l'API) : l'AMO30 depuis 2007, data.gouv.fr avant.
 */
export const sourceComposition = (url: string): SourceLigne =>
  url.includes('data.gouv.fr') ? { ...SOURCE_HISTORIQUE, url } : { ...SOURCE_AN, url };
/** Le baromètre de l'application des lois (`source.url` de `/application-lois`). */
export const sourceLexImpact = (url: string): SourceLigne => ({ libelle: 'LexImpact', url });

export function LigneSources({
  sources,
  methodologie,
  liens,
  className = 'text-xs text-muted-foreground',
}: {
  sources: readonly SourceLigne[];
  /** Lien vers la page de méthodologie, qui explique les blocs sans note. */
  methodologie?: string;
  /** Liens secondaires après la méthodologie (« Tous les ministres »), comme la ligne de la liste des députés */
  liens?: ReadonlyArray<{ libelle: string; href: string }>;
  className?: string;
}) {
  const uniques = sources.filter((s, i) => sources.findIndex((t) => t.libelle === s.libelle) === i);
  return (
    <p className={className}>
      {uniques.length > 1 ? 'Sources' : 'Source'} :{' '}
      {uniques.map((s, i) => (
        <Fragment key={s.libelle}>
          {i > 0 && ', '}
          <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
            {s.libelle}
          </a>
        </Fragment>
      ))}
      {methodologie && (
        <>
          {' · '}
          <Link href={methodologie} className="underline hover:text-foreground">
            Méthodologie
          </Link>
        </>
      )}
      {liens?.map((l) => (
        <Fragment key={l.href}>
          {' · '}
          <Link href={l.href} className="underline hover:text-foreground">
            {l.libelle}
          </Link>
        </Fragment>
      ))}
    </p>
  );
}
