// =============================================================================
// Titre d'un scrutin : les articles et textes de loi qu'il cite (T5, #46)
// =============================================================================

import { articleConstitution, libelleArticle, type ArticleConstitution } from './constitution';
import type { RenvoiDroit } from './texte-amendement';

/** Renvoi du titre d'un scrutin, tel que l'API le sert (`renvoisTitre`). */
export interface RenvoiTitre extends RenvoiDroit {
  /** Numéro de l'article cité (« 49 », « 34-1 »). */
  numero: string | null;
  /** Alinéa cité (3 pour « article 49, alinéa 3 »). */
  alinea: number | null;
  /** Intitulé du texte cité, d'après la base LEGI. */
  intitule: string | null;
}

/** Un passage du titre : du texte, ou une référence (un ou plusieurs renvois). */
export type SegmentTitre =
  | { texte: string; renvois?: undefined }
  | { texte: string; renvois: RenvoiTitre[]; cle: string };

/** Ce que la fiche d'un renvoi affiche. */
export interface FicheRenvoi {
  /** « Article 49, alinéa 3 de la Constitution », « Loi n° 75-17 du 17 janvier 1975 relative à… » */
  titre: string;
  /** L'explication, pour un article de la Constitution qui en a une. */
  constitution: ArticleConstitution | null;
  url: string;
}

/** Entre deux articles d'une énumération : « articles 73 et 74 », « articles 34-1, 39 et 44 ». */
const ENTRE_ENUMERES = /^\s*(?:,|et|ou|,\s*et)\s*$/u;

/**
 * Découpe le titre en passages. Les articles d'une même énumération
 * (« articles 73 et 74 de la Constitution ») ne font qu'un passage : souligné
 * seul, « 74 » serait une cible de deux caractères sous le doigt. Un renvoi
 * qui sort du titre ou en chevauche un autre est ignoré.
 */
export function segmenterTitre(titre: string, renvois: RenvoiTitre[] = []): SegmentTitre[] {
  const groupes: RenvoiTitre[][] = [];
  let curseur = 0;
  for (const r of [...renvois].sort((a, b) => a.debut - b.debut)) {
    if (r.debut < curseur || r.fin <= r.debut || r.fin > titre.length) continue;
    const dernier = groupes.at(-1)?.at(-1);
    if (
      dernier && dernier.type === 'article' && r.type === 'article' && dernier.texte === r.texte
      && ENTRE_ENUMERES.test(titre.slice(dernier.fin, r.debut))
    ) {
      groupes.at(-1)!.push(r);
    } else {
      groupes.push([r]);
    }
    curseur = r.fin;
  }

  const segments: SegmentTitre[] = [];
  curseur = 0;
  for (const g of groupes) {
    const debut = g[0]!.debut;
    const fin = g.at(-1)!.fin;
    if (debut > curseur) segments.push({ texte: titre.slice(curseur, debut) });
    segments.push({ texte: titre.slice(debut, fin), renvois: g, cle: `${debut}-${fin}` });
    curseur = fin;
  }
  if (curseur < titre.length) segments.push({ texte: titre.slice(curseur) });
  return segments;
}

/** La fiche d'un renvoi : son libellé, l'explication de la Constitution s'il y a lieu, le lien. */
export function ficheDuRenvoi(r: RenvoiTitre): FicheRenvoi {
  const constitution = r.nature === 'CONSTITUTION';
  if (r.type === 'article' && r.numero) {
    const article = libelleArticle(r.numero, r.alinea);
    return {
      titre: constitution ? `${article}${r.alinea !== null ? ',' : ''} de la Constitution` : r.intitule ? `${article} · ${r.intitule}` : article,
      constitution: constitution ? articleConstitution(r.numero, r.alinea) : null,
      url: r.url,
    };
  }
  return { titre: r.intitule ?? (constitution ? 'Constitution du 4 octobre 1958' : 'Texte cité'), constitution: null, url: r.url };
}
