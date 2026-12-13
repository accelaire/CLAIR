// =============================================================================
// Renvois au droit en vigueur dans le dispositif des amendements (T5, #46)
// =============================================================================
//
// L'ingestion repère dans le dispositif d'un amendement et dans son exposé
// sommaire les articles et textes de loi cités et les rattache à l'index de la
// base LEGI (`amendements_renvois`, services/ingestion/src/workers/renvois-legi.ts).
// Ici, ces renvois deviennent des liens Légifrance, en positions dans le texte
// tel que l'API le renvoie.

import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';

const LEGIFRANCE = 'https://www.legifrance.gouv.fr';

/** Un renvoi tel que l'ingestion l'écrit dans `amendements_renvois.renvois` ou `scrutins_renvois.renvois`. */
interface RenvoiStocke {
  debut: number;
  fin: number;
  type: 'article' | 'texte';
  article?: string;
  cid: string;
  nature: string | null;
  /** Titres des scrutins seulement. */
  num?: string;
  alinea?: number;
}

/** Un renvoi tel que l'API le renvoie. */
export interface RenvoiDroit {
  /** Positions dans le texte qui le porte (`dispositif` ou `exposeSommaire`), en unités de code UTF-16 (`String#slice`). */
  debut: number;
  fin: number;
  type: 'article' | 'texte';
  /** Identifiant Légifrance de la version de l'article citée (LEGIARTI). */
  article: string | null;
  /** Identifiant Légifrance du texte : LEGITEXT d'un code, JORFTEXT d'un texte paru au JO. */
  texte: string;
  /** Nature du texte (CODE, LOI, ORDONNANCE, DECRET, CONSTITUTION…), si l'index la connaît. */
  nature: string | null;
  url: string;
}

/**
 * Champs à ajouter au `select` d'un amendement pour en calculer les renvois.
 * `updatedAt` sert à reconnaître un calcul antérieur à la dernière
 * modification ; `avecRenvois` le retire de la réponse.
 */
export const RENVOIS_SELECT = {
  dispositif: true,
  exposeSommaire: true,
  dateDepot: true,
  updatedAt: true,
  renvoisLegi: { select: { renvois: true, renvoisExpose: true, calculeLe: true } },
} satisfies Prisma.AmendementSelect;

const ARTICLE = /^LEGIARTI\d{12}$/;
const TEXTE = /^(?:LEGITEXT|JORFTEXT)\d{12}$/;

/**
 * Adresse Légifrance d'un renvoi, dans la version en vigueur au dépôt de
 * l'amendement : celle que l'ingestion a retenue. Sans la date, Légifrance
 * montre la version d'aujourd'hui, même sous l'identifiant d'une version
 * ancienne (vérifié le 11/11/2026 sur l'article 793 bis du CGI, LEGIARTI000046868402).
 * Les codes et les autres textes n'ont pas le même chemin.
 */
export function urlLegifrance(
  r: Pick<RenvoiStocke, 'type' | 'article' | 'cid' | 'nature'>,
  dateDepot: Date | null,
): string | null {
  const date = dateDepot ? `/${dateDepot.toISOString().slice(0, 10)}` : '';
  const chemin = r.nature === 'CODE' ? 'codes' : 'loda';
  if (r.type === 'article') {
    return r.article && ARTICLE.test(r.article) ? `${LEGIFRANCE}/${chemin}/article_lc/${r.article}${date}` : null;
  }
  if (!TEXTE.test(r.cid)) return null;
  return r.nature === 'CODE' && r.cid.startsWith('LEGITEXT')
    ? `${LEGIFRANCE}/codes/texte_lc/${r.cid}${date}`
    : `${LEGIFRANCE}/loda/id/${r.cid}${date}`;
}

function estRenvoiStocke(r: unknown): r is RenvoiStocke {
  if (!r || typeof r !== 'object') return false;
  const o = r as Record<string, unknown>;
  return Number.isInteger(o.debut) && Number.isInteger(o.fin)
    && (o.type === 'article' || o.type === 'texte') && typeof o.cid === 'string';
}

/**
 * Renvois d'un texte de l'amendement (dispositif ou exposé), prêts à servir.
 * Ceux qui ne tombent plus dans le texte (raccourci ou effacé depuis le
 * calcul) sont écartés, comme ceux qui se chevauchent ou dont l'adresse ne
 * peut pas être construite : un lien faux est pire qu'un lien absent.
 */
export function renvoisDuTexte(
  texte: string | null,
  dateDepot: Date | null,
  stockes: unknown,
): RenvoiDroit[] {
  if (!texte || !Array.isArray(stockes)) return [];
  const renvois: RenvoiDroit[] = [];
  let finPrecedente = 0;
  for (const r of [...stockes].filter(estRenvoiStocke).sort((a, b) => a.debut - b.debut)) {
    if (r.debut < finPrecedente || r.fin <= r.debut || r.fin > texte.length) continue;
    const url = urlLegifrance(r, dateDepot);
    if (!url) continue;
    renvois.push({
      debut: r.debut,
      fin: r.fin,
      type: r.type,
      article: r.type === 'article' ? r.article ?? null : null,
      texte: r.cid,
      nature: r.nature ?? null,
      url,
    });
    finPrecedente = r.fin;
  }
  return renvois;
}

/**
 * Remplace la relation `renvoisLegi` d'un amendement lu avec `RENVOIS_SELECT`
 * par ses renvois servis : `renvois` dans le dispositif, `renvoisExpose` dans
 * l'exposé sommaire (tableaux vides sans calcul ou sans renvoi).
 *
 * Un calcul antérieur à la dernière modification de l'amendement n'est pas
 * servi : le dispositif a pu changer, et les positions avec lui. L'étape des
 * renvois suit celle des amendements dans le batch de la nuit, et aucune étape
 * suivante n'écrit dans `amendements` : l'écart dure le temps du recalcul, ou
 * jusqu'à la nuit suivante si l'étape a échoué.
 */
export function avecRenvois<T extends {
  dispositif: string | null;
  exposeSommaire: string | null;
  dateDepot: Date | null;
  updatedAt: Date;
  renvoisLegi: { renvois: unknown; renvoisExpose: unknown; calculeLe: Date } | null;
}>(amendement: T): Omit<T, 'renvoisLegi' | 'updatedAt'> & {
  renvois: RenvoiDroit[];
  renvoisExpose: RenvoiDroit[];
} {
  const { renvoisLegi, updatedAt, ...reste } = amendement;
  if (renvoisLegi == null || renvoisLegi.calculeLe < updatedAt) return { ...reste, renvois: [], renvoisExpose: [] };
  const { dispositif, exposeSommaire, dateDepot } = amendement;
  return {
    ...reste,
    renvois: renvoisDuTexte(dispositif, dateDepot, renvoisLegi.renvois),
    renvoisExpose: renvoisDuTexte(exposeSommaire, dateDepot, renvoisLegi.renvoisExpose),
  };
}

// =============================================================================
// Titre des scrutins
// =============================================================================

/** Un renvoi du titre d'un scrutin, tel que l'API le renvoie. */
export interface RenvoiTitre extends RenvoiDroit {
  /** Numéro de l'article cité (« 49 », « 34-1 »). */
  numero: string | null;
  /** Alinéa cité (3 pour « article 49, alinéa 3 »). */
  alinea: number | null;
  /** Intitulé du texte cité, d'après la base LEGI (« Loi n° 75-17 du 17 janvier 1975 relative à… »). */
  intitule: string | null;
}

/**
 * Intitulé LEGI lisible : la DILA écrit la nature en capitales (« LOI n° … »,
 * « LOI ORGANIQUE n° … ») et suffixe parfois un renvoi de note (« (1) »).
 */
export function intituleLisible(titre: string): string {
  const sansNote = titre.replace(/\s*\(\d+\)\s*$/u, '').trim();
  return sansNote.replace(/^[A-ZÀ-Ý]+(?: [A-ZÀ-Ý]+)*(?= )/u, (nature) => nature.charAt(0) + nature.slice(1).toLowerCase());
}

/**
 * Renvois du titre d'un scrutin, prêts à servir, avec l'intitulé des textes
 * cités (une requête sur l'index LEGI, la version en vigueur le jour du vote).
 * Des renvois calculés sur un autre titre (corrigé par la source depuis) ne
 * sont pas servis : l'empreinte du titre lu doit être celle du titre actuel.
 */
export async function renvoisDuTitre(
  prisma: PrismaClient,
  scrutin: { titre: string; date: Date; renvoisLegi: { renvois: unknown; empreinteTitre: string } | null },
): Promise<RenvoiTitre[]> {
  const { titre, date, renvoisLegi } = scrutin;
  if (!renvoisLegi || renvoisLegi.empreinteTitre !== createHash('md5').update(titre, 'utf8').digest('hex')) return [];
  const renvois = renvoisDuTexte(titre, date, renvoisLegi.renvois);
  if (renvois.length === 0) return [];
  const stockes = new Map(
    (renvoisLegi.renvois as unknown[]).filter(estRenvoiStocke).map((r) => [`${r.debut}:${r.fin}`, r]),
  );
  const cids = [...new Set(renvois.map((r) => r.texte))];
  const jour = date.toISOString().slice(0, 10);
  const intitules = await prisma.$queryRaw<Array<{ cid: string; titre: string }>>`
    SELECT DISTINCT ON (cid) cid, titre FROM legi_textes
    WHERE cid = ANY(${cids}::text[]) AND titre <> ''
    ORDER BY cid, (date_debut IS NULL OR date_debut <= ${jour}::date) DESC, date_debut DESC NULLS LAST`;
  const intituleParCid = new Map(intitules.map((i) => [i.cid, intituleLisible(i.titre)]));
  return renvois.map((r) => {
    const stocke = stockes.get(`${r.debut}:${r.fin}`);
    return {
      ...r,
      numero: r.type === 'article' && typeof stocke?.num === 'string' ? stocke.num : null,
      alinea: r.type === 'article' && Number.isInteger(stocke?.alinea) ? stocke!.alinea! : null,
      intitule: intituleParCid.get(r.texte) ?? null,
    };
  });
}

// =============================================================================
// Résumés IA (#149)
// =============================================================================

export type ChampResume = 'resume' | 'enjeux';

/**
 * Renvois des résumés IA d'une entité, par champ, prêts à servir. L'ingestion
 * n'y a gardé que les références que la source du résumé cite aussi
 * (`resumes_renvois`). Les liens mènent à la version en vigueur à la date de
 * référence : celle du vote pour un scrutin, de la génération du résumé pour
 * un dossier ou un sujet. Des renvois calculés sur un autre texte (résumé
 * réécrit depuis) ne sont pas servis : tableau vide jusqu'au calcul suivant.
 */
export async function renvoisDesResumes<C extends ChampResume>(
  prisma: PrismaClient,
  entite: 'scrutin' | 'dossier' | 'sujet',
  entiteId: string,
  textes: Record<C, string | null>,
): Promise<Record<C, RenvoiDroit[]>> {
  const champs = Object.keys(textes) as C[];
  const vides = Object.fromEntries(champs.map((c) => [c, []])) as unknown as Record<C, RenvoiDroit[]>;
  if (champs.every((c) => !textes[c])) return vides;
  const lignes = await prisma.resumeRenvois.findMany({
    where: { entite, entiteId, champ: { in: champs } },
    select: { champ: true, renvois: true, empreinte: true, dateReference: true },
  });
  const resultat = { ...vides };
  for (const l of lignes) {
    const champ = l.champ as C;
    const texte = textes[champ];
    if (!texte || l.empreinte !== createHash('md5').update(texte, 'utf8').digest('hex')) continue;
    resultat[champ] = renvoisDuTexte(texte, l.dateReference, l.renvois);
  }
  return resultat;
}
