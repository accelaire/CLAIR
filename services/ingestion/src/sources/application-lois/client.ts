// =============================================================================
// Application des lois (G3, #126) : téléchargement et lecture des fichiers
// =============================================================================
//
// Les deux fichiers du baromètre (lois 1,4 Mo, mesures 7,1 Mo en décembre 2026)
// sont servis par barometre.assemblee-nationale.fr avec un ETag et un
// Last-Modified : `source-freshness` vérifie celui des mesures chaque nuit (les
// deux fichiers sont régénérés ensemble). Ils tiennent en mémoire.
// =============================================================================

import fs from 'fs';
import { parse } from 'csv-parse/sync';

import {
  verifierColonnes,
  type LigneLoiSource,
  type LigneMesureSource,
} from './normalisation';

const HOTE = 'https://barometre.assemblee-nationale.fr';

export const URL_LOIS = `${HOTE}/barometre_application_lois_assemblee.csv`;
export const URL_MESURES = `${HOTE}/barometre_application_mesures_assemblee.csv`;

function lireCsv<T>(chemin: string, fichier: 'lois' | 'mesures'): T[] {
  return parse(fs.readFileSync(chemin, 'utf-8'), {
    delimiter: ';',
    bom: true,
    columns: (entete: string[]) => {
      verifierColonnes(fichier, entete);
      return entete.map((c) => c.replace(/^\uFEFF/, '').trim());
    },
    skip_empty_lines: true,
    relax_column_count: false,
  }) as T[];
}

export function lireFichierLois(chemin: string): LigneLoiSource[] {
  return lireCsv<LigneLoiSource>(chemin, 'lois');
}

export function lireFichierMesures(chemin: string): LigneMesureSource[] {
  return lireCsv<LigneMesureSource>(chemin, 'mesures');
}
