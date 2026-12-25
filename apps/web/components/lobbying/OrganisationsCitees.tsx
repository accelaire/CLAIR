import Link from 'next/link';
import type { OrganisationLaPlusCitee } from '@/lib/lobbying-accueil';

const GROUPES_VISIBLES = 6;

/** Les organisations que le plus d'amendements citent, et les groupes des auteurs. Un décompte, pas un classement de poids. */
export function OrganisationsCitees({ organisations }: { organisations: readonly OrganisationLaPlusCitee[] }) {
  const max = organisations[0]?.amendements ?? 1;
  return (
    <ol>
      {organisations.map((o) => (
        <li key={o.slug} className="grid gap-x-5 gap-y-1 border-t py-2.5 first:border-t-0 md:grid-cols-[minmax(0,20rem)_1fr] md:items-center">
          <div className="min-w-0 break-words text-sm font-semibold leading-snug">
            {o.lobbyisteId ? (
              <Link href={`/lobbying/${o.lobbyisteId}`} className="text-primary hover:underline">
                {o.nom}
              </Link>
            ) : (
              o.nom
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-3 text-sm">
              <span className="h-4 shrink-0 rounded bg-primary" style={{ width: `${Math.max(1, (o.amendements / max) * 60)}%` }} aria-hidden="true" />
              <span className="whitespace-nowrap">
                <strong>{o.amendements.toLocaleString('fr-FR')}</strong> amendement{o.amendements > 1 ? 's' : ''}
              </span>
            </div>
            {o.groupes.length > 0 && (
              <p className="mt-1 text-xs text-muted-foreground">
                <span className="sr-only">Groupes des auteurs : </span>
                {o.groupes.slice(0, GROUPES_VISIBLES).join(', ')}
                {o.groupes.length > GROUPES_VISIBLES && ` et ${o.groupes.length - GROUPES_VISIBLES} autre${o.groupes.length - GROUPES_VISIBLES > 1 ? 's' : ''}`}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
