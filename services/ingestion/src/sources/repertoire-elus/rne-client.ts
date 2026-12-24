// =============================================================================
// Répertoire national des élus : adresses des fichiers et lecture en flux
// =============================================================================
//
// Le répertoire est republié chaque trimestre sous de nouvelles URL : on les
// lit dans le jeu de données à chaque passage.
//
// Le fichier des conseillers municipaux pèse 65 Mo et compte un demi-million
// de lignes. Il est lu en flux, et seules sont gardées les lignes dont la date
// de naissance est celle d'une personne cherchée.
// =============================================================================

import fs from 'fs';
import axios from 'axios';
import { parse } from 'csv-parse';

import { FICHIERS_RNE, lireLigneRne } from './rne.js';
import type { FichierRne, IdentiteRne, LigneRne } from './rne.js';

/** « Répertoire national des élus », ministère de l'Intérieur. */
export const API_DATASET_RNE = 'https://www.data.gouv.fr/api/1/datasets/5c34c4d1634f4173183a64f1/';

export interface RessourceRne<F extends string = FichierRne> {
  fichier: F;
  url: string;
  /** AAAA-MM-JJ, date de la ressource sur data.gouv. */
  modifieeLe: string | null;
}

/**
 * URL courantes des fichiers retenus. Chaque fichier est reconnu au suffixe de
 * son titre (« elus-maires-mai.csv », « elus-conseillers-departementaux-cd.csv ») :
 * un fichier manquant fait échouer le passage plutôt que de publier des
 * mandats incomplets.
 */
export async function resoudreRessourcesRne<F extends string = FichierRne>(
  fichiers: readonly F[] = FICHIERS_RNE as unknown as readonly F[],
  urlDataset: string = API_DATASET_RNE,
): Promise<RessourceRne<F>[]> {
  const reponse = await axios.get(urlDataset, { timeout: 30_000, headers: { Accept: 'application/json' } });
  const ressources: Record<string, unknown>[] = reponse.data?.resources ?? [];

  return fichiers.map((fichier) => {
    const trouvee = ressources.find((r) => {
      const titre = String(r.title ?? '');
      return new RegExp(`-${fichier}\\.csv$`, 'i').test(titre);
    });
    if (!trouvee || typeof trouvee.url !== 'string') {
      throw new Error(`Fichier « ${fichier} » introuvable dans le Répertoire national des élus`);
    }
    const modifiee = typeof trouvee.last_modified === 'string' ? trouvee.last_modified.slice(0, 10) : null;
    return { fichier, url: trouvee.url, modifieeLe: modifiee };
  });
}

/** Colonnes sans lesquelles aucun rapprochement n'est possible. */
const COLONNES_IDENTITE = ["Nom de l'élu", "Prénom de l'élu", 'Date de naissance'];

/** Un fichier qui change de forme se lirait sinon comme un fichier sans élu, et fermerait leurs mandats. */
function verifierColonnes(chemin: string, colonnes: string[]): string[] {
  const absentes = COLONNES_IDENTITE.filter((c) => !colonnes.includes(c));
  if (absentes.length > 0) throw new Error(`Répertoire des élus, ${chemin} : colonnes absentes (${absentes.join(', ')})`);
  return colonnes;
}

/** Les lignes d'un fichier nées l'un des jours donnés, telles que publiées. */
async function* lignesNeesLe(chemin: string, dates: Set<string>): AsyncGenerator<Record<string, string>> {
  const lecteur = fs.createReadStream(chemin).pipe(
    parse({
      columns: (colonnes: string[]) => verifierColonnes(chemin, colonnes),
      delimiter: ';',
      bom: true,
      relax_quotes: true,
      relax_column_count: true,
      skip_empty_lines: true,
      trim: true,
    })
  );
  for await (const brute of lecteur as AsyncIterable<Record<string, string>>) {
    if (dates.has(brute['Date de naissance'] ?? '')) yield brute;
  }
}

/** Lit un fichier en flux et ne garde que les lignes nées l'un des jours donnés. */
export async function lireFichierRne(chemin: string, fichier: FichierRne, dates: Set<string>): Promise<LigneRne[]> {
  const lignes: LigneRne[] = [];
  for await (const brute of lignesNeesLe(chemin, dates)) {
    const ligne = lireLigneRne(fichier, brute);
    if (ligne) lignes.push(ligne);
  }
  return lignes;
}

/** Les parlementaires tels que le répertoire les nomme (fichiers des députés et des sénateurs). */
export async function lireParlementairesRne(chemin: string, dates: Set<string>): Promise<IdentiteRne[]> {
  const identites: IdentiteRne[] = [];
  for await (const brute of lignesNeesLe(chemin, dates)) {
    identites.push({
      nom: brute["Nom de l'élu"] ?? '',
      prenom: brute["Prénom de l'élu"] ?? '',
      dateNaissance: brute['Date de naissance'] ?? '',
    });
  }
  return identites;
}
