/** Ce qu'il faut d'une prise de parole pour la situer dans le débat. */
export type PriseSituee = {
  articleVise?: string | null;
  amendementsVises?: string[] | null;
  texteNumero?: string | null;
  dossier?: { uid: string; titre: string } | null;
  scrutinIds?: string[];
  ordre?: number | null;
};

/** Passage du débat : prises de parole consécutives sur le même sujet. */
export type Passage<T> = {
  cle: string;
  /** « Article 2 · Amendement n° 512 » ; `null` si le compte rendu ne le dit pas. */
  sousTitre: string | null;
  /** Le texte en discussion, ou son numéro de dépôt. */
  texte: { uid: string | null; titre: string } | null;
  /** Votes de ce passage, dans l'ordre rencontré. */
  scrutinIds: string[];
  /** Point de l'ordre du jour que ce passage ouvre (au changement seulement). */
  ouverture: string | null;
  prises: T[];
};

const libelleArticle = (article: string | null | undefined) => {
  const propre = article?.trim();
  if (!propre) return null;
  return /^(article|après|avant)\b/iu.test(propre) ? propre : `Article ${propre}`;
};

const sousTitreDe = (prise: PriseSituee) => {
  const amendements = prise.amendementsVises ?? [];
  const numeros = amendements.map((numero) => `n° ${numero}`).join(", ");
  const parties = [
    libelleArticle(prise.articleVise),
    amendements.length > 0 ? `Amendement${amendements.length > 1 ? "s" : ""} ${numeros}` : null,
  ].filter((partie) => partie !== null);
  return parties.length > 0 ? parties.join(" · ") : null;
};

const texteDe = (prise: PriseSituee) => {
  if (prise.dossier) return { uid: prise.dossier.uid, titre: prise.dossier.titre };
  return prise.texteNumero ? { uid: null, titre: `Texte n° ${prise.texteNumero}` } : null;
};

/**
 * Découpe une suite de prises de parole en passages de même sujet, dans l'ordre de la séance, et
 * place chaque point de l'ordre du jour en tête du passage qu'il ouvre (reprise de
 * `lib/debats.ts`, apps/web).
 */
export const passagesDuDebat = <T extends PriseSituee>(
  prises: readonly T[],
  points: ReadonlyArray<{ ordre: number; titre: string }> = [],
): Passage<T>[] => {
  const passages: Array<Passage<T> & { sujet: string }> = [];
  for (const prise of prises) {
    const sujet = [
      prise.dossier?.uid ?? prise.texteNumero ?? "",
      prise.articleVise ?? "",
      (prise.amendementsVises ?? []).join(","),
    ].join("|");
    let passage = passages.at(-1);
    if (passage?.sujet !== sujet) {
      passage = {
        cle: `${sujet}#${passages.length}`,
        sujet,
        sousTitre: sousTitreDe(prise),
        texte: texteDe(prise),
        scrutinIds: [],
        ouverture: null,
        prises: [],
      };
      passages.push(passage);
    }
    passage.prises.push(prise);
    for (const id of prise.scrutinIds ?? []) {
      if (!passage.scrutinIds.includes(id)) passage.scrutinIds.push(id);
    }
  }
  const ordonnes = [...points].sort((a, b) => a.ordre - b.ordre);
  let dernier: string | null = null;
  for (const passage of passages) {
    const rang = passage.prises[0]?.ordre;
    if (rang === null || rang === undefined) continue;
    const point = ordonnes.filter((candidat) => candidat.ordre <= rang).at(-1)?.titre ?? null;
    if (point !== null && point !== dernier) {
      passage.ouverture = point;
      dernier = point;
    }
  }
  return passages;
};
