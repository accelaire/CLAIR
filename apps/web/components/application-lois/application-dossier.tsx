'use client';

import { useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { api } from '@/lib/api';
import { dateLongue } from '@/lib/gouvernements';
import {
  ORDRE_STATUT,
  enJours,
  libelleStatutMesure,
  type MesureApplication,
  type MesuresDuDossier,
} from '@/lib/application-lois';

// Les mesures d'application de la loi issue d'un dossier, dans leur onglet,
// avec les autres listes. Le résumé est dans la carte « Loi promulguée ».

const COULEUR: Record<MesureApplication['statut'], string> = {
  en_retard: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800',
  dans_le_delai: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-700',
  appliquee: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800',
  sans_objet: 'bg-muted text-muted-foreground border-border',
  inconnu: 'bg-muted text-muted-foreground border-border',
};

function Mesure({ m, dateLimite, aujourdhui }: { m: MesureApplication; dateLimite: string; aujourdhui: string }) {
  return (
    <li className="border-b py-3 last:border-b-0">
      <div className="flex flex-wrap items-start gap-2">
        <span className={`shrink-0 rounded border px-2 py-0.5 text-xs font-medium ${COULEUR[m.statut]}`}>
          {libelleStatutMesure(m, dateLimite, aujourdhui)}
        </span>
        {m.articles && <span className="text-xs text-muted-foreground">{m.articles}</span>}
      </div>
      {(m.objet ?? m.baseLegale) && <p className="mt-1 text-sm">{m.objet ?? m.baseLegale}</p>}
      {m.objet && m.baseLegale && <p className="text-xs text-muted-foreground">{m.baseLegale}</p>}
      {m.texte ? (
        <p className="mt-1 text-xs">
          <a href={m.texte.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
            {m.texte.titre ?? m.observation ?? m.texte.cid}
            <ExternalLink className="ml-1 inline h-3 w-3" aria-hidden="true" />
          </a>
          {m.dateParution && (
            <span className="text-muted-foreground">
              {' '}
              · paru le {dateLongue(m.dateParution)}
              {m.delaiJours !== null && <>, {enJours(m.delaiJours)} après la loi</>}
            </span>
          )}
        </p>
      ) : (
        m.observation && <p className="mt-1 text-xs text-muted-foreground">{m.observation}</p>
      )}
    </li>
  );
}

/** L'onglet des mesures : celles en retard d'abord, puis dans le délai, appliquées, sans objet. */
export function MesuresApplication({ uid }: { uid: string }) {
  const { data, isLoading, isError } = useQuery<MesuresDuDossier>({
    queryKey: ['dossier-application', uid],
    queryFn: () => api.get(`/dossiers/${encodeURIComponent(uid)}/application`).then((r) => r.data),
    staleTime: 5 * 60 * 1000,
  });
  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-16 animate-pulse rounded-lg border bg-card" />
        ))}
      </div>
    );
  }
  if (isError || !data) return <p className="text-sm text-muted-foreground">Les mesures n’ont pas pu être chargées.</p>;
  const mesures = [...data.mesures].sort((a, b) => ORDRE_STATUT[a.statut] - ORDRE_STATUT[b.statut] || a.ordre - b.ordre);
  return (
    <div>
      <p className="mb-2 text-sm text-muted-foreground">
        Les mesures réglementaires qu’attend la loi, telles que l’échéancier de Légifrance les décrit : en retard d’abord,
        puis dans le délai de six mois, appliquées et sans objet. Un texte d’application mène à Légifrance.
      </p>
      <ul>
        {mesures.map((m) => (
          <Mesure key={m.ordre} m={m} dateLimite={data.loi.dateLimite} aujourdhui={data.dateCalcul} />
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted-foreground">
        État déduit par LexImpact de l’observation de la DILA ; titre et date des textes d’application lus dans la base
        LEGI de la DILA. Calculé le {dateLongue(data.dateCalcul)}. Source :{' '}
        <a href={data.source.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
          {data.source.nom}
        </a>{' '}
        ({data.source.licence}).
      </p>
    </div>
  );
}
