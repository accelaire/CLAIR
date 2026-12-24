import type { RefObject } from 'react';
import { mesurer } from '../../lib/mesure';

// Les onglets des fiches de députés et de sénateurs : votes, interventions,
// amendements, questions au Gouvernement posées et, pour un ministre, reçues,
// ses auditions au Parlement et l'application des lois issues de ses projets,
// puis ses déclarations HATVP.
// La page d'un membre du Gouvernement sans fiche reprend la même barre (`OngletsMembre`).
// Une liste vide n'a pas d'onglet (#129) : la fiche de Sébastien
// Lecornu ouvrait sur « Aucun vote trouvé », ses onze votes étant des scrutins
// où, ministre, il ne pouvait pas voter.

export const ONGLETS_FICHE = ['votes', 'interventions', 'amendements', 'questions', 'questions-recues', 'auditions', 'application', 'declarations'] as const;
export type OngletFiche = (typeof ONGLETS_FICHE)[number];

const LIBELLES: Record<OngletFiche, string> = {
  votes: 'Votes récents',
  interventions: 'Interventions',
  amendements: 'Amendements',
  questions: 'Questions posées',
  'questions-recues': 'Questions reçues',
  auditions: 'Auditions',
  application: 'Ses lois',
  declarations: 'Déclarations HATVP',
};

/** Taille des listes de la fiche (`listes` de l'API). */
export type ListesFiche = Record<Exclude<OngletFiche, 'questions' | 'questions-recues' | 'auditions' | 'application' | 'declarations'>, number> & {
  /** Questions au Gouvernement déposées ; absent d'une réponse mise en cache avant leur ajout. */
  questions?: number;
  /** Amendements dont il est l’auteur, sur les `amendements` déposés ou cosignés. */
  amendementsDeposes?: number;
};

/**
 * Les onglets à montrer, dans l'ordre. Sans `listes` (réponse mise en cache
 * avant leur ajout), tous : mieux vaut un onglet vide qu'une liste cachée.
 */
export function ongletsVisibles(
  listes: ListesFiche | null | undefined,
  questionsRecues = 0,
  loisApplication = 0,
  declarations = 0,
  auditions = 0,
): OngletFiche[] {
  // Questions reçues au Gouvernement : un ministre depuis juin 2017, compté à part (`/gouvernements/membres/:slug/questions`).
  const recues = questionsRecues > 0;
  // Une taille absente (réponse mise en cache avant l'ajout de la liste) garde
  // l'onglet : mieux vaut un onglet vide qu'une liste cachée.
  // Lois issues de ses projets de ministre (`/gouvernements/membres/:slug/application-lois`).
  // Déclarations HATVP : celles que la HATVP liste aujourd'hui (`declarations` de la fiche).
  // Auditions d'un ministre par les organes parlementaires (`/gouvernements/membres/:slug/auditions`).
  return ONGLETS_FICHE.filter((o) =>
    o === 'questions-recues'
      ? recues
      : o === 'auditions'
        ? auditions > 0
        : o === 'application'
          ? loisApplication > 0
          : o === 'declarations'
            ? declarations > 0
            : !listes || listes[o] === undefined || listes[o] > 0,
  );
}

export function BarreOngletsFiche({
  onglets,
  actif,
  choisir,
  barre,
}: {
  onglets: readonly OngletFiche[];
  actif: OngletFiche;
  choisir: (o: OngletFiche) => void;
  barre: RefObject<HTMLDivElement>;
}) {
  return (
    <div ref={barre} className="scroll-mt-20 border-b">
      <nav className="flex gap-8 overflow-x-auto scrollbar-none">
        {onglets.map((o) => (
          <button
            key={o}
            onClick={() => {
              if (o !== actif) mesurer('Onglet de fiche', { onglet: o });
              choisir(o);
            }}
            className={`shrink-0 whitespace-nowrap pb-4 ${
              actif === o ? 'border-b-2 border-primary font-medium text-primary' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {LIBELLES[o]}
          </button>
        ))}
      </nav>
    </div>
  );
}
