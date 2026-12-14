// =============================================================================
// Dossiers législatifs de la 14e législature de l'Assemblée (2012-2017)
// =============================================================================
//
// Archive figée en mars 2018, lue une fois par `sync-projets-loi-historique`
// pour les seuls projets du Gouvernement (SPEC-HISTORIQUE-GOUVERNEMENTS.md,
// §14, D18.3). Contrairement aux archives depuis la 15e (un fichier par
// dossier), c'est un seul JSON de 36 Mo :
// `{"export": {"textesLegislatifs": …, "dossiersLegislatifs": {"dossier": [{"dossierParlementaire": …}]}}}`.
// =============================================================================

import { execFile } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { promisify } from 'util';
import { downloadWithRetry } from '../../utils/download';
import { logger } from '../../utils/logger';
import type { ANDossierParlementaire } from './dossiers-client';

const execFileAsync = promisify(execFile);

export const ARCHIVE_DOSSIERS_AN_14 = {
  legislature: 14,
  url: 'https://data.assemblee-nationale.fr/static/openData/repository/14/loi/dossiers_legislatifs/Dossiers_Legislatifs_XIV.json.zip',
} as const;

type Json = Record<string, unknown>;
const estObjet = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);

/** Les dossiers d'un export de la 14e (`export.dossiersLegislatifs.dossier[].dossierParlementaire`). */
export function dossiersDeLExport(json: unknown): ANDossierParlementaire[] {
  const exp = estObjet(json) ? json.export : undefined;
  const dl = estObjet(exp) ? exp.dossiersLegislatifs : undefined;
  return liste(estObjet(dl) ? dl.dossier : undefined)
    .map((d) => (estObjet(d) ? d.dossierParlementaire : undefined))
    .filter((d): d is ANDossierParlementaire => estObjet(d) && typeof d.uid === 'string');
}

/** Télécharge l'archive (ou lit `zip`, déjà téléchargé) et rend ses dossiers. */
export async function lireDossiersAN14(options: { zip?: string } = {}): Promise<ANDossierParlementaire[]> {
  const racine = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'clair-dossiers-an-14-'));
  try {
    let zip = options.zip;
    if (!zip) {
      zip = path.join(racine, 'archive.zip');
      const { bytes } = await downloadWithRetry(ARCHIVE_DOSSIERS_AN_14.url, zip, { maxAttempts: 8, backoffMs: 10_000 });
      logger.info({ url: ARCHIVE_DOSSIERS_AN_14.url, mo: (bytes / 1024 / 1024).toFixed(1) }, 'Archive des dossiers AN de la 14e téléchargée');
    }
    const { stdout } = await execFileAsync('unzip', ['-p', zip, 'Dossiers_Legislatifs_XIV.json'], {
      maxBuffer: 256 * 1024 * 1024,
      encoding: 'utf-8',
    });
    const dossiers = dossiersDeLExport(JSON.parse(stdout));
    const autres = dossiers.filter((d) => String(d.legislature) !== String(ARCHIVE_DOSSIERS_AN_14.legislature));
    if (autres.length > 0) throw new Error(`${autres.length} dossiers d'une autre législature dans l'archive de la 14e (${autres[0]!.uid})`);
    return dossiers;
  } finally {
    await fs.promises.rm(racine, { recursive: true, force: true }).catch(() => {});
  }
}
