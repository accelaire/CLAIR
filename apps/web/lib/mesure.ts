// Événements envoyés à la mesure d'audience (Plausible), en plus des pages vues.
// Tout ce que le site envoie est listé ici, et décrit sur /confidentialite :
// ajouter un événement ou une propriété, c'est mettre la page à jour.
//
// Jamais de texte saisi par le visiteur (recherche, retour) dans une propriété :
// il peut contenir un nom ou une adresse. L'adresse de la page part avec chaque
// envoi, `?q=` compris, mais Plausible n'en enregistre que le chemin. Pas d'événement non plus à l'envoi d'un retour, dont
// la page et le déclencheur sont déjà en base : son heure permettrait de
// rapprocher une visite anonyme de l'email laissé dans le formulaire.

export type IssueRecherche = 'avec' | 'approchant' | 'sans';

interface Evenements {
  /** Un onglet choisi sur une fiche de parlementaire ou de ministre. La page dit laquelle. */
  'Onglet de fiche': { onglet: string };
  /** Une recherche aboutie : des résultats, des noms approchants, ou rien. Sans les mots tapés. */
  Recherche: { resultat: IssueRecherche };
  /** Un résultat ouvert : sa catégorie, et s'il était le « meilleur résultat ». */
  'Résultat de recherche': { categorie: string; place: 'meilleur' | 'liste' };
  /** Le site a invité à donner son avis : rapporté aux retours reçus, le taux de réponse. */
  'Invitation à donner son avis': Record<string, never>;
}

interface Options {
  props?: Record<string, string>;
  interactive?: boolean;
}

type Plausible = ((nom: string, options?: Options) => void) & { q?: unknown[] };

declare global {
  interface Window {
    plausible?: Plausible;
  }
}

/**
 * Envoie un événement. Sans effet si aucune mesure n'est configurée (instance
 * tierce, développement) ; un événement parti avant le chargement du script
 * attend dans `plausible.q`, que le script vide en démarrant.
 *
 * `interactive: false` : ces événements ne comptent pas dans le taux de rebond,
 * qui reste comparable à celui d'avant leur ajout.
 */
export function mesurer<E extends keyof Evenements>(nom: E, props: Evenements[E]): void {
  if (typeof window === 'undefined' || !process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN) return;
  if (!window.plausible) {
    const file: Plausible = (...args) => {
      (file.q ??= []).push(args);
    };
    window.plausible = file;
  }
  window.plausible(nom, { props, interactive: false });
}

/** L'issue d'une recherche, d'après la réponse de `/search`. */
export function issueRecherche(meta: { counts: { total: number }; approximatif: boolean }): IssueRecherche {
  if (meta.counts.total === 0) return 'sans';
  return meta.approximatif ? 'approchant' : 'avec';
}
