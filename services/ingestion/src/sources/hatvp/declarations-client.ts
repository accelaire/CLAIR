// =============================================================================
// Déclarations HATVP (G4, #127) : téléchargement et lecture des deux fichiers
// =============================================================================
//
// `liste.csv` (3,4 Mo) et `declarations.xml` (84 Mo) en décembre 2026, servis
// avec un Last-Modified commun : `source-freshness` vérifie celui de la liste.
// Le XML est lu en flux, une `<declaration>` à la fois : seules celles du
// périmètre sont analysées (`dansLePerimetreXml`).
// =============================================================================

import fs from 'fs';
import { parse } from 'csv-parse/sync';
import { parseStringPromise } from 'xml2js';

import {
  dansLePerimetreXml,
  LigneInvalide,
  normaliserDeclarationXml,
  verifierColonnesListe,
  type DeclarationXml,
  type LigneListe,
} from './declarations-normalisation';

export const URL_LISTE = 'https://www.hatvp.fr/livraison/opendata/liste.csv';
export const URL_DECLARATIONS = 'https://www.hatvp.fr/livraison/merge/declarations.xml';

export function lireListe(chemin: string): LigneListe[] {
  return parse(fs.readFileSync(chemin, 'utf-8'), {
    delimiter: ';',
    bom: true,
    columns: (entete: string[]) => {
      const colonnes = entete.map((c) => c.replace(/^\uFEFF/, '').trim());
      verifierColonnesListe(colonnes);
      return colonnes;
    },
    skip_empty_lines: true,
    relax_quotes: true,
    relax_column_count: false,
  }) as LigneListe[];
}

const FIN = '</declaration>';

/**
 * Découpe le fichier en `<declaration>…</declaration>` sans le charger en
 * entier. La balise fermante ne peut pas apparaître dans un texte (elle y
 * serait échappée) : le découpage sur sa chaîne est sûr.
 */
export async function* declarationsBrutes(chemin: string): AsyncGenerator<string> {
  let tampon = '';
  for await (const morceau of fs.createReadStream(chemin, { encoding: 'utf-8', highWaterMark: 1 << 20 })) {
    tampon += morceau as string;
    let fin = tampon.indexOf(FIN);
    while (fin !== -1) {
      const debut = tampon.lastIndexOf('<declaration>', fin);
      if (debut !== -1) yield tampon.slice(debut, fin + FIN.length);
      tampon = tampon.slice(fin + FIN.length);
      fin = tampon.indexOf(FIN);
    }
  }
  if (tampon.includes('<declaration>')) throw new Error('HATVP declarations.xml : fichier tronqué (déclaration non fermée)');
}

export interface LectureXml {
  declarations: DeclarationXml[];
  /** Déclarations lues dans le fichier, dans le périmètre ou non */
  total: number;
  nbInvalides: number;
  invalides: string[];
}

/** Les déclarations du périmètre, analysées. Une déclaration illisible est comptée, pas reprise. */
export async function lireDeclarationsXml(chemin: string): Promise<LectureXml> {
  const r: LectureXml = { declarations: [], total: 0, nbInvalides: 0, invalides: [] };
  for await (const brut of declarationsBrutes(chemin)) {
    r.total++;
    if (!dansLePerimetreXml(brut)) continue;
    let racine: Record<string, unknown>;
    try {
      racine = (await parseStringPromise(brut, { explicitArray: false, explicitRoot: true })) as Record<string, unknown>;
    } catch (e) {
      // XML mal formé : xml2js lève une Error simple (sax), sans type à tester.
      r.nbInvalides++;
      if (r.invalides.length < 20) r.invalides.push(`XML mal formé : ${(e as Error).message.slice(0, 160)}`);
      continue;
    }
    try {
      r.declarations.push(normaliserDeclarationXml(racine));
    } catch (e) {
      if (!(e instanceof LigneInvalide)) throw e;
      r.nbInvalides++;
      if (r.invalides.length < 20) r.invalides.push(e.message);
    }
  }
  return r;
}
