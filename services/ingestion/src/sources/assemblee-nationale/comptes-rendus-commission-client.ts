// =============================================================================
// Client des comptes rendus de réunion de commission — Assemblée nationale
// =============================================================================
//
// Source : https://www.assemblee-nationale.fr/dyn/docs/<compteRenduRef>.html
//
// La référence du compte rendu (`CRCANR5L17S2026PO59051N090`) nous vient déjà
// de l'agenda, sur chaque réunion. Elle ouvre une page qui ne porte que le
// titre et un lien vers le PDF : c'est ce PDF qui contient le compte rendu.
//
// POURQUOI ON NE DEVINE PAS L'URL DU PDF. Elle s'écrit
// `/dyn/17/comptes-rendus/<slug>/l17<slug><session><numéro>_compte-rendu.pdf`,
// où `<slug>` est un raccourci d'organe (`cion_lois`, `cion-eco`, `ega`, `ots`,
// `cetiktok`…) qui ne figure nulle part dans nos données et dont la forme varie
// d'un organe à l'autre, tirets et tirets bas mélangés. On lit donc le lien sur
// la page plutôt que de reconstruire une table de correspondance de plus de
// cent entrées qu'il faudrait tenir à jour à chaque commission d'enquête créée.
//
// TOUTES LES RÉUNIONS N'ONT PAS DE PDF. Sur 22 organes sondés, 5 n'en avaient
// aucun — des groupes d'amitié, pour l'essentiel, dont l'agenda porte une
// référence de compte rendu sans que rien ne soit publié. `null` est donc une
// réponse normale, pas une erreur.
// =============================================================================

import axios, { AxiosInstance } from 'axios';
import pLimit from 'p-limit';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { logger } from '../../utils/logger';
import { errorMessage, httpStatus } from '../../utils/errors';

const BASE_URL = 'https://www.assemblee-nationale.fr';
const DELAI_ENTRE_REQUETES_MS = 350;
const ATTENTE_SECONDE_CHANCE_MS = 2_000;

/**
 * Comptes rendus lus en même temps. Le temps d'une lecture est presque tout
 * entier de l'attente (la conversion d'un PDF prend 0,1 s) : la synchro de nuit
 * en relit plus de deux cents, un par un, en 11 à 60 minutes selon l'humeur du
 * site (décembre 2026).
 */
const LECTURES_SIMULTANEES = 4;

/**
 * Lit les réunions par quatre, mais une par une et dans l'ordre donné quand
 * elles partagent un compte rendu. L'Assemblée garde la référence d'une réunion
 * annulée sur celle qui la remplace (4 cas en décembre 2026) : leurs prises de
 * parole ont le même `source_uid`, et c'est la première écrite qui les porte.
 * Sans cet ordre, la réunion retenue changerait d'une nuit à l'autre.
 */
export async function lireParCompteRendu<T extends { compteRenduRef: string | null }>(
  reunions: readonly T[],
  lire: (reunion: T) => Promise<void>,
): Promise<void> {
  const parRef = new Map<string, T[]>();
  for (const reunion of reunions) {
    const ref = reunion.compteRenduRef ?? '';
    const memes = parRef.get(ref);
    if (memes) memes.push(reunion);
    else parRef.set(ref, [reunion]);
  }
  const limite = pLimit(LECTURES_SIMULTANEES);
  await Promise.all([...parRef.values()].map((memes) => limite(async () => {
    for (const reunion of memes) await lire(reunion);
  })));
}

/** Le lien vers le PDF, tel qu'il est écrit dans la page de notice. */
const LIEN_PDF = /href="(\/dyn\/[^"]*_compte-rendu\.pdf)"/u;

export interface CompteRenduTelecharge {
  /** L'URL du PDF, à conserver comme `sourceUrl` des interventions. */
  url: string;
  /** Le texte rendu par `pdftotext -layout`. */
  texte: string;
}

export class ComptesRendusCommissionClient {
  private readonly http: AxiosInstance;
  private readonly textes: Map<string, CompteRenduTelecharge> | null;

  /**
   * `garderTextes` : ne lire qu'une fois chaque compte rendu pendant la vie du
   * client. La synchro de nuit cherche dans les mêmes PDF d'abord les débats,
   * puis les tableaux d'avis. Un compte rendu absent ou illisible n'est jamais
   * retenu : la seconde étape le redemande.
   */
  constructor(options: { garderTextes?: boolean } = {}) {
    this.textes = options.garderTextes ? new Map() : null;
    this.http = axios.create({
      baseURL: BASE_URL,
      timeout: 60_000,
      // Sans timeout explicite, un conteneur d'ingestion peut rester bloqué
      // toute la nuit sur une requête qui ne répond jamais.
      headers: { 'User-Agent': 'CLAIR/1.0 (+https://clair.vote)' },
      maxRedirects: 5,
    });
    logger.info('ComptesRendusCommissionClient initialized');
  }

  private async pause(): Promise<void> {
    await new Promise((r) => setTimeout(r, DELAI_ENTRE_REQUETES_MS));
  }

  /**
   * Une seconde chance quand le site coupe, tarde ou répond en erreur : sans
   * elle, un compte rendu paru ce jour attendrait la nuit suivante. Un refus
   * net (404) n'est pas rejoué.
   */
  private async demander<T>(url: string, responseType: 'text' | 'arraybuffer'): Promise<T> {
    try {
      return (await this.http.get<T>(url, { responseType })).data;
    } catch (err) {
      const status = httpStatus(err);
      if (status !== undefined && status !== 429 && status < 500) throw err;
      await new Promise((r) => setTimeout(r, ATTENTE_SECONDE_CHANCE_MS));
      return (await this.http.get<T>(url, { responseType })).data;
    }
  }

  /**
   * L'URL du PDF d'un compte rendu, ou `null` quand rien n'est publié.
   */
  async urlDuPdf(compteRenduRef: string): Promise<string | null> {
    try {
      const data = await this.demander<string>(`/dyn/docs/${compteRenduRef}.html`, 'text');
      const lien = LIEN_PDF.exec(data);
      return lien ? `${BASE_URL}${lien[1]}` : null;
    } catch (err) {
      logger.warn(
        { compteRenduRef, status: httpStatus(err), error: errorMessage(err) },
        'Notice de compte rendu de commission inaccessible'
      );
      return null;
    }
  }

  /**
   * Le texte d'un compte rendu, ou `null` si rien n'est publié ou lisible.
   *
   * `pdftotext -layout` conserve l'indentation, dont le parseur a besoin pour
   * délimiter les paragraphes ; sans `-layout`, tout revient en colonne 0 et
   * les en-têtes d'orateur coupés sur deux lignes deviennent introuvables.
   */
  async texteDuCompteRendu(compteRenduRef: string): Promise<CompteRenduTelecharge | null> {
    const connu = this.textes?.get(compteRenduRef);
    if (connu) return connu;
    const lu = await this.telechargerTexte(compteRenduRef);
    if (lu) this.textes?.set(compteRenduRef, lu);
    return lu;
  }

  private async telechargerTexte(compteRenduRef: string): Promise<CompteRenduTelecharge | null> {
    const url = await this.urlDuPdf(compteRenduRef);
    if (!url) return null;
    await this.pause();

    const dossier = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'clair-cr-'));
    const pdf = path.join(dossier, 'cr.pdf');
    const txt = path.join(dossier, 'cr.txt');
    try {
      const data = await this.demander<ArrayBuffer>(url.slice(BASE_URL.length), 'arraybuffer');
      await fs.promises.writeFile(pdf, Buffer.from(data));

      const { execFile } = await import('child_process');
      const { promisify } = await import('util');
      await promisify(execFile)('pdftotext', ['-layout', '-enc', 'UTF-8', pdf, txt], {
        timeout: 120_000,
      });

      return { url, texte: await fs.promises.readFile(txt, 'utf8') };
    } catch (err) {
      logger.warn(
        { compteRenduRef, url, error: errorMessage(err) },
        'Compte rendu de commission illisible'
      );
      return null;
    } finally {
      await fs.promises.rm(dossier, { recursive: true, force: true }).catch(() => undefined);
      await this.pause();
    }
  }
}
