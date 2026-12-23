'use client';

// =============================================================================
// Textes repris (#165)
// =============================================================================
//
// Les textes déposés avant ce dossier qu'il reprend, et ceux déposés après qui
// le reprennent. Rapprochement automatique par comparaison mot pour mot des
// textes déposés à l'Assemblée, sans IA : dit comme tel sous le bloc.
//
// Un texte fourre-tout (le grand âge en reprend 32) noierait la page : 5 liens
// par sens, les plus forts d'abord (ordre de l'API), puis « voir les N autres ».
// =============================================================================

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Copy } from 'lucide-react';
import { getDossierEtat, formatDossierTitre } from '@/lib/dossiers';

export interface TexteRepris {
  uid: string;
  titre: string;
  legislature: number;
  dateDepot: string | null;
  etat: string | null;
  relation: 'reprend' | 'en_partie';
  /** Part du texte ancien retrouvée dans le récent (0 à 1). */
  partRetrouvee: number;
  partReprise: number;
  auteur: {
    slug: string;
    nom: string;
    groupe: { slug: string; nomCourt: string | null; couleur: string | null } | null;
  } | null;
}

const VISIBLES = 5;

function dateDepot(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function Ligne({ texte, sens }: { texte: TexteRepris; sens: 'reprend' | 'reprisPar' }) {
  const etat = getDossierEtat(texte.etat);
  const part = Math.round(texte.partRetrouvee * 100);
  // `partRetrouvee` mesure toujours le texte ancien : celui de la ligne quand
  // ce dossier le reprend, ce dossier-ci quand la ligne le reprend.
  const relation = texte.relation === 'reprend'
    ? (sens === 'reprend' ? `En reprend l’essentiel (${part} % de ce texte)` : `Reprend l’essentiel de celui-ci (${part} %)`)
    : (sens === 'reprend' ? 'En reprend une partie' : 'Reprend une partie de celui-ci');
  return (
    <Link
      href={`/dossiers/${texte.uid}`}
      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
    >
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
          <span className="rounded px-1.5 py-0.5 font-medium badge-assemblee">{texte.legislature}e législature</span>
          {texte.dateDepot && <span>Déposé le {dateDepot(texte.dateDepot)}</span>}
          {etat && <span className={`rounded px-1.5 py-0.5 font-medium ${etat.color}`}>{etat.label}</span>}
        </div>
        <p className="line-clamp-2 text-sm font-medium leading-tight">{formatDossierTitre(texte.titre)}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{relation}</span>
          {texte.auteur && (
            <span className="inline-flex items-center gap-1.5">
              · {texte.auteur.nom}
              {texte.auteur.groupe && (
                <>
                  <span
                    aria-hidden
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: texte.auteur.groupe.couleur || '#888' }}
                  />
                  {texte.auteur.groupe.nomCourt ?? texte.auteur.groupe.slug}
                </>
              )}
            </span>
          )}
        </p>
      </div>
      <ArrowRight className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
    </Link>
  );
}

function Liste({ titre, sousTitre, textes, sens }: {
  titre: string;
  sousTitre: string;
  textes: TexteRepris[];
  sens: 'reprend' | 'reprisPar';
}) {
  const [tout, setTout] = useState(false);
  if (textes.length === 0) return null;
  const visibles = tout ? textes : textes.slice(0, VISIBLES);
  return (
    <div>
      <div className="border-b px-4 py-3">
        <h3 className="text-sm font-semibold">
          {titre}{' '}
          <span className="text-xs font-normal text-muted-foreground">({textes.length})</span>
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">{sousTitre}</p>
      </div>
      <div className="divide-y">
        {visibles.map((t) => <Ligne key={t.uid} texte={t} sens={sens} />)}
      </div>
      {textes.length > VISIBLES && (
        <button
          type="button"
          onClick={() => setTout((v) => !v)}
          aria-expanded={tout}
          className="w-full border-t px-4 py-2 text-left text-xs font-medium text-primary hover:bg-muted/50"
        >
          {tout ? 'Voir moins' : textes.length === VISIBLES + 1 ? 'Voir le dernier' : `Voir les ${textes.length - VISIBLES} autres`}
        </button>
      )}
    </div>
  );
}

export function TextesRepris({ reprend, reprisPar }: {
  reprend: TexteRepris[] | undefined;
  reprisPar: TexteRepris[] | undefined;
}) {
  if (!reprend?.length && !reprisPar?.length) return null;
  return (
    <div className="mb-8 rounded-lg border bg-card">
      <div className="border-b px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Copy className="h-4 w-4" />
          Textes déjà déposés ou redéposés
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Rapprochement automatique : les textes déposés à l&apos;Assemblée sont comparés mot pour mot, sans IA.
        </p>
      </div>
      <div className="divide-y">
        <Liste
          titre="Ce texte reprend"
          sousTitre="Textes déposés avant lui"
          textes={reprend ?? []}
          sens="reprend"
        />
        <Liste
          titre="Repris par"
          sousTitre="Textes déposés après lui"
          textes={reprisPar ?? []}
          sens="reprisPar"
        />
      </div>
    </div>
  );
}
