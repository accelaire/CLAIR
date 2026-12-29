import type { PrismaClient } from '@prisma/client';
import type { MandatLocalServi } from './mandats-locaux';

// =============================================================================
// Le parcours et les textes déposés d'un parlementaire, pour sa fiche
// =============================================================================
//
// `parcours` : études, métiers, engagements et anciens mandats locaux, relevés
// dans son article Wikipédia par `sync-parcours` ; un fait n'est gardé que si
// l'article le prouve mot pour mot. `textesDeposes` : ses propositions de loi et
// de résolution, sans IA (`sync-auteurs-textes`).
// =============================================================================

export const DEFINITION_FICHE =
  '`parcours` : études, métiers, engagements et anciens mandats locaux relevés par un modèle de langage dans son article ' +
  'Wikipédia (`source`), chaque fait étant vérifié mot pour mot dans l’article ; `null` sans article. `termine` signale un ' +
  'fait fini même quand l’année de fin est inconnue. `textesDeposes` : ses propositions de loi et de résolution comme ' +
  'premier auteur, les cinq plus récentes, un texte redéposé n’y comptant qu’une fois.';

export interface FaitServi {
  /** 'formation' | 'profession' | 'engagement' | 'parti' | 'mandat_local' | 'fonction' | 'candidature' */
  type: string;
  texte: string;
  debut: number | null;
  fin: number | null;
  termine: boolean;
}

export interface TexteDepose {
  uid: string;
  titre: string;
  titreCourt: string | null;
  procedureLibelle: string | null;
  /** 'proposition_loi' | 'proposition_resolution' */
  nature: string;
  dateDepot: string;
  etat: string | null;
}

const nu = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").toLowerCase();

/** Les textes servis ; le total compte ceux qui ne le sont pas. */
const TEXTES_SERVIS = 5;

/**
 * Un mandat local que l'article ne dit pas fini, et que le répertoire donne en
 * cours au même endroit, est déjà dans le bloc des mandats.
 */
export function dejaDansLesMandats(fait: FaitServi, mandats: readonly Pick<MandatLocalServi, 'lieu' | 'libelle'>[]): boolean {
  if (fait.type !== 'mandat_local' || fait.termine || fait.fin !== null) return false;
  const texte = nu(fait.texte);
  return mandats.some((m) => {
    const mots = nu(m.lieu ?? m.libelle).match(/[a-z]{4,}/g) ?? [];
    return mots.length > 0 && mots.every((mot) => texte.includes(mot));
  });
}

export async function parcoursDuParlementaire(
  prisma: Pick<PrismaClient, 'parcoursParlementaire'>,
  parlementaireId: string,
  mandatsLocaux: readonly MandatLocalServi[],
): Promise<{ source: { nom: string; url: string; licence: string }; verifieLe: string; faits: FaitServi[] } | null> {
  const p = await prisma.parcoursParlementaire.findUnique({ where: { parlementaireId }, select: { faits: true, articleUrl: true, verifieLe: true } });
  if (!p || !Array.isArray(p.faits)) return null;
  const faits = (p.faits as unknown as FaitServi[])
    // Sans les phrases de preuve : l'article est en lien.
    .map(({ type, texte, debut, fin, termine }) => ({ type, texte, debut, fin, termine }))
    .filter((f) => !dejaDansLesMandats(f, mandatsLocaux));
  if (faits.length === 0) return null;
  return {
    source: { nom: 'Wikipédia', url: p.articleUrl, licence: 'CC BY-SA 4.0' },
    verifieLe: p.verifieLe.toISOString().slice(0, 10),
    faits,
  };
}

export async function textesDeposesDuParlementaire(
  prisma: Pick<PrismaClient, 'dossierAuteur'>,
  parlementaireId: string,
): Promise<{ total: number; textes: TexteDepose[] }> {
  const lignes = await prisma.dossierAuteur.findMany({
    where: { parlementaireId },
    select: {
      nature: true,
      dateDepot: true,
      dossier: { select: { uid: true, titre: true, titreCourt: true, procedureLibelle: true, etat: true } },
    },
    orderBy: [{ dateDepot: 'desc' }, { dossierId: 'asc' }],
  });
  // Un texte redéposé garde son titre, souvent à une législature d'écart : le plus récent suffit.
  const vus = new Set<string>();
  const textes = lignes
    .filter(({ dossier }) => {
      const cle = nu(dossier.titre).replace(/[^a-z0-9]+/g, ' ').trim();
      return !vus.has(cle) && vus.add(cle);
    })
    .map(({ nature, dateDepot, dossier }) => ({ ...dossier, nature, dateDepot: dateDepot.toISOString().slice(0, 10) }));
  return { total: textes.length, textes: textes.slice(0, TEXTES_SERVIS) };
}
