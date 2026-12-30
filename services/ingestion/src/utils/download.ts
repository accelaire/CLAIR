// =============================================================================
// Téléchargement d'archives avec reprise et diagnostic
// =============================================================================
//
// Motivation — panne des amendements AN, 7 échecs sur 8 jours (19 → 26 juillet
// 2026), tous avec le même message : « aborted ».
//
// Ce message ne disait rien. `pipeline()` détruit le flux source dès que
// n'importe quoi échoue en aval, et axios remonte alors un `aborted` sec :
// l'erreur d'origine (disque plein, connexion coupée, réponse tronquée) est
// perdue. Sept jours d'enquête impossible faute d'avoir su QUOI avait échoué.
//
// Ce module corrige deux choses :
//  1. Il capture le contexte au moment de l'échec — octets reçus, taille
//     attendue, durée, code d'erreur, chaîne de causes, espace disque restant.
//  2. Il réessaie avec backoff. Une coupure transitoire ne doit plus faire
//     perdre une source pour 24 h.
//
// Il vérifie aussi que la taille reçue correspond à `content-length` : une
// archive tronquée sans erreur réseau produirait sinon un ZIP corrompu, échec
// bien plus difficile à diagnostiquer.
// =============================================================================

import fs from 'fs';
import { createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';
import axios from 'axios';

import { logger } from './logger.js';
import { errorMessage, httpStatus } from './errors.js';
import { cacheSertLaVersion, fraicheur, urlAJourAN, urlSansCacheAN, versionContredite, type EnTetesFraicheur } from './cdn-an.js';

export interface DownloadOptions {
  /**
   * Timeout d'une tentative. Défaut : 10 min.
   *
   * Volontairement large : le CDN de l'AN throttle sévèrement les tirages
   * répétés. Mesuré le 2026-07-26 sur la même archive de 283 Mo depuis la même
   * machine — 1er tirage 5,4 s à 54,9 Mo/s, 2e tirage consécutif 241 s à
   * 1,23 Mo/s, soit 45x plus lent. Un timeout serré transformerait un simple
   * ralentissement en échec.
   */
  timeoutMs?: number;
  /** Nombre total de tentatives, reprises comprises. Défaut : 3. */
  maxAttempts?: number;
  /**
   * Attente avant la 1re reprise, doublée à chaque fois. Défaut : 30 s.
   *
   * Assez long pour laisser retomber une fenêtre de throttling : réessayer
   * dans la seconde ne ferait que se heurter au même refus.
   */
  backoffMs?: number;
  userAgent?: string;
  accept?: string;
  /** Reprises après coupure, au-delà des tentatives. Défaut : 60. */
  reprisesMax?: number;
  /**
   * Version de la partie déjà présente à `destPath`, tenue à jour au fil du
   * téléchargement. Passée à l'appel suivant, elle lui fait reprendre ce qu'un
   * appel échoué a reçu (utils/archives-an.ts).
   */
  partie?: PartieRecue;
}

export interface PartieRecue {
  version: EnTetesFraicheur | null;
}

export interface DownloadResult {
  bytes: number;
  attempts: number;
  durationMs: number;
}

/**
 * Timeout d'une tentative servie par l'origine du portail AN, hors cache :
 * 400 à 470 Ko/s mesurés le 9 octobre 2026, soit 11 à 13 min pour l'archive
 * des amendements (315 Mo). Le défaut de 10 min la ferait échouer.
 */
const TIMEOUT_ORIGINE_AN_MS = 1_800_000;

/**
 * Reprises d'un téléchargement coupé en cours de route, au-delà des
 * tentatives : tant qu'une partie de l'archive est reçue, une coupure ne compte
 * pas comme un échec.
 *
 * Le 19 octobre 2026, le CDN de l'AN coupait l'archive des amendements
 * (344 Mo) tous les 5 à 30 Mo : repartir de zéro à chaque tentative ne pouvait
 * pas aboutir. Il sert le début d'un fichier tout de suite, mais une plage au
 * milieu ne reçoit rien tant que son cache n'a pas rattrapé l'origine : la
 * requête reste muette puis se coupe. Il faut donc reprendre patiemment, même
 * sans progrès, pendant une quinzaine de minutes au plus.
 */
const REPRISES_MAX = 60;
const ATTENTE_REPRISE_MS = 10_000;

/** Début et taille totale d'une réponse 206 (`Content-Range: bytes 100-199/1000`). */
export function lireContentRange(valeur: unknown): { debut: number; total: number | null } | null {
  const m = typeof valeur === 'string' ? /^bytes (\d+)-\d+\/(\d+|\*)$/.exec(valeur.trim()) : null;
  if (!m) return null;
  return { debut: Number(m[1]), total: m[2] === '*' ? null : Number(m[2]) };
}

const DEFAULTS = {
  timeoutMs: 600_000,
  maxAttempts: 3,
  backoffMs: 30_000,
  userAgent: 'CLAIR-Bot/1.0 (https://github.com/clair)',
  accept: 'application/zip, application/octet-stream',
  reprisesMax: REPRISES_MAX,
};

/** Espace libre sur le système de fichiers contenant `p`, en octets. */
async function freeBytes(p: string): Promise<number | null> {
  try {
    const st = await fs.promises.statfs(p);
    return Number(st.bavail) * Number(st.bsize);
  } catch {
    // statfs n'existe pas partout ; l'absence de mesure ne doit rien casser.
    return null;
  }
}

/** Déplie `error.cause` pour retrouver l'erreur réellement à l'origine. */
function causeChain(error: unknown): string[] {
  const chain: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current && depth < 5; depth++) {
    const e = current as { code?: string; message?: string; cause?: unknown };
    const label = [e.code, e.message].filter(Boolean).join(' ');
    if (label) chain.push(label);
    current = e.cause;
  }
  return chain;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function tailleDe(p: string): Promise<number> {
  try {
    return (await fs.promises.stat(p)).size;
  } catch {
    return 0;
  }
}

/**
 * Une reprise n'a de sens que si l'échec peut se résoudre tout seul.
 *
 * Les erreurs réseau et les 5xx sont transitoires. Un 404 ou un 403 ne le sont
 * pas : les réessayer ne ferait que perdre du temps. 429 et 408 font exception,
 * ce sont précisément des invitations à réessayer plus tard.
 */
export function isRetryable(error: unknown): boolean {
  const status = httpStatus(error);
  if (status === undefined) return true; // erreur réseau / socket coupée
  if (status === 429 || status === 408) return true;
  return status >= 500;
}

/**
 * Télécharge `url` vers `destPath`, avec reprises et diagnostic détaillé.
 *
 * Lève une erreur enrichie du contexte de la dernière tentative si toutes
 * échouent — de quoi savoir enfin pourquoi, sans avoir à reproduire.
 */
export async function downloadWithRetry(
  url: string,
  destPath: string,
  options: DownloadOptions = {},
): Promise<DownloadResult> {
  const opts = { ...DEFAULTS, ...options };
  const startedAt = Date.now();

  // Portail open data de l'Assemblée : son cache pouvait servir l'archive de
  // la veille au batch nocturne. On va à l'origine quand il est périmé
  // (cf. cdn-an.ts).
  let cible = await urlAJourAN(url);
  let timeoutMs = cible.origine ? Math.max(opts.timeoutMs, TIMEOUT_ORIGINE_AN_MS) : opts.timeoutMs;
  let lastDiagnostic = '';
  // Version de la partie déjà reçue : une reprise ne colle jamais deux
  // versions de l'archive bout à bout (`If-Range` sur son ETag).
  const partie: PartieRecue = options.partie ?? { version: null };
  let reprises = 0;

  // Après une coupure à l'origine, le cache a pu recevoir la version du jour.
  // Il faut alors y finir : à l'origine, une plage au milieu du fichier ne
  // reçoit rien, parce que le cache relit l'archive depuis son début avant de
  // servir la suite, et se fait couper avant d'y arriver. Mesuré le 25 décembre
  // 2026 à 60 Mo du début : 0 octet par l'origine, 2,3 Mo/s par le cache.
  const revenirAuCache = async () => {
    if (!cible.origine || !cible.version || !(await cacheSertLaVersion(url, cible.version))) return;
    logger.info({ url, version: cible.version }, "Le cache du portail AN sert maintenant la version de l'origine : suite depuis le cache");
    cible = { url, origine: false, version: cible.version };
    timeoutMs = opts.timeoutMs;
  };

  for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
    const attemptStart = Date.now();
    let expected: number | null = null;
    let received = 0;

    const dejaRecus = partie.version?.etag ? await tailleDe(destPath) : 0;
    const reprise = dejaRecus > 0 && !(cible.version && versionContredite(partie.version!, cible.version));

    try {
      const response = await axios({
        method: 'GET',
        url: cible.url,
        responseType: 'stream',
        timeout: timeoutMs,
        headers: {
          'User-Agent': opts.userAgent,
          Accept: opts.accept,
          ...(reprise ? { Range: `bytes=${dejaRecus}-`, 'If-Range': partie.version!.etag! } : {}),
        },
      });

      // Le cache n'est pas UN serveur : le 10 octobre 2026, la vérification
      // de fraîcheur a vu la version du jour de l'archive des débats, puis la
      // troisième tentative est tombée sur un nœud qui servait encore celle de
      // la veille (56 955 715 octets au lieu de 57 204 770). Trois séances du
      // 9 octobre manquaient. Chaque réponse est donc confrontée à la version
      // de l'origine ; une autre version fait basculer sur l'origine.
      if (!cible.origine && cible.version && versionContredite(fraicheur(response.headers), cible.version)) {
        response.data.destroy();
        logger.warn(
          { url, servie: fraicheur(response.headers), attendue: cible.version, attempt },
          "Le cache du portail AN sert une autre version que l'origine : téléchargement depuis l'origine",
        );
        cible = { url: urlSansCacheAN(url), origine: true, version: cible.version };
        timeoutMs = Math.max(opts.timeoutMs, TIMEOUT_ORIGINE_AN_MS);
        // Tentative non comptée : rien n'a échoué. On ne revient au cache
        // qu'après une coupure, qui consomme une reprise ou une tentative.
        attempt--;
        continue;
      }

      // 206 : la suite de la même version, à ajouter. 200 : l'archive entière
      // (version changée, ou serveur sans reprise), à réécrire.
      const plage = response.status === 206 ? lireContentRange(response.headers['content-range']) : null;
      const ajout = reprise && plage !== null && plage.debut === dejaRecus;
      if (response.status === 206 && !ajout) {
        // Plage incohérente : on repart de zéro plutôt que de reprendre en boucle.
        response.data.destroy();
        partie.version = null;
        await fs.promises.rm(destPath, { force: true });
        throw new Error(`reprise refusée : Content-Range ${String(response.headers['content-range'])} pour ${dejaRecus} octets reçus`);
      }
      const declared = Number(response.headers['content-length']);
      expected = ajout
        ? plage!.total
        : Number.isFinite(declared) && declared > 0 ? declared : null;
      partie.version = fraicheur(response.headers);

      const writer = createWriteStream(destPath, { flags: ajout ? 'a' : 'w' });
      await pipeline(response.data, writer);
      received = await tailleDe(destPath);

      // Une archive tronquée ne lève pas toujours d'erreur : on le détecte ici
      // plutôt que de laisser l'extraction échouer sur un ZIP corrompu.
      if (expected !== null && received !== expected) {
        throw new Error(`téléchargement tronqué : ${received} octets reçus sur ${expected} attendus`);
      }

      logger.info(
        { url, origine: cible.origine, bytes: received, attempt, reprises, durationMs: Date.now() - attemptStart },
        'Archive downloaded',
      );

      return { bytes: received, attempts: attempt, durationMs: Date.now() - startedAt };
    } catch (error) {
      // Ce que `aborted` ne disait pas.
      try {
        received = (await fs.promises.stat(destPath)).size;
      } catch {
        received = 0;
      }
      const libre = await freeBytes(destPath.substring(0, destPath.lastIndexOf('/')) || '/tmp');

      const diagnostic = {
        url,
        attempt,
        maxAttempts: opts.maxAttempts,
        httpStatus: httpStatus(error),
        error: errorMessage(error),
        causes: causeChain(error),
        bytesReceived: received,
        bytesExpected: expected,
        freeDiskBytes: libre,
        attemptDurationMs: Date.now() - attemptStart,
      };
      lastDiagnostic = JSON.stringify(diagnostic);

      // Plage au-delà de la fin : la partie gardée ne correspond à rien. On
      // repart de zéro, une tentative consommée.
      if (httpStatus(error) === 416 && reprise && attempt < opts.maxAttempts) {
        logger.warn(diagnostic, 'Reprise hors du fichier : téléchargement repris depuis le début');
        partie.version = null;
        await fs.promises.rm(destPath, { force: true });
        continue;
      }

      // On relance TOUJOURS l'erreur d'origine, jamais une Error enveloppée :
      // des appelants s'appuient sur `httpStatus(error)` pour décider quoi
      // faire — scrutins-client bascule sur un autre nom d'archive quand il
      // reçoit un 404. Envelopper l'erreur casserait ce repli en silence.
      if (!isRetryable(error)) {
        logger.error(diagnostic, 'Download failed, not retryable');
        throw error;
      }

      // Une partie de l'archive est reçue, sur une version identifiée : on
      // reprend là où on s'est arrêté, sans consommer de tentative.
      const enReprise = received > 0 && !!partie.version?.etag;
      if (enReprise && reprises < opts.reprisesMax) {
        reprises++;
        logger.warn({ ...diagnostic, reprise: reprises }, 'Download cut, resuming');
        attempt--;
        await sleep(Math.min(ATTENTE_REPRISE_MS, opts.backoffMs));
        await revenirAuCache();
        continue;
      }

      if (attempt === opts.maxAttempts) {
        logger.error(diagnostic, 'Download failed, no attempts left');
        throw error;
      }

      const wait = opts.backoffMs * 2 ** (attempt - 1);
      logger.warn({ ...diagnostic, retryInMs: wait }, 'Download failed, retrying');
      await sleep(wait);
      await revenirAuCache();
    }
  }

  // Inatteignable : la boucle sort par return ou par throw.
  throw new Error(`Téléchargement échoué — ${lastDiagnostic}`);
}
