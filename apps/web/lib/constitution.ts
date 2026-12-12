// =============================================================================
// Articles de la Constitution cités dans les titres des votes (T5, #46)
// =============================================================================
//
// Les titres des scrutins citent la Constitution pour la procédure suivie
// (« la motion de censure déposée en application de l'article 49, alinéa 3, de
// la Constitution ») : 708 titres en décembre 2026, dont 303 pour le 49.3, 113
// pour le 47-1 et 146 pour le 34-1. Le lien Légifrance donne le texte exact ;
// ces explications disent ce qu'il veut dire. Une seule source pour la fiche
// sous le titre d'un scrutin, pour la page /comprendre/scrutin et pour les
// résumés IA des votes qui citent l'article (#149).

import articles from './constitution.json';

export interface ArticleConstitution {
  /** Numéro de l'article (« 49 », « 34-1 »). */
  numero: string;
  /** Alinéa expliqué à part (3 pour le 49.3) ; absent pour l'article entier. */
  alinea?: number;
  /** Ce que règle l'article, en quelques mots. */
  objet: string;
  /** Ce qu'il dit, en français courant. */
  explication: string;
}

/**
 * Dans l'ordre de la Constitution, celui de /comprendre/scrutin. Le JSON est
 * aussi lu par l'ingestion, qui donne ces explications au modèle quand un vote
 * cite l'article (#149) : une explication corrigée ici l'est aussi là-bas.
 */
export const ARTICLES_CONSTITUTION: readonly ArticleConstitution[] = articles;

/** L'explication d'un article cité : celle de l'alinéa s'il y en a une, de l'article sinon. */
export function articleConstitution(numero: string, alinea: number | null): ArticleConstitution | null {
  return (alinea !== null && ARTICLES_CONSTITUTION.find((a) => a.numero === numero && a.alinea === alinea))
    || ARTICLES_CONSTITUTION.find((a) => a.numero === numero && a.alinea === undefined)
    || null;
}

/** Ancre d'une explication sur /comprendre/scrutin (« constitution-49-alinea-3 »). */
export function ancreArticleConstitution(a: Pick<ArticleConstitution, 'numero' | 'alinea'>): string {
  return `constitution-${a.numero}${a.alinea === undefined ? '' : `-alinea-${a.alinea}`}`;
}

/** « Article 49, alinéa 3 », « Article 1er ». */
export function libelleArticle(numero: string, alinea: number | null = null): string {
  const n = numero === '1' ? '1er' : numero;
  return alinea === null ? `Article ${n}` : `Article ${n}, alinéa ${alinea}`;
}
