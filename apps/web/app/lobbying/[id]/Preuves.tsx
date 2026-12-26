'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { amendementHref } from '@/lib/amendements';
import { dossierTitreCourant } from '@/lib/dossiers';
import { jourLocal } from '@/lib/lobbying';
import {
  premierSignataire,
  RESERVE_CONCORDANCE,
  type AmendementCite,
  type BlocDeConcordance,
  type RelationSource,
} from '@/lib/origine-texte';
import { AmendementSortBadge } from '@/components/AmendementSortBadge';
import { ConcordancesFaceAFace, TexteDeLAmendement } from '@/components/lobbying';

interface Page<T> {
  data: T[];
  meta: { total: number; page: number; hasNext: boolean };
}

interface Citation {
  relation: RelationSource;
  phrase: string;
  amendement: AmendementCite;
}

/** Les formulations de `autourDesActeurs`, sans redire le nom de l'organisation dont on lit la fiche. */
const SUR_SA_FICHE: Record<RelationSource, string> = {
  source: 'L’auteur la cite comme source de cet amendement.',
  soutenu: 'L’auteur indique son soutien.',
  demande: 'L’auteur dit répondre à sa demande.',
};

/** Amendements dont l'auteur nomme l'organisation dans son exposé. */
export function AmendementsCitants({ id, visible }: { id: string; visible: boolean }) {
  return (
    <ListeDAmendements<Citation>
      chemin={`/lobbying/${id}/amendements-citants`}
      visible={visible}
      introduction={
        <>
          Amendements dont l&apos;auteur nomme cette organisation dans l&apos;exposé sommaire. CLAIR ne reconnaît pas toutes les formulations : la
          liste peut être incomplète.
        </>
      }
      cle={(c) => c.amendement.uid}
      rendu={({ amendement, relation, phrase }) => (
        <>
          <EnTete amendement={amendement} />
          <p className="break-words text-sm">
            {SUR_SA_FICHE[relation]}
            <span className="mt-0.5 block text-muted-foreground">« {phrase} »</span>
          </p>
          <TexteDeLAmendement amendement={amendement} />
        </>
      )}
    />
  );
}

/** Amendements qui partagent un passage avec une activité déclarée par l'organisation. */
export function Concordances({ id, visible }: { id: string; visible: boolean }) {
  return (
    <ListeDAmendements<{ amendement: AmendementCite; concordances: BlocDeConcordance[] }>
      chemin={`/lobbying/${id}/concordances`}
      visible={visible}
      introduction={
        <>
          Un passage de ses déclarations à la HATVP se retrouve dans ces amendements, déposés pendant l&apos;exercice déclaré. {RESERVE_CONCORDANCE}
        </>
      }
      cle={(c) => c.amendement.uid}
      rendu={({ amendement, concordances }) => (
        <>
          <EnTete amendement={amendement} />
          <ConcordancesFaceAFace blocs={concordances} reserve={false} />
          <TexteDeLAmendement amendement={amendement} />
        </>
      )}
    />
  );
}

function EnTete({ amendement: a }: { amendement: AmendementCite }) {
  const auteur = premierSignataire(a.auteurLibelle);
  const titre = `Amendement n°${a.numero}`;
  return (
    <div className="space-y-1">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 break-words font-medium">
          {a.dossier ? (
            <Link href={amendementHref(a.dossier.uid, a.uid)} className="text-primary hover:underline">
              {titre}
            </Link>
          ) : (
            titre
          )}
          {auteur && <span className="font-normal"> de {auteur}</span>}
        </h3>
        <div className="shrink-0">
          <AmendementSortBadge sort={a.sort} />
        </div>
      </div>
      <p className="break-words text-sm text-muted-foreground">
        {[
          a.chambre === 'senat' ? 'Sénat' : 'Assemblée nationale',
          a.dossier && dossierTitreCourant(a.dossier),
          a.articleVise,
          a.dateDepot && `déposé le ${jourLocal(a.dateDepot)}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </div>
  );
}

function ListeDAmendements<T>({
  chemin,
  visible,
  introduction,
  cle,
  rendu,
}: {
  chemin: string;
  visible: boolean;
  introduction: ReactNode;
  cle: (ligne: T) => string;
  rendu: (ligne: T) => ReactNode;
}) {
  const { data, isLoading, error, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery<Page<T>>({
    queryKey: ['lobbyiste-preuves', chemin],
    queryFn: ({ pageParam }) => api.get(chemin, { params: { page: pageParam, limit: 20 } }).then((r) => r.data),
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

  const lignes = data.pages.flatMap((p) => p.data);
  const reste = (data.pages[0]?.meta.total ?? 0) - lignes.length;
  return (
    <div className="space-y-4">
      <p className="rounded-lg border bg-muted/30 p-4 text-sm">
        {introduction} Une erreur ?{' '}
        <a href="mailto:contact@clair.vote" className="text-primary hover:underline">
          contact@clair.vote
        </a>
      </p>
      {lignes.map((l) => (
        <article key={cle(l)} className="space-y-3 rounded-lg border bg-card p-4">
          {rendu(l)}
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
