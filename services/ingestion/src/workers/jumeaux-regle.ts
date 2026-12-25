// =============================================================================
// Amendements de même texte : la règle, sans base ni réseau
// =============================================================================
//
// Un amendement qui ne cite personne peut avoir un jumeau qui cite sa source. Le
// fait porte sur le jumeau : même texte, pas forcément même origine.
//
//   copie     même dispositif et exposés presque identiques ; ou identiques aux
//             yeux de la chambre, avec des exposés encore plus proches
//   mesure    même dispositif d'au moins 25 mots, exposé réécrit
//   officiel  discutés comme identiques, écriture un peu différente
//
// Le reste est banal et ne donne rien : « Supprimer cet article », cent auteurs
// l'écrivent pour cent raisons. Toute modification change les jumeaux publiés :
// incrémenter METHODE_JUMEAUX.
// =============================================================================

import { createHash } from 'crypto';

/** Version de la règle, écrite sur chaque jumeau qu'elle crée ou change. */
export const METHODE_JUMEAUX = 'jumeaux-v1';

/** En dessous, un dispositif identique ne prouve rien. */
const MOTS_PROPRES_A_UNE_MESURE = 25;
const SUITE = 5;
const RECOUVREMENT = { copie: 0.6, copieOfficielle: 0.8, officiel: 0.3 } as const;

export type Niveau = 'copie' | 'mesure' | 'officiel';

const mots = (texte: string | null): string[] =>
  (texte ?? '').toLowerCase().replaceAll('œ', 'oe').normalize('NFD').replace(/\p{M}/gu, '').match(/[a-z0-9]+/g) ?? [];

/** Ce qu'on garde d'un amendement pour lui chercher des jumeaux. */
export interface FicheJumeau {
  id: string;
  /** Condensé du dispositif, à la casse, aux accents et à la ponctuation près. */
  dispositif: string;
  mots: number;
  /** Où un même dispositif vaut le même texte : le dossier, ou le texte discuté faute de dossier. */
  dossier: string;
  /** Amendements que la chambre déclare identiques et met aux voix ensemble. */
  identiques: string | null;
}

export function ficheJumeau(a: {
  id: string;
  chambre: string;
  texteRef: string | null;
  dossierId: string | null;
  idDiscussionIdentique: string | null;
  dispositif: string | null;
}): FicheJumeau {
  const m = mots(a.dispositif);
  const texte = `${a.chambre}|${a.texteRef ?? ''}`;
  return {
    id: a.id,
    dispositif: createHash('sha1').update(m.join(' ')).digest('base64'),
    mots: m.length,
    dossier: a.dossierId ?? texte,
    identiques: a.idDiscussionIdentique ? `${texte}|${a.idDiscussionIdentique}` : null,
  };
}

/** Les suites de 5 mots d'un exposé. */
export function suitesDe(expose: string | null): Set<string> {
  const m = mots(expose);
  const suites = new Set<string>();
  for (let i = 0; i + SUITE <= m.length; i++) suites.add(m.slice(i, i + SUITE).join(' '));
  return suites.size > 0 ? suites : new Set([m.join(' ')]);
}

/** Suites communes, sur celles du plus court des deux exposés. */
export function recouvrement(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  const [court, long] = a.size <= b.size ? [a, b] : [b, a];
  let communes = 0;
  for (const s of court) if (long.has(s)) communes++;
  return communes / court.size;
}

/** Le niveau de deux amendements d'un même groupe, ou `null` s'ils n'ont rien de probant en commun. */
export function niveauDe(a: Pick<FicheJumeau, 'dispositif' | 'mots'>, b: Pick<FicheJumeau, 'dispositif' | 'mots'>, r: number): Niveau | null {
  const memeDispositif = a.dispositif === b.dispositif;
  if (memeDispositif && r >= RECOUVREMENT.copie) return 'copie';
  if (memeDispositif && a.mots >= MOTS_PROPRES_A_UNE_MESURE) return 'mesure';
  if (r >= RECOUVREMENT.copieOfficielle) return 'copie';
  if (Math.max(a.mots, b.mots) >= MOTS_PROPRES_A_UNE_MESURE || r >= RECOUVREMENT.officiel) return 'officiel';
  return null;
}

/**
 * Les couples à comparer : un amendement qui ne cite personne, un qui cite, dans
 * le même dossier avec le même dispositif, ou dans le même groupe d'identiques.
 * `muet` et `citant` ne sont pas complémentaires : un amendement qui ne cite
 * qu'une antenne locale n'est ni l'un ni l'autre.
 */
export function couplesAComparer(
  fiches: Iterable<FicheJumeau>,
  muet: (id: string) => boolean,
  citant: (id: string) => boolean,
): Array<[muet: FicheJumeau, citant: FicheJumeau]> {
  const groupes = new Map<string, FicheJumeau[]>();
  const ranger = (cle: string, f: FicheJumeau) => {
    const g = groupes.get(cle);
    if (g) g.push(f);
    else groupes.set(cle, [f]);
  };
  for (const f of fiches) {
    if (f.mots >= MOTS_PROPRES_A_UNE_MESURE) ranger(`d|${f.dossier}|${f.dispositif}`, f);
    if (f.identiques) ranger(`i|${f.identiques}`, f);
  }
  const couples = new Map<string, [FicheJumeau, FicheJumeau]>();
  for (const g of groupes.values()) {
    const citants = g.filter((f) => citant(f.id));
    if (citants.length === 0) continue;
    for (const a of g) if (muet(a.id)) for (const b of citants) couples.set(`${a.id}|${b.id}`, [a, b]);
  }
  return [...couples.values()];
}
