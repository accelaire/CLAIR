'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { api } from '@/lib/api';
import { amendementHref } from '@/lib/amendements';
import {
  autourDesActeurs,
  parPhrase,
  premierSignataire,
  separateur,
  type ActeurCite,
  type OrigineDuTexte as Origine,
  type SourceCitee,
} from '@/lib/origine-texte';
import { ConcordancesFaceAFace } from './Concordance';

/** Détail des preuves d'un amendement, chargé à la demande et partagé par ses blocs. */
export function useOrigineDuTexte(uid: string | undefined, enabled: boolean) {
  return useQuery<Origine>({
    queryKey: ['origine-du-texte', uid],
    queryFn: () => api.get(`/lobbying/amendements/${encodeURIComponent(uid!)}`).then((r) => r.data.data),
    enabled: enabled && !!uid,
    staleTime: 5 * 60 * 1000,
  });
}

/** Les acteurs d'une phrase, chacun vers sa fiche s'il est au répertoire. */
export function Acteurs({ acteurs }: { acteurs: readonly ActeurCite[] }) {
  return (
    <>
      {acteurs.map((a, i) => (
        <span key={a.slug ?? a.nom}>
          {separateur(i, acteurs.length)}
          {a.lobbyisteId ? (
            <Link href={`/lobbying/${a.lobbyisteId}`} className="font-medium text-primary hover:underline">
              {a.nom}
            </Link>
          ) : (
            <span className="font-medium text-foreground">{a.nom}</span>
          )}
        </span>
      ))}
    </>
  );
}

/**
 * « D'où vient ce texte ? » : ce que l'auteur écrit lui-même de ses sources, et
 * les passages communs avec des déclarations HATVP. Rien à montrer, rien
 * d'affiché : une absence ne prouve rien. Les jumeaux qui citent une source se
 * lisent avec les amendements identiques.
 */
export function OrigineDuTexte({
  amendement,
}: {
  amendement: { uid?: string; sources?: SourceCitee[]; concordancesCount?: number };
}) {
  const [ouvert, setOuvert] = useState(false);
  const sources = amendement.sources ?? [];
  const nb = amendement.concordancesCount ?? 0;
  const { data, isLoading, isError } = useOrigineDuTexte(amendement.uid, ouvert);
  if (sources.length === 0 && nb === 0) return null;

  return (
    <section className="mt-3 rounded-lg border p-3">
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
        <h4 className="text-xs font-semibold text-foreground">D&apos;où vient ce texte ?</h4>
        <a href="mailto:contact@clair.vote" className="text-xs text-muted-foreground hover:text-primary hover:underline">
          Signaler une erreur
        </a>
      </div>
      {sources.length > 0 && (
        <ul className="space-y-2 text-sm">
          {parPhrase(sources).map((s) => {
            const mots = autourDesActeurs(s.relation, s.acteurs.length);
            return (
              <li key={`${s.relation}${s.phrase}`} className="break-words">
                L&apos;auteur {mots.avant}
                <Acteurs acteurs={s.acteurs} />
                {s.relation === 'source' ? `${mots.apres} de cet amendement.` : '.'}
                <span className="mt-0.5 block text-muted-foreground">« {s.phrase} »</span>
              </li>
            );
          })}
        </ul>
      )}
      {nb > 0 && (
        <div className={sources.length > 0 ? 'mt-3' : ''}>
          <button
            type="button"
            onClick={() => setOuvert(!ouvert)}
            aria-expanded={ouvert}
            className="inline-flex items-center gap-1 text-left text-sm text-primary hover:underline"
          >
            Un passage de cet amendement figure aussi dans {nb > 1 ? `${nb} activités déclarées` : 'une activité déclarée'} à la HATVP
            <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${ouvert ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {ouvert && (
            <div className="mt-2">
              {isLoading && <p className="text-xs text-muted-foreground">Chargement…</p>}
              {isError && <p className="text-xs text-muted-foreground">Passages indisponibles.</p>}
              {data && <ConcordancesFaceAFace blocs={data.concordances} />}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Ce que l'auteur d'un jumeau écrit de ses sources, sur la ligne de ce jumeau. */
export function CitationsDuJumeau({ sources }: { sources: readonly SourceCitee[] }) {
  return (
    <>
      {parPhrase(sources).map((s) => {
        const mots = autourDesActeurs(s.relation, s.acteurs.length);
        return (
          <p key={`${s.relation}${s.phrase}`} className="break-words">
            L&apos;auteur {mots.avant}
            <Acteurs acteurs={s.acteurs} />
            {mots.apres}.<span className="block text-muted-foreground">« {s.phrase} »</span>
          </p>
        );
      })}
    </>
  );
}

/** Amendements de même texte dont l'auteur cite une source : le fait porte sur eux, pas sur celui qu'on lit. */
export function JumeauxCitants({ uid, seulement }: { uid: string; seulement?: readonly string[] }) {
  const { data, isLoading, isError } = useOrigineDuTexte(uid, true);
  if (isLoading) return <p className="mt-2 text-xs text-muted-foreground">Chargement…</p>;
  const jumeaux = (data?.jumeauxCitants ?? []).filter((j) => !seulement || seulement.includes(j.uid));
  if (isError || jumeaux.length === 0) return <p className="mt-2 text-xs text-muted-foreground">Liste indisponible.</p>;

  return (
    <ul className="mt-2 divide-y divide-border rounded-lg border bg-muted/30 text-sm">
      {jumeaux.map((j) => {
        const auteur = j.memeAuteur ? 'le même auteur' : premierSignataire(j.auteurLibelle);
        const lien = j.dossier ? (
          <Link href={amendementHref(j.dossier.uid, j.uid)} className="font-medium text-primary hover:underline">
            n&deg;{j.numero}
          </Link>
        ) : (
          <span className="font-medium">n&deg;{j.numero}</span>
        );
        return (
          <li key={j.uid} className="space-y-1 break-words px-3 py-2">
            {parPhrase(j.sources).map((s, i) => {
              const mots = autourDesActeurs(s.relation, s.acteurs.length);
              return (
                <p key={`${s.relation}${s.phrase}`}>
                  {i === 0 && (
                    <>
                      {j.niveau === 'mesure' ? 'Même mesure, exposé différent : l’amendement ' : 'Un amendement identique, '}
                      {lien}
                    </>
                  )}
                  {i === 0 ? (auteur ? `, déposé par ${auteur}, ` : j.niveau === 'mesure' ? ' ' : ', ') : 'Son auteur '}
                  {mots.avant}
                  <Acteurs acteurs={s.acteurs} />
                  {mots.apres}.<span className="block text-muted-foreground">« {s.phrase} »</span>
                </p>
              );
            })}
          </li>
        );
      })}
    </ul>
  );
}
