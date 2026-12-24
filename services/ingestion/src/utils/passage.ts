/**
 * Retrouver un passage dans un texte, aux espaces, à la casse, aux accents, à
 * la ponctuation et aux entités `&amp;` près : l'Assemblée et la HATVP
 * republient le même texte avec d'autres espaces insécables ou apostrophes.
 */

const MOT = /[\p{L}\p{N}]+/gu;

/** Les mots du texte, sans accents ni casse, séparés et bordés d'une espace. */
export function suiteDeMots(texte: string): string {
  const plat = texte.replace(/&amp;/g, '&').normalize('NFKD').replace(/\p{Mn}/gu, '').toLowerCase();
  return ` ${(plat.match(MOT) ?? []).join(' ')} `;
}

export function contientPassage(texte: string | null | undefined, passage: string): boolean {
  const cherche = suiteDeMots(passage);
  return cherche.trim() !== '' && suiteDeMots(texte ?? '').includes(cherche);
}

/** Le passage tel que le texte l'écrit (« Prom’Haies »), ou `null`. */
export function telQuEcrit(texte: string, passage: string): string | null {
  const mots = passage.match(MOT) ?? [];
  if (mots.length === 0) return null;
  // Les lettres seules sont comparées, pas ce qui les sépare.
  const motif = new RegExp(`(?<![\\p{L}\\p{N}])${mots.join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`, 'iu');
  return motif.exec(texte)?.[0] ?? null;
}
