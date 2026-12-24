/**
 * Relecture par lots avec leurres : ce que partagent les passages communs
 * (`relecture-concordances.ts`) et les noms inconnus (`relecture-ecritures.ts`).
 *
 *   lot.json       ce que lit le relecteur
 *   consigne.md    la question posée
 *   verdicts.json  ce qu'il rend
 *   cle.json       ce que désigne chaque numéro, leurres compris. Ne jamais lui montrer
 */

import { mkdir, readFile, writeFile } from 'fs/promises';
import { join } from 'path';

/** Au-delà, le relecteur accepte n'importe quoi : le lot ne vaut rien. */
export const PART_LEURRES_ACCEPTES_MAX = 0.1;
const PART_LEURRES = 0.15;
const LEURRES_MIN = 5;

export const nombreDeLeurres = (elements: number): number => Math.max(LEURRES_MIN, Math.ceil(elements * PART_LEURRES));

export function melanger<T>(t: T[], hasard: (n: number) => number): T[] {
  for (let i = t.length - 1; i > 0; i--) {
    const j = hasard(i + 1);
    [t[i], t[j]] = [t[j]!, t[i]!];
  }
  return t;
}

/** Les verdicts par numéro. Lève une erreur s'il en manque, s'il y en a trop, ou si l'un n'a pas de motif. */
export function verdictsParNumero<V extends { id: number; motif: string }>(attendus: readonly string[], verdicts: readonly V[]): Map<string, V> {
  const parId = new Map(verdicts.map((v) => [String(v.id), v]));
  const manquants = attendus.filter((id) => !parId.has(id));
  if (manquants.length > 0 || verdicts.length !== attendus.length) {
    throw new Error(`Lot refusé : ${verdicts.length} verdicts pour ${attendus.length} éléments (manquent : ${manquants.slice(0, 10).join(', ') || 'aucun, numéros en trop ou en double'})`);
  }
  for (const v of verdicts) if (!v.motif?.trim()) throw new Error(`Lot refusé : verdict sans motif (n° ${v.id})`);
  return parId;
}

export function exigerLeurresRefuses(leurres: readonly string[], acceptes: readonly string[], elements: number): void {
  if (leurres.length * 10 < elements) throw new Error(`Lot refusé : ${leurres.length} leurres seulement`);
  if (acceptes.length > leurres.length * PART_LEURRES_ACCEPTES_MAX) {
    throw new Error(`Lot refusé : ${acceptes.length} leurres acceptés sur ${leurres.length} (n° ${acceptes.join(', ')})`);
  }
}

export async function ecrireLot(dossier: string, { lot, cle, consigne }: { lot: unknown; cle: unknown; consigne: string }): Promise<void> {
  await mkdir(dossier, { recursive: true });
  // `wx` : un lot en cours de relecture ne s'écrase pas.
  const ecrire = (nom: string, contenu: string) => writeFile(join(dossier, nom), contenu, { flag: 'wx' });
  await ecrire('cle.json', JSON.stringify(cle, null, 1));
  await ecrire('lot.json', JSON.stringify(lot, null, 1));
  await ecrire('consigne.md', consigne);
}

export async function lireLotRelu<C, V>(dossier: string): Promise<{ cle: C; verdicts: V[] }> {
  const lire = async <T>(nom: string): Promise<T> => JSON.parse(await readFile(join(dossier, nom), 'utf8')) as T;
  return { cle: await lire<C>('cle.json'), verdicts: await lire<V[]>('verdicts.json') };
}
