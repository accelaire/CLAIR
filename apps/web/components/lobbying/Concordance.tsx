import type { ReactNode } from 'react';
import Link from 'next/link';
import { exerciceEnLettres, retraitEnLettres } from '@/lib/lobbying';
import {
  autresDeclarants,
  nomLisible,
  RESERVE_CONCORDANCE,
  separateur,
  type BlocDeConcordance,
  type Declaration,
  type PassageEnContexte,
} from '@/lib/origine-texte';

const CHAMP_HATVP = { objet: 'Objet de l’activité', observation: 'Observation de l’organisation' } as const;
const CHAMP_AMENDEMENT = { expose: 'Exposé sommaire', dispositif: 'Texte de l’amendement' } as const;

/** Passages communs, la déclaration d'un côté, l'amendement de l'autre, et la réserve une fois pour tous. */
export function ConcordancesFaceAFace({ blocs, reserve = true }: { blocs: readonly BlocDeConcordance[]; reserve?: boolean }) {
  if (blocs.length === 0) return <p className="text-xs text-muted-foreground">Passages indisponibles.</p>;
  return (
    <div className="space-y-4">
      {blocs.map((b) => (
        <Bloc key={`${b.champAmendement}${b.declarations[0].fiche}`} bloc={b} />
      ))}
      {reserve && <p className="text-sm">{RESERVE_CONCORDANCE}</p>}
    </div>
  );
}

function Bloc({ bloc }: { bloc: BlocDeConcordance }) {
  const [premiere] = bloc.declarations;
  const autres = autresDeclarants(bloc.declarations);
  const memeOrganisation = bloc.declarations.filter((d) => d.organisation.id === premiere.organisation.id).length - 1;
  return (
    <div className="space-y-2 text-sm">
      <p className="break-words">
        Ce passage figure aussi dans une activité déclarée par <Organisation declaration={premiere} /> à la HATVP pour l&apos;
        {exerciceEnLettres(premiere.exerciceDebut, premiere.exerciceFin)}
        {memeOrganisation > 0 && `, et dans ${memeOrganisation > 1 ? `${memeOrganisation} autres` : 'une autre'} de ses activités`}.
      </p>
      <PourLeCompteDe declaration={premiere} />
      {premiere.retireeLe && (
        <p className="font-medium">La HATVP ne publie plus cette déclaration : {retraitEnLettres(premiere.retireeLe, premiere.dernierePresenceLe).replace(/^./, (c) => c.toLowerCase())}.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Passage titre="Déclaration à la HATVP" champ={CHAMP_HATVP[premiere.champHatvp]} passage={premiere.passageHatvp} />
        <Passage titre="Amendement" champ={CHAMP_AMENDEMENT[bloc.champAmendement]} passage={bloc.passageAmendement} />
      </div>
      {autres.length > 0 && (
        <p className="break-words">
          Déclaré aussi, en tout ou partie, par{' '}
          {autres.map((d, i) => (
            <span key={d.fiche}>
              {separateur(i, autres.length)}
              <Organisation declaration={d} />
            </span>
          ))}
          .
        </p>
      )}
    </div>
  );
}

function Organisation({ declaration: d }: { declaration: Declaration }) {
  return (
    <Link href={`/lobbying/${d.organisation.id}`} className="font-medium text-primary hover:underline">
      {nomLisible(d.organisation)}
    </Link>
  );
}

function PourLeCompteDe({ declaration: d }: { declaration: Declaration }) {
  if (d.tiersCount === 0) return null;
  const reste = d.tiersCount - d.tiers.length;
  return (
    <p className="break-words text-muted-foreground">
      Déclaré par {nomLisible(d.organisation)} pour le compte de {d.tiers.join(' ; ')}
      {reste > 0 && ` et ${reste.toLocaleString('fr-FR')} ${reste > 1 ? 'autres' : 'autre'}`}
      {d.enPropre && ', et en son nom propre'}.
    </p>
  );
}

function Passage({ titre, champ, passage: p }: { titre: string; champ: ReactNode; passage: PassageEnContexte }) {
  return (
    <figure className="min-w-0 rounded-lg bg-muted/50 p-3">
      <figcaption className="mb-1 text-xs font-semibold">
        {titre}
        <span className="font-normal text-muted-foreground"> · {champ}</span>
      </figcaption>
      <blockquote className="break-words leading-relaxed text-muted-foreground">
        {p.avant}
        <mark className="bg-primary/15 text-foreground underline decoration-primary/60 underline-offset-2">
          <span className="sr-only">Passage commun : </span>
          {p.passage}
          <span className="sr-only"> (fin du passage commun)</span>
        </mark>
        {p.apres}
      </blockquote>
    </figure>
  );
}
