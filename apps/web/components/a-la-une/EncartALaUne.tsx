import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Pin } from 'lucide-react';
import { DidacticielTooltip } from '@/components/ui/didacticiel-tooltip';
import { scrutinHref } from '@/lib/scrutin-url';
import {
  heureEnLettres,
  jourEnLettres,
  nomDeChambre,
  objetDuVote,
  resultatDuVote,
  surQuoi,
  type ALaUneReponse,
  type SujetALaUne,
} from '@/lib/a-la-une';

const AIDE_IA =
  "Titre et résumé rédigés par une IA à partir des seules données du Parlement (textes, votes, agenda), puis contrôlés : un chiffre ou une date absents de ces données et le texte n'est pas publié.";

const RUBRIQUES = {
  chaud: { texte: 'À chaud', couleur: 'text-red-600 dark:text-red-400', point: 'bg-red-500' },
  fond: { texte: 'De fond', couleur: 'text-primary', point: 'bg-primary' },
} as const;

/** La page de CLAIR qui suit le sujet : le sujet s'il y en a un, sinon son dossier principal. */
function lienDuSujet(s: SujetALaUne): string | null {
  if (s.sujets[0]) return `/sujets/${s.sujets[0].slug}`;
  if (s.dossiers[0]) return `/dossiers/${s.dossiers[0].uid}`;
  return null;
}

const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const mediasEnLettres = (n: number) => `${n} média${n > 1 ? 's' : ''}`;

/** « À chaud », « De fond », et « Épinglé » quand l'équipe l'a mis à la une. */
function Rubrique({ sujet }: { sujet: SujetALaUne }) {
  const r = RUBRIQUES[sujet.piste];
  return (
    <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.14em]">
      <span className={`inline-flex items-center gap-2 ${r.couleur}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${r.point}`} aria-hidden="true" />
        {r.texte}
      </span>
      {sujet.epingle && (
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <Pin className="h-3 w-3" aria-hidden="true" />
          Épinglé
        </span>
      )}
    </div>
  );
}

function Titre({ sujet, className }: { sujet: SujetALaUne; className: string }) {
  const lien = lienDuSujet(sujet);
  const titre = sujet.titre ?? sujet.intitule;
  return (
    <h3 className={className}>
      {lien ? (
        <Link href={lien} className="decoration-2 underline-offset-4 hover:underline">
          {titre}
        </Link>
      ) : (
        titre
      )}
    </h3>
  );
}

/**
 * Les dossiers d'un sujet, un par texte : le même projet de loi a souvent un
 * dossier à l'Assemblée et un au Sénat, qu'on montre côte à côte.
 */
function textesDuSujet(s: SujetALaUne) {
  const parTitre = new Map<string, { titre: string; dossiers: SujetALaUne['dossiers'] }>();
  for (const d of s.dossiers) {
    const cle = d.titre.toLocaleLowerCase('fr').replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').trim();
    const t = parTitre.get(cle) ?? { titre: d.titre, dossiers: [] };
    if (!t.dossiers.some((x) => x.chambre === d.chambre)) t.dossiers.push(d);
    parTitre.set(cle, t);
  }
  return [...parTitre.values()].map((t) => ({
    ...t,
    dossiers: [...t.dossiers].sort((a, b) => Number(a.chambre === 'senat') - Number(b.chambre === 'senat')),
  }));
}

/** Une case du relevé : une étiquette, puis ce qui s'est passé. */
function Fait({ etiquette, children }: { etiquette: string; children: React.ReactNode }) {
  return (
    <div className="bg-card p-4">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{etiquette}</dt>
      <dd className="mt-1.5 text-sm leading-snug">{children}</dd>
    </div>
  );
}

function SujetPrincipal({ sujet, reference }: { sujet: SujetALaUne; reference: string | null }) {
  const vote = sujet.dernierVote;
  const seance = sujet.prochaineSeance;
  const nbFaits = Number(!!vote) + Number(!!seance);
  const textes = textesDuSujet(sujet).slice(0, 2);

  return (
    <article className="flex h-full flex-col rounded-2xl border bg-card p-5 sm:p-6 md:p-8">
      <Rubrique sujet={sujet} />
      <Titre sujet={sujet} className="mt-4 text-2xl md:text-[2rem] font-bold leading-[1.15] tracking-tight text-pretty" />
      {sujet.chapo && <p className="mt-4 text-base md:text-lg leading-relaxed text-foreground/75">{sujet.chapo}</p>}

      {nbFaits > 0 && (
        <dl className={`mt-6 grid gap-px overflow-hidden rounded-xl border bg-border ${nbFaits > 1 ? 'sm:grid-cols-2' : ''}`}>
          {vote && (
            <Fait etiquette={`${objetDuVote(vote)} · ${jourEnLettres(vote.date, reference)}`}>
              <Link href={scrutinHref(vote)} className="font-semibold tabular-nums hover:text-primary">
                {majuscule(resultatDuVote(vote))}
              </Link>{' '}
              <span className="text-muted-foreground">{nomDeChambre(vote.chambre)}</span>
              <span className="mt-1 block text-muted-foreground line-clamp-2">{surQuoi(vote.titre)}</span>
            </Fait>
          )}
          {seance && (
            <Fait etiquette={`En séance · ${jourEnLettres(seance.date, reference)}`}>
              <span className="font-semibold">{seance.chambre === 'senat' ? 'Sénat' : 'Assemblée nationale'}</span>
              <span className="mt-1 block text-muted-foreground line-clamp-2">{seance.libelle}</span>
            </Fait>
          )}
        </dl>
      )}

      {sujet.presse.articles.length > 0 && (
        <div className="mt-6">
          <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Dans la presse · {mediasEnLettres(sujet.presse.medias)} en trois jours
          </h4>
          <ul className="mt-2 divide-y">
            {sujet.presse.articles.map((a) => (
              <li key={a.url}>
                <a
                  href={a.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="group flex flex-col gap-0.5 py-2.5 text-sm sm:flex-row sm:items-baseline sm:gap-3"
                >
                  <span className="shrink-0 truncate text-xs font-medium text-muted-foreground sm:w-32">{a.media ?? 'Presse'}</span>
                  <span className="flex-1 group-hover:text-primary">{a.titre}</span>
                  <ArrowUpRight className="hidden h-3.5 w-3.5 shrink-0 self-center text-muted-foreground opacity-0 sm:block transition-opacity group-hover:opacity-100" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {textes.length > 0 && (
        <ul className="mt-auto space-y-2 pt-6">
          {textes.map((t) => (
            <li key={t.titre} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-muted/50 px-4 py-3">
              <span className="min-w-0 flex-1 basis-56 text-sm font-medium line-clamp-1">{t.titre}</span>
              <span className="flex gap-2">
                {t.dossiers.map((d) => (
                  <Link
                    key={d.uid}
                    href={`/dossiers/${d.uid}`}
                    className="group inline-flex items-center gap-1 rounded-full border bg-card px-3 py-1 text-xs font-semibold transition-colors hover:border-primary hover:text-primary"
                  >
                    {d.chambre === 'senat' ? 'Sénat' : 'Assemblée'}
                    <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </Link>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

/** Un sujet de la colonne : rubrique, titre, résumé, et le fait le plus parlant. */
function SujetSecondaire({ sujet, reference }: { sujet: SujetALaUne; reference: string | null }) {
  const vote = sujet.dernierVote;
  const seance = sujet.prochaineSeance;
  // Le prochain rendez-vous s'il y en a un, sinon le dernier vote ; puis la presse.
  const faits = [
    seance
      ? `En séance le ${jourEnLettres(seance.date, reference)}`
      : vote && `${objetDuVote(vote)} le ${jourEnLettres(vote.date, reference)}`,
    sujet.presse.medias > 0 && mediasEnLettres(sujet.presse.medias),
  ].filter((x): x is string => !!x);

  return (
    <article className="p-5 md:p-6">
      <Rubrique sujet={sujet} />
      <Titre sujet={sujet} className="mt-3 text-lg font-bold leading-snug tracking-tight text-balance" />
      {sujet.chapo && <p className="mt-2 text-sm leading-relaxed text-muted-foreground line-clamp-3">{sujet.chapo}</p>}
      {faits.length > 0 && (
        <p className="mt-3 text-xs font-medium text-foreground/70">
          {faits.map((f, i) => (
            <span key={f}>
              {i > 0 && <span className="mx-1.5 text-muted-foreground/60">·</span>}
              {f}
            </span>
          ))}
        </p>
      )}
    </article>
  );
}

/**
 * L'encart « À la une au Parlement » de l'accueil. Ne s'affiche que s'il y a au
 * moins un sujet (`uneNonVide`) ; sinon l'accueil montre les dossiers récents.
 * Le premier sujet à chaud mène ; les autres, et le sujet de fond, en colonne.
 * Rien ne défile tout seul.
 */
export function EncartALaUne({ une }: { une: ALaUneReponse }) {
  const [principal, ...autres] = une.aChaud;
  const tete = principal ?? une.deFond!;
  const colonne = principal ? [...autres, ...(une.deFond ? [une.deFond] : [])] : [];
  const ref = une.misAJour;

  return (
    <section className="py-16" aria-labelledby="a-la-une-titre">
      <div className="container mx-auto px-4">
        <header className="mb-8">
          <span className="text-sm font-medium text-primary">Actualité</span>
          <h2 id="a-la-une-titre" className="mt-1 text-2xl md:text-3xl font-bold tracking-tight">
            À la une au Parlement
          </h2>
          <div className="mt-2 text-sm text-muted-foreground">
            Source : agenda et votes du Parlement, Google Actualités · Titres et résumés rédigés par IA
            <DidacticielTooltip content={AIDE_IA} learnMoreHref="/methodologie#a-la-une" className="ml-1 align-middle" />
            {une.misAJour && (
              <>
                {' '}
                · Mis à jour le {jourEnLettres(une.misAJour, ref)} à {heureEnLettres(une.misAJour)}
              </>
            )}{' '}
            ·{' '}
            <Link href="/methodologie#a-la-une" className="underline underline-offset-2 hover:text-foreground">
              Comment c&apos;est choisi
            </Link>
          </div>
          {!une.presseDisponible && (
            <p className="mt-3 inline-flex rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
              Google Actualités n&apos;a pas répondu au dernier calcul : la sélection s&apos;appuie sur le Parlement et la presse
              déjà reçue.
            </p>
          )}
        </header>

        <div className={`grid gap-6 ${colonne.length > 0 ? 'lg:grid-cols-12' : ''}`}>
          <div className={colonne.length > 0 ? 'lg:col-span-7' : ''}>
            <SujetPrincipal sujet={tete} reference={ref} />
          </div>
          {colonne.length > 0 && (
            <div className="lg:col-span-5 self-start divide-y rounded-2xl border bg-muted/40">
              {colonne.map((s) => (
                <SujetSecondaire key={s.slug} sujet={s} reference={ref} />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
