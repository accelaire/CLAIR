// =============================================================================
// Client Sénat — dump de la base des sénateurs (export_sens.zip)
// =============================================================================
//
// Les CSV ODSEN (`senat-histo-client.ts`) ne publient ni le bureau du Sénat ni
// les fonctions en commission ou dans les groupes. Le dump PostgreSQL complet
// de la même base, lui, les contient, datées : `senbur` (président,
// vice-présidents, questeurs, secrétaires), `memcom` + `fonmemcom` (président,
// rapporteur général… en commission), `memgrppol` + `fonmemgrppol`.
//
// ~8,5 Mo zippés, ~60 Mo de SQL, régénéré chaque nuit (Last-Modified vers
// 2h30). Encodé en UTF-8, contrairement aux CSV ODSEN.

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as readline from 'readline';
import { exec, spawn } from 'child_process';
import { promisify } from 'util';
import { logger } from '../../utils/logger';
import { downloadWithRetry } from '../../utils/download';

const execAsync = promisify(exec);

export const SENS_URL = 'https://data.senat.fr/data/senateurs/export_sens.zip';

/** Une ligne d'une table du dump : colonne → valeur (`null` pour `\N`). */
export type LigneDump = Record<string, string | null>;

/**
 * Valeur d'un champ au format texte de `COPY` : `\N` est NULL, et les
 * caractères spéciaux sont échappés par un antislash (`\t`, `\n`, `\\`).
 */
export function champCopy(brut: string): string | null {
  if (brut === '\\N') return null;
  if (!brut.includes('\\')) return brut;
  return brut.replace(/\\(.)/g, (_, c: string) => {
    switch (c) {
      case 't': return '\t';
      case 'n': return '\n';
      case 'r': return '\r';
      default: return c;
    }
  });
}

/**
 * Par table, les lignes à garder : une ligne écartée n'est jamais tenue en
 * mémoire (le dump des questions fait 1 Go, dont 80 % d'avant 2017). Les
 * filtres sont appelés dans l'ordre du dump, une fois par ligne.
 */
export type FiltresDump = Readonly<Record<string, (ligne: LigneDump) => boolean>>;

/**
 * Lit les blocs `COPY table (colonnes) FROM stdin;` des tables demandées.
 * Les autres tables sont sautées sans être découpées.
 */
export async function lireTablesDump(
  lignes: AsyncIterable<string>,
  tables: readonly string[],
  filtres: FiltresDump = {},
): Promise<Map<string, LigneDump[]>> {
  const voulues = new Set(tables);
  const resultat = new Map<string, LigneDump[]>(tables.map((t) => [t, []]));
  let colonnes: string[] | null = null;
  let courante: LigneDump[] | null = null;
  let filtre: ((ligne: LigneDump) => boolean) | undefined;

  for await (const ligne of lignes) {
    if (courante === null) {
      if (!ligne.startsWith('COPY ')) continue;
      const m = ligne.match(/^COPY (?:public\.)?(\w+) \(([^)]*)\) FROM stdin;$/);
      if (!m || !voulues.has(m[1]!)) continue;
      colonnes = m[2]!.split(',').map((c) => c.trim());
      courante = resultat.get(m[1]!)!;
      filtre = filtres[m[1]!];
      continue;
    }
    if (ligne === '\\.') {
      courante = null;
      colonnes = null;
      continue;
    }
    const champs = ligne.split('\t');
    const enregistrement: LigneDump = {};
    colonnes!.forEach((c, i) => {
      enregistrement[c] = champs[i] === undefined ? null : champCopy(champs[i]!);
    });
    if (filtre && !filtre(enregistrement)) continue;
    courante.push(enregistrement);
  }
  return resultat;
}

/** Un dump PostgreSQL du Sénat publié en zip : export_sens, DOSLEG… */
export interface DumpSenat {
  url: string;
  /** Nom du fichier SQL dans le zip */
  fichierSql: string;
  /** Pour les journaux et les erreurs */
  nom: string;
}

export const DUMP_SENS: DumpSenat = { url: SENS_URL, fichierSql: 'export_sens.sql', nom: 'export_sens' };

/**
 * Lit le SQL d'un zip sans l'écrire sur le disque (`unzip -p`), pour un dump
 * trop gros pour être extrait à chaque passage (questions : 1 Go). Une archive
 * tronquée fait échouer `unzip` : la lecture échoue avec lui.
 */
async function lireTablesDumpEnFlux(
  zip: string,
  fichierSql: string,
  tables: readonly string[],
  filtres: FiltresDump,
): Promise<Map<string, LigneDump[]>> {
  const unzip = spawn('unzip', ['-p', zip, fichierSql], { stdio: ['ignore', 'pipe', 'pipe'] });
  let erreur = '';
  unzip.stderr.setEncoding('utf-8').on('data', (d: string) => {
    erreur += d;
  });
  const fin = new Promise<number>((resolve, reject) => {
    unzip.on('error', reject);
    unzip.on('close', (code) => resolve(code ?? -1));
  });
  // Rejet observé plus bas ; évite un rejet non suivi si la lecture échoue avant.
  fin.catch(() => {});
  const rl = readline.createInterface({ input: unzip.stdout.setEncoding('utf-8'), crlfDelay: Infinity });
  try {
    const resultat = await lireTablesDump(rl, tables, filtres);
    const code = await fin;
    if (code !== 0) throw new Error(`unzip -p ${fichierSql} : code ${code}${erreur.trim() ? ` (${erreur.trim()})` : ''}`);
    return resultat;
  } finally {
    rl.close();
    if (unzip.exitCode === null) unzip.kill();
  }
}

/**
 * Télécharge un dump du Sénat (ou lit `archive`, un zip déjà téléchargé), en
 * lit les tables demandées, puis efface les fichiers temporaires. `filtres`
 * écarte des lignes pendant la lecture ; `flux` lit le SQL sans l'extraire.
 *
 * Une table vide fait échouer la lecture : le 01/11/2026, le Sénat a publié un
 * dump export_sens de 444 octets, schéma seul, sans aucune table. L'écrire
 * aurait effacé toutes les fonctions. Avec un filtre, c'est une table vide
 * APRÈS filtrage qui fait échouer.
 */
export async function telechargerTablesDump(
  dump: DumpSenat,
  tables: readonly string[],
  options: { archive?: string; filtres?: FiltresDump; flux?: boolean } = {},
): Promise<Map<string, LigneDump[]>> {
  const dossier = await fs.promises.mkdtemp(path.join(os.tmpdir(), `clair-${dump.nom}-`));
  try {
    let zip = options.archive;
    if (!zip) {
      zip = path.join(dossier, `${dump.nom}.zip`);
      const { bytes } = await downloadWithRetry(dump.url, zip, { timeoutMs: 300_000 });
      logger.info({ dump: dump.nom, mo: (bytes / 1024 / 1024).toFixed(1) }, 'Dump du Sénat téléchargé');
    }

    let resultat: Map<string, LigneDump[]>;
    if (options.flux) {
      resultat = await lireTablesDumpEnFlux(zip, dump.fichierSql, tables, options.filtres ?? {});
    } else {
      await execAsync(`unzip -o "${zip}" "${dump.fichierSql}" -d "${dossier}"`, { maxBuffer: 16 * 1024 * 1024 });
      const sql = path.join(dossier, dump.fichierSql);
      if (!(await fs.promises.stat(sql).catch(() => null))) {
        throw new Error(`${dump.fichierSql} absent de ${dump.nom}.zip`);
      }

      const rl = readline.createInterface({
        input: fs.createReadStream(sql, { encoding: 'utf-8' }),
        crlfDelay: Infinity,
      });
      resultat = await lireTablesDump(rl, tables, options.filtres);
    }
    for (const t of tables) {
      if ((resultat.get(t)?.length ?? 0) === 0) throw new Error(`Table ${t} vide ou absente du dump ${dump.nom}`);
    }
    return resultat;
  } finally {
    await fs.promises.rm(dossier, { recursive: true, force: true }).catch(() => {});
  }
}

/** Les tables demandées du dump de la base des sénateurs (export_sens). */
export function telechargerTablesSens(
  tables: readonly string[],
  options: { archive?: string } = {},
): Promise<Map<string, LigneDump[]>> {
  return telechargerTablesDump(DUMP_SENS, tables, options);
}
