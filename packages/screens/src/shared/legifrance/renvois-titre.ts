import type { RenvoiTitre } from "@clair/data";
import {
  ARTICLES_CONSTITUTION,
  type ArticleConstitution,
  libelleConstitution,
} from "../../comprendre-article/articles/constitution.ts";

/**
 * Articles et textes de loi cités dans le titre d'un scrutin (reprise de `lib/renvois-titre.ts` et
 * `lib/constitution.ts`, apps/web).
 */

/** Passage du titre : du texte, ou une référence (un ou plusieurs renvois). */
export type SegmentTitre =
  { texte: string; renvois?: undefined } | { texte: string; renvois: RenvoiTitre[]; cle: string };

/** Entre deux articles d'une énumération : « articles 73 et 74 », « articles 34-1, 39 et 44 ». */
const ENTRE_ENUMERES = /^\s*(?:,|et|ou|,\s*et)\s*$/u;

type Groupe = { renvois: RenvoiTitre[]; debut: number; fin: number; dernier: RenvoiTitre };

/**
 * Découpe le titre en passages. Les articles d'une même énumération ne font qu'un passage : seul,
 * « 74 » serait une cible de deux caractères sous le doigt. Un renvoi qui sort du titre ou en
 * chevauche un autre est ignoré.
 */
export const segmenterTitre = (
  titre: string,
  renvois: readonly RenvoiTitre[] = [],
): SegmentTitre[] => {
  const groupes: Groupe[] = [];
  let curseur = 0;
  for (const renvoi of [...renvois].sort((a, b) => a.debut - b.debut)) {
    if (renvoi.debut < curseur || renvoi.fin <= renvoi.debut || renvoi.fin > titre.length) continue;
    const groupe = groupes.at(-1);
    if (
      groupe?.dernier.type === "article" &&
      renvoi.type === "article" &&
      groupe.dernier.texte === renvoi.texte &&
      ENTRE_ENUMERES.test(titre.slice(groupe.fin, renvoi.debut))
    ) {
      groupe.renvois.push(renvoi);
      groupe.dernier = renvoi;
      groupe.fin = renvoi.fin;
    } else {
      groupes.push({
        renvois: [renvoi],
        debut: renvoi.debut,
        fin: renvoi.fin,
        dernier: renvoi,
      });
    }
    curseur = renvoi.fin;
  }

  const segments: SegmentTitre[] = [];
  curseur = 0;
  for (const { renvois: cites, debut, fin } of groupes) {
    if (debut > curseur) segments.push({ texte: titre.slice(curseur, debut) });
    segments.push({ texte: titre.slice(debut, fin), renvois: cites, cle: `${debut}-${fin}` });
    curseur = fin;
  }
  if (curseur < titre.length) segments.push({ texte: titre.slice(curseur) });
  return segments;
};

/** L'explication d'un article : celle de l'alinéa s'il y en a une, de l'article sinon. */
export const articleConstitution = (
  numero: string,
  alinea: number | null,
): ArticleConstitution | null =>
  ARTICLES_CONSTITUTION.find(
    (a) => alinea !== null && a.numero === numero && a.alinea === alinea,
  ) ??
  ARTICLES_CONSTITUTION.find((a) => a.numero === numero && a.alinea === undefined) ??
  null;

/** Ce que la fiche d'un renvoi affiche. */
export type FicheRenvoi = {
  /** « Article 49, alinéa 3, de la Constitution », « Loi n° 75-17 du 17 janvier 1975 relative à… » */
  titre: string;
  /** L'explication, pour un article de la Constitution qui en a une. */
  constitution: ArticleConstitution | null;
};

export const ficheDuRenvoi = (r: RenvoiTitre): FicheRenvoi => {
  const constitution = r.nature === "CONSTITUTION";
  if (r.type !== "article" || !r.numero) {
    return {
      titre: r.intitule ?? (constitution ? "Constitution du 4 octobre 1958" : "Texte cité"),
      constitution: null,
    };
  }
  const article = libelleConstitution({ numero: r.numero, alinea: r.alinea ?? undefined });
  if (constitution) {
    return {
      titre: `${article}${r.alinea !== null ? "," : ""} de la Constitution`,
      constitution: articleConstitution(r.numero, r.alinea),
    };
  }
  return { titre: r.intitule ? `${article} · ${r.intitule}` : article, constitution: null };
};
