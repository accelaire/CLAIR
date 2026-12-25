// =============================================================================
// Archives du portail open data de l'Assemblée, partagées par le processus
// =============================================================================
//
// La synchro de nuit lit plusieurs archives deux ou trois fois : les débats
// (moisson, seconde lecture, rattachement aux scrutins), les acteurs (AMO10,
// AMO30). Chaque lecture retéléchargeait tout. Mesuré sur les nuits du 12 au
// 24 décembre 2026 : l'archive des débats a été tirée deux à trois fois par
// nuit, toujours dans la même version, pour 1 à 85 minutes. Pire, un tirage
// abandonné jetait ce qu'il avait reçu : le 13 décembre, 14 Mo puis 33 Mo sur
// 65 ont été perdus avant qu'un troisième, reparti de zéro, aboutisse.
//
// Ce module garde, par URL et jusqu'à la fin du processus :
//  - la dernière archive COMPLÈTE et sa version. Relire l'archive interroge
//    d'abord l'origine (un octet) : on ne réutilise le fichier que si la
//    version publiée est encore la sienne. Une version parue entre-temps est
//    donc toujours vue, ce qui est la raison d'être de la seconde lecture ;
//  - la partie déjà reçue d'un téléchargement échoué, que le suivant reprend.
//
// Deux demandes simultanées de la même archive n'en font qu'une : une étape
// attend le téléchargement que `prechargerArchiveAN` a lancé en fond.
// =============================================================================

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { fraicheur, lireEnTetesParGet, memeVersion, urlAJourAN, type EnTetesFraicheur } from './cdn-an.js';
import { downloadWithRetry, type DownloadOptions, type PartieRecue } from './download.js';
import { errorMessage } from './errors.js';
import { logger } from './logger.js';

interface Copie {
  racine: string;
  /** L'archive complète et sa version, dès qu'un téléchargement a abouti. */
  complete: { chemin: string; version: EnTetesFraicheur | null } | null;
  /** Ce qu'un téléchargement interrompu a laissé, à reprendre. */
  partie: PartieRecue;
  enCours: Promise<void> | null;
}

const copies = new Map<string, Copie>();

/**
 * Reprises d'un téléchargement en fond : le double du défaut. Il ne retarde
 * personne tant que son étape n'est pas arrivée, et ce qu'il a reçu reste.
 */
const REPRISES_EN_FOND = 120;

/** Efface les archives gardées. Appelé à la fin du processus, et par les tests. */
export function oublierArchivesAN(): void {
  for (const { racine } of copies.values()) fs.rmSync(racine, { recursive: true, force: true });
  copies.clear();
}

process.once('exit', oublierArchivesAN);

/** La copie complète est-elle encore la version publiée ? */
async function encoreAJour(url: string, version: EnTetesFraicheur | null): Promise<boolean> {
  if (!version) return false;
  const cible = await urlAJourAN(url);
  if (cible.version) return memeVersion(version, cible.version);

  // Origine muette : le cache a pu recevoir depuis une version plus récente que
  // la nôtre. Sinon, notre copie vaut au moins la sienne.
  try {
    const cache = fraicheur((await lireEnTetesParGet(url)).headers);
    if (memeVersion(version, cache)) return true;
    return !(Date.parse(cache.lastModified ?? '') > Date.parse(version.lastModified ?? ''));
  } catch {
    return true;
  }
}

async function rafraichir(url: string, copie: Copie, options: DownloadOptions): Promise<void> {
  if (copie.complete && (await encoreAJour(url, copie.complete.version))) {
    logger.info({ url, version: copie.complete.version }, 'Archive déjà téléchargée par ce processus, version inchangée');
    return;
  }
  const partiel = path.join(copie.racine, 'partiel');
  await downloadWithRetry(url, partiel, { ...options, partie: copie.partie });
  // L'ancienne copie n'est remplacée qu'une fois la nouvelle entière.
  const chemin = path.join(copie.racine, 'archive.zip');
  await fs.promises.rename(partiel, chemin);
  copie.complete = { chemin, version: copie.partie.version };
  copie.partie = { version: null };
}

async function obtenir(url: string, options: DownloadOptions): Promise<string> {
  let copie = copies.get(url);
  if (!copie) {
    copie = {
      racine: fs.mkdtempSync(path.join(os.tmpdir(), 'clair-archive-an-')),
      complete: null,
      partie: { version: null },
      enCours: null,
    };
    copies.set(url, copie);
  }
  // Un échec du téléchargement attendu n'est pas le nôtre : on essaie à notre
  // tour, en reprenant ce qu'il a reçu.
  while (copie.enCours) {
    logger.info({ url }, 'Archive en cours de téléchargement : on l’attend');
    await copie.enCours.catch(() => {});
  }
  const telechargement = rafraichir(url, copie, options);
  copie.enCours = telechargement;
  try {
    await telechargement;
  } finally {
    if (copie.enCours === telechargement) copie.enCours = null;
  }
  return copie.complete!.chemin;
}

/**
 * Pose dans `destPath` la version publiée de l'archive `url`, téléchargée
 * seulement si ce processus ne l'a pas déjà. Le fichier peut être supprimé par
 * l'appelant (lien physique), mais pas modifié. Lève l'erreur d'origine du
 * téléchargement, comme `downloadWithRetry`.
 */
export async function telechargerArchiveAN(
  url: string,
  destPath: string,
  options: DownloadOptions = {},
): Promise<{ bytes: number }> {
  const chemin = await obtenir(url, options);
  await fs.promises.rm(destPath, { force: true });
  // Un lien ne prend pas de place ; à défaut (autre volume), une copie.
  await fs.promises.link(chemin, destPath).catch(() => fs.promises.copyFile(chemin, destPath));
  return { bytes: (await fs.promises.stat(destPath)).size };
}

/**
 * Commence à télécharger une archive sans attendre. L'étape qui la lira
 * l'attendra, ou reprendra ce qui a été reçu en cas d'échec : celui-ci n'est
 * donc que journalisé.
 */
export function prechargerArchiveAN(url: string, options: DownloadOptions = {}): void {
  obtenir(url, { reprisesMax: REPRISES_EN_FOND, ...options }).catch((error: unknown) => {
    logger.warn({ url, error: errorMessage(error) }, 'Téléchargement en fond échoué : l’étape qui lit l’archive le reprendra');
  });
}
