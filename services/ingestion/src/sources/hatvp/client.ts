// =============================================================================
// Client HATVP - Récupération des données de lobbying
// Répertoire des représentants d'intérêts
// Source: https://www.hatvp.fr/open-data-repertoire/
// =============================================================================

import axios from 'axios';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';
import { parse } from 'csv-parse/sync';
import { logger } from '../../utils/logger';
import { dateFrancaise, nombreCsv, type ExerciceHatvp } from './exercices';

/** Ligne d'un CSV HATVP parsé avec `columns: true` (toutes les valeurs sont des chaînes). */
type CsvRow = Record<string, string>;

// =============================================================================
// CLIENT
// =============================================================================

export class HATVPClient {
  private baseUrl: string;

  constructor() {
    this.baseUrl = 'https://www.hatvp.fr/agora/opendata';
    logger.info('HATVPClient initialized');
  }

  // ===========================================================================
  // DOWNLOAD
  // ===========================================================================

  private async downloadFile(url: string, destPath: string): Promise<void> {
    logger.debug({ url, destPath }, 'Downloading HATVP file...');

    const response = await axios({
      method: 'GET',
      url,
      responseType: 'stream',
      timeout: 300000, // 5 minutes pour gros fichiers
      headers: {
        'User-Agent': 'CLAIR-Bot/1.0 (https://github.com/clair)',
        Accept: 'application/octet-stream, application/json, */*',
      },
    });

    const writer = createWriteStream(destPath);
    await pipeline(response.data, writer);

    logger.debug({ destPath }, 'File downloaded');
  }

  private async extractZip(zipPath: string, extractDir: string): Promise<void> {
    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);

    await fs.promises.mkdir(extractDir, { recursive: true });
    await execAsync(`unzip -q -o "${zipPath}" -d "${extractDir}"`, {
      maxBuffer: 1024 * 1024 * 100,
    });
  }

  // ===========================================================================
  // GET DATA FROM CSV (More detailed than JSON)
  // ===========================================================================

  async getDataFromCSV(limit?: number): Promise<{
    lobbyistes: Array<{
      id: string;
      denomination: string;
      identifiantNational: string;
      typeIdentifiant: string;
      categorie: string | null;
      dateCessation: Date | null;
      adresse: string | null;
      codePostal: string | null;
      ville: string | null;
      siteWeb: string | null;
      secteurs: string[];
      nbCollaborateurs: number;
    }>;
    activites: Array<{
      activiteId: string;
      exerciceId: string;
      lobbyisteId: string;
      objet: string;
      datePublication: string | null;
      domaines: string[];
    }>;
    exercices: Array<ExerciceHatvp & { lobbyisteId: string; nombreActivite: number }>;
    actionDetails: Array<{
      activiteId: string;
      actionId: string;
      typeActions: string[];
      cibles: Array<{ type: string; nom: string | null }>;
      decisions: string[];
    }>;
  }> {
    const csvUrl = `${this.baseUrl}/csv/Vues_Separees_CSV.zip`;
    const tempDir = path.join(os.tmpdir(), 'clair-hatvp-csv');
    const zipPath = path.join(tempDir, 'hatvp_csv.zip');
    const extractDir = path.join(tempDir, 'extracted');

    try {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
      await fs.promises.mkdir(tempDir, { recursive: true });

      // Download
      logger.info({ url: csvUrl }, 'Downloading HATVP CSV archive...');
      await this.downloadFile(csvUrl, zipPath);

      // Extract
      logger.info('Extracting CSV archive...');
      await this.extractZip(zipPath, extractDir);

      // Parse CSV files
      const csvDir = path.join(extractDir, 'Vues_Separees');

      // 1. Informations générales (lobbyistes)
      logger.info('Parsing informations_generales.csv...');
      const lobbyistesContent = await fs.promises.readFile(
        path.join(csvDir, '1_informations_generales.csv'),
        'utf-8'
      );
      const lobbyistesRaw = parse(lobbyistesContent, {
        delimiter: ';',
        columns: true,
        skip_empty_lines: true,
        relax_quotes: true,
        relax_column_count: true,
      }) as CsvRow[];

      const lobbyisteIds = new Set(lobbyistesRaw.slice(0, limit || undefined).map((r: CsvRow) => r.representants_id));

      // 2. Parse secteurs d'activité
      logger.info('Parsing secteurs_activites.csv...');
      const secteursContent = await fs.promises.readFile(
        path.join(csvDir, '9_secteurs_activites.csv'),
        'utf-8'
      );
      const secteursRaw = parse(secteursContent, {
        delimiter: ';',
        columns: true,
        skip_empty_lines: true,
        relax_quotes: true,
        relax_column_count: true,
      }) as CsvRow[];

      // Group secteurs by lobbyiste
      const secteursByLobbyiste = new Map<string, string[]>();
      for (const row of secteursRaw) {
        if (!lobbyisteIds.has(row.representants_id)) continue;
        const list = secteursByLobbyiste.get(row.representants_id ?? '') || [];
        if (row.secteur_activite) list.push(row.secteur_activite);
        secteursByLobbyiste.set((row.representants_id ?? ''), list);
      }

      // 3. Parse collaborateurs (pour compter nb lobbyistes)
      logger.info('Parsing collaborateurs.csv...');
      const collabContent = await fs.promises.readFile(
        path.join(csvDir, '3_collaborateurs.csv'),
        'utf-8'
      );
      const collabRaw = parse(collabContent, {
        delimiter: ';',
        columns: true,
        skip_empty_lines: true,
        relax_quotes: true,
        relax_column_count: true,
      }) as CsvRow[];

      // Count collaborateurs by lobbyiste
      const collabCountByLobbyiste = new Map<string, number>();
      for (const row of collabRaw) {
        if (!lobbyisteIds.has(row.representants_id)) continue;
        const count = collabCountByLobbyiste.get(row.representants_id ?? '') || 0;
        collabCountByLobbyiste.set((row.representants_id ?? ''), count + 1);
      }

      // Build lobbyistes with enriched data
      const lobbyistes = lobbyistesRaw
        .filter((row: CsvRow) => lobbyisteIds.has(row.representants_id))
        .map((row: CsvRow) => ({
          id: row.representants_id ?? '',
          denomination: row.denomination ?? '',
          identifiantNational: row.identifiant_national ?? '',
          typeIdentifiant: row.type_identifiant_national ?? '',
          categorie: row.label_categorie_organisation?.trim() || null,
          dateCessation: dateFrancaise(row.dateCessation),
          adresse: row.adresse || null,
          codePostal: row.code_postal || null,
          ville: row.ville || null,
          siteWeb: row.site_web || null,
          secteurs: secteursByLobbyiste.get(row.representants_id ?? '') || [],
          nbCollaborateurs: collabCountByLobbyiste.get(row.representants_id ?? '') || 0,
        }));

      logger.info({ count: lobbyistes.length }, 'Lobbyistes loaded from CSV');

      // 4. Exercices
      logger.info('Parsing exercices.csv...');
      const exercicesContent = await fs.promises.readFile(
        path.join(csvDir, '15_exercices.csv'),
        'utf-8'
      );
      const exercicesRaw = parse(exercicesContent, {
        delimiter: ';',
        columns: true,
        skip_empty_lines: true,
        relax_quotes: true,
        relax_column_count: true,
      }) as CsvRow[];

      const exercices = exercicesRaw
        .filter((row: CsvRow) => lobbyisteIds.has(row.representants_id))
        .map((row: CsvRow) => {
          // Un exercice sans déclaration a `montant_depense` vide mais
          // `montant_depense_inf` à 0, comme la tranche « < 10 000 € » : c'est
          // le libellé, et lui seul, qui dit si un montant est publié.
          const montantLibelle = row.montant_depense?.trim() || null;

          return {
            exerciceId: row.exercices_id ?? '',
            lobbyisteId: row.representants_id ?? '',
            dateDebut: row.date_debut || null,
            dateFin: row.date_fin || null,
            montantDepense: montantLibelle ? nombreCsv(row.montant_depense_inf) : null,
            montantLibelle,
            nombreActivite: parseInt(row.nombre_activites || '0', 10),
            nombreSalaries: nombreCsv(row.nombre_salaries),
            defautDeclaration: row.declaration_incomplete === 'True',
          };
        });

      logger.info({ count: exercices.length }, 'Exercices loaded from CSV');

      // Create maps for linking
      const exerciceToLobbyiste = new Map<string, string>();
      for (const ex of exercices) {
        exerciceToLobbyiste.set((ex.exerciceId ?? ''), (ex.lobbyisteId ?? ''));
      }
      const exerciceIds = new Set(exercices.map((e) => e.exerciceId));

      // 5. Objets d'activités
      logger.info('Parsing objets_activites.csv...');
      const activitesContent = await fs.promises.readFile(
        path.join(csvDir, '8_objets_activites.csv'),
        'utf-8'
      );
      const activitesRaw = parse(activitesContent, {
        delimiter: ';',
        columns: true,
        skip_empty_lines: true,
        relax_quotes: true,
        relax_column_count: true,
      }) as CsvRow[];

      // 6. Domaines d'intervention par activité
      logger.info('Parsing domaines_intervention.csv...');
      const domainesContent = await fs.promises.readFile(
        path.join(csvDir, '7_domaines_intervention.csv'),
        'utf-8'
      );
      const domainesRaw = parse(domainesContent, {
        delimiter: ';',
        columns: true,
        skip_empty_lines: true,
        relax_quotes: true,
        relax_column_count: true,
      }) as CsvRow[];

      const domainesByActivite = new Map<string, string[]>();
      for (const row of domainesRaw) {
        const list = domainesByActivite.get(row.activite_id ?? '') || [];
        if (row.domaines_intervention_actions_menees) {
          list.push(row.domaines_intervention_actions_menees);
        }
        domainesByActivite.set((row.activite_id ?? ''), list);
      }

      const activites = activitesRaw
        .filter((row: CsvRow) => exerciceIds.has(row.exercices_id ?? ''))
        .map((row: CsvRow) => ({
          activiteId: row.activite_id ?? '',
          exerciceId: row.exercices_id ?? '',
          lobbyisteId: exerciceToLobbyiste.get(row.exercices_id ?? '') || '',
          objet: row.objet_activite || '',
          datePublication: row.date_publication_activite || null,
          domaines: domainesByActivite.get(row.activite_id ?? '') || [],
        }));

      logger.info({ count: activites.length }, 'Activites loaded from CSV');

      // 7. Observations (link between activite_id and action_representation_interet_id)
      logger.info('Parsing observations.csv...');
      const obsContent = await fs.promises.readFile(
        path.join(csvDir, '14_observations.csv'),
        'utf-8'
      );
      const obsRaw = parse(obsContent, {
        delimiter: ';',
        columns: true,
        skip_empty_lines: true,
        relax_quotes: true,
        relax_column_count: true,
      }) as CsvRow[];

      // Map action_id -> activite_id(s)
      const actionToActivite = new Map<string, string>();
      const activiteToAction = new Map<string, string>();
      for (const row of obsRaw) {
        if (row.action_representation_interet_id && row.activite_id) {
          actionToActivite.set(row.action_representation_interet_id, row.activite_id);
          activiteToAction.set(row.activite_id, row.action_representation_interet_id);
        }
      }

      // 8. Actions menées (types d'actions)
      logger.info('Parsing actions_menees.csv...');
      const actionsMeneesContent = await fs.promises.readFile(
        path.join(csvDir, '10_actions_menees.csv'),
        'utf-8'
      );
      const actionsMeneesRaw = parse(actionsMeneesContent, {
        delimiter: ';',
        columns: true,
        skip_empty_lines: true,
        relax_quotes: true,
        relax_column_count: true,
      }) as CsvRow[];

      const typeActionsByActionId = new Map<string, string[]>();
      for (const row of actionsMeneesRaw) {
        const actionId = row.action_representation_interet_id;
        const list = typeActionsByActionId.get(actionId ?? '') || [];
        if (row.action_menee) list.push(row.action_menee);
        typeActionsByActionId.set((actionId ?? ''), list);
      }

      // 9. Ministères/responsables publics (cibles)
      logger.info('Parsing ministeres_aai_api.csv...');
      const ministeresContent = await fs.promises.readFile(
        path.join(csvDir, '13_ministeres_aai_api.csv'),
        'utf-8'
      );
      const ministeresRaw = parse(ministeresContent, {
        delimiter: ';',
        columns: true,
        skip_empty_lines: true,
        relax_quotes: true,
        relax_column_count: true,
      }) as CsvRow[];

      const ciblesByActionId = new Map<string, Array<{ type: string; nom: string | null }>>();
      for (const row of ministeresRaw) {
        const actionId = row.action_representation_interet_id;
        const list = ciblesByActionId.get(actionId ?? '') || [];
        if (row.responsable_public || row.departement_ministeriel) {
          list.push({
            type: row.responsable_public || row.departement_ministeriel || '',
            nom: row.responsable_public_ou_dpt_ministeriel_autre || null,
          });
        }
        ciblesByActionId.set((actionId ?? ''), list);
      }

      // 10. Décisions concernées
      logger.info('Parsing decisions_concernees.csv...');
      const decisionsContent = await fs.promises.readFile(
        path.join(csvDir, '12_decisions_concernees.csv'),
        'utf-8'
      );
      const decisionsRaw = parse(decisionsContent, {
        delimiter: ';',
        columns: true,
        skip_empty_lines: true,
        relax_quotes: true,
        relax_column_count: true,
      }) as CsvRow[];

      const decisionsByActionId = new Map<string, string[]>();
      for (const row of decisionsRaw) {
        const actionId = row.action_representation_interet_id;
        const list = decisionsByActionId.get(actionId ?? '') || [];
        if (row.decision_concernee) list.push(row.decision_concernee);
        decisionsByActionId.set((actionId ?? ''), list);
      }

      // Build action details
      const activiteIds = new Set(activites.map((a) => a.activiteId));
      const actionDetails: Array<{
        activiteId: string;
        actionId: string;
        typeActions: string[];
        cibles: Array<{ type: string; nom: string | null }>;
        decisions: string[];
      }> = [];

      for (const [activiteId, actionId] of activiteToAction) {
        if (!activiteIds.has(activiteId)) continue;
        actionDetails.push({
          activiteId,
          actionId,
          typeActions: typeActionsByActionId.get(actionId) || [],
          cibles: ciblesByActionId.get(actionId) || [],
          decisions: decisionsByActionId.get(actionId) || [],
        });
      }

      logger.info({ count: actionDetails.length }, 'Action details loaded from CSV');

      return { lobbyistes, activites, exercices, actionDetails };
    } finally {
      try {
        await fs.promises.rm(tempDir, { recursive: true, force: true });
      } catch (e) {
        // Ignore
      }
    }
  }
}

export default HATVPClient;
