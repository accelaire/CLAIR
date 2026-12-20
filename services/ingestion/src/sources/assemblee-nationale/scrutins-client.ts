// =============================================================================
// Client Assemblée Nationale Open Data - Récupération des scrutins
// =============================================================================

import { LEGISLATURE_AN_COURANTE } from '../../workers/mandats';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { logger } from '../../utils/logger';
import { errorMessage, httpStatus } from '../../utils/errors';
import { downloadWithRetry } from '../../utils/download';
import { chambreScrutinAN, type ChambreScrutinAN } from '../../utils/chambre-scrutin';

// =============================================================================
// TYPES - Structure des données AN Scrutins
// =============================================================================

export interface ANScrutin {
  uid: string;
  numero: string;
  organeRef: string;
  legislature: string;
  sessionRef: string;
  seanceRef: string;
  dateScrutin: string;
  quantiemeJourSeance: string;
  typeVote: {
    codeTypeVote: string; // "SPO" (ordinaire), "SPS" (solennel), etc.
    libelleTypeVote: string;
    typeMajorite: string;
  };
  sort: {
    code: string; // "adopté", "rejeté"
    libelle: string;
  };
  titre: string;
  demandeur?: {
    texte: string;
    referenceLegislative?: string | null;
  };
  objet?: {
    libelle: string;
    dossierLegislatif?: string | null;
    referenceLegislative?: string | null;
  };
  modePublicationDesVotes: string;
  syntheseVote: {
    nombreVotants: string;
    suffragesExprimes: string;
    nbrSuffragesRequis: string;
    annonce: string;
    decompte: {
      nonVotants: string;
      pour: string;
      contre: string;
      abstentions: string;
      nonVotantsVolontaires: string;
    };
  };
  ventilationVotes: {
    organe: {
      organeRef: string;
      groupes: {
        groupe: ANGroupeVote[];
      };
    };
  };
  miseAuPoint?: {
    nonVotants?: ANVotant[] | null;
    pours?: ANVotant[] | null;
    contres?: ANVotant[] | null;
    abstentions?: ANVotant[] | null;
  };
  lieuVote: string;
}

export interface ANGroupeVote {
  organeRef: string;
  nombreMembresGroupe: string;
  vote: {
    positionMajoritaire: string;
    decompteVoix: {
      nonVotants: string;
      pour: string;
      contre: string;
      abstentions: string;
      nonVotantsVolontaires: string;
    };
    decompteNominatif?: {
      nonVotants?: { votant: ANVotant | ANVotant[] } | null;
      pours?: { votant: ANVotant | ANVotant[] } | null;
      contres?: { votant: ANVotant | ANVotant[] } | null;
      abstentions?: { votant: ANVotant | ANVotant[] } | null;
    };
  };
}

export interface ANVotant {
  acteurRef: string;
  mandatRef: string;
  parDelegation: string; // "true" | "false"
  numPlace?: string;
  causePositionVote?: string; // "PAN" (Président AN), "PSE" (Président Séance), "MG" (membre du gouvernement)
}

// =============================================================================
// TYPES TRANSFORMÉS (pour Prisma)
// =============================================================================

export interface TransformedScrutin {
  numero: number;
  /** `congres` pour un vote du Congrès (uid `VTCG…`), numéroté à part. */
  chambre: ChambreScrutinAN;
  date: Date;
  titre: string;
  typeVote: string; // 'ordinaire', 'solennel', 'motion'
  sort: string; // 'adopte', 'rejete'
  nombreVotants: number;
  nombrePour: number;
  nombreContre: number;
  nombreAbstention: number;
  // Enrichissement contexte
  objetLibelle: string | null;    // Description de l'objet voté
  demandeurTexte: string | null;  // Qui a demandé le vote
  seanceRef: string | null;       // Référence de la séance (pour lier aux débats)
  sourceUrl: string;
  sourceData: ANScrutin;
}

export interface TransformedVote {
  acteurRef: string; // PA123456
  position: 'pour' | 'contre' | 'abstention' | 'absent';
  parDelegation: boolean;
  /** Non-votant de droit : président de l'Assemblée, de séance, membre du gouvernement. */
  statutVotant?: StatutVotantAN | null;
}

export type StatutVotantAN = 'president_assemblee' | 'president_seance' | 'gouvernement';

/**
 * Causes de non-vote publiées par l'Assemblée sur chaque scrutin
 * (`decompteNominatif.nonVotants`). Ces députés ne peuvent pas voter : leurs
 * scrutins sortent du calcul de leur présence, comme au Sénat (ticket #108).
 * Yaël Braun-Pivet, présidente depuis 2022, affichait 1 % de présence.
 */
const CAUSES_NON_VOTE: Record<string, StatutVotantAN> = {
  PAN: 'president_assemblee',
  PSE: 'president_seance',
  MG: 'gouvernement',
};

export function statutVotantAN(cause: string | null | undefined): StatutVotantAN | null {
  return CAUSES_NON_VOTE[(cause ?? '').trim()] ?? null;
}

export interface ScrutinWithVotes {
  scrutin: TransformedScrutin;
  votes: TransformedVote[];
}

// =============================================================================
// CLIENT
// =============================================================================

/** La première législature dont ce parseur lit l'archive des scrutins. */
export const PREMIERE_LEGISLATURE_SCRUTINS_LUS = 15;

export class AssembleeNationaleScrutinsClient {
  private legislature: number;
  private baseUrl: string;

  constructor(legislature: number = LEGISLATURE_AN_COURANTE) {
    // L'archive de la 14e (`Scrutins_XIV`) écrit `pour`/`contre` au singulier et
    // ne nomme, avant mars 2014, que les dissidents : lue par ce parseur, elle
    // perdrait tous les votes pour et contre sans erreur. Refusée tant que son
    // format n'est pas lu (ticket #188).
    if (legislature < PREMIERE_LEGISLATURE_SCRUTINS_LUS) {
      throw new Error(
        `Scrutins de la ${legislature}e législature : format de l'archive non lu (votes au singulier, dissidents seulement avant mars 2014). Première législature lue : ${PREMIERE_LEGISLATURE_SCRUTINS_LUS}e.`,
      );
    }
    this.legislature = legislature;
    this.baseUrl = 'https://data.assemblee-nationale.fr/static/openData/repository';
    logger.info({ legislature }, 'AssembleeNationaleScrutinsClient initialized');
  }

  // ===========================================================================
  // DOWNLOAD & EXTRACT HELPERS
  // ===========================================================================

  /**
   * Toutes les archives AN viennent du même CDN, qui throttle sévèrement les
   * tirages répétés (mesuré le 2026-07-26 : 45x plus lent au 2e tirage
   * consécutif de la même archive). Un run télécharge plusieurs de ces archives
   * d'affilée, d'où des coupures dont le message « aborted » ne disait rien.
   * `downloadWithRetry` reprend avec backoff et journalise le contexte réel.
   */
  private async downloadFile(url: string, destPath: string): Promise<void> {
    await downloadWithRetry(url, destPath, { accept: 'application/zip' });
  }

  /** Chiffres romains de la législature (XV, XVI, XVII…) : l'AN suffixe certaines
   *  archives historiques avec, sans convention stable d'une législature à l'autre. */
  private static toRoman(n: number): string {
    const table: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    let rest = n;
    let out = '';
    for (const [value, symbol] of table) {
      while (rest >= value) {
        out += symbol;
        rest -= value;
      }
    }
    return out;
  }

  /** Télécharge la première archive disponible : l'AN nomme le fichier
   *  `Scrutins.json.zip` (16e, 17e) ou `Scrutins_XV.json.zip` (15e). */
  private async downloadScrutinsArchive(destPath: string): Promise<string> {
    const dir = `${this.baseUrl}/${this.legislature}/loi/scrutins`;
    const candidates = [
      `${dir}/Scrutins.json.zip`,
      `${dir}/Scrutins_${AssembleeNationaleScrutinsClient.toRoman(this.legislature)}.json.zip`,
    ];

    for (const url of candidates) {
      try {
        logger.info({ url }, 'Downloading scrutins archive...');
        await this.downloadFile(url, destPath);
        return url;
      } catch (error) {
        if (httpStatus(error) === 404) {
          logger.warn({ url }, 'Archive absente (404), essai du nom suivant');
          continue;
        }
        throw error;
      }
    }

    throw new Error(
      `Aucune archive de scrutins trouvée pour la législature ${this.legislature} (essayé: ${candidates.join(', ')})`,
    );
  }

  private async extractZip(zipPath: string, extractDir: string): Promise<void> {
    logger.debug({ zipPath, extractDir }, 'Extracting zip...');

    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);

    await fs.promises.mkdir(extractDir, { recursive: true });

    try {
      await execAsync(`unzip -q -o "${zipPath}" -d "${extractDir}"`, {
        maxBuffer: 1024 * 1024 * 100,
      });
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'unzip failed');
      throw new Error(`Zip extraction failed: ${errorMessage(error)}`);
    }
  }

  // ===========================================================================
  // FETCH SCRUTINS
  // ===========================================================================

  async getScrutins(options: { limit?: number } = {}): Promise<ScrutinWithVotes[]> {
    const tempDir = path.join(os.tmpdir(), 'clair-scrutins-an');
    const zipPath = path.join(tempDir, 'scrutins.zip');
    const extractDir = path.join(tempDir, 'extracted');

    try {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
      await fs.promises.mkdir(tempDir, { recursive: true });

      await this.downloadScrutinsArchive(zipPath);

      const stats = await fs.promises.stat(zipPath);
      logger.info({ sizeMB: (stats.size / 1024 / 1024).toFixed(2) }, 'Archive downloaded');

      logger.info('Extracting archive...');
      await this.extractZip(zipPath, extractDir);

      // Charger les scrutins
      const jsonDir = path.join(extractDir, 'json');
      const scrutinFiles = await fs.promises.readdir(jsonDir);

      logger.info({ count: scrutinFiles.length }, 'Parsing scrutins...');

      const results: ScrutinWithVotes[] = [];
      let processed = 0;

      // Trier par numéro décroissant pour avoir les plus récents d'abord
      const sortedFiles = scrutinFiles
        .filter(f => f.endsWith('.json'))
        .sort((a, b) => {
          const numA = parseInt(a.replace(/\D/g, ''), 10);
          const numB = parseInt(b.replace(/\D/g, ''), 10);
          return numB - numA;
        });

      for (const file of sortedFiles) {
        if (options.limit && processed >= options.limit) break;

        try {
          const content = await fs.promises.readFile(path.join(jsonDir, file), 'utf-8');
          const data = JSON.parse(content);

          if (!data.scrutin) continue;

          const transformed = this.transformScrutin(data.scrutin);
          if (transformed) {
            results.push(transformed);
            processed++;
          }
        } catch (e) {
          logger.warn({ file, error: errorMessage(e) }, 'Error parsing scrutin');
        }
      }

      logger.info({ scrutins: results.length }, 'Parsing completed');

      return results;

    } finally {
      await fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  // ===========================================================================
  // TRANSFORMER
  // ===========================================================================

  private transformScrutin(scrutin: ANScrutin): ScrutinWithVotes | null {
    try {
      const numero = parseInt(scrutin.numero, 10);
      if (isNaN(numero)) return null;

      const date = new Date(scrutin.dateScrutin);
      if (isNaN(date.getTime())) return null;

      // Déterminer le type de vote
      let typeVote = 'ordinaire';
      const codeType = scrutin.typeVote?.codeTypeVote?.toUpperCase();
      if (codeType?.includes('SPS') || scrutin.typeVote?.libelleTypeVote?.toLowerCase().includes('solennel')) {
        typeVote = 'solennel';
      } else if (scrutin.titre?.toLowerCase().includes('motion de censure')) {
        typeVote = 'motion';
      }

      // Déterminer le sort
      let sort = 'rejete';
      const sortCode = scrutin.sort?.code?.toLowerCase();
      if (sortCode?.includes('adopt') || sortCode?.includes('approuv')) {
        sort = 'adopte';
      }

      const decompte = scrutin.syntheseVote?.decompte;
      const nombreVotants = parseInt(scrutin.syntheseVote?.nombreVotants || '0', 10);
      const nombrePour = parseInt(decompte?.pour || '0', 10);
      const nombreContre = parseInt(decompte?.contre || '0', 10);
      const nombreAbstention = parseInt(decompte?.abstentions || '0', 10);

      // Extraire les champs d'enrichissement
      const objetLibelle = scrutin.objet?.libelle || null;
      const demandeurTexte = scrutin.demandeur?.texte || null;
      const seanceRef = scrutin.seanceRef || null;

      // Extraire les votes individuels
      const votes = this.extractVotes(scrutin);

      return {
        scrutin: {
          numero,
          chambre: chambreScrutinAN(scrutin.uid),
          date,
          titre: scrutin.titre || `Scrutin n°${numero}`,
          typeVote,
          sort,
          nombreVotants,
          nombrePour,
          nombreContre,
          nombreAbstention,
          objetLibelle,
          demandeurTexte,
          seanceRef,
          sourceUrl: `https://www.assemblee-nationale.fr/dyn/${this.legislature}/scrutins/${scrutin.uid}`,
          sourceData: scrutin,
        },
        votes,
      };
    } catch (e) {
      logger.warn({ scrutinId: scrutin.uid, error: errorMessage(e) }, 'Error transforming scrutin');
      return null;
    }
  }

  private extractVotes(scrutin: ANScrutin): TransformedVote[] {
    return extraireVotesAN(scrutin);
  }
}

/** Votes nominatifs d'un scrutin, non-votants de droit compris (#108). */
export function extraireVotesAN(scrutin: ANScrutin): TransformedVote[] {
  const votes: TransformedVote[] = [];

  const groupes = scrutin.ventilationVotes?.organe?.groupes?.groupe;
  if (!groupes) return votes;

  const groupeArray = Array.isArray(groupes) ? groupes : [groupes];

  for (const groupe of groupeArray) {
    const decompteNominatif = groupe.vote?.decompteNominatif;
    if (!decompteNominatif) continue;

    // Non-votants de droit : une ligne « absent » avec la cause, qui sort le
    // scrutin du calcul de la présence. Les non-votants sans cause connue ne
    // sont pas écrits, comme avant.
    if (decompteNominatif.nonVotants?.votant) {
      const votants = Array.isArray(decompteNominatif.nonVotants.votant)
        ? decompteNominatif.nonVotants.votant
        : [decompteNominatif.nonVotants.votant];

      for (const votant of votants) {
        const statutVotant = statutVotantAN(votant?.causePositionVote);
        if (votant?.acteurRef && statutVotant) {
          votes.push({ acteurRef: votant.acteurRef, position: 'absent', parDelegation: false, statutVotant });
        }
      }
    }

    // Votes POUR
    if (decompteNominatif.pours?.votant) {
      const votants = Array.isArray(decompteNominatif.pours.votant)
        ? decompteNominatif.pours.votant
        : [decompteNominatif.pours.votant];

      for (const votant of votants) {
        if (votant?.acteurRef) {
          votes.push({
            acteurRef: votant.acteurRef,
            position: 'pour',
            parDelegation: votant.parDelegation === 'true',
          });
        }
      }
    }

    // Votes CONTRE
    if (decompteNominatif.contres?.votant) {
      const votants = Array.isArray(decompteNominatif.contres.votant)
        ? decompteNominatif.contres.votant
        : [decompteNominatif.contres.votant];

      for (const votant of votants) {
        if (votant?.acteurRef) {
          votes.push({
            acteurRef: votant.acteurRef,
            position: 'contre',
            parDelegation: votant.parDelegation === 'true',
          });
        }
      }
    }

    // Abstentions
    if (decompteNominatif.abstentions?.votant) {
      const votants = Array.isArray(decompteNominatif.abstentions.votant)
        ? decompteNominatif.abstentions.votant
        : [decompteNominatif.abstentions.votant];

      for (const votant of votants) {
        if (votant?.acteurRef) {
          votes.push({
            acteurRef: votant.acteurRef,
            position: 'abstention',
            parDelegation: votant.parDelegation === 'true',
          });
        }
      }
    }
  }

  return votes;
}

export default AssembleeNationaleScrutinsClient;
