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
    /** `abstentions`/`nonVotants` depuis la 15e, `abstention`/`nonVotant` en 14e. */
    decompteVoix: {
      nonVotants?: string;
      nonVotant?: string;
      pour: string;
      contre: string;
      abstentions?: string;
      abstention?: string;
      nonVotantsVolontaires?: string;
    };
    /** `pours`/`contres` depuis la 15e, `pour`/`contre` en 14e. */
    decompteNominatif?: {
      nonVotants?: { votant: ANVotant | ANVotant[] } | null;
      pours?: { votant: ANVotant | ANVotant[] } | null;
      pour?: { votant: ANVotant | ANVotant[] } | null;
      contres?: { votant: ANVotant | ANVotant[] } | null;
      contre?: { votant: ANVotant | ANVotant[] } | null;
      abstentions?: { votant: ANVotant | ANVotant[] } | null;
    };
  };
}

export interface ANVotant {
  acteurRef: string;
  mandatRef: string;
  parDelegation?: string; // "true" | "false" ; absent en 14e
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
  /** Faux quand la source ne nomme que les dissidents (cf. `ventilationPubliee`). */
  votesComplets: boolean;
  /** Ce que la source publie d'un scrutin aux votes incomplets, null sinon. */
  ventilationPubliee: VentilationPubliee | null;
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

/**
 * Modes de publication des votes (`modePublicationDesVotes`). De juillet 2012 à
 * février 2014, un scrutin public ordinaire ne publiait que la position de
 * chaque groupe et ses dissidents (Règlement de l'AN, art. 68 al. 4 alors en
 * vigueur) : 710 scrutins de la 14e. Tous les autres, et tous ceux depuis la
 * 15e, nomment chaque votant.
 */
export const MODE_NOMINATIF = 'DecompteNominatif';
export const MODE_DISSIDENTS = 'DecompteDissidentsPositionGroupe';

/** Un groupe d'un scrutin aux votes incomplets, tel que l'Assemblée le publie. */
export interface VentilationGroupe {
  /** Groupe politique (`PO…`), `source_id` de `groupes_politiques`. */
  organeRef: string;
  membres: number;
  positionMajoritaire: string;
  pour: number;
  contre: number;
  abstention: number;
  nonVotant: number;
  /** Les seuls votants nommés : ceux qui n'ont pas suivi la position du groupe. */
  dissidents: { pour: string[]; contre: string[]; abstention: string[] };
  /** Non-votants nommés, avec leur cause quand elle est connue (#108). */
  nonVotants: Array<{ acteurRef: string; statut: StatutVotantAN | null }>;
}

export interface VentilationPubliee {
  groupes: VentilationGroupe[];
}

export interface ScrutinWithVotes {
  scrutin: TransformedScrutin;
  votes: TransformedVote[];
}

// =============================================================================
// CLIENT
// =============================================================================

/**
 * La première législature dont ce parseur lit l'archive des scrutins. Avant la
 * 14e, l'Assemblée ne publie pas de scrutins en open data.
 */
export const PREMIERE_LEGISLATURE_SCRUTINS_LUS = 14;

export class AssembleeNationaleScrutinsClient {
  private legislature: number;
  private baseUrl: string;

  constructor(legislature: number = LEGISLATURE_AN_COURANTE) {
    if (legislature < PREMIERE_LEGISLATURE_SCRUTINS_LUS) {
      throw new Error(
        `Scrutins de la ${legislature}e législature : pas d'archive en open data. Première législature lue : ${PREMIERE_LEGISLATURE_SCRUTINS_LUS}e.`,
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
   *  `Scrutins.json.zip` (16e, 17e) ou `Scrutins_XV.json.zip` (15e, 14e). */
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

      const results: ScrutinWithVotes[] = [];

      // Charger les scrutins
      const jsonDir = path.join(extractDir, 'json');
      if (!(await fs.promises.access(jsonDir).then(() => true, () => false))) {
        // 14e : un seul fichier, `{"scrutins": {"scrutin": [...]}}`, et non un
        // fichier par scrutin sous `json/`.
        const fichiers = (await fs.promises.readdir(extractDir)).filter((f) => f.endsWith('.json'));
        if (fichiers.length !== 1) {
          throw new Error(`Archive des scrutins sans dossier json/ : un seul fichier attendu, ${fichiers.length} trouvés`);
        }
        const scrutins = scrutinsDeLExport(JSON.parse(await fs.promises.readFile(path.join(extractDir, fichiers[0]!), 'utf-8')))
          .sort((a, b) => parseInt(b.numero, 10) - parseInt(a.numero, 10));
        logger.info({ count: scrutins.length, fichier: fichiers[0] }, 'Parsing scrutins (archive en un fichier)...');
        for (const scrutin of scrutins) {
          if (options.limit && results.length >= options.limit) break;
          const transformed = this.transformScrutin(scrutin);
          if (transformed) results.push(transformed);
        }
        logger.info({ scrutins: results.length }, 'Parsing completed');
        return results;
      }

      const scrutinFiles = await fs.promises.readdir(jsonDir);

      logger.info({ count: scrutinFiles.length }, 'Parsing scrutins...');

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

      // Extraire les votes individuels. Un scrutin dont la source ne nomme que
      // les dissidents n'écrit aucun vote : ses votants partiels fausseraient la
      // présence, la participation, la loyauté et les majorités de groupe
      // calculées depuis `votes`. Ce que la source publie va dans la ventilation.
      const mode = scrutin.modePublicationDesVotes;
      if (mode !== MODE_NOMINATIF && mode !== MODE_DISSIDENTS) {
        logger.error({ scrutinId: scrutin.uid, mode }, 'Mode de publication des votes inconnu : scrutin ignoré');
        return null;
      }
      const votesComplets = mode === MODE_NOMINATIF;
      const votes = votesComplets ? this.extractVotes(scrutin) : [];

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
          votesComplets,
          ventilationPubliee: votesComplets ? null : ventilationPubliee(scrutin),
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

const enListe = <T>(v: T | T[] | null | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Les scrutins d'une archive en un seul fichier (14e) : `{"scrutins": {"scrutin": [...]}}`. */
export function scrutinsDeLExport(json: unknown): ANScrutin[] {
  const racine = (json as { scrutins?: { scrutin?: ANScrutin | ANScrutin[] } } | null)?.scrutins;
  return enListe(racine?.scrutin).filter((s): s is ANScrutin => typeof s?.uid === 'string');
}

const groupesDuScrutin = (scrutin: ANScrutin): ANGroupeVote[] => enListe(scrutin.ventilationVotes?.organe?.groupes?.groupe);

/** Les votants d'une position, sous son nom de la 15e (`pours`) ou de la 14e (`pour`). */
const votantsDe = (liste: { votant: ANVotant | ANVotant[] } | null | undefined): ANVotant[] =>
  enListe(liste?.votant).filter((v) => typeof v?.acteurRef === 'string' && v.acteurRef !== '');

const entier = (v: string | undefined): number => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isNaN(n) ? 0 : n;
};

/**
 * Ce que la source publie d'un scrutin aux votes incomplets : par groupe,
 * l'effectif, la position majoritaire, les voix et les seuls votants nommés
 * (dissidents, non-votants). Rien n'est déduit pour les membres non nommés.
 */
export function ventilationPubliee(scrutin: ANScrutin): VentilationPubliee {
  return {
    groupes: groupesDuScrutin(scrutin)
      .filter((g) => typeof g.organeRef === 'string' && g.organeRef !== '')
      .map((g) => {
        const dv = g.vote?.decompteVoix;
        const dn = g.vote?.decompteNominatif;
        const refs = (l: { votant: ANVotant | ANVotant[] } | null | undefined) => votantsDe(l).map((v) => v.acteurRef);
        return {
          organeRef: g.organeRef,
          membres: entier(g.nombreMembresGroupe),
          positionMajoritaire: g.vote?.positionMajoritaire ?? '',
          pour: entier(dv?.pour),
          contre: entier(dv?.contre),
          abstention: entier(dv?.abstentions ?? dv?.abstention),
          nonVotant: entier(dv?.nonVotants ?? dv?.nonVotant),
          dissidents: {
            pour: [...refs(dn?.pours), ...refs(dn?.pour)],
            contre: [...refs(dn?.contres), ...refs(dn?.contre)],
            abstention: refs(dn?.abstentions),
          },
          nonVotants: votantsDe(dn?.nonVotants).map((v) => ({ acteurRef: v.acteurRef, statut: statutVotantAN(v.causePositionVote) })),
        };
      }),
  };
}

/** Votes nominatifs d'un scrutin, non-votants de droit compris (#108). */
export function extraireVotesAN(scrutin: ANScrutin): TransformedVote[] {
  const votes: TransformedVote[] = [];

  const groupeArray = groupesDuScrutin(scrutin);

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

    // Votes POUR (`pours` depuis la 15e, `pour` en 14e)
    {
      const votants = [...votantsDe(decompteNominatif.pours), ...votantsDe(decompteNominatif.pour)];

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

    // Votes CONTRE (`contres` depuis la 15e, `contre` en 14e)
    {
      const votants = [...votantsDe(decompteNominatif.contres), ...votantsDe(decompteNominatif.contre)];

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
