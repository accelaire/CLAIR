import Link from 'next/link';
import { ArrowRight, Megaphone } from 'lucide-react';
import type { OrigineDesTextes as Origine } from '@/lib/lobbying-accueil';
import { RESERVE_CONCORDANCE } from '@/lib/origine-texte';
import { OrganisationsCitees } from './OrganisationsCitees';
import { PassageCommun } from './PassageCommun';

const ORGANISATIONS_RESSERREES = 4;

const nombre = (n: number): string => n.toLocaleString('fr-FR');

/**
 * Sur un dossier ou un sujet : qui les auteurs des amendements citent, et quels
 * passages se lisent aussi à la HATVP. Rien à montrer, rien d'affiché.
 * `filtre` : le texte, tel que le demandent les listes (`dossier=…`, `sujet=…`).
 * `resserre` : au-dessus d'une liste d'amendements, qu'il ne doit pas repousser hors de l'écran.
 */
export function OrigineDesTextes({ origine: o, filtre, resserre = false }: { origine: Origine | null | undefined; filtre: string; resserre?: boolean }) {
  if (!o) return null;
  const citations = `/lobbying/citations?${filtre}`;
  const organisations = resserre ? o.organisations.slice(0, ORGANISATIONS_RESSERREES) : o.organisations;
  const reste = o.organisationsCount - organisations.length;
  const [passage] = o.passages;
  return (
    <section className={`rounded-lg border bg-card p-5 ${resserre ? '' : 'mb-8'}`}>
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <Megaphone className="h-4 w-4" aria-hidden="true" />
        D&apos;où viennent les amendements ?
      </h2>
      {o.amendementsCitants > 0 && (
        <>
          <p className="max-w-3xl">
            Dans{' '}
            <Link href={citations} className="font-semibold text-primary hover:underline">
              {nombre(o.amendementsCitants)} amendement{o.amendementsCitants > 1 ? 's' : ''}
            </Link>
            , l&apos;auteur nomme une organisation à l&apos;origine du texte, ou qui le soutient.
            {o.adoptes > 0 && (
              <>
                {' '}
                <Link href={`${citations}&adoptes=true`} className="font-semibold text-primary hover:underline">
                  {nombre(o.adoptes)} {o.adoptes > 1 ? 'ont été adoptés' : 'a été adopté'}
                </Link>
                , en commission ou en séance.
              </>
            )}
          </p>
          {organisations.length > 0 && (
            <div className="mt-4">
              <h3 className="mb-1 text-sm font-semibold">Organisations citées, par nombre d&apos;amendements</h3>
              <OrganisationsCitees organisations={organisations} />
              {reste > 0 && (
                <Link href={citations} className="mt-2 inline-flex items-center gap-1 text-sm text-primary hover:underline">
                  {nombre(reste)} autre{reste > 1 ? 's' : ''} organisation{reste > 1 ? 's' : ''} citée{reste > 1 ? 's' : ''} : voir les amendements
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              )}
            </div>
          )}
        </>
      )}
      {passage && (
        <details open={!resserre} className={o.amendementsCitants > 0 ? 'mt-5' : ''}>
          <summary className="cursor-pointer text-sm font-semibold hover:text-primary">
            Les mêmes mots, à la HATVP et dans les amendements ({nombre(o.passagesCount)} passage{o.passagesCount > 1 ? 's' : ''})
          </summary>
          <p className="mb-3 mt-1 max-w-3xl text-sm text-muted-foreground">{RESERVE_CONCORDANCE}</p>
          <div className="rounded-2xl bg-muted/50 p-2 md:p-3">
            <PassageCommun passage={passage} titre="h4" />
          </div>
          {o.passagesCount > 1 && (
            <Link href={`/lobbying/passages?${filtre}`} className="mt-3 inline-flex items-center gap-1 text-sm text-primary hover:underline">
              Voir les {nombre(o.passagesCount)} passages communs de ce texte
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          )}
        </details>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        CLAIR ne reconnaît pas toutes les formulations : ces nombres sont des minimums. Rapprochements relus par une IA. Une erreur ?{' '}
        <a href="mailto:contact@clair.vote" className="hover:text-primary hover:underline">
          contact@clair.vote
        </a>
      </p>
    </section>
  );
}
