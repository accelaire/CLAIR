'use client';

import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calendar } from 'lucide-react';
import { api } from '@/lib/api';
import { ciblesParType, publicationEnLettres, type Cible } from '@/lib/lobbying';
import { EtiquetteDomaine } from './EtiquetteDomaine';

/** Une fiche d'activité du répertoire HATVP, telle que l'API la sert. */
export interface Activite {
  id: string;
  objet: string;
  observation: string | null;
  datePublication: string;
  exerciceDebut: string;
  exerciceFin: string;
  domaines: string[];
  cibles: Cible[];
  ciblePrecision: string | null;
  decisions: string[];
  actionsMenees: string[];
  actionPrecision: string | null;
  enPropre: boolean;
  /** Les premiers seulement : `tiersCount` est leur nombre. */
  tiers: string[];
  tiersCount: number;
}

/** Un ministère ou une commune de plus que cela attend un clic : une activité en vise jusqu'à 290. */
const DETAILS_VISIBLES = 6;

/**
 * Tout ce que l'organisation a déclaré pour une activité. Les précisions en
 * texte libre sont données telles quelles, entre guillemets.
 */
export function ActiviteDeclaree({ activite: a, declarant }: { activite: Activite; declarant: string }) {
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {a.domaines.map((d) => (
          <EtiquetteDomaine key={d} domaine={d} />
        ))}
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
          {publicationEnLettres(a.datePublication, a.exerciceDebut, a.exerciceFin)}
        </span>
      </div>

      <h3 className="break-words font-medium">{a.objet}</h3>

      <dl className="space-y-1.5 text-sm">
        {a.observation && (
          <Ligne terme="Observation de l’organisation">
            <span className="whitespace-pre-line">{a.observation}</span>
          </Ligne>
        )}
        {a.tiersCount > 0 && <PourLeCompteDe activite={a} declarant={declarant} />}
        <Ligne terme="Responsables publics visés">
          <ul className="space-y-0.5">
            {ciblesParType(a.cibles).map((c) => (
              <li key={c.type}>
                {c.libelle}
                {c.details.length > 0 && (
                  <>
                    {' : '}
                    <Enumeration valeurs={c.details} />
                  </>
                )}
              </li>
            ))}
            {a.ciblePrecision && <li>« {a.ciblePrecision} »</li>}
          </ul>
        </Ligne>
        {a.decisions.length > 0 && <Ligne terme="Décisions visées">{a.decisions.join(' ; ')}</Ligne>}
        {a.actionsMenees.length > 0 && (
          <Ligne terme="Actions menées">
            {a.actionsMenees.filter((x) => !(a.actionPrecision && x.startsWith('Autres'))).join(' ; ')}
            {a.actionPrecision && ` « ${a.actionPrecision} »`}
          </Ligne>
        )}
      </dl>
    </div>
  );
}

function Ligne({ terme, children }: { terme: string; children: ReactNode }) {
  return (
    <div className="gap-3 sm:flex">
      <dt className="shrink-0 font-medium sm:w-52">{terme}</dt>
      <dd className="min-w-0 break-words text-muted-foreground">{children}</dd>
    </div>
  );
}

function Enumeration({ valeurs }: { valeurs: string[] }) {
  const [tout, setTout] = useState(false);
  const reste = valeurs.length - DETAILS_VISIBLES;
  return (
    <>
      {(tout || reste <= 1 ? valeurs : valeurs.slice(0, DETAILS_VISIBLES)).join(' ; ')}
      {!tout && reste > 1 && <VoirPlus onClick={() => setTout(true)}>et {reste} autres</VoirPlus>}
    </>
  );
}

function PourLeCompteDe({ activite: a, declarant }: { activite: Activite; declarant: string }) {
  const [tout, setTout] = useState(false);
  const reste = a.tiersCount - a.tiers.length;
  const { data, isFetching, isError, refetch } = useQuery<string[]>({
    queryKey: ['activite-tiers', a.id],
    queryFn: () => api.get(`/lobbying/activites/${encodeURIComponent(a.id)}`).then((r) => r.data.data.tiers),
    enabled: tout && reste > 0,
  });
  return (
    <Ligne terme="Pour le compte de">
      {(data ?? a.tiers).join(' ; ')}
      {!data && reste > 0 && (
        <VoirPlus onClick={() => (isError ? void refetch() : setTout(true))} occupe={isFetching}>
          {isFetching ? 'chargement…' : `et ${reste.toLocaleString('fr-FR')} ${reste > 1 ? 'autres' : 'autre'}`}
        </VoirPlus>
      )}
      {a.enPropre && <span className="block">et de {declarant}, en son nom propre</span>}
    </Ligne>
  );
}

function VoirPlus({ onClick, occupe = false, children }: { onClick: () => void; occupe?: boolean; children: ReactNode }) {
  return (
    <>
      {' '}
      <button type="button" onClick={onClick} aria-busy={occupe} disabled={occupe} className="text-primary underline underline-offset-2 hover:no-underline">
        {children}
      </button>
    </>
  );
}
