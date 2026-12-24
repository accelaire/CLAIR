'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { retraitEnLettres } from '@/lib/lobbying';
import { ActiviteDeclaree, type Activite } from '@/components/lobbying';

interface ActiviteRetiree extends Activite {
  retireeLe: string;
  dernierePresenceLe: string | null;
}

interface RetireesResponse {
  data: ActiviteRetiree[];
  meta: { total: number; page: number; hasNext: boolean };
}

/** Fiches que la HATVP ne publie plus et que CLAIR a gardées : à part, et hors de tout compteur. */
export function ActivitesRetirees({ id, declarant, visible, desinscrite }: { id: string; declarant: string; visible: boolean; desinscrite: boolean }) {
  const { data, isLoading, error, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery<RetireesResponse>({
    queryKey: ['lobbyiste-activites-retirees', id],
    queryFn: ({ pageParam }) => api.get(`/lobbying/${id}/activites`, { params: { retirees: true, page: pageParam, limit: 20 } }).then((r) => r.data),
    getNextPageParam: (p) => (p.meta.hasNext ? p.meta.page + 1 : undefined),
    initialPageParam: 1,
    enabled: visible,
  });

  if (error) {
    return (
      <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">
        Ces déclarations n&apos;ont pas pu être chargées.
      </div>
    );
  }
  if (isLoading || !data) return <div className="h-40 animate-pulse rounded-lg bg-muted" aria-busy="true" />;

  const activites = data.pages.flatMap((p) => p.data);
  const reste = (data.pages[0]?.meta.total ?? 0) - activites.length;
  return (
    <div className="space-y-4">
      <p className="rounded-lg border bg-muted/30 p-4 text-sm">
        CLAIR a relevé ces déclarations au répertoire, où elles ne figurent plus.{' '}
        {desinscrite
          ? 'La HATVP garde les déclarations d’une organisation environ cinq ans après sa désinscription.'
          : 'La HATVP n’indique pas la raison d’un retrait : ce peut être une correction. Elles ne sont pas comptées dans les activités déclarées.'}{' '}
        Une erreur ?{' '}
        <a href="mailto:contact@clair.vote" className="text-primary hover:underline">
          contact@clair.vote
        </a>
      </p>
      {activites.map((a) => (
        <article key={a.id} className="space-y-3 rounded-lg border bg-card p-4">
          <p className="text-sm font-medium">{retraitEnLettres(a.retireeLe, a.dernierePresenceLe)}</p>
          <ActiviteDeclaree activite={a} declarant={declarant} />
        </article>
      ))}
      {hasNextPage && (
        <button
          type="button"
          onClick={() => void fetchNextPage()}
          disabled={isFetchingNextPage}
          className="rounded-lg border px-4 py-2 text-sm font-medium hover:bg-muted"
        >
          {isFetchingNextPage ? 'Chargement…' : `Voir la suite (${reste.toLocaleString('fr-FR')})`}
        </button>
      )}
    </div>
  );
}
