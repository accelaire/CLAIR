// =============================================================================
// Articles de la Constitution expliqués au modèle (#149)
// =============================================================================
//
// Le modèle décrivait de mémoire les articles cités par le titre d'un vote, et
// se trompait : en décembre 2026, 7 des 65 résumés relus qui citent l'article
// 34-1 lui prêtaient un autre objet (« les droits des citoyens à demander des
// informations », « le suivi des finances publiques »…). Il reçoit désormais
// l'explication que le site affiche pour cet article.
//
// Une seule table, celle du site (`apps/web/lib/constitution.json`), copiée
// dans l'image de l'ingestion par son Dockerfile.

import { createHash } from 'node:crypto';
import articles from '../../../../apps/web/lib/constitution.json';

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

/** Dans l'ordre de la Constitution. */
export const ARTICLES_CONSTITUTION: readonly ArticleConstitution[] = articles;

/** Renvoi de `scrutins_renvois.renvois`, tel que `sync-renvois-legi` l'écrit. */
interface RenvoiTitre {
  type?: string;
  nature?: string | null;
  num?: string;
  alinea?: number;
}

export interface TitreAvecRenvois {
  titre: string;
  renvoisLegi: { renvois: unknown; empreinteTitre: string } | null;
}

/** Même empreinte que `empreinteTitre` de `workers/renvois-legi.ts`. */
function empreinte(titre: string): string {
  return createHash('md5').update(titre, 'utf8').digest('hex');
}

/**
 * L'explication d'un article cité : celle de l'alinéa s'il y en a une, de
 * l'article sinon (même règle que la fiche sous le titre).
 */
export function explicationDe(numero: string, alinea?: number): ArticleConstitution | undefined {
  return (alinea !== undefined && ARTICLES_CONSTITUTION.find((a) => a.numero === numero && a.alinea === alinea))
    || ARTICLES_CONSTITUTION.find((a) => a.numero === numero && a.alinea === undefined);
}

/**
 * Articles de la Constitution cités par ces titres et expliqués sur le site,
 * sans doublon, dans l'ordre de la Constitution. Les renvois d'un titre
 * modifié depuis leur calcul sont ignorés.
 */
export function articlesConstitutionCites(titres: TitreAvecRenvois[]): ArticleConstitution[] {
  const cites = new Set<ArticleConstitution>();
  for (const { titre, renvoisLegi } of titres) {
    if (!renvoisLegi || renvoisLegi.empreinteTitre !== empreinte(titre)) continue;
    if (!Array.isArray(renvoisLegi.renvois)) continue;
    for (const r of renvoisLegi.renvois as RenvoiTitre[]) {
      if (r.type !== 'article' || r.nature !== 'CONSTITUTION' || !r.num) continue;
      const explication = explicationDe(r.num, r.alinea);
      if (explication) cites.add(explication);
    }
  }
  return ARTICLES_CONSTITUTION.filter((a) => cites.has(a));
}

/** « Article 49, alinéa 3 », « Article 1er ». */
export function libelleArticle(a: Pick<ArticleConstitution, 'numero' | 'alinea'>): string {
  const n = a.numero === '1' ? '1er' : a.numero;
  return a.alinea === undefined ? `Article ${n}` : `Article ${n}, alinéa ${a.alinea}`;
}

/**
 * Part du hash de contenu : ajoutée seulement si le vote cite un article
 * expliqué, pour ne pas régénérer les autres résumés. L'explication y entre :
 * la corriger sur le site fait réécrire les résumés qui s'en servent.
 */
export function hashConstitution(cites: ArticleConstitution[]): string[] {
  return cites.length === 0
    ? []
    : [`constitution:${cites.map((a) => `${libelleArticle(a)}=${a.explication}`).join('|')}`];
}
