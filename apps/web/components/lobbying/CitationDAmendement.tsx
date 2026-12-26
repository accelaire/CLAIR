import Link from 'next/link';
import { AmendementSortBadge } from '@/components/AmendementSortBadge';
import { amendementHref } from '@/lib/amendements';
import { dossierTitreCourant } from '@/lib/dossiers';
import { jourLocal } from '@/lib/lobbying';
import type { AmendementEtSources } from '@/lib/lobbying-accueil';
import { parPhrase, premierSignataire, type RelationSource } from '@/lib/origine-texte';
import { Acteurs } from './OrigineDuTexte';
import { TexteDeLAmendement } from './TexteDeLAmendement';

/** Ce que la phrase dit de l'organisation, en tête de son nom. */
const LIEN: Record<RelationSource, string> = { source: 'Source citée : ', soutenu: 'Soutien indiqué : ', demande: 'Demande citée : ' };

/** La phrase de l'auteur d'abord, puis qui elle nomme, puis l'amendement d'où elle vient. */
export function CitationDAmendement({ amendement: a, sources }: AmendementEtSources) {
  const auteur = premierSignataire(a.auteurLibelle);
  const titre = `Amendement n° ${a.numero}`;
  return (
    <article className="rounded-lg border bg-card p-4 md:p-5">
      {parPhrase(sources).map((s) => (
        <div key={`${s.relation}${s.phrase}`} className="mb-4">
          <blockquote className="break-words text-lg font-medium leading-snug">«&nbsp;{s.phrase}&nbsp;»</blockquote>
          <p className="mt-1.5 break-words text-sm text-muted-foreground">
            {LIEN[s.relation]}
            <Acteurs acteurs={s.acteurs} />
          </p>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t pt-3 text-sm text-muted-foreground">
        <p className="min-w-0 break-words">
          {a.dossier ? (
            <Link href={amendementHref(a.dossier.uid, a.uid)} className="font-medium text-primary hover:underline">
              {titre}
            </Link>
          ) : (
            <span className="font-medium text-foreground">{titre}</span>
          )}
          {auteur && ` de ${auteur}`}
          <span className="block">
            {[a.chambre === 'senat' ? 'Sénat' : 'Assemblée nationale', a.dossier && dossierTitreCourant(a.dossier), a.dateDepot && jourLocal(a.dateDepot)].filter(Boolean).join(' · ')}
          </span>
        </p>
        <AmendementSortBadge sort={a.sort} />
      </div>
      <div className="mt-2">
        <TexteDeLAmendement amendement={a} />
      </div>
    </article>
  );
}
