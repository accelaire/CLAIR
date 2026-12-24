// =============================================================================
// Client HATVP : répertoire des représentants d'intérêts
// Source : https://www.hatvp.fr/open-data-repertoire/
// =============================================================================

import fs from 'fs';
import os from 'os';
import path from 'path';
import { downloadWithRetry } from '../../utils/download';

export const URL_REPERTOIRE = 'https://www.hatvp.fr/agora/opendata/agora_repertoire_opendata.json';

/** Le fichier du jour (139 Mo), dont la forme est vérifiée par `lireRepertoire`. */
export async function telechargerRepertoire(): Promise<unknown> {
  const dossier = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'clair-hatvp-'));
  try {
    const chemin = path.join(dossier, 'repertoire.json');
    await downloadWithRetry(URL_REPERTOIRE, chemin, { accept: 'application/json' });
    return JSON.parse(await fs.promises.readFile(chemin, 'utf-8'));
  } finally {
    await fs.promises.rm(dossier, { recursive: true, force: true });
  }
}
