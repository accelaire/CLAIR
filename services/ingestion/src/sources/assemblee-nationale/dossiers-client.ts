// =============================================================================
// Client Assemblée Nationale Open Data - Dossiers Législatifs
// =============================================================================

import { LEGISLATURE_AN_COURANTE, LEGISLATURE_FIN } from '../../workers/mandats';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { logger } from '../../utils/logger';
import { errorMessage } from '../../utils/errors';
import { downloadWithRetry } from '../../utils/download';
import { dossiersDeLExport } from './dossiers-an-historiques';

// =============================================================================
// TYPES BRUTS (structure JSON de l'AN)
// =============================================================================

interface ANActeLegislatif {
  '@xsi:type'?: string;
  uid: string;
  codeActe: string;
  libelleActe?: {
    nomCanonique?: string;
    libelleCourt?: string;
  };
  dateActe?: string;
  actesLegislatifs?: {
    acteLegislatif?: ANActeLegislatif | ANActeLegislatif[];
  };
  // Pour les votes
  voteRefs?: {
    voteRef?: string | string[];
  };
  // Pour les textes
  texteAssocie?: string | { typeTexte?: string; refTexteAssocie?: string } | Array<{ typeTexte?: string; refTexteAssocie?: string }>;
  texteAdopte?: string;
  // Pour la promulgation
  codeLoi?: string;
  titreLoi?: string;
  infoJO?: {
    dateJO?: string;
    urlLegifrance?: string;
    referenceNOR?: string;
  };
  statutConclusion?: {
    fam_code?: string;
    libelle?: string;
  };
}

export interface ANDossierParlementaire {
  '@xmlns'?: string;
  '@xmlns:xsi'?: string;
  '@xsi:type'?: string;
  uid: string;
  legislature: string;
  titreDossier?: {
    titre?: string;
    titreChemin?: string;
    senatChemin?: string;
  };
  procedureParlementaire?: {
    code?: string;
    libelle?: string;
  };
  initiateur?: {
    acteurs?: {
      acteur?: { acteurRef?: string; mandatRef?: string } | Array<{ acteurRef?: string; mandatRef?: string }>;
    };
    organes?: {
      organe?: { organeRef?: { uid?: string } };
    };
  };
  actesLegislatifs?: {
    acteLegislatif?: ANActeLegislatif | ANActeLegislatif[];
  };
  fusionDossier?: unknown;
}

interface ANDossierFile {
  dossierParlementaire: ANDossierParlementaire;
}

// =============================================================================
// TYPES TRANSFORMÉS
// =============================================================================

export interface TransformedDossier {
  uid: string;
  legislature: number;
  titre: string;
  titreCourt: string | null;
  procedureCode: string | null;
  procedureLibelle: string | null;
  urlAN: string | null;
  urlSenat: string | null;
  etat: string | null;
  dateDepot: Date | null;
  dateAdoption: Date | null;
  loiNumero: string | null;
  loiTitre: string | null;
  loiDateJO: Date | null;
  urlLegifrance: string | null;
  // Références extraites pour le matching
  voteRefs: string[];      // UIDs des scrutins (ex: VTANR5L17V451)
  texteRefs: string[];     // Références des textes (pour matcher les amendements)
  sourceData: ANDossierParlementaire;
}

// =============================================================================
// CLIENT
// =============================================================================

/**
 * État d'un dossier après une décision de séance (`statutConclusion.libelle`).
 *
 * Un texte « modifié » (ou « adopté avec modifications ») par une chambre doit
 * repasser devant l'autre : la navette continue. Sans cette règle, le libellé
 * n'était reconnu ni comme adoption ni comme rejet, et l'état restait celui de
 * l'étape PRÉCÉDENTE. Les lois d'approbation des comptes 2025, rejetées par
 * l'AN le 9 juin 2026 puis modifiées par le Sénat le 22, restaient « rejetées »,
 * donc « procédure close » pour le sujet, pendant que le dossier du Sénat
 * disait « en cours » : le résumé IA recevait les deux et affirmait que le
 * Sénat n'avait pas encore examiné le texte.
 *
 * « adopté sans modification » reste une adoption.
 *
 * Un PROJET de loi rejeté en première lecture par la chambre où il a été
 * déposé est transmis d'office à l'autre : la procédure continue. Le PLF et le
 * PLFSS pour 2027, rejetés par l'Assemblée puis examinés par le Sénat,
 * s'affichaient « rejetés ». Les autres rejets restent des rejets : après celui
 * de la seconde chambre, la suite dépend du Gouvernement (réunir une CMP), et
 * des lois d'approbation des comptes rejetées par le Sénat n'ont jamais été
 * reprises ; une proposition de loi rejetée n'est pas transmise.
 */
export function etatApresDecision(
  etat: string | null,
  libelle: string,
  contexte: { projet?: boolean; premiereLectureChambreDeDepot?: boolean } = {},
): string | null {
  const statut = libelle.trim().toLowerCase();
  if (/^modifiée?$/.test(statut) || statut.includes('avec modifications')) return 'en_cours';
  if (statut.includes('adopt')) return 'adopte';
  if (statut.includes('rejet')) {
    return contexte.projet && contexte.premiereLectureChambreDeDepot ? 'en_cours' : 'rejete';
  }
  return etat;
}

/**
 * Procédures dont le texte meurt avec la législature : projets, propositions de
 * loi et propositions de résolution. Missions, rapports, commissions d'enquête,
 * déclarations, pétitions n'ont pas d'état de texte ; l'article 11 (RIP) suit
 * une procédure à part.
 */
export const PROCEDURES_CADUQUES_EN_FIN_DE_LEGISLATURE: ReadonlySet<string> = new Set([
  '1', '2', '3', '4', '5', '6', '7', '8', '21', '22', '33',
]);

interface ActeDate {
  codeActe: string;
  dateActe?: string;
  actesLegislatifs?: { acteLegislatif?: ActeDate | ActeDate[] };
}

/** Le dernier acte daté d'un dossier, sous-actes compris ; à date égale, le plus profond. */
export function dernierActeDuDossier(actes: ActeDate | ActeDate[] | undefined): { codeActe: string; date: Date } | null {
  let dernier: { codeActe: string; date: Date } | null = null;
  const visiter = (a: ActeDate) => {
    const date = a.dateActe ? new Date(a.dateActe) : null;
    if (date && !isNaN(date.getTime())) {
      const t = date.getTime();
      const d = dernier?.date.getTime() ?? -Infinity;
      if (t > d || (t === d && a.codeActe.length > (dernier?.codeActe.length ?? 0))) dernier = { codeActe: a.codeActe, date };
    }
    const enfants = a.actesLegislatifs?.acteLegislatif;
    if (enfants) (Array.isArray(enfants) ? enfants : [enfants]).forEach(visiter);
  };
  if (actes) (Array.isArray(actes) ? actes : [actes]).forEach(visiter);
  return dernier;
}

/**
 * Un texte encore devant l'Assemblée à la fin de la législature devient caduc,
 * projet comme proposition, y compris un texte du Sénat transmis et pas encore
 * examiné. Celui qui attend au Sénat ne l'est pas : le Sénat ne se renouvelle
 * pas d'un bloc. Le Gouvernement ou le président du Sénat peuvent retransmettre
 * le texte : ses actes suivants, dans le même dossier, le rendent à nouveau
 * en cours.
 *
 * La source ne le dit pas : plus de 4 000 textes des 15e et 16e législatures
 * restaient « en cours », dont la proposition DLR5L15N38284, déposée en 2019.
 *
 * Un acte daté du jour de fin d'une législature close compte dans celle-ci :
 * le jour de la dissolution précède le décret.
 */
export function caducEnFinDeLegislature(
  etat: string | null,
  procedureCode: string | null,
  dernierActe: { codeActe: string; date: Date } | null,
  fins: Record<number, Date | null> = LEGISLATURE_FIN,
  maintenant: Date = new Date(),
): boolean {
  if (etat !== 'en_cours' || !PROCEDURES_CADUQUES_EN_FIN_DE_LEGISLATURE.has(procedureCode ?? '')) return false;
  if (!dernierActe || !/^AN/.test(dernierActe.codeActe)) return false;
  const closes = Object.values(fins).filter((f): f is Date => f !== null && f <= maintenant);
  if (closes.length === 0) return false;
  const derniereFin = Math.max(...closes.map((f) => f.getTime()));
  return dernierActe.date.getTime() < derniereFin + 24 * 3600 * 1000;
}

/** Signet senat.fr d'un dossier (`ppl18-621`) : le dossier du Sénat est `SENAT-<signet>`. */
export function signetSenat(urlSenat: string | null | undefined): string | null {
  return /\/dossier-legislatif\/([^./]+)/.exec(urlSenat ?? '')?.[1] ?? null;
}

/**
 * Un texte qui attend au Sénat suit la règle du Sénat (article 28 de son
 * règlement) : une proposition déposée par des sénateurs, non rapportée en
 * commission, devient caduque à l'ouverture de la troisième session ordinaire
 * suivant son dépôt, ou quand tous ses signataires ont quitté le Sénat. Le
 * Sénat publie lui-même cet état pour son dossier : on le lit, sans recalculer
 * sa règle. La proposition organique DLR5L15N38284 (ppl18-621), déposée au
 * Sénat en 2019, y est caduque et restait « en cours » côté Assemblée.
 */
export function caducAuSenat(
  etat: string | null,
  procedureCode: string | null,
  dernierActe: { codeActe: string; date: Date } | null,
  senatLeDitCaduc: boolean,
): boolean {
  if (etat !== 'en_cours' || !PROCEDURES_CADUQUES_EN_FIN_DE_LEGISLATURE.has(procedureCode ?? '')) return false;
  return senatLeDitCaduc && !!dernierActe && /^SN/.test(dernierActe.codeActe);
}

/**
 * La lecture où le texte a été déposé (`AN1` ou `SN1`) : celle de l'acte de
 * dépôt, à défaut la première lecture rencontrée.
 */
export function lectureDeDepot(actes: readonly { codeActe?: string | null }[]): 'AN1' | 'SN1' | null {
  const depot = actes.find((a) => /^(AN|SN)1-DEPOT/.test(a.codeActe ?? ''));
  const repere = depot ?? actes.find((a) => /^(AN|SN)1(-|$)/.test(a.codeActe ?? ''));
  const m = /^(AN|SN)1/.exec(repere?.codeActe ?? '');
  return m ? (`${m[1]}1` as 'AN1' | 'SN1') : null;
}

/**
 * Procédures AN qui ne sont que des projets (ordinaire, finances, financement de
 * la sécurité sociale, conventions, rectificatives, approbation des comptes).
 * Un tel dossier est un projet même quand l'Assemblée n'en publie aucun
 * signataire (conventions déposées au Sénat pendant la dissolution de 2024).
 * Les procédures mixtes (« projet ou proposition » organique, constitutionnelle)
 * ne le sont que par un signataire ministre.
 */
export const PROCEDURES_PROJET: ReadonlySet<string> = new Set(['1', '3', '4', '6', '21', '33']);

const CHAMBRES: Record<string, string> = { AN: 'Assemblée nationale', SN: 'Sénat' };
const LECTURES: Record<string, string> = {
  NLEC: 'nouvelle lecture', LDEF: 'lecture définitive', LUNI: 'lecture unique',
};

/** Étape lisible d'une décision de séance, `null` pour les décisions de commission. */
export function etapeDecision(codeActe: string): string | null {
  if (codeActe === 'CMP-DEC') return 'Commission mixte paritaire';
  const cmp = /^CMP-DEBATS-(AN|SN)-DEC$/.exec(codeActe);
  if (cmp) return `${CHAMBRES[cmp[1]!]}, texte de la commission mixte paritaire`;
  const lecture = /^(AN|SN)(\d+|NLEC|LDEF|LUNI)-DEBATS-DEC$/.exec(codeActe);
  if (lecture) {
    const l = lecture[2]!;
    const libelle = LECTURES[l] ?? (l === '1' ? '1re lecture' : `${l}e lecture`);
    return `${CHAMBRES[lecture[1]!]}, ${libelle}`;
  }
  if (/^CG\d*-DEBATS-DEC$/.test(codeActe)) return 'Congrès';
  return null;
}

const dateFr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/**
 * Décisions datées d'un dossier AN, dans l'ordre : « 09/06/2026 — Assemblée
 * nationale, 1re lecture : rejeté ». Le dossier AN porte toute la navette, Sénat
 * compris. Sans elle, le prompt IA n'avait que l'état et les votes, sans date ni
 * chambre, et le modèle supposait l'ordre habituel : un texte rejeté par l'AN puis
 * modifié par le Sénat devenait « adopté par les députés, il doit encore être
 * examiné par le Sénat ».
 */
export function parcoursDossier(sourceData: unknown): string[] {
  const decisions: { date: string; ligne: string }[] = [];
  const visiter = (noeud: unknown): void => {
    if (Array.isArray(noeud)) { noeud.forEach(visiter); return; }
    if (!noeud || typeof noeud !== 'object') return;
    const acte = noeud as Record<string, unknown>;
    const code = typeof acte.codeActe === 'string' ? acte.codeActe : '';
    const date = typeof acte.dateActe === 'string' ? acte.dateActe.slice(0, 10) : '';
    if (code && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const statut = acte.statutConclusion as { libelle?: unknown } | undefined;
      const libelle = typeof statut?.libelle === 'string' ? statut.libelle.trim() : '';
      const etape = code.includes('DEC') && libelle ? etapeDecision(code) : null;
      if (etape) decisions.push({ date, ligne: `${dateFr(date)} — ${etape} : ${libelle}` });
      if (code === 'PROM-PUB') {
        const loi = typeof acte.codeLoi === 'string' ? ` (loi n° ${acte.codeLoi})` : '';
        decisions.push({ date, ligne: `${dateFr(date)} — Promulgation${loi}` });
      }
    }
    for (const valeur of Object.values(acte)) {
      if (valeur && typeof valeur === 'object') visiter(valeur);
    }
  };
  visiter((sourceData as { actesLegislatifs?: unknown } | null)?.actesLegislatifs);
  // Tri stable : à date égale, l'ordre du document (séance avant CMP…) est gardé.
  return decisions
    .map((d, i) => ({ ...d, i }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.i - b.i)
    .map((d) => d.ligne);
}

/**
 * Nom de l'archive des dossiers pour une législature donnée.
 *
 * L'AN n'a pas rétro-nommé ses anciennes archives : la 15e est publiée sous
 * `Dossiers_Legislatifs_XV.json.zip` (suffixe en chiffres romains), alors que
 * la 16e et la 17e utilisent le nom court. Vérifié le 2026-07-29 — la variante
 * romaine renvoie 404 sur 16 et 17, et le nom court renvoie 404 sur 15. La 14e
 * est publiée sous `Dossiers_Legislatifs_XIV.json.zip` (figée en mars 2018).
 */
export function archiveName(legislature: number): string {
  const ROMAN: Record<number, string> = { 14: 'XIV', 15: 'XV' };
  const suffix = ROMAN[legislature];
  return suffix
    ? `Dossiers_Legislatifs_${suffix}.json.zip`
    : 'Dossiers_Legislatifs.json.zip';
}

export class DossiersLegislatifsClient {
  private legislature: number;
  private baseUrl: string;

  constructor(legislature: number = LEGISLATURE_AN_COURANTE) {
    this.legislature = legislature;
    this.baseUrl = 'https://data.assemblee-nationale.fr/static/openData/repository';
    logger.info({ legislature }, 'DossiersLegislatifsClient initialized');
  }

  // ===========================================================================
  // DOWNLOAD & EXTRACT
  // ===========================================================================

  /**
   * Toutes les archives AN viennent du même CDN, qui throttle sévèrement les
   * tirages répétés (mesuré le 2026-07-26 : 45x plus lent au 2e tirage
   * consécutif de la même archive). Un run télécharge plusieurs de ces archives
   * d'affilée, d'où des coupures dont le message « aborted » ne disait rien.
   * `downloadWithRetry` reprend avec backoff et journalise le contexte réel.
   */
  private async downloadFile(url: string, destPath: string): Promise<void> {
    await downloadWithRetry(url, destPath);
  }

  private async extractZip(zipPath: string, extractDir: string): Promise<string[]> {
    logger.debug({ zipPath, extractDir }, 'Extracting zip...');

    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);

    await fs.promises.mkdir(extractDir, { recursive: true });

    try {
      await execAsync(`unzip -q -o "${zipPath}" -d "${extractDir}"`, {
        maxBuffer: 1024 * 1024 * 100, // 100 MB buffer
      });
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'unzip failed');
      throw new Error(`Zip extraction failed: ${errorMessage(error)}`);
    }

    const files = await fs.promises.readdir(extractDir);
    logger.debug({ files }, 'Extracted files');

    return files.map(f => path.join(extractDir, f));
  }

  private async findJsonFiles(dir: string, files: string[] = []): Promise<string[]> {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await this.findJsonFiles(fullPath, files);
      } else if (entry.name.endsWith('.json')) {
        files.push(fullPath);
      }
    }

    return files;
  }

  // ===========================================================================
  // FETCH DOSSIERS
  // ===========================================================================

  async getDossiers(limit?: number): Promise<TransformedDossier[]> {
    const zipUrl = `${this.baseUrl}/${this.legislature}/loi/dossiers_legislatifs/${archiveName(this.legislature)}`;
    const tempDir = path.join(os.tmpdir(), 'clair-dossiers');
    const zipPath = path.join(tempDir, 'Dossiers_Legislatifs.json.zip');
    const extractDir = path.join(tempDir, 'extracted');

    try {
      // Clean up previous temp files
      await fs.promises.rm(tempDir, { recursive: true, force: true });
      await fs.promises.mkdir(tempDir, { recursive: true });

      // Download
      logger.info({ url: zipUrl }, 'Downloading dossiers archive...');
      await this.downloadFile(zipUrl, zipPath);

      // Check file size
      const stats = await fs.promises.stat(zipPath);
      logger.info({ sizeBytes: stats.size, sizeMB: (stats.size / 1024 / 1024).toFixed(2) }, 'Archive downloaded');

      // Extract
      logger.info('Extracting archive...');
      await this.extractZip(zipPath, extractDir);

      // L'archive de la 14e n'a pas de dossier `json/` : un seul JSON de 36 Mo,
      // tous les dossiers dans `export.dossiersLegislatifs.dossier`.
      const jsonDir = path.join(extractDir, 'json');
      if (!(await fs.promises.access(jsonDir).then(() => true).catch(() => false))) {
        return await this.dossiersDuFichierUnique(extractDir, limit);
      }

      // Find dossierParlementaire JSON files
      const dossierDir = path.join(jsonDir, 'dossierParlementaire');
      let jsonFiles: string[] = [];

      if (await fs.promises.access(dossierDir).then(() => true).catch(() => false)) {
        jsonFiles = await this.findJsonFiles(dossierDir);
      } else {
        // Fallback: search in all json folder
        jsonFiles = await this.findJsonFiles(jsonDir);
        // Filter only dossier files
        jsonFiles = jsonFiles.filter(f => f.includes('DLR'));
      }

      logger.info({ totalFiles: jsonFiles.length }, 'Dossier files found');

      // TOUS les dossiers de l'archive, pas seulement ceux ouverts dans cette
      // législature. L'archive de la 17e porte aussi 196 dossiers ouverts avant
      // elle et poursuivis (texte du Sénat transmis, texte repris après la
      // dissolution) : ils gardent leur identifiant d'origine (`DLR5L16N…`) et
      // c'est ici qu'ils reçoivent leurs actes de la 17e. Le filtre sur le
      // préfixe, présent depuis le premier commit, les écartait : leurs textes,
      // amendements et votes de la 17e n'avaient pas de dossier (cf.
      // utils/legislatures-dossier.ts).
      const parLegislature: Record<string, number> = {};
      for (const f of jsonFiles) {
        const leg = /^DLR5L(\d+)N/.exec(path.basename(f))?.[1] ?? '?';
        parLegislature[leg] = (parLegislature[leg] ?? 0) + 1;
      }
      logger.info({ legislature: this.legislature, parLegislatureDOrigine: parLegislature }, 'Dossiers de l’archive');

      // Apply limit
      const filesToProcess = limit && limit > 0 ? jsonFiles.slice(0, limit) : jsonFiles;

      // Parse each JSON file
      const dossiers: TransformedDossier[] = [];
      let processed = 0;

      for (const jsonFile of filesToProcess) {
        try {
          const content = await fs.promises.readFile(jsonFile, 'utf-8');
          const data = JSON.parse(content) as ANDossierFile;
          if (data?.dossierParlementaire) {
            const transformed = this.transformDossier(data.dossierParlementaire);
            if (transformed) {
              dossiers.push(transformed);
            }
          }
          processed++;

          if (processed % 100 === 0) {
            logger.debug({ processed, total: filesToProcess.length }, 'Parsing progress');
          }
        } catch (e) {
          logger.warn({ file: jsonFile, error: errorMessage(e) }, 'Failed to parse dossier file');
        }
      }

      logger.info({ total: dossiers.length }, 'Dossiers parsed');
      return dossiers;

    } finally {
      // Cleanup temp files
      try {
        await fs.promises.rm(tempDir, { recursive: true, force: true });
      } catch (e) {
        // Ignore cleanup errors
      }
    }
  }

  /**
   * Archive d'un seul JSON (14e) : exactement un `.json` à la racine, dont
   * chaque dossier est de la législature de l'archive. Les dossiers ouverts
   * avant elle et poursuivis n'y figurent pas (vérifié sur la 14e : 3 432
   * dossiers, tous `legislature` 14).
   */
  private async dossiersDuFichierUnique(extractDir: string, limit?: number): Promise<TransformedDossier[]> {
    const fichiers = (await fs.promises.readdir(extractDir)).filter((f) => f.endsWith('.json'));
    if (fichiers.length !== 1) {
      throw new Error(`Archive des dossiers de la ${this.legislature}e sans dossier json/ : ${fichiers.length} fichiers .json à la racine, 1 attendu`);
    }
    const bruts = dossiersDeLExport(JSON.parse(await fs.promises.readFile(path.join(extractDir, fichiers[0]!), 'utf-8')));
    const autres = bruts.filter((d) => String(d.legislature) !== String(this.legislature));
    if (autres.length > 0) {
      throw new Error(`${autres.length} dossiers d'une autre législature dans l'archive de la ${this.legislature}e (${autres[0]!.uid})`);
    }
    logger.info({ legislature: this.legislature, fichier: fichiers[0], total: bruts.length }, 'Dossiers de l’archive (fichier unique)');
    const dossiers = (limit && limit > 0 ? bruts.slice(0, limit) : bruts)
      .map((d) => this.transformDossier(d))
      .filter((d): d is TransformedDossier => d !== null);
    logger.info({ total: dossiers.length }, 'Dossiers parsed');
    return dossiers;
  }

  // ===========================================================================
  // TRANSFORM
  // ===========================================================================

  /**
   * La construction de la synchro, pour un dossier lu hors de l'archive de
   * la législature (archive de la 14e, figée, chargée une fois : G6, §14).
   */
  transformer(raw: ANDossierParlementaire): TransformedDossier | null {
    return this.transformDossier(raw);
  }

  private transformDossier(raw: ANDossierParlementaire): TransformedDossier | null {
    try {
      const uid = raw.uid;
      const legislature = parseInt(raw.legislature, 10);
      const titre = raw.titreDossier?.titre || `Dossier ${uid}`;
      const titreCourt = raw.titreDossier?.titreChemin || null;

      const procedureCode = raw.procedureParlementaire?.code || null;
      const procedureLibelle = raw.procedureParlementaire?.libelle || null;

      // URLs
      const urlAN = titreCourt
        ? `https://www.assemblee-nationale.fr/dyn/${legislature}/dossiers/${titreCourt}`
        : null;
      const urlSenat = raw.titreDossier?.senatChemin || null;

      // Extract dates, votes, and state from actes législatifs
      const { dateDepot, dateAdoption, voteRefs, texteRefs, etat, loiInfo } =
        this.extractFromActes(raw.actesLegislatifs?.acteLegislatif, PROCEDURES_PROJET.has(procedureCode ?? ''));
      const caduc = caducEnFinDeLegislature(etat, procedureCode, dernierActeDuDossier(raw.actesLegislatifs?.acteLegislatif));

      return {
        uid,
        legislature,
        titre,
        titreCourt,
        procedureCode,
        procedureLibelle,
        urlAN,
        urlSenat,
        etat: caduc ? 'caduc' : etat,
        dateDepot,
        dateAdoption,
        loiNumero: loiInfo.numero,
        loiTitre: loiInfo.titre,
        loiDateJO: loiInfo.dateJO,
        urlLegifrance: loiInfo.urlLegifrance,
        voteRefs,
        texteRefs,
        sourceData: raw,
      };
    } catch (e) {
      logger.warn({ uid: raw.uid, error: errorMessage(e) }, 'Error transforming dossier');
      return null;
    }
  }

  /**
   * Parse une date de manière sécurisée, retourne null si invalide
   */
  private parseDate(dateStr: string | undefined | null): Date | null {
    if (!dateStr) return null;
    try {
      const date = new Date(dateStr);
      // Vérifier que la date est valide
      if (isNaN(date.getTime())) {
        return null;
      }
      return date;
    } catch {
      return null;
    }
  }

  private extractFromActes(actes: ANActeLegislatif | ANActeLegislatif[] | undefined, projet = false): {
    dateDepot: Date | null;
    dateAdoption: Date | null;
    voteRefs: string[];
    texteRefs: string[];
    etat: string | null;
    loiInfo: { numero: string | null; titre: string | null; dateJO: Date | null; urlLegifrance: string | null };
  } {
    const voteRefs: string[] = [];
    const texteRefs: string[] = [];
    let dateDepot: Date | null = null;
    let dateAdoption: Date | null = null;
    let etat: string | null = 'en_cours';
    const loiInfo = { numero: null as string | null, titre: null as string | null, dateJO: null as Date | null, urlLegifrance: null as string | null };

    if (!actes) {
      return { dateDepot, dateAdoption, voteRefs, texteRefs, etat, loiInfo };
    }

    const actesArray = Array.isArray(actes) ? actes : [actes];
    const tousLesActes: ANActeLegislatif[] = [];
    const aplatir = (a: ANActeLegislatif) => {
      tousLesActes.push(a);
      const enfants = a.actesLegislatifs?.acteLegislatif;
      if (enfants) (Array.isArray(enfants) ? enfants : [enfants]).forEach(aplatir);
    };
    actesArray.forEach(aplatir);
    const depot = lectureDeDepot(tousLesActes);

    const processActe = (acte: ANActeLegislatif) => {
      // Extract depot date
      if (acte.codeActe?.includes('DEPOT') && acte.dateActe && !dateDepot) {
        dateDepot = this.parseDate(acte.dateActe);
      }

      // Extract vote references
      if (acte.voteRefs?.voteRef) {
        const refs = Array.isArray(acte.voteRefs.voteRef)
          ? acte.voteRefs.voteRef
          : [acte.voteRefs.voteRef];
        voteRefs.push(...refs);
      }

      // Extract texte references
      if (acte.texteAssocie) {
        if (typeof acte.texteAssocie === 'string') {
          texteRefs.push(acte.texteAssocie);
        } else if (Array.isArray(acte.texteAssocie)) {
          acte.texteAssocie.forEach(t => {
            if (t.refTexteAssocie) texteRefs.push(t.refTexteAssocie);
          });
        } else if (acte.texteAssocie.refTexteAssocie) {
          texteRefs.push(acte.texteAssocie.refTexteAssocie);
        }
      }
      if (acte.texteAdopte) {
        texteRefs.push(acte.texteAdopte);
      }

      // Extract decision/adoption info
      if (acte.codeActe?.includes('DEC') && acte.statutConclusion) {
        const statut = acte.statutConclusion.libelle?.toLowerCase() || '';
        if (statut.includes('adopt') && acte.dateActe) {
          dateAdoption = this.parseDate(acte.dateActe);
        }
        etat = etatApresDecision(etat, statut, {
          projet,
          premiereLectureChambreDeDepot: !!depot && (acte.codeActe ?? '').startsWith(`${depot}-`),
        });
      }

      // Extract promulgation info
      if (acte.codeActe?.includes('PROM')) {
        etat = 'promulgue';
        if (acte.codeLoi) loiInfo.numero = acte.codeLoi;
        if (acte.titreLoi) loiInfo.titre = acte.titreLoi;
        if (acte.infoJO?.dateJO) {
          loiInfo.dateJO = this.parseDate(acte.infoJO.dateJO);
        }
        if (acte.infoJO?.urlLegifrance) {
          loiInfo.urlLegifrance = acte.infoJO.urlLegifrance;
        }
      }

      // Recursively process nested actes
      if (acte.actesLegislatifs?.acteLegislatif) {
        const nested = acte.actesLegislatifs.acteLegislatif;
        const nestedArray = Array.isArray(nested) ? nested : [nested];
        nestedArray.forEach(processActe);
      }
    };

    actesArray.forEach(processActe);

    return { dateDepot, dateAdoption, voteRefs, texteRefs, etat, loiInfo };
  }
}

export default DossiersLegislatifsClient;
