'use client';

import Link from 'next/link';
import { BarChart3, GitCompareArrows, ArrowRight, type LucideIcon } from 'lucide-react';

type Variant = 'parlementaire' | 'groupe' | 'gouvernement' | 'ministre';

interface FicheCompareCalloutProps {
  /**
   * Type de fiche : un parlementaire propose 2 actions (3 s'il a été ministre),
   * un groupe, un gouvernement ou un membre du Gouvernement une seule.
   */
  variant: Variant;
  /** Chambre du parlementaire ou du groupe ; sans objet pour le Gouvernement. */
  chambre?: 'assemblee' | 'senat';
  /** Slug du parlementaire, du groupe, du gouvernement ou du membre, utilisé pour le deep-link + highlight. */
  slug: string;
  /** Slug de membre du Gouvernement d'un parlementaire qui a été ministre : ouvre aussi le comparateur des ministres. */
  ministre?: string | null;
  className?: string;
}

interface CalloutAction {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
}

/**
 * Bloc « Aller plus loin » posé sous les statistiques individuelles d'une fiche.
 * Regroupe les actions de mise en perspective (rang dans le classement, et
 * comparaison tête-à-tête pour les parlementaires) pour rendre /classements
 * découvrable depuis le contexte où l'utilisateur consulte une stat unitaire.
 *
 * Le lien classement ne porte que `highlight=<slug>` : la page /classements
 * résout elle-même le rang (via l'endpoint /parlementaires/:slug/rank) pour
 * sauter sur la bonne page et surligner la ligne.
 */
export function FicheCompareCallout({ variant, chambre = 'assemblee', slug, ministre, className = '' }: FicheCompareCalloutProps) {
  const route = chambre === 'assemblee' ? 'deputes' : 'senateurs';
  const membreLabel = chambre === 'assemblee' ? 'député' : 'sénateur';

  // Les comparateurs du Gouvernement (G5) s'ouvrent, comme ceux des
  // parlementaires, sur leur liste en mode comparaison, cette fiche cochée.
  const comparerMinistre: CalloutAction = {
    href: `/gouvernements/membres?compare=${ministre ?? slug}`,
    icon: GitCompareArrows,
    title: 'Comparer avec un autre ministre',
    description: 'Textes portés, questions reçues, réponses en séance, côte à côte.',
  };

  const duGouvernement: Partial<Record<Variant, CalloutAction[]>> = {
    gouvernement: [
      {
        href: `/gouvernements?compare=${slug}`,
        icon: GitCompareArrows,
        title: 'Comparer avec un autre gouvernement',
        description: 'Composition, textes, 49.3, questions et application des lois, côte à côte.',
      },
    ],
    ministre: [comparerMinistre],
  };

  const actions: CalloutAction[] =
    duGouvernement[variant] ??
    (variant === 'parlementaire'
      ? [
          {
            href: `/classements?tab=parlementaires&chambre=${chambre}&highlight=${slug}`,
            icon: BarChart3,
            title: 'Voir son rang dans le classement',
            description: 'Présence, loyauté, interventions, amendements face aux autres élus.',
          },
          {
            href: `/${route}?compare=${slug}`,
            icon: GitCompareArrows,
            title: `Comparer avec un autre ${membreLabel}`,
            description: 'Mettez deux parcours côte à côte, indicateur par indicateur.',
          },
          ...(ministre ? [comparerMinistre] : []),
        ]
      : [
          {
            href: `/classements?tab=groupes&chambre=${chambre}&highlight=${slug}`,
            icon: BarChart3,
            title: 'Voir son rang dans le classement des groupes',
            description: 'Présence, loyauté et cohésion face aux autres groupes.',
          },
        ]);

  return (
    <section className={`mb-8 rounded-xl border bg-card p-2 ${className}`}>
      <p className="px-2 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Aller plus loin
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        {actions.map(({ href, icon: Icon, title, description }) => (
          <Link
            key={href}
            href={href}
            className="group flex flex-1 items-center gap-3 rounded-lg p-2.5 transition-colors hover:bg-muted"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold transition-colors group-hover:text-primary">{title}</p>
              <p className="text-xs text-muted-foreground">{description}</p>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </Link>
        ))}
      </div>
    </section>
  );
}
