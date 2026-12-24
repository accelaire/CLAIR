import Link from 'next/link';
import { ArrowRight, BarChart3 } from 'lucide-react';
import resume from '@/app/sondages/resume.json';

const nombre = (v: number, decimales = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
const ECHELLE = 40;

/**
 * Encart de l'accueil, sous l'agenda, sur le modèle de celui des résultats des
 * sénatoriales. Il lit un extrait (`resume.json`) : les enquêtes complètes ne
 * sont chargées que par la page des sondages.
 */
export function EncartSondages() {
  const chiffres = [
    { valeur: nombre(resume.enquetes), libelle: 'enquêtes depuis septembre' },
    { valeur: nombre(resume.instituts), libelle: 'instituts suivis' },
    { valeur: `J-${resume.distance}`, libelle: 'avant le premier tour' },
    { valeur: `${nombre(resume.ecart2022, 1)} pts`, libelle: 'd’écart avec le résultat en 2022, à la même distance' },
  ];

  return (
    <section aria-labelledby="encart-sondages-titre" className="mt-10 overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="grid md:grid-cols-5">
        <div className="relative p-6 md:col-span-3 md:p-8">
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/[0.07] via-transparent to-transparent" />
          <div className="relative">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/5 px-2.5 py-1 text-xs font-semibold text-primary">
              <BarChart3 className="h-3.5 w-3.5" aria-hidden />
              Présidentielle 2027
            </span>
            <h3 id="encart-sondages-titre" className="mt-4 text-2xl font-bold tracking-tight md:text-3xl">
              Que valent les sondages ?
            </h3>
            <p className="mt-2 max-w-xl text-muted-foreground">
              La moyenne des instituts selon les candidats en lice, chaque enquête avec sa notice officielle, et ce que donnait le même calcul en 2022.
            </p>
            <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {chiffres.map((c) => (
                <div key={c.libelle} className="flex flex-col-reverse justify-end rounded-xl border bg-background/70 p-3 backdrop-blur-sm">
                  <dt className="mt-0.5 text-xs leading-snug text-muted-foreground">{c.libelle}</dt>
                  <dd className="text-2xl font-bold tabular-nums">{c.valeur}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/sondages"
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                Voir les sondages
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link
                href="/sondages#fiabilite"
                className="inline-flex items-center gap-2 rounded-lg border bg-background px-5 py-2.5 text-sm font-medium transition-colors hover:bg-accent"
              >
                Leur fiabilité en 2022
              </Link>
            </div>
          </div>
        </div>

        <figure className="flex flex-col justify-center gap-3 border-t bg-muted/30 p-6 md:col-span-2 md:border-l md:border-t-0 md:p-8">
          <figcaption className="text-sm font-medium">
            Moyenne de {resume.scenario.instituts} instituts
            <span className="block text-xs font-normal text-muted-foreground">Si {resume.scenario.presents.join(', ')} se présentent tous</span>
          </figcaption>
          <ul className="space-y-2.5">
            {resume.lignes.map((l) => (
              <li key={l.candidat}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate">{l.nom}</span>
                  <span className="font-semibold tabular-nums">{nombre(l.moyenne, 1)} %</span>
                </div>
                <div className="relative mt-1 h-2 rounded-full bg-muted" aria-hidden>
                  <div
                    className="absolute h-2 rounded-full bg-primary/40"
                    style={{ left: `${(100 * l.min) / ECHELLE}%`, width: `${(100 * (l.max - l.min)) / ECHELLE}%` }}
                  />
                  <div className="absolute -top-0.5 h-3 w-0.5 -translate-x-1/2 bg-foreground" style={{ left: `${(100 * l.moyenne) / ECHELLE}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Bande : du plus bas au plus haut des instituts. Trait : la moyenne.</p>
        </figure>
      </div>
    </section>
  );
}
