'use client';

import { useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Vote } from 'lucide-react';
import { ContenuAmendement } from '@/components/ContenuAmendement';
import { api } from '@/lib/api';
import { libelleAlinea, type MetadonneesAmendement } from '@/lib/amendements';
import type { AmendementCite } from '@/lib/origine-texte';
import { scrutinHref } from '@/lib/scrutin-url';
import type { RenvoiDroit } from '@/lib/texte-amendement';

interface TexteComplet extends MetadonneesAmendement {
  dispositif: string | null;
  renvois?: RenvoiDroit[];
  exposeSommaire: string | null;
  renvoisExpose?: RenvoiDroit[];
  scrutins: Array<{ id: string; numero: string | number; chambre?: string; session?: string; date?: string }>;
}

/** Au-delà, le bouton du haut est loin quand on a fini de lire. */
const TEXTE_LONG = 1500;

/** L'amendement entier sous la citation ou le passage qu'on en a tiré, chargé quand on le déplie. */
export function TexteDeLAmendement({ amendement: a }: { amendement: AmendementCite }) {
  const [ouvert, setOuvert] = useState(false);
  const zone = useId();
  const bouton = useRef<HTMLButtonElement>(null);
  const dossier = a.dossier?.uid;
  const { data, isLoading, isError, refetch } = useQuery<TexteComplet | null>({
    queryKey: ['dossier-amendement-cible', dossier, a.uid],
    queryFn: () => api.get(`/dossiers/${dossier}/amendements`, { params: { amendement: a.uid, limit: 1 } }).then((r) => r.data.data[0] ?? null),
    enabled: ouvert && !!dossier,
    staleTime: 5 * 60 * 1000,
  });
  if (!dossier) return null;

  const visee = data && [a.articleVise, libelleAlinea(data)].filter(Boolean).join(', ');
  return (
    <div>
      <button
        ref={bouton}
        type="button"
        onClick={() => setOuvert(!ouvert)}
        aria-expanded={ouvert}
        aria-controls={zone}
        className="inline-flex min-h-[32px] scroll-mt-24 items-center gap-1 text-sm font-medium text-primary hover:underline"
      >
        {ouvert ? 'Replier l’amendement' : 'Lire l’amendement en entier'}
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${ouvert ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      <div id={zone} hidden={!ouvert} className="mt-2 min-w-0 space-y-3 break-words">
        {isLoading && <div className="h-24 animate-pulse rounded-lg bg-muted" aria-busy="true" />}
        {(isError || data === null) && (
          <p className="text-sm text-muted-foreground">
            Ce texte n&apos;a pas pu être chargé.{' '}
            <button type="button" onClick={() => void refetch()} className="text-primary underline underline-offset-2">
              Réessayer
            </button>
          </p>
        )}
        {data && (
          <>
            {visee && <p className="text-sm text-muted-foreground">Endroit du texte visé : {visee}</p>}
            <ContenuAmendement dispositif={data.dispositif} renvois={data.renvois} exposeSommaire={data.exposeSommaire} renvoisExpose={data.renvoisExpose} />
            {data.scrutins.length > 0 && (
              <p className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
                {data.scrutins.map((s) => (
                  <Link key={s.id} href={scrutinHref(s)} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                    <Vote className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Voir le vote n&deg;{s.numero}
                  </Link>
                ))}
              </p>
            )}
            {(data.dispositif?.length ?? 0) + (data.exposeSommaire?.length ?? 0) > TEXTE_LONG && (
              <button
                type="button"
                onClick={() => {
                  setOuvert(false);
                  bouton.current?.focus({ preventScroll: true });
                  bouton.current?.scrollIntoView({ block: 'nearest' });
                }}
                className="text-sm font-medium text-primary hover:underline"
              >
                Replier l&apos;amendement
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
