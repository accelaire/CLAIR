// Ce qui se lit au début d'un article de Wikipédia, en texte brut (titres de
// section en `== Titre ==`) : de quoi vérifier qu'il parle de la bonne personne.

/** Le texte avant le premier titre. */
export function introduction(article: string): string {
  return article.split(/^={2,6}\s*.+?\s*={2,6}\s*$/m)[0]!.trim();
}

/** Année de « né le 25 janvier 1965 » ou « née en 1965 », cherchée au début de l'article. */
export function anneeDeNaissance(article: string): number | null {
  const m = /(?<![\p{L}])née?s?\s(?:[^.()\d]{0,60}?\s)?(?:le\s+\d{1,2}(?:er)?\s+\p{L}+|en)\s+(\d{4})(?!\d)/iu
    .exec(article.slice(0, 1500).replace(/\u00a0/g, ' '));
  return m ? Number(m[1]) : null;
}
