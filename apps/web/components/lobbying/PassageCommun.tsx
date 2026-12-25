import Link from 'next/link';
import { amendementHref } from '@/lib/amendements';
import { dossierTitreCourant } from '@/lib/dossiers';
import { publicationEnLettres } from '@/lib/lobbying';
import { dossiersDuPassage, type AmendementDuPassage, type PassageCommun as Passage } from '@/lib/lobbying-accueil';
import { nomLisible, premierSignataire, separateur, type PassageEnContexte } from '@/lib/origine-texte';

const adopte = (a: AmendementDuPassage): boolean => /adopt/i.test(a.sort ?? '');

/** Un passage déclaré à la HATVP, en face des amendements où il se lit. */
export function PassageCommun({ passage: p, titre: Titre = 'h2' }: { passage: Passage; titre?: 'h2' | 'h3' }) {
  const [dossier, ...autresDossiers] = dossiersDuPassage(p.amendements);
  const adoptes = p.amendements.filter(adopte).length;
  const nb = p.amendements.length;
  return (
    <div className="grid gap-3 text-foreground md:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-5 md:p-6">
        <p className="text-sm text-muted-foreground">Déclaré à la HATVP</p>
        <Titre className="break-words text-lg font-semibold leading-snug">
          <Link href={`/lobbying/${p.organisation.id}`} className="hover:text-primary hover:underline">
            {nomLisible(p.organisation)}
          </Link>
          {p.tiersCount > 0 && (
            <span className="block text-sm font-normal text-muted-foreground">
              pour le compte de {p.tiers.join(' ; ')}
              {p.tiersCount > p.tiers.length && ` et ${p.tiersCount - p.tiers.length} de plus`}
              {p.enPropre && ', et en son nom propre'}
            </span>
          )}
        </Titre>
        <Extrait passage={p.passageHatvp} className="text-xl leading-relaxed lg:text-2xl lg:leading-relaxed" />
        <p className="mt-auto text-sm text-muted-foreground">
          Activité {publicationEnLettres(p.datePublication, p.exerciceDebut, p.exerciceFin).replace(/^P/, 'p')}.
          {p.retireeLe && ' La HATVP ne publie plus cette déclaration.'}
          {p.aussi.length > 0 && (
            <>
              {' '}
              Déclaré aussi, en tout ou partie, par{' '}
              {p.aussi.map((o, i) => (
                <span key={o.id}>
                  {separateur(i, p.aussi.length)}
                  <Link href={`/lobbying/${o.id}`} className="text-primary hover:underline">
                    {nomLisible(o)}
                  </Link>
                </span>
              ))}
              .
            </>
          )}
        </p>
      </div>

      <div className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-5 md:p-6">
        <p className="text-sm text-muted-foreground">{p.champAmendement === 'expose' ? 'Écrit dans l’exposé de' : 'Écrit dans le texte de'}</p>
        <p className="flex items-center gap-3">
          <span className="text-5xl font-extrabold leading-none tracking-tight md:text-6xl">{nb}</span>
          <span className="min-w-0 font-semibold leading-snug">
            {nb > 1 ? 'amendements' : 'amendement'}
            {dossier && (
              <span className="block text-sm font-normal text-muted-foreground">
                {dossierTitreCourant(dossier)}
                {autresDossiers.length > 0 && ` et ${autresDossiers.length > 1 ? `${autresDossiers.length} autres textes` : 'un autre texte'}`}
              </span>
            )}
          </span>
        </p>
        <Extrait passage={p.passageAmendement} className="text-sm leading-relaxed" />
        <ul className="flex flex-wrap gap-1.5" aria-label="Les amendements, par groupe de leur auteur">
          {p.amendements.map((a) => (
            <li key={a.uid}>
              <Case amendement={a} />
            </li>
          ))}
        </ul>
        <p className="mt-auto text-sm text-muted-foreground">
          {p.groupesCount > 1 && `${p.groupesCount} groupes politiques, ${chambres(p.amendements)}. `}
          {adoptes > 0 && `${adoptes} ${adoptes > 1 ? 'amendements adoptés' : 'amendement adopté'}, en commission ou en séance.`}
        </p>
      </div>
    </div>
  );
}

function chambres(amendements: readonly AmendementDuPassage[]): string {
  const vues = new Set(amendements.map((a) => a.chambre));
  return vues.size > 1 ? 'à l’Assemblée et au Sénat' : vues.has('senat') ? 'au Sénat' : 'à l’Assemblée';
}

/** Un amendement : le groupe de son auteur, plein s'il est adopté, et l'amendement au clic. */
function Case({ amendement: a }: { amendement: AmendementDuPassage }) {
  const estAdopte = adopte(a);
  const auteur = premierSignataire(a.auteurLibelle);
  const nom = a.groupe ?? (/gouvernement/i.test(a.auteurLibelle ?? '') ? 'Gouvernement' : (auteur ?? `n° ${a.numero}`));
  const detail = `Amendement n° ${a.numero}${auteur ? ` de ${auteur}` : ''}, ${a.chambre === 'senat' ? 'Sénat' : 'Assemblée nationale'}`;
  const classe = `inline-block rounded-md border px-2 py-1 text-xs font-medium ${estAdopte ? 'border-primary bg-primary text-primary-foreground' : 'bg-background'}`;
  const contenu = (
    <>
      {nom}
      {estAdopte && ' · adopté'}
      <span className="sr-only">. {detail}</span>
    </>
  );
  return a.dossier ? (
    <Link href={amendementHref(a.dossier.uid, a.uid)} title={detail} className={`${classe} ${estAdopte ? 'hover:bg-primary-accent' : 'hover:border-primary hover:text-primary'}`}>
      {contenu}
    </Link>
  ) : (
    <span title={detail} className={classe}>
      {contenu}
    </span>
  );
}

function Extrait({ passage: p, className }: { passage: PassageEnContexte; className: string }) {
  return (
    <blockquote className={`break-words ${className}`}>
      «&nbsp;<span className="text-muted-foreground">{p.avant}</span>
      <mark className="rounded-sm bg-yellow-200 box-decoration-clone px-0.5 font-medium text-foreground dark:bg-yellow-600/50">
        <span className="sr-only">Passage commun : </span>
        {p.passage}
        <span className="sr-only"> (fin du passage commun)</span>
      </mark>
      <span className="text-muted-foreground">{p.apres}</span>&nbsp;»
    </blockquote>
  );
}
