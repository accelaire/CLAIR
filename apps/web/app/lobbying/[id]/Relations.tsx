'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api } from '@/lib/api';
import { jourLocal } from '@/lib/lobbying';

interface Relation {
  id: string;
  nom: string;
  ancien: boolean;
  dateAjout: string | null;
  dateCessation: string | null;
  /** L'autre organisation, si elle est au répertoire. */
  lobbyiste: { id: string; nom: string; categorieLibelle: string | null } | null;
}

interface RelationsResponse {
  data: Relation[];
  meta: { total: number; page: number; hasNext: boolean };
}

/** Clients déclarés par l'organisation, ou organisations qui la déclarent comme cliente. */
export function Relations({ id, cote, visible }: { id: string; cote: 'clients' | 'mandats'; visible: boolean }) {
  const { data, isLoading, error, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery<RelationsResponse>({
    queryKey: ['lobbyiste-relations', cote, id],
    queryFn: ({ pageParam }) => api.get(`/lobbying/${id}/${cote}`, { params: { page: pageParam, limit: 50 } }).then((r) => r.data),
    getNextPageParam: (p) => (p.meta.hasNext ? p.meta.page + 1 : undefined),
    initialPageParam: 1,
    enabled: visible,
  });

  if (error) {
    return (
      <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">
        Cette liste n&apos;a pas pu être chargée.
      </div>
    );
  }
  if (isLoading || !data) return <div className="h-40 animate-pulse rounded-lg bg-muted" aria-busy="true" />;

  const relations = data.pages.flatMap((p) => p.data);
  const reste = (data.pages[0]?.meta.total ?? 0) - relations.length;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {cote === 'clients'
          ? 'Organisations pour lesquelles celle-ci déclare agir auprès des responsables publics.'
          : 'Organisations inscrites au répertoire qui déclarent celle-ci comme cliente.'}
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {relations.map((r) => (
          <li key={r.id} className="min-w-0 rounded-lg border bg-card p-4">
            <p className="break-words font-medium">
              {r.lobbyiste ? (
                <Link href={`/lobbying/${r.lobbyiste.id}`} className="text-primary hover:underline">
                  {r.nom}
                </Link>
              ) : (
                r.nom
              )}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {[
                r.ancien ? (cote === 'clients' ? 'Ancien client' : 'Ancien mandat') : null,
                r.dateAjout ? `ajouté le ${jourLocal(r.dateAjout)}` : null,
                r.dateCessation ? `${r.ancien ? 'terminé' : 'se termine'} le ${jourLocal(r.dateCessation)}` : null,
              ]
                .filter(Boolean)
                .join(', ')
                .replace(/^./, (c) => c.toUpperCase())}
            </p>
          </li>
        ))}
      </ul>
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
