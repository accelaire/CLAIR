'use client';

import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, Search } from 'lucide-react';
import { AmendementSortBadge } from '@/components/AmendementSortBadge';
import { OrganisationsCitees, PassageCommun } from '@/components/lobbying';
import { amendementHref } from '@/lib/amendements';
import { dossierTitreCourant } from '@/lib/dossiers';
import type { AccueilLobbying, StatsLobbying } from '@/lib/lobbying-accueil';
import { lienDeLActeur, premierSignataire, RESERVE_CONCORDANCE } from '@/lib/origine-texte';

const nombre = (n: number | undefined): string => (n ?? 0).toLocaleString('fr-FR');

/** Haut de la page Lobbying : ce que les textes montrent, avant l'annuaire. */
export function Accueil({ accueil, stats }: { accueil: AccueilLobbying; stats: StatsLobbying }) {
  return (
    <>
      <section className="bg-primary-deep py-8 text-white md:py-12">
        <div className="container mx-auto px-4">
          <h1 className="max-w-[19ch] text-balance text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
            Ce que les lobbys demandent, ce que les élus déposent
          </h1>
          <p className="mt-3 text-white/85 md:text-lg">
            Les représentants d&apos;intérêts déclarent leurs demandes à la HATVP. CLAIR les compare aux amendements, mot pour mot.
          </p>
          <a href="#repertoire" className="mt-4 inline-flex items-center gap-2 text-sm font-medium underline underline-offset-4">
            <Search className="h-4 w-4" aria-hidden="true" />
            Chercher une organisation
          </a>
          {accueil.passages.length > 0 && <Passages passages={accueil.passages} />}
          <p className="mt-4 text-sm text-white/85">
            {RESERVE_CONCORDANCE}{' '}
            <a href="#comment-lire" className="text-white underline underline-offset-2">
              Comment lire ces rapprochements
            </a>
          </p>
          <Link href="/lobbying/passages" className="mt-4 inline-flex items-center gap-1 font-semibold underline underline-offset-4">
            Voir tous les passages communs, dans {nombre(stats.amendementsConcordants)} amendements
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {accueil.citations.length > 0 && (
        <Section
          titre="Parfois, l’auteur le dit lui-même"
          lien={{ href: '/lobbying/citations', texte: 'Tous les amendements qui citent une source' }}
          texte={
            <>
              Dans {nombre(stats.amendementsCitants)} amendements, l&apos;auteur nomme une organisation à l&apos;origine du texte, ou qui le soutient. Citer sa source est une
              bonne pratique : elle permet de savoir avec qui un texte a été préparé. Voici les derniers adoptés.
            </>
          }
        >
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {accueil.citations.map((c) => (
              <li key={c.uid} className="flex min-w-0 flex-col items-start gap-2.5 rounded-xl border bg-card p-4">
                <AmendementSortBadge sort={c.sort} />
                <blockquote className="break-words font-medium">«&nbsp;{c.phrase}&nbsp;»</blockquote>
                <Link href={lienDeLActeur(c.acteur) ?? '/lobbying'} className="font-semibold text-primary hover:underline">
                  {c.acteur.nom}
                </Link>
                <p className="mt-auto text-sm text-muted-foreground">
                  {[premierSignataire(c.auteurLibelle), c.groupe].filter(Boolean).join(', ')}
                  <Link href={amendementHref(c.dossier.uid, c.uid)} className="mt-0.5 block text-primary hover:underline">
                    Amendement n°&nbsp;{c.numero}
                  </Link>
                  {dossierTitreCourant(c.dossier)}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {accueil.organisations.length > 0 && (
        <Section
          titre="Les organisations les plus citées"
          lien={{ href: '#repertoire', texte: 'Toutes les organisations' }}
          texte="Nombre d’amendements dont l’auteur les nomme, et groupes de ces auteurs. Certaines ne sont pas inscrites au répertoire de la HATVP, comme les associations d’élus."
          fond
        >
          <OrganisationsCitees organisations={accueil.organisations} />
        </Section>
      )}

      {accueil.sujets.length > 0 && (
        <Section titre="Sujet par sujet" texte="Les sujets où le plus d’amendements citent une organisation. Chaque page de sujet dit lesquelles.">
          <ul>
            {accueil.sujets.map((s) => (
              <li key={s.slug} className="grid gap-x-5 gap-y-1.5 border-t py-3 first:border-t-0 md:grid-cols-[minmax(0,22rem)_1fr] md:items-center">
                <Link href={`/sujets/${encodeURIComponent(s.slug)}`} className="min-w-0 break-words font-semibold text-primary hover:underline">
                  {s.label}
                </Link>
                <div className="flex items-center gap-3 text-sm">
                  <span className="h-6 shrink-0 rounded bg-primary" style={{ width: `${(s.amendements / accueil.sujets[0]!.amendements) * 52}%` }} aria-hidden="true" />
                  <span>
                    <Link href={`/lobbying/citations?sujet=${encodeURIComponent(s.slug)}`} className="hover:text-primary hover:underline">
                      <strong>{nombre(s.amendements)}</strong> amendements
                    </Link>
                    , {nombre(s.organisations)} organisations
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section titre="Ce que cette page montre, et ce qu’elle ne montre pas" id="comment-lire" fond>
        <div className="grid gap-x-10 gap-y-5 md:grid-cols-3">
          <Point titre="Des textes, pas des soupçons">
            Chaque rapprochement renvoie à deux documents publics : la déclaration à la HATVP et l&apos;amendement. Vous pouvez comparer vous-même.
          </Point>
          <Point titre="Un choix automatique">
            Les passages en haut de page sont ceux qu&apos;on lit chez le plus de groupes politiques, un seul par organisation et par domaine. Une organisation souvent citée
            n&apos;est pas forcément plus écoutée.
          </Point>
          <Point titre="Une liste incomplète">
            Les rapprochements sont relus par une IA, sans contrôle humain systématique. Une erreur ?{' '}
            <a href="mailto:contact@clair.vote" className="text-primary hover:underline">
              contact@clair.vote
            </a>
          </Point>
        </div>
        <Link href="/methodologie#lobbying" className="mt-6 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          La méthode en détail
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      </Section>
    </>
  );
}

function Passages({ passages }: { passages: AccueilLobbying['passages'] }) {
  const [choisi, setChoisi] = useState(0);
  const onglets = useRef<Array<HTMLButtonElement | null>>([]);
  const auClavier = (e: KeyboardEvent) => {
    const pas = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!pas) return;
    e.preventDefault();
    const suivant = (choisi + pas + passages.length) % passages.length;
    setChoisi(suivant);
    onglets.current[suivant]?.focus();
  };
  return (
    <div className="mt-6">
      <div role="tablist" aria-label="Passages communs, par domaine" onKeyDown={auClavier} className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
        {passages.map((p, i) => (
          <button
            key={p.fiche}
            ref={(el) => {
              onglets.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`passage-${i}`}
            aria-selected={i === choisi}
            aria-controls={`passage-${i}-texte`}
            tabIndex={i === choisi ? 0 : -1}
            onClick={() => setChoisi(i)}
            className={`min-h-[40px] shrink-0 rounded-full border px-4 text-sm font-medium transition-colors ${
              i === choisi ? 'border-white bg-white text-primary-deep' : 'border-white/40 hover:border-white'
            }`}
          >
            {p.theme?.split(',')[0]}
          </button>
        ))}
      </div>
      {/* Tous dans le HTML servi : seul le choisi se voit. */}
      {passages.map((p, i) => (
        <div key={p.fiche} role="tabpanel" id={`passage-${i}-texte`} aria-labelledby={`passage-${i}`} hidden={i !== choisi}>
          <PassageCommun passage={p} />
        </div>
      ))}
    </div>
  );
}

function Section({ titre, texte, lien, fond, id, children }: { titre: string; texte?: ReactNode; lien?: { href: string; texte: string }; fond?: boolean; id?: string; children: ReactNode }) {
  return (
    <section id={id} className={`scroll-mt-20 py-10 md:py-14 ${fond ? 'bg-muted/50' : ''}`}>
      <div className="container mx-auto px-4">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          {/* La largeur ne se limite que pour laisser sa place au lien. */}
          <div className={lien ? 'max-w-2xl' : ''}>
            <h2 className="text-balance text-2xl font-bold tracking-tight md:text-3xl">{titre}</h2>
            {texte && <p className="mt-2 text-muted-foreground">{texte}</p>}
          </div>
          {lien && (
            <Link href={lien.href} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              {lien.texte}
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          )}
        </div>
        {children}
      </div>
    </section>
  );
}

const Point = ({ titre, children }: { titre: string; children: ReactNode }) => (
  <div>
    <h3 className="mb-1 font-semibold">{titre}</h3>
    <p className="text-muted-foreground">{children}</p>
  </div>
);
