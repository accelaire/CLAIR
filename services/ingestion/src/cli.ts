#!/usr/bin/env node
// =============================================================================
// CLI - Interface en ligne de commande pour l'ingestion
// =============================================================================

import 'dotenv/config';
import { Command } from 'commander';
import { syncTextesArticles } from './workers/textes-articles';
import { synchroniserIndexLegi } from './workers/index-legi';
import {
  fullSync,
  incrementalSync,
  smartSync,
  checkSourcesStatus,
  syncGroupes,
  syncDeputes,
  syncSenateurs,
  syncScrutins,
  syncScrutinsSenat,
  syncInterventions,
  syncInterventionsSenat,
  syncAmendements,
  syncAmendementsSenat,
  syncAmendementsSenatCsv,
  syncDossiers,
  syncDossiersSenat,
  linkScrutinsToAmendements,
  enrichScrutinsANAmendements,
  enrichScrutinsSenatAmendements,
  linkANScrutinsByTitle,
  unlinkANScrutinsWrongLegislature,
  unlinkScrutinsProcedureIncompatible,
  relinkScrutinsParVoteRefs,
  linkOrphanScrutinsByTFIDF,
  rattacherScrutinsAuDossierDuJour,
  linkOrphanScrutinsByTexteNumero,
  linkOrphansByLoiTitre,
  effacerDossiersDAutreLegislature,
  linkAmendementsToDossiers,
  linkAmendementsToDossiersByTexteRef,
  propagateDossierIdBySiblingTexteRef,
  effacerLiensAmendementApresLeVote,
  alignerDossierDesScrutinsSurLeursAmendements,
  syncCommissions,
  syncReunions,
  syncSeancesODJ,
  syncSenatReunions,
  syncSenatAgenda,
} from './workers/sync.js';
import { syncLobbyistes } from './workers/registre-lobbying.js';
import {
  reconcileActifFromMandats,
  calculateAllStats,
  calculateAllGroupeStats,
  calculateAllGroupeAlliances,
  calculateAllGroupeThematiques,
} from './workers/stats-calculator.js';
import { backfillMandatsParlementaires } from './workers/backfill-mandats.js';
import { backfillNatureVote } from './workers/backfill-nature-vote.js';
import { syncSenateursHistoriques } from './workers/senat-histo.js';
import { completerPhotosSenateurs, type ResultatPhotosSenat } from './workers/photos-senat.js';
import { corrigerOrateursAN } from './workers/orateurs-an.js';
import { syncSenatFonctions } from './workers/senat-fonctions.js';
import { syncAuteursTextes } from './workers/auteurs-textes.js';
import { syncBilanGouvernement, syncProjetsLoiHistoriques } from './workers/bilan-gouvernement.js';
import { syncParcoursParlementaires } from './workers/parcours-parlementaires.js';
import { syncCensureHistorique } from './workers/censure-historique.js';
import { syncGouvernements } from './workers/gouvernements.js';
import { libererArchivesAMO30 } from './sources/assemblee-nationale/amo30-archive.js';
import { SENAT_SESSION_MIN } from './workers/mandats.js';
import { separerHomonyme, lierIdentifiant, fusionnerFiches } from './workers/identite-fiches.js';
import {
  LEGISLATURE_QUESTIONS_COURANTE,
  LEGISLATURES_QUESTIONS_AN_HISTORIQUES,
  lierQuestions,
  syncQuestionsAN,
  syncQuestionsSenat,
  syncQuestionsANHistorique,
  syncQuestionsSenatHistorique,
  type RapportContenu,
} from './workers/questions.js';
import { archivesQuestionsAN } from './sources/assemblee-nationale/questions-client.js';
import { logger } from './utils/logger';
import { errorMessage } from './utils/errors';

/**
 * Plafond de chaque appel de rechargement du cache homepage.
 *
 * Large — la reconstruction agrège beaucoup de données — mais fini : c'est
 * l'absence de borne qui laissait le conteneur cron vivant indéfiniment.
 */
const CACHE_WARM_TIMEOUT_MS = 120_000;

const program = new Command();

program
  .name('clair-ingestion')
  .description('CLI pour la gestion de l\'ingestion des données CLAIR')
  .version('0.1.0');

// =============================================================================
// COMMANDE: sync
// =============================================================================
program
  .command('sync')
  .description('Synchroniser les données depuis les sources')
  // Filtres de chambre
  .option('--an, --assemblee-nationale', 'Filtrer sur l\'Assemblée Nationale uniquement')
  .option('--se, --senat', 'Filtrer sur le Sénat uniquement')
  // Types de données
  .option('-f, --full', 'Synchronisation complète (backfill)')
  .option('-p, --parlementaires', 'Synchroniser les parlementaires (députés + sénateurs, ou filtrer avec --an/--se)')
  .option('-g, --groupes', 'Synchroniser les groupes politiques')
  .option('-s, --scrutins', 'Synchroniser les scrutins (--an ou --se pour filtrer)')
  .option('--in, --interventions', 'Synchroniser les interventions (--an ou --se pour filtrer)')
  .option('--am, --amendements', 'Synchroniser les amendements (--an ou --se pour filtrer)')
  .option('--do, --dossiers', 'Synchroniser les dossiers législatifs (--an ou --se pour filtrer)')
  .option('--lo, --lobbyistes', 'Synchroniser les lobbyistes et actions (HATVP)')
  .option('--de, --declarations', 'Synchroniser les déclarations HATVP (parlementaires et membres du Gouvernement)')
  .option('--co, --commissions', 'Synchroniser les commissions parlementaires (AN + Sénat)')
  .option('--re, --reunions', 'Synchroniser les réunions/agenda parlementaire (--an ou --se pour filtrer)')
  .option('--seances-odj', 'Enrichir les réunions séance publique avec l\'ODJ du CSV AN (AN uniquement)')
  // Modificateurs
  .option('-c, --circonscriptions', 'Inclure les circonscriptions (avec -p --an)')
  .option('--ameli', 'Utiliser le mode AMELI legacy (avec --se -a)')
  .option('--texte-ids <ids>', 'IDs texte AMELI à cibler (séparés par des virgules, avec --se -a)')
  .option('--no-actions', 'Ne pas synchroniser les actions de lobbying (avec --lo)')
  .option('-l, --limit <number>', 'Limiter le nombre d\'éléments à synchroniser', parseInt)
  .option('--archive <chemin>', 'Archive des amendements AN déjà téléchargée, lue au lieu de la retélécharger (avec --am --an)')
  .option('--legislature <number>', 'Législature AN à ingérer (14 à 17, défaut : la courante ; la 14e avec -p --an, -s --an, --do --an et --am --an seulement). Avec -p --an, -s --an, -d --an ou --am --an', parseInt)
  .option('--sessions <annees>', `Sessions Sénat à ingérer, séparées par des virgules (ex: 2006,2007). Défaut: ${SENAT_SESSION_MIN} → courante. Avec -s --se, permet un backfill par tranches (mémoire).`)
  .option('--depuis-annee <n>', 'Année la plus ancienne à lire (avec -i --se). Défaut: les deux dernières années — la base des comptes rendus du Sénat remonte à 2003.', (v: string) => parseInt(v, 10))
  .option('--rattrapage', 'Avec -i --se --depuis-annee : sauter les journées déjà lues et écrire les autres en lots, au lieu de vérifier chaque prise de parole une à une.')
  .option('--dry-run', 'Mode simulation (affiche ce qui serait fait sans modifier)')
  // Opérations de liaison (combiner avec --in ou --am)
  .option('--link', 'Lier les scrutins aux interventions (--in) ou amendements (--am)')
  .option('--enrich', 'Enrichir les scrutins par scraping HTML (avec --am, filtrer avec --an/--se)')
  .option('--reset', 'Réinitialiser les liens existants avant de re-lier')
  .option('--only <ids...>', 'Avec --enrich --am --an : restreindre à des ID de scrutin précis, plutôt que de rescraper tous les scrutins sans lien')
  .action(async (options) => {
    try {
      logger.info({ options }, 'Starting sync command');

      // Sessions Sénat explicites (backfill par tranches) ; sinon le client couvre
      // SENAT_SESSION_MIN → année courante.
      const sessionsSenat: string[] | undefined = options.sessions
        ? String(options.sessions).split(',').map((s: string) => s.trim()).filter(Boolean)
        : undefined;

      const chambre: 'an' | 'se' | null =
        options.assembleeNationale ? 'an' : options.senat ? 'se' : null;

      if (options.full) {
        await fullSync();
      } else if (options.link && options.amendements) {
        const result = await linkScrutinsToAmendements({
          dryRun: options.dryRun,
          reset: options.reset,
        });
        console.log(`\n📊 Scrutins liés à des amendements: ${result.linked}`);
        console.log(`   - Non trouvés en base: ${result.notFound}`);
        if (options.reset && !options.dryRun) {
          console.log(`   ⚠️  Les liens existants ont été réinitialisés avant re-linkage`);
        }
      } else if (options.enrich && options.amendements) {
        if (chambre === 'se') {
          const result = await enrichScrutinsSenatAmendements({
            limit: options.limit,
            dryRun: options.dryRun,
            reset: options.reset,
          });
          console.log(`\n📊 Enrichissement scrutins Sénat (scraping HTML):`);
          if (options.reset && result.resetCount) {
            console.log(`   - Liens réinitialisés: ${result.resetCount}`);
          }
          console.log(`   - Enrichis: ${result.enriched}`);
          console.log(`   - Non trouvés: ${result.notFound}`);
          console.log(`   - Erreurs: ${result.errors}`);
        } else if (chambre === 'an') {
          const result = await enrichScrutinsANAmendements({
            limit: options.limit,
            dryRun: options.dryRun,
            reset: options.reset,
            only: options.only,
          });
          console.log(`\n📊 Enrichissement scrutins AN (scraping HTML):`);
          if (options.reset && result.resetCount) {
            console.log(`   - Liens réinitialisés: ${result.resetCount}`);
          }
          console.log(`   - Enrichis: ${result.enriched}`);
          console.log(`   - Non trouvés: ${result.notFound}`);
          console.log(`   - Erreurs: ${result.errors}`);
        } else {
          const resultAN = await enrichScrutinsANAmendements({
            limit: options.limit,
            dryRun: options.dryRun,
            reset: options.reset,
          });
          console.log(`\n📊 Enrichissement scrutins AN (scraping HTML):`);
          if (options.reset && resultAN.resetCount) {
            console.log(`   - Liens réinitialisés: ${resultAN.resetCount}`);
          }
          console.log(`   - Enrichis: ${resultAN.enriched}`);
          console.log(`   - Non trouvés: ${resultAN.notFound}`);
          console.log(`   - Erreurs: ${resultAN.errors}`);

          const resultSE = await enrichScrutinsSenatAmendements({
            limit: options.limit,
            dryRun: options.dryRun,
            reset: options.reset,
          });
          console.log(`\n📊 Enrichissement scrutins Sénat (scraping HTML):`);
          if (options.reset && resultSE.resetCount) {
            console.log(`   - Liens réinitialisés: ${resultSE.resetCount}`);
          }
          console.log(`   - Enrichis: ${resultSE.enriched}`);
          console.log(`   - Non trouvés: ${resultSE.notFound}`);
          console.log(`   - Erreurs: ${resultSE.errors}`);
        }
      } else if (options.groupes) {
        await syncGroupes();
      } else if (options.parlementaires) {
        if (chambre === 'an') {
          await syncDeputes(options.circonscriptions || false, options.legislature);
        } else if (chambre === 'se') {
          await syncSenateurs(false);
        } else {
          await syncDeputes(options.circonscriptions || false, options.legislature);
          await syncSenateurs(false);
        }
      } else if (options.scrutins) {
        if (chambre === 'se') {
          await syncScrutinsSenat({ limit: options.limit, sessions: sessionsSenat });
        } else if (chambre === 'an') {
          await syncScrutins({ limit: options.limit, legislature: options.legislature });
        } else {
          await syncScrutins({ limit: options.limit, legislature: options.legislature });
          await syncScrutinsSenat({ limit: options.limit, sessions: sessionsSenat });
        }
      } else if (options.interventions) {
        // `depuisAnnee` sert au rattrapage : la synchro quotidienne ne lit que
        // les deux dernières années, alors que `cri.zip` — 545 Mo retéléchargés
        // chaque nuit — couvre la séance publique depuis janvier 2003.
        if (chambre === 'se') {
          await syncInterventionsSenat({
            maxSeances: options.limit,
            minYear: options.depuisAnnee,
            rattrapage: options.rattrapage,
          });
        } else if (chambre === 'an') {
          await syncInterventions({ maxSeances: options.limit });
        } else {
          await syncInterventions({ maxSeances: options.limit });
          await syncInterventionsSenat({ maxSeances: options.limit, minYear: options.depuisAnnee });
        }
      } else if (options.amendements) {
        if (chambre === 'se') {
          if (options.ameli) {
            await syncAmendementsSenat({ maxAmendements: options.limit });
          } else {
            const texteIds = options.texteIds
              ? options.texteIds.split(',').map((s: string) => parseInt(s.trim(), 10)).filter((n: number) => !isNaN(n))
              : undefined;
            await syncAmendementsSenatCsv({ texteIds });
          }
        } else if (chambre === 'an') {
          await syncAmendements({ limit: options.limit, legislature: options.legislature, archive: options.archive });
        } else {
          await syncAmendements({ limit: options.limit });
          await syncAmendementsSenatCsv({});
        }
      } else if (options.dossiers) {
        if (chambre === 'se') {
          await syncDossiersSenat({ limit: options.limit });
        } else if (chambre === 'an') {
          await syncDossiers({ limit: options.limit, legislature: options.legislature });
        } else {
          await syncDossiers({ limit: options.limit, legislature: options.legislature });
          await syncDossiersSenat({ limit: options.limit });
        }
      } else if (options.lobbyistes) {
        await syncLobbyistes({ limit: options.limit, includeActivites: options.actions !== false });
      } else if (options.declarations) {
        const { syncDeclarationsHatvp } = await import('./workers/declarations-hatvp.js');
        afficherRapportDeclarations(await syncDeclarationsHatvp());
      } else if (options.commissions) {
        const result = await syncCommissions().finally(libererArchivesAMO30);
        console.log(`\n📊 Commissions:`);
        console.log(`   Créées: ${result.created}`);
        console.log(`   Mises à jour: ${result.updated}`);
        console.log(`   Mandats liés: ${result.mandatsLinked}`);
      } else if (options.reunions) {
        if (chambre === 'se') {
          // L'agenda d'abord : il crée les réunions, les comptes rendus s'y rattachent.
          const agendaResult = await syncSenatAgenda();
          console.log(`\n📊 Agenda Sénat (séances + commissions):`);
          console.log(`   Séances créées: ${agendaResult.created}`);
          console.log(`   Séances mises à jour: ${agendaResult.updated}`);
          console.log(`   Réunions de commission créées: ${agendaResult.reunionsCreated}`);
          console.log(`   Réunions de commission mises à jour: ${agendaResult.reunionsUpdated}`);

          const result = await syncSenatReunions({ maxWeeks: options.limit });
          console.log(`\n📊 Comptes rendus Sénat:`);
          console.log(`   Comptes rendus trouvés: ${result.comptesRendusFound}`);
          console.log(`   Réunions créées (hors fenêtre agenda): ${result.created}`);
          console.log(`   Réunions enrichies d'un compte rendu: ${result.updated}`);
          console.log(`   Participants liés: ${result.participantsLinked}`);
          console.log(`   Index en erreur: ${result.indexesErrored}`);
          console.log(`   Anciennes réunions reprises: ${result.legacyMigrated}`);
          console.log(`   Anciennes réunions fusionnées: ${result.legacyMerged}`);
        } else if (chambre === 'an') {
          const result = await syncReunions({ limit: options.limit });
          console.log(`\n📊 Réunions AN:`);
          console.log(`   Créées: ${result.created}`);
          console.log(`   Mises à jour: ${result.updated}`);
          console.log(`   Participants liés: ${result.participantsLinked}`);
        } else {
          const resultAN = await syncReunions({ limit: options.limit });
          console.log(`\n📊 Réunions AN:`);
          console.log(`   Créées: ${resultAN.created}`);
          console.log(`   Mises à jour: ${resultAN.updated}`);
          console.log(`   Participants liés: ${resultAN.participantsLinked}`);

          // L'agenda d'abord : il crée les réunions, les comptes rendus s'y rattachent.
          const agendaResult = await syncSenatAgenda();
          console.log(`\n📊 Agenda Sénat (séances + commissions):`);
          console.log(`   Séances créées: ${agendaResult.created}`);
          console.log(`   Séances mises à jour: ${agendaResult.updated}`);
          console.log(`   Réunions de commission créées: ${agendaResult.reunionsCreated}`);
          console.log(`   Réunions de commission mises à jour: ${agendaResult.reunionsUpdated}`);

          const resultSE = await syncSenatReunions({ maxWeeks: options.limit });
          console.log(`\n📊 Comptes rendus Sénat:`);
          console.log(`   Comptes rendus trouvés: ${resultSE.comptesRendusFound}`);
          console.log(`   Réunions créées (hors fenêtre agenda): ${resultSE.created}`);
          console.log(`   Réunions enrichies d'un compte rendu: ${resultSE.updated}`);
          console.log(`   Participants liés: ${resultSE.participantsLinked}`);
          console.log(`   Index en erreur: ${resultSE.indexesErrored}`);
          console.log(`   Anciennes réunions reprises: ${resultSE.legacyMigrated}`);
          console.log(`   Anciennes réunions fusionnées: ${resultSE.legacyMerged}`);
        }
      } else if (options.seancesOdj) {
        const result = await syncSeancesODJ();
        console.log(`\n📊 Séances publiques ODJ:`);
        console.log(`   Lignes CSV: ${result.totalCsvRows}`);
        console.log(`   Réunions matchées: ${result.matched}`);
        console.log(`   Mises à jour: ${result.updated}`);
      } else {
        // Par défaut: sync incrémental
        await incrementalSync();
      }

      logger.info('Sync command completed successfully');
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Sync command failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: backfill
// =============================================================================
program
  .command('backfill')
  .description('Effectuer un backfill complet des données')
  .option('--from-scrutin <number>', 'Numéro du scrutin de départ', parseInt)
  .action(async (options) => {
    try {
      logger.info({ options }, 'Starting backfill command');
      await fullSync();
      logger.info('Backfill completed successfully');
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Backfill failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: test
// =============================================================================
program
  .command('test')
  .description('Tester la connexion aux sources de données')
  .action(async () => {
    try {
      const { AssembleeNationaleDeputesClient } = await import('./sources/assemblee-nationale/deputes-client.js');
      const client = new AssembleeNationaleDeputesClient(17);

      logger.info('Testing Assemblée Nationale API...');
      const { deputes, groupes } = await client.getDeputes();
      logger.info({ deputes: deputes.length, groupes: groupes.length }, 'Assemblée Nationale API OK');

      logger.info('All tests passed!');
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Test failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: smart-sync
// =============================================================================
program
  .command('smart-sync')
  .description('Synchronisation intelligente - ne sync que les sources modifiées')
  .option('-a, --all', 'Synchroniser TOUT dans le bon ordre (parlementaires, scrutins, amendements, dossiers, interventions, lobbying)')
  .option('-f, --force', 'Forcer le sync même si pas de changement')
  .option('-s, --scrutins', 'Inclure les scrutins (AN + Sénat)')
  .option('--am, --amendements', 'Inclure les amendements (AN + Sénat)')
  .option('--do, --dossiers', 'Inclure les dossiers législatifs (AN)')
  .option('--in, --interventions', 'Inclure les interventions (DILA + Sénat)')
  .option('--lo, --lobbying', 'Inclure les lobbyistes')
  .option('--declarations', 'Inclure les déclarations HATVP des parlementaires et des membres du Gouvernement')
  .option('--mandats-locaux', 'Inclure les mandats locaux des parlementaires (Répertoire national des élus, Sénat)')
  .option('--co, --commissions', 'Inclure les commissions parlementaires')
  .option('--senat-histo', 'Inclure les anciens sénateurs (open data ODSEN)')
  .option('--gouvernements', 'Inclure les gouvernements, postes ministériels et présidences (AMO30)')
  .option('--bilan-gouvernement', 'Inclure le bilan des gouvernements : projets de loi, 49.3, motions de censure, réponses en séance')
  .option('--questions', 'Inclure les questions écrites, orales et au Gouvernement (AN 17e, Sénat) et leurs rattachements')
  .option('--application-lois', "Inclure l'application des lois (baromètre LexImpact) et son rattachement aux dossiers")
  .option('--re, --reunions', 'Inclure les réunions/agenda parlementaire (AN)')
  .option('--senat-reunions', 'Inclure les réunions Sénat (scraping HTML comptes rendus)')
  .option('--senat-agenda', 'Inclure l\'agenda Sénat (séances publiques à venir via API senat.fr)')
  .option('--senat-fonctions', 'Inclure les fonctions datées des sénateurs : bureau, commissions, groupes (export_sens)')
  .option('--senat-dossier-commissions', 'Inclure les commissions saisies des dossiers Sénat (scraping senat.fr)')
  .option('--senat-videos', 'Inclure les vidéos Sénat (scraping videos.senat.fr)')
  .option('--an-videos', 'Inclure les vidéos AN (videos.assemblee-nationale.fr)')
  .option('--candidatures', 'Inclure les candidatures aux sénatoriales 2026 (data.gouv)')
  .option('--petitions', 'Inclure les pétitions citoyennes (data.gouv) et leur parcours')
  .option('--seances-odj', 'Inclure l\'enrichissement ODJ des séances publiques (CSV AN)')
  .option('-l, --limit <number>', 'Limite globale pour tous les types (défaut: TOUT)', parseInt)
  .option('--sources <sources>', 'Sources spécifiques à sync (séparées par des virgules)')
  .option('--skip-stats', 'Ne pas recalculer les stats parlementaires après le sync')
  .option('--skip-ia', 'Aucun appel à Mistral ni à Tavily : ni enrichissement IA, ni liens « contexte » des sujets')
  .action(async (options) => {
    // Bilan de nuit : seul le passage complet est suivi. Aucune de ses étapes ne lève.
    const { PrismaClient } = await import('@prisma/client');
    const { ouvrirLaNuit, conclureLaNuit, signalerLEchec } = await import('./bilan-nuit/suivi.js');
    const prisma = new PrismaClient();
    const nuit = options.all ? await ouvrirLaNuit(prisma) : null;
    try {
      logger.info({ options }, 'Starting smart sync command');

      const result = await smartSync({
        all: options.all,
        force: options.force,
        includeScrutins: options.scrutins,
        includeAmendements: options.amendements,
        includeDossiers: options.dossiers,
        includeInterventions: options.interventions,
        includeLobbying: options.lobbying,
        includeDeclarations: options.declarations,
        includeMandatsLocaux: options.mandatsLocaux,
        includeCommissions: options.commissions,
        includeSenatHisto: options.senatHisto,
        includeGouvernements: options.gouvernements,
        includeBilanGouvernement: options.bilanGouvernement,
        includeQuestions: options.questions,
        includeApplicationLois: options.applicationLois,
        includeReunions: options.reunions,
        includeSenatReunions: options.senatReunions,
        includeSenatAgenda: options.senatAgenda,
        includeSenatFonctions: options.senatFonctions,
        includeSenatDossierCommissions: options.senatDossierCommissions,
        includeSenatVideos: options.senatVideos,
        includeAnVideos: options.anVideos,
        includeCandidatures: options.candidatures,
        includePetitions: options.petitions,
        includeSeancesODJ: options.seancesOdj,
        scrutinsLimit: options.limit,
        amendementsLimit: options.limit,
        dossiersLimit: options.limit,
        interventionsLimit: options.limit,
        lobbyingLimit: options.limit,
        reunionsLimit: options.limit,
        sources: options.sources?.split(',').map((s: string) => s.trim()),
        skipStatsCalculation: options.skipStats,
        skipIAEnrichment: options.skipIa,
      });
      const finDeSynchro = new Date();

      const syncSummary = {
        duration: result.duration,
        sourcesChecked: result.sourcesChecked.length,
        sourcesChanged: result.sourcesChanged.length,
        sourcesSkipped: result.sourcesSkipped.length,
        sourcesFailed: result.sourcesFailed,
      };
      if (result.sourcesFailed.length > 0) {
        logger.error(syncSummary, 'Smart sync completed with failures');
      } else {
        logger.info(syncSummary, 'Smart sync completed');
      }

      // Afficher le résumé
      if (result.sourcesChanged.length > 0) {
        console.log('\n📊 Sources synchronisées:');
        for (const source of result.sourcesChanged) {
          const r = result.results[source];
          if (r) {
            console.log(`  ✅ ${source}: ${r.created} créés, ${r.updated} mis à jour`);
          }
        }
      }

      if (result.sourcesSkipped.length > 0) {
        console.log('\n⏭️  Sources inchangées (skipped):');
        for (const source of result.sourcesSkipped) {
          console.log(`  ⚪ ${source}`);
        }
      }

      if (result.sourcesFailed.length > 0) {
        console.log('\n❌ Sources en échec:');
        for (const source of result.sourcesFailed) {
          console.log(`  ❌ ${source}: ${result.results[source]?.error ?? 'erreur inconnue'}`);
        }
      }

      console.log(`\n⏱️  Durée: ${result.duration}`);

      // À la une (U2), avec les votes de la nuit. Ne fait jamais
      // échouer le batch.
      const { lancerALaUneSansEchec } = await import('./workers/a-la-une/index.js');
      const une = await lancerALaUneSansEchec('nightly');
      if (une) console.log(`\n📰 À la une : ${une.aLaUne.map((s) => s.intitule).join(' · ') || 'aucun sujet'}`);

      // Recharger le cache homepage via l'URL publique de l'API
      // Cooldown 120s pour laisser Postgres souffler après le sync
      // Étape 1 : invalider le cache (POST /warm)
      // Étape 2 : reconstruire via GET /homepage (comme un user normal)
      //
      // ⚠️ Ces deux fetch DOIVENT être bornés dans le temps. Sans timeout, un
      // appel qui ne répond jamais empêche d'atteindre le process.exit() qui
      // suit, et le conteneur cron reste alors vivant à ne rien faire jusqu'au
      // déploiement suivant — observé les 19, 20, 21 et 24 juillet 2026, où le
      // dernier log est « Invalidation du cache homepage » suivi de plus rien,
      // pour ~90 Mo retenus pendant des heures.
      console.log('\n⏳ Attente 120s avant rechargement du cache (stabilisation DB)...');
      await new Promise(r => setTimeout(r, 120_000));
      const apiUrl = process.env.API_URL || 'http://localhost:3001';
      // Secret interne partagé avec l'API et le frontend
      const internalSecret = (process.env.CLAIR_INTERNAL_SECRET || '').trim();
      if (internalSecret) {
        try {
          // Invalidation
          console.log('\n🔄 Invalidation du cache homepage...');
          const invalidate = await fetch(`${apiUrl}/api/v1/homepage/warm`, {
            method: 'POST',
            headers: {
              'x-clair-internal': internalSecret,
              'user-agent': 'clair-ingestion/1.0',
            },
            signal: AbortSignal.timeout(CACHE_WARM_TIMEOUT_MS),
          });
          if (!invalidate.ok) {
            console.log(`  ⚠️  Invalidation échouée: status ${invalidate.status}`);
          } else {
            // Rebuild — identique à un user qui arrive sur la homepage
            console.log('  ✅ Cache invalidé, reconstruction...');
            const rebuild = await fetch(`${apiUrl}/api/v1/homepage`, {
              headers: {
                'x-clair-internal': internalSecret,
                'user-agent': 'clair-ingestion/1.0',
              },
              signal: AbortSignal.timeout(CACHE_WARM_TIMEOUT_MS),
            });
            if (rebuild.ok) {
              console.log('  ✅ Cache homepage rechargé');
            } else {
              console.log(`  ⚠️  Rebuild échoué: status ${rebuild.status}`);
            }
          }
        } catch (e) {
          console.log(`  ⚠️  Cache warm indisponible: ${errorMessage(e)}`);
        }
      } else {
        console.log('\n⚠️  CLAIR_INTERNAL_SECRET non configuré — cache homepage non rechargé');
      }

      // En dernier : le site a déjà ses données du jour pendant le contrôle qualité.
      if (nuit) await conclureLaNuit(prisma, nuit, { fin: finDeSynchro, aLaUne: une?.aLaUne.map((s) => s.intitule) ?? null });

      // Code de sortie : non nul UNIQUEMENT si tout a échoué.
      //
      // Le cron Railway est aujourd'hui en politique NEVER (relevé le
      // 21/10/2026), mais il a tourné en ON_FAILURE avec dix relances. Sur un
      // échec partiel, sortir en 1 relancerait alors jusqu'à dix syncs complets
      // de ~70 min — qui rejoueraient dix-huit sources déjà réussies pour en
      // retenter une seule, et qui marteleraient les serveurs sources (l'AN
      // nous renvoyait déjà 2 040 HTTP 503 sur un seul run). Le remède serait
      // pire que le mal.
      //
      // Un échec partiel se signale donc par le récapitulatif ❌ et par un
      // logger.error sur stderr, que Railway classe en erreur. Le retry doit
      // vivre au niveau de la source, pas du run entier.
      const toutAEchoue =
        result.sourcesFailed.length > 0 && result.sourcesChanged.length === 0;
      process.exit(toutAEchoue ? 1 : 0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Smart sync failed');
      if (nuit) await signalerLEchec(prisma, nuit, errorMessage(error));
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: status
// =============================================================================
program
  .command('status')
  .description('Afficher le statut de fraîcheur des sources')
  .action(async () => {
    try {
      console.log('\n📡 Vérification des sources...\n');
      await checkSourcesStatus();
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Status check failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: reconcile-actif
// =============================================================================
program
  .command('reconcile-actif')
  .description("Réaligner parlementaires.actif sur « a un mandat en cours » (date_fin NULL)")
  .action(async () => {
    try {
      const { corrected } = await reconcileActifFromMandats();
      console.log(`✅ ${corrected} parlementaire(s) réaligné(s) (actif ⇔ mandat en cours)`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'reconcile-actif failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: calculate-stats
// =============================================================================
program
  .command('calculate-stats')
  .description('Calculer/recalculer les statistiques pré-calculées des parlementaires et groupes')
  .option('-c, --chambre <chambre>', 'Chambre spécifique (assemblee ou senat)')
  .option('--parlementaires-only', 'Calculer uniquement les stats des parlementaires')
  .option('--groupes-only', 'Calculer uniquement les stats des groupes')
  .option('--include-frozen', 'Recalculer aussi les législatures figées (nécessaire après une ingestion historique)')
  .action(async (options) => {
    try {
      logger.info(
        { chambre: options.chambre || 'all', includeFrozen: !!options.includeFrozen },
        'Starting stats calculation'
      );
      let totalErrors = 0;
      const statsOptions = { includeFrozen: !!options.includeFrozen };

      // Stats parlementaires (sauf si --groupes-only)
      if (!options.groupesOnly) {
        console.log('\n📊 Calcul des statistiques parlementaires...\n');
        const parlResult = await calculateAllStats(options.chambre, statsOptions);
        console.log(`✅ Stats calculées pour ${parlResult.updated}/${parlResult.total} parlementaires`);
        if (parlResult.errors > 0) {
          console.log(`⚠️  ${parlResult.errors} erreurs`);
        }
        console.log(`⏱️  Durée: ${parlResult.duration}`);
        totalErrors += parlResult.errors;
      }

      // Stats groupes (sauf si --parlementaires-only)
      if (!options.parlementairesOnly) {
        console.log('\n📊 Calcul des statistiques des groupes politiques...\n');
        const groupeResult = await calculateAllGroupeStats(options.chambre, statsOptions);
        console.log(`✅ Stats calculées pour ${groupeResult.updated}/${groupeResult.total} groupes`);
        if (groupeResult.errors > 0) {
          console.log(`⚠️  ${groupeResult.errors} erreurs`);
        }
        console.log(`⏱️  Durée: ${groupeResult.duration}`);
        totalErrors += groupeResult.errors;

        // Alliances entre groupes
        console.log('\n🤝 Calcul des alliances entre groupes...\n');
        const alliancesResult = await calculateAllGroupeAlliances(options.chambre, statsOptions);
        console.log(`✅ ${alliancesResult.total} paires d'alliances calculées`);
        console.log(`⏱️  Durée: ${alliancesResult.duration}`);

        // Stats thématiques pour radar chart
        console.log('\n🎯 Calcul des positions thématiques...\n');
        const thematiquesResult = await calculateAllGroupeThematiques(options.chambre, statsOptions);
        console.log(`✅ ${thematiquesResult.total} stats thématiques calculées`);
        console.log(`⏱️  Durée: ${thematiquesResult.duration}`);
      }

      console.log('\n');
      process.exit(totalErrors > 0 ? 1 : 0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Stats calculation failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: schedule
// =============================================================================
program
  .command('schedule')
  .description('Démarrer le scheduler de synchronisation automatique')
  .option('-d, --dry-run', 'Mode test - affiche les horaires sans exécuter')
  .action(async (options) => {
    try {
      const { startScheduler } = await import('./scheduler.js');

      if (options.dryRun) {
        console.log('\n📅 Horaires de synchronisation prévus:\n');
        console.log('  🌙 05:00 - Sync complet quotidien (AN + Sénat + Scrutins)');
        console.log('  📊 12:00 - Sync scrutins récents');
        console.log('  📊 18:00 - Sync scrutins récents');
        console.log('  📋 Dimanche 04:00 - Sync lobbying hebdomadaire');
        console.log('\n⚠️  Mode dry-run: scheduler non démarré');
        process.exit(0);
      }

      logger.info('Starting scheduler...');
      await startScheduler();

      // Keep the process running
      console.log('\n✅ Scheduler démarré. Ctrl+C pour arrêter.\n');

    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Scheduler failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: link-scrutins-dossiers
// =============================================================================
program
  .command('link-scrutins-dossiers')
  .description('Lier les scrutins AN orphelins aux dossiers législatifs par matching de titre')
  .action(async () => {
    try {
      logger.info('Starting AN scrutins-dossiers title linking...');
      const result = await linkANScrutinsByTitle();
      console.log(`\nScrutins liés aux dossiers: ${result.linked}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'link-scrutins-dossiers failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: backfill-mandats (Phase 0 multi-législatures)
// =============================================================================
program
  .command('backfill-mandats')
  .description('Phase 0 multi-législatures : legislature=17 sur l\'AN + bootstrap des mandats parlementaires (idempotent)')
  .action(async () => {
    try {
      logger.info('Starting backfill mandats parlementaires (Phase 0)...');
      const result = await backfillMandatsParlementaires();
      console.log('\n📊 Backfill Phase 0 multi-législatures :');
      console.log(`   Groupes AN (legislature=17) : ${result.groupesUpdated}`);
      console.log(`   Scrutins AN (legislature=17): ${result.scrutinsUpdated}`);
      console.log(`   Mandats créés               : ${result.mandatsCreated}`);
      console.log(`   Mandats déjà présents       : ${result.mandatsSkipped}`);
      if (result.senateursSerieInconnue > 0) {
        console.log(`   ⚠️  Sénateurs sans mandature (série inconnue): ${result.senateursSerieInconnue}`);
      }
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'backfill-mandats failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: backfill-nature-vote
// =============================================================================
program
  .command('backfill-nature-vote')
  .description('Classer la nature des scrutins (ensemble / article / amendement / motion…) à partir de leur objet')
  .option('--force', 'Reclasser tout le corpus, et pas seulement les scrutins sans nature')
  .action(async (options: { force?: boolean }) => {
    try {
      logger.info('Starting backfill nature_vote...');
      const result = await backfillNatureVote({ force: options.force });
      console.log('\n📊 Nature des scrutins :');
      console.log(`   Scrutins examinés : ${result.scanned}`);
      console.log(`   Natures écrites   : ${result.updated}`);
      const total = Object.values(result.parNature).reduce((s, n) => s + n, 0);
      for (const [nature, n] of Object.entries(result.parNature).sort((a, b) => b[1] - a[1])) {
        const pct = total > 0 ? ((n / total) * 100).toFixed(1) : '0.0';
        console.log(`     ${nature.padEnd(12)} ${String(n).padStart(6)}  ${pct}%`);
      }
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'backfill-nature-vote failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: sync-gouvernements
// =============================================================================
program
  .command('sync-gouvernements')
  .description("Gouvernements depuis 2007, postes ministériels, présidences de la République et de l'Assemblée (AMO30 ; celles de l'Assemblée dans presidences_chambre)")
  .action(async () => {
    try {
      const r = await syncGouvernements().finally(libererArchivesAMO30);
      console.log('\n📊 Gouvernements (AMO30) :');
      for (const table of ['gouvernements', 'membres', 'postes', 'presidences', 'presidencesAssemblee'] as const) {
        const c = r[table];
        console.log(`   ${table.padEnd(20)}: ${c.crees} créés, ${c.modifies} modifiés, ${c.supprimes} supprimés`);
      }
      const l = r.liaisons;
      console.log(`   fiches liées  : ${l.source_id} par PA, ${l.identifiant} par identifiant, ${l.etat_civil} par état civil, ${l.sans_fiche} sans fiche`);
      if (r.ambiguites.length > 0) console.log(`   ambiguïtés    : ${r.ambiguites.length} (voir les logs)`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-gouvernements failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: sync-gouvernements-historique
// =============================================================================
program
  .command('sync-gouvernements-historique')
  .description(
    'Gouvernements de 1959 à 2007 (fichier du dépôt, relevé data.gouv.fr corrigé) : chargés une fois, à la main, jamais la nuit',
  )
  .option('--dry-run', 'Calculer la différence sans rien écrire')
  .option('--autoriser-suppressions', 'Accepter de supprimer plus de 20 lignes historiques')
  .action(async (options: { dryRun?: boolean; autoriserSuppressions?: boolean }) => {
    const { PrismaClient } = await import('@prisma/client');
    const { syncGouvernementsHistorique } = await import('./workers/gouvernements-historique.js');
    const prisma = new PrismaClient();
    let code = 0;
    try {
      const r = await syncGouvernementsHistorique(prisma, { dryRun: options.dryRun, autoriserSuppressions: options.autoriserSuppressions });
      console.log(`\n📊 Gouvernements 1959-2007${r.dryRun ? ' (DRY RUN, rien écrit)' : ''} :`);
      for (const table of ['gouvernements', 'membres', 'postes', 'presidences'] as const) {
        const c = r[table];
        console.log(`   ${table.padEnd(14)}: ${c.crees} créés, ${c.modifies} modifiés, ${c.supprimes} supprimés`);
      }
      console.log(`   fiches liées  : ${r.rattaches} par état civil`);
      if (r.ambiguites.length > 0) for (const a of r.ambiguites) console.log(`   ambiguïté     : ${a}`);
      if (!r.dryRun) console.log('   À suivre : purge Redis des clés gouvernement*, liaison de l’application des lois (la nuit la fait).');
      const postesTouches = r.postes.crees + r.postes.modifies + r.postes.supprimes + r.membres.crees + r.membres.modifies + r.membres.supprimes;
      if (!r.dryRun && postesTouches > 0) {
        // La nuit ne relit pas les questions du Sénat d'avant 2017 (D16.6).
        console.log('   À relancer : sync-questions-historique --senat (postes des questions du Sénat d’avant le 21/06/2017).');
        console.log('   À relancer : sync-projets-loi-historique (signataires des projets de loi d’avant le 21/06/2017).');
      }
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-gouvernements-historique failed');
      code = 1;
    } finally {
      await prisma.$disconnect();
    }
    process.exit(code);
  });

// =============================================================================
// COMMANDE: sync-senateurs-histo
// =============================================================================
program
  .command('sync-senateurs-histo')
  .description('Anciens sénateurs (open data ODSEN) : identités + mandats historiques clos + groupe d\'époque')
  .option(
    '--depuis <date>',
    `Plancher du périmètre (YYYY-MM-DD). Défaut: ouverture de la session ${SENAT_SESSION_MIN} ` +
      `(historique complet). Le smart-sync quotidien, lui, se limite à la fenêtre récente.`,
  )
  .action(async (options) => {
    try {
      const perimetreDebut = options.depuis ? new Date(`${options.depuis}T00:00:00Z`) : undefined;
      if (perimetreDebut && isNaN(perimetreDebut.getTime())) {
        throw new Error(`Date --depuis invalide: ${options.depuis}`);
      }
      logger.info({ perimetreDebut }, 'Starting sync sénateurs historiques (ODSEN)...');
      const result = await syncSenateursHistoriques({ perimetreDebut });
      console.log('\n📊 Sénateurs historiques (ODSEN) :');
      console.log(`   Personnes créées (anciens)  : ${result.personnesCreees}`);
      console.log(`   Personnes enrichies (bio)   : ${result.personnesEnrichies}`);
      console.log(`   Mandats créés               : ${result.mandatsCrees}`);
      console.log(`   Mandats mis à jour          : ${result.mandatsMisAJour}`);
      console.log(`   Sénateurs hors périmètre    : ${result.senateursIgnores}`);
      console.log(`   Matricules rangés (députés) : ${result.matriculesRanges}`);
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();
      try {
        afficherPhotosSenat(await completerPhotosSenateurs(prisma));
      } finally {
        await prisma.$disconnect();
      }
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-senateurs-histo failed');
      process.exit(1);
    }
  });

function afficherPhotosSenat(r: ResultatPhotosSenat): void {
  console.log('\n📷 Photos des sénateurs (senat.fr) :');
  console.log(`   Fiches sans photo examinées : ${r.candidates}`);
  console.log(`   Photos renseignées          : ${r.renseignees}`);
  console.log(`   Sans photo publiée (404)    : ${r.absentes}`);
  console.log(`   Non vérifiées (retentées)   : ${r.erreurs}`);
}

// =============================================================================
// COMMANDE: sync-photos-gouvernement
// =============================================================================
program
  .command('sync-photos-gouvernement')
  .description(
    'Photos des membres du Gouvernement sans fiche : image principale de Wikidata, avec son crédit (Wikimedia Commons)',
  )
  .option('--dry-run', 'Compter sans rien écrire')
  .option('--details', 'Afficher le rapprochement de chaque membre')
  .option('--rapprocher-de-nouveau', 'Refaire la recherche Wikidata des membres déjà rapprochés (dégèle leurs photos)')
  .option('--actualiser', 'Relire image et crédit des photos figées (résultat à relire avant publication)')
  .action(async (options: { dryRun?: boolean; details?: boolean; rapprocherDeNouveau?: boolean; actualiser?: boolean }) => {
    const { PrismaClient } = await import('@prisma/client');
    const { syncPhotosGouvernement } = await import('./workers/photos-gouvernement.js');
    const prisma = new PrismaClient();
    let code = 0;
    try {
      const lignes: string[] = [];
      const r = await syncPhotosGouvernement(prisma, {
        dryRun: options.dryRun,
        rapprocherDeNouveau: options.rapprocherDeNouveau,
        actualiser: options.actualiser,
        journal: (l) => lignes.push(l),
      });
      if (options.details) for (const l of lignes.sort((a, b) => a.localeCompare(b, 'fr'))) console.log(`   ${l}`);
      console.log(`\n📷 Photos des membres du Gouvernement sans fiche${options.dryRun ? ' (DRY RUN)' : ''} :`);
      console.log(`   Membres sans fiche            : ${r.membres}`);
      console.log(`   Rapprochés à ce passage       : ${r.rapproches}`);
      console.log(`   Sans rapprochement sûr        : ${r.sansRapprochement} (dont ambigus : ${r.ambigus})`);
      console.log(`   Sans image sur Wikidata       : ${r.sansImage}`);
      console.log(`   Photos écartées (licence)     : ${r.creditsRefuses}`);
      console.log(`   Avec photo                    : ${r.avecPhoto} (dont figées, inchangées : ${r.figees})`);
      console.log(`   Nouvelles photos différées    : ${r.adoptionsDifferees} (image absente de Wikidata il y a 7 jours)`);
      console.log(`   Retirées (fichier supprimé)   : ${r.fichiersSupprimes}`);
      console.log(`   Lignes modifiées              : ${r.modifies}`);
      console.log(`   Lectures ratées (retentées)   : ${r.erreurs}`);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-photos-gouvernement failed');
      code = 1;
    } finally {
      await prisma.$disconnect();
    }
    process.exit(code);
  });

// =============================================================================
// COMMANDE: sync-photos-senat
// =============================================================================
program
  .command('sync-photos-senat')
  .description('Photos des fiches du Sénat qui n\'en ont pas (anciens sénateurs), depuis senat.fr, adresse vérifiée')
  .action(async () => {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    let code = 0;
    try {
      afficherPhotosSenat(await completerPhotosSenateurs(prisma));
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-photos-senat failed');
      code = 1;
    } finally {
      await prisma.$disconnect();
    }
    process.exit(code);
  });

// =============================================================================
// COMMANDE: corriger-orateurs-an
// =============================================================================
program
  .command('corriger-orateurs-an')
  .description("Rend à leur orateur, ou détache de toute fiche, les prises de parole de l'Assemblée dont l'identifiant d'acteur contredit le nom de l'orateur")
  .option('--dry-run', 'Lister sans rien écrire')
  .option('--sauvegarde <fichier>', 'Écrire avant la correction le CSV des interventions, de leur fiche et de la fiche rendue')
  .option('--reprendre <fichier>', "Sauvegarde d'une passe précédente : ses interventions encore sans fiche cherchent aussi leur orateur")
  .action(async (options) => {
    const { PrismaClient } = await import('@prisma/client');
    const { readFileSync } = await import('node:fs');
    const prisma = new PrismaClient();
    let code = 0;
    try {
      // Première colonne de la sauvegarde : l'id de l'intervention.
      const reprendre: string[] = options.reprendre
        ? readFileSync(options.reprendre, 'utf8')
            .split('\n')
            .slice(1)
            .map((l: string) => l.split(',')[0]!.replace(/"/g, '').trim())
            .filter((id: string) => id.length > 0)
        : [];
      const r = await corrigerOrateursAN(prisma, { dryRun: !!options.dryRun, sauvegarde: options.sauvegarde, reprendre });
      const rendues = r.interventions.filter((x) => x.nouvelleFiche !== null).length;
      console.log(
        `\n${options.dryRun ? 'Essai à blanc' : 'Correction'} : ${r.interventions.length} interventions (${rendues} rendues à leur orateur, ${r.interventions.length - rendues} détachées), ${r.paires.length} couples contredits, ${r.fiches.length} fiches touchées`,
      );
      if (reprendre.length > 0) console.log(`Reprises depuis la sauvegarde : ${reprendre.length} ids lus`);
      for (const p of r.paires) {
        console.log(
          `  ${String(p.interventions).padStart(4)}  ${`${p.orateurPrenom ?? ''} ${p.orateurNom ?? ''}`.trim()} → ${p.fichePrenom} ${p.ficheNom}  (${p.concordance})`,
        );
      }
      if (!options.dryRun && r.interventions.length > 0) {
        console.log('\nÀ faire : calculate-stats --include-frozen (fiches des législatures figées), puis purger le cache des fiches.');
      }
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'corriger-orateurs-an failed');
      code = 1;
    } finally {
      await prisma.$disconnect();
    }
    process.exit(code);
  });

// =============================================================================
// COMMANDE: sync-senat-fonctions
// =============================================================================
program
  .command('sync-bilan-gouvernement')
  .description('Bilan des gouvernements depuis juin 2017 : projets de loi et leurs signataires (dossiers AN + DOSLEG), 49.3, motions de censure, réponses en séance')
  .option('--archive-dosleg <chemin>', 'Lire un dosleg.zip déjà téléchargé plutôt que la version du jour')
  .action(async (options) => {
    try {
      const r = await syncBilanGouvernement({ archiveDosleg: options.archiveDosleg });
      console.log('\n📊 Bilan des gouvernements :');
      for (const table of ['projets', 'signataires', 'engagements', 'motions', 'reponses'] as const) {
        const c = r[table];
        console.log(`   ${table.padEnd(12)}: ${c.crees} créés, ${c.modifies} modifiés, ${c.supprimes} supprimés`);
      }
      const a = r.anomalies;
      console.log(`   réponses non rattachées       : ${r.reponsesNonRattachees}`);
      console.log(`   auteurs Sénat sans poste      : ${a.auteursSenatNonRattaches.length}`);
      console.log(`   engagements sans texte        : ${a.engagementsSansTexte.length}`);
      console.log(`   motions sans gouvernement     : ${a.motionsSansGouvernement.length}, sans alinéa : ${a.motionsSansAlinea.length}`);
      console.log(`   dossiers sans dépôt lisible   : ${a.sansDepot.length}, hors gouvernement : ${a.horsGouvernement.length}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-bilan-gouvernement failed');
      process.exit(1);
    }
  });

program
  .command('sync-auteurs-textes')
  .description('Auteurs des propositions de loi et de résolution (dossiers AN + DOSLEG), pour les fiches des parlementaires')
  .option('--archive-dosleg <chemin>', 'Lire un dosleg.zip déjà téléchargé plutôt que la version du jour')
  .option('--dry-run', 'Mesurer ce qui changerait sans rien écrire')
  .action(async (options) => {
    try {
      const r = await syncAuteursTextes({ archive: options.archiveDosleg, dryRun: options.dryRun });
      console.log(`\n📊 Auteurs des propositions : ${r.crees} créés, ${r.modifies} modifiés, ${r.supprimes} supprimés, ${r.inchanges} inchangés`);
      console.log(`   Sénat : ${r.senat.propositions} propositions, ${r.senat.sansDossier} sans dossier, ${r.senat.sansFiche} dont l'auteur n'a pas de fiche`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-auteurs-textes failed');
      process.exit(1);
    }
  });

program
  .command('sync-parcours')
  .description('Parcours des parlementaires : faits relevés dans Wikipédia par le modèle, chacun avec sa phrase de preuve')
  .option('--only <slugs...>', 'Seulement ces fiches')
  .option('--limit <n>', 'Nombre de fiches lues, les plus anciennement vérifiées d\'abord', '50')
  .option('--force', "Redemander au modèle même si l'article n'a pas changé")
  .option('--preview', 'Afficher les faits et les rejets sans rien écrire (appelle quand même le modèle)')
  .action(async (options) => {
    try {
      const r = await syncParcoursParlementaires({ only: options.only, limit: Number(options.limit), force: options.force, preview: options.preview });
      console.log(`\n📊 Parcours : ${r.lus} articles lus, ${r.generes} relevés (${r.faits} faits, ${r.rejets} écartés), ${r.inchanges} inchangés, ${r.sansArticle} sans article, ${r.erreurs} erreurs`);
      process.exit(r.erreurs > 0 && r.generes + r.inchanges === 0 ? 1 : 0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-parcours failed');
      process.exit(1);
    }
  });

program
  .command('sync-projets-loi-historique')
  .description(
    'Projets de loi déposés du 01/10/1977 au 20/06/2017 (G6, étapes 3 et 4), lus une fois dans DOSLEG et dans les dossiers AN de la 14e législature : ' +
      'crée les dossiers qui manquent, écrit projets et signataires par différence sur ce seul périmètre. Jamais la nuit ; à relancer après un rechargement de la composition historique',
  )
  .option('--archive <chemin>', 'Lire un dosleg.zip déjà téléchargé plutôt que la version du jour')
  .option('--archive-an14 <chemin>', 'Lire Dossiers_Legislatifs_XIV.json.zip déjà téléchargé (archive figée de la 14e)')
  .option('--dry-run', 'Compter sans écrire')
  .action(async (options) => {
    try {
      const r = await syncProjetsLoiHistoriques({ archive: options.archive, archiveAN14: options.archiveAn14, dryRun: !!options.dryRun });
      console.log(`\n📜 Projets de loi historiques${options.dryRun ? ' (dry-run)' : ''} :`);
      console.log(`   dépôts lus (DOSLEG)           : ${r.depots}`);
      console.log(`   dossiers du Sénat créés       : ${r.dossiersCrees}`);
      console.log(`   dossiers AN 14e (projets)     : ${r.dossiersAN.candidats} lus, ${r.dossiersAN.crees} créés, ${r.dossiersAN.projets} projets`);
      if (r.dossiersAN.sansProjet.length) console.log(`     sans projet : ${r.dossiersAN.sansProjet.slice(0, 10).join(', ')}`);
      for (const table of ['projets', 'signataires'] as const) {
        const c = r[table];
        console.log(`   ${table.padEnd(30)}: ${c.crees} créés, ${c.modifies} modifiés, ${c.supprimes} supprimés`);
      }
      console.log(`   projets sans ministre nommé   : ${r.sansMinistre}`);
      console.log(`   dépôts sans gouvernement      : ${r.sansGouvernement.length}${r.sansGouvernement.length ? ` (${r.sansGouvernement.slice(0, 5).join(', ')})` : ''}`);
      console.log(`   auteurs sans poste            : ${r.anomalies.auteursSenatNonRattaches.length}`);
      for (const a of r.anomalies.auteursSenatNonRattaches.slice(0, 30)) console.log(`     - ${a}`);
      console.log(`   signataires hors gouvernement : ${r.anomalies.horsGouvernement.length}${r.anomalies.horsGouvernement.length ? ` (${r.anomalies.horsGouvernement.slice(0, 10).join(', ')})` : ''}`);
      console.log(`   dossiers AN en double         : ${r.anomalies.doublonsAN.length}`);
      for (const a of r.anomalies.doublonsAN.slice(0, 30)) console.log(`     - ${a}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-projets-loi-historique failed');
      process.exit(1);
    }
  });

program
  .command('sync-censure-historique')
  .description(
    'Recours au 49.3 et motions de censure de janvier 1959 au 19/06/2017 (G6, étape 5), lus dans les fichiers du dépôt ' +
      '(listes de l’Assemblée nationale, src/sources/censure-historique) : écrit par différence les seules lignes historiques (clé), ' +
      'jamais celles de la nuit (dossier ou scrutin sans clé). Relie une motion à son scrutin quand il est en base (14e). Jamais la nuit ; ' +
      'à relancer après une correction des fichiers, un rechargement de la composition historique ou le chargement des scrutins de la 14e',
  )
  .option('--archive-an14 <chemin>', 'Lire Dossiers_Legislatifs_XIV.json.zip (archive figée de la 14e) pour relier les recours de Valls au dossier de leur texte')
  .option('--dry-run', 'Compter sans écrire')
  .action(async (options) => {
    try {
      const r = await syncCensureHistorique({ archiveAN14: options.archiveAn14, dryRun: !!options.dryRun });
      console.log(`\n🏛️  49.3 et motions de censure historiques${options.dryRun ? ' (dry-run)' : ''} :`);
      for (const table of ['engagements', 'motions'] as const) {
        const c = r[table];
        console.log(`   ${table.padEnd(12)}: ${c.lus} lus, ${c.crees} créés, ${c.modifies} modifiés, ${c.supprimes} supprimés, ${c.inchanges} inchangés`);
      }
      console.log(`   recours de Valls reliés à leur texte : ${r.textesValls}${options.archiveAn14 ? '' : ' (sans --archive-an14)'}`);
      console.log(`   motions reliées à leur scrutin (14e) : ${r.motionsAvecScrutin}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-censure-historique failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDES: sync-questions, lier-questions (#125)
// =============================================================================
function afficherContenu(nom: string, r: RapportContenu & { fichiers?: number }) {
  console.log(
    `   ${nom.padEnd(22)}: ${r.lues} lues${r.fichiers !== undefined ? ` (${r.fichiers} fichiers)` : ''}, ` +
      `${r.creees} créées, ${r.modifiees} modifiées, ${r.inchangees} inchangées, ` +
      `${r.illisibles.length} illisibles, ${r.disparues.length} disparues`,
  );
  for (const i of r.illisibles.slice(0, 10)) console.log(`      illisible ${i.uid} : ${i.raison}`);
}

program
  .command('sync-questions')
  .description('Questions écrites, orales et au Gouvernement : AN (15e à 17e) et Sénat (depuis le 21/06/2017), puis rattachements')
  .requiredOption('--chambre <chambre>', 'an | senat')
  .option('--legislature <liste>', 'AN : législatures, séparées par des virgules (défaut : la courante)', (v) => v.split(',').map(Number))
  .option('--zips <dossier>', "AN : archives déjà téléchargées, sous leur nom d'origine (Questions_ecrites.json.zip…)")
  .option('--archive <chemin>', 'Sénat : questions.zip déjà téléchargé')
  .option('--sans-liaison', 'Ne pas recalculer les rattachements (fiches, séances, postes)')
  .option('--dry-run', "Compter sans rien écrire")
  .action(async (options) => {
    try {
      const dryRun = Boolean(options.dryRun);
      console.log(`\n📨 Questions${dryRun ? ' (essai à blanc)' : ''} :`);
      if (options.chambre === 'an') {
        let zips: Map<string, string> | undefined;
        if (options.zips) {
          zips = new Map();
          // Même défaut que syncQuestionsAN : la législature en cours.
          for (const l of options.legislature ?? [LEGISLATURE_QUESTIONS_COURANTE]) {
            for (const a of archivesQuestionsAN(l)) zips.set(a.url, `${options.zips}/${a.url.split('/').pop()}`);
          }
        }
        const rapports = await syncQuestionsAN({ legislatures: options.legislature, zips, dryRun });
        for (const r of rapports) afficherContenu(`AN ${r.legislature}e ${r.nature}`, r);
      } else if (options.chambre === 'senat') {
        afficherContenu('Sénat', await syncQuestionsSenat({ archive: options.archive, dryRun }));
      } else {
        throw new Error(`--chambre ${options.chambre} : an ou senat`);
      }
      if (!options.sansLiaison) afficherLiaison(await lierQuestions({ dryRun }));
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-questions failed');
      process.exit(1);
    }
  });

function afficherLiaison(r: Awaited<ReturnType<typeof lierQuestions>>) {
  console.log(`\n🔗 Rattachements (au ${r.aujourdhui}) :`);
  console.log(`   fiches        : ${r.fiches.modifiees} modifiées, ${r.fiches.sansFiche} questions sans fiche`);
  console.log(`   QG ↔ séance   : AN ${r.qg.reliees} reliées, ${r.qg.sansEchange} sans échange, ${r.qg.ambigues} ambiguës ; Sénat ${r.qg.senat.reliees} reliées, ${r.qg.senat.sansEchange} sans échange, ${r.qg.senat.ambigues} ambiguës ; liens ${r.qg.liensCrees} créés, ${r.qg.liensModifies} modifiés, ${r.qg.liensSupprimes} supprimés`);
  console.log(`   postes        : ${r.postes.modifiees} questions modifiées ; ${Object.entries(r.postes.parLiaison).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`   sans poste    : ${Object.entries(r.postes.sansPoste).sort().map(([k, v]) => `${k} ${v}`).join(', ') || 'aucune'}`);
  console.log(`   attributions  : ${r.attributions.modifiees} modifiées, ${r.attributions.sansPoste} sans poste`);
}

program
  .command('sync-questions-historique')
  .description(
    'Questions d’avant juin 2017, sans texte, chargées une fois (G6) puis reliées : Sénat de 1978 au 20/06/2017 (fiches, postes, ministre déduit du thème avant 2002), Assemblée de la 14e législature (2012-2017, postes par libellé). Jamais la nuit.',
  )
  .option('--senat', 'Le Sénat, de 1978 au 20/06/2017')
  .option('--an', 'L’Assemblée, 14e législature')
  .option('--archive <chemin>', 'Sénat : questions.zip déjà téléchargé')
  .option('--zips <dossier>', "AN : archives déjà téléchargées, sous leur nom d'origine (Questions_ecrites_XIV.json.zip…)")
  .option('--aujourdhui <date>', 'Date de référence des questions en attente (AAAA-MM-JJ, défaut : aujourd’hui à Paris)')
  .option('--dry-run', 'Compter sans rien écrire')
  .action(async (options) => {
    try {
      if (Boolean(options.senat) === Boolean(options.an)) throw new Error('Une chambre : --senat ou --an');
      const dryRun = Boolean(options.dryRun);
      const r = options.senat
        ? await (async () => {
            console.log(`\n📨 Questions du Sénat d'avant le 21/06/2017${dryRun ? ' (essai à blanc, rien écrit)' : ''} :`);
            const s = await syncQuestionsSenatHistorique({ archive: options.archive, dryRun, aujourdhui: options.aujourdhui });
            afficherContenu('Sénat historique', s.contenu);
            return s;
          })()
        : await (async () => {
            console.log(`\n📨 Questions de l'Assemblée, 14e législature${dryRun ? ' (essai à blanc, rien écrit)' : ''} :`);
            let zips: Map<string, string> | undefined;
            if (options.zips) {
              zips = new Map();
              for (const l of LEGISLATURES_QUESTIONS_AN_HISTORIQUES) {
                for (const a of archivesQuestionsAN(l)) zips.set(a.url, `${options.zips}/${a.url.split('/').pop()}`);
              }
            }
            const a = await syncQuestionsANHistorique({ zips, dryRun, aujourdhui: options.aujourdhui });
            for (const l of a.archives) {
              console.log(`   ${l.legislature}e ${l.nature.padEnd(12)} : ${l.elements} éléments, ${l.lues} lues, ${l.illisibles} illisibles`);
            }
            afficherContenu('AN historique', a.contenu);
            return a;
          })();
      if (r.liaison) afficherLiaison(r.liaison);
      if (!dryRun) console.log('\n   À suivre : purge Redis des clés gouvernement* et questions*.');
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-questions-historique failed');
      process.exit(1);
    }
  });

program
  .command('lier-questions')
  .description('Recalcule les rattachements des questions : fiche de l’auteur, échange en séance des QG, postes ministériels')
  .option('--aujourdhui <date>', 'Date de référence des questions en attente (AAAA-MM-JJ, défaut : aujourd’hui à Paris)')
  .option('--dry-run', 'Compter sans rien écrire')
  .option(
    '--historique',
    'Les questions d’avant juin 2017 (Sénat depuis 1978, Assemblée 14e législature) au lieu de celles de la nuit : à relancer après le chargement de fiches historiques (sync -p --an --legislature 14)',
  )
  .action(async (options) => {
    try {
      afficherLiaison(
        await lierQuestions({
          aujourdhui: options.aujourdhui,
          dryRun: Boolean(options.dryRun),
          perimetre: options.historique ? 'historique' : 'nuit',
        }),
      );
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'lier-questions failed');
      process.exit(1);
    }
  });

program
  .command('marquer-dossiers-caducs')
  .description('Passe « caducs » les textes de l’Assemblée restés devant elle à la fin d’une législature close, ou que le Sénat dit caducs (joué aussi chaque nuit)')
  .option('--dry-run', 'Compter sans rien écrire')
  .action(async (options) => {
    try {
      const { marquerDossiersCaducs } = await import('./workers/dossiers-caducs.js');
      const r = await marquerDossiersCaducs({ dryRun: Boolean(options.dryRun) });
      console.log(`\n📊 Textes en cours examinés        : ${r.examines}`);
      console.log(`   Caducs en fin de législature   : ${r.finDeLegislature}`);
      console.log(`   Caducs au Sénat                : ${r.auSenat}${options.dryRun ? '\n   (dry-run, rien écrit)' : ''}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'marquer-dossiers-caducs failed');
      process.exit(1);
    }
  });

program
  .command('sync-senat-fonctions')
  .description('Fonctions datées des sénateurs (bureau du Sénat, commissions, groupes) et présidences du Sénat depuis export_sens.zip')
  .option('--archive <chemin>', "Lire un export_sens.zip déjà téléchargé plutôt que la version du jour")
  .action(async (options) => {
    try {
      const r = await syncSenatFonctions({ archive: options.archive });
      console.log('\n📊 Fonctions des sénateurs (export_sens) :');
      console.log(`   Créées                   : ${r.crees}`);
      console.log(`   Modifiées                : ${r.modifies}`);
      console.log(`   Supprimées               : ${r.supprimes}`);
      console.log(`   Inchangées               : ${r.inchanges}`);
      console.log(`   Anciennes lignes remplacées : ${r.remplaces}`);
      console.log(`   Écart avec l'annuaire    : ${r.ecartAnnuaire}${r.commissionsGelees ? ' (commissions gelées)' : ''}`);
      console.log(
        r.presidences
          ? `   Présidences du Sénat     : ${r.presidences.crees} créées, ${r.presidences.modifies} modifiées, ${r.presidences.supprimes} supprimées`
          : '   Présidences du Sénat     : dump incomplet, laissées telles quelles',
      );
      process.exit(r.commissionsGelees || !r.presidences ? 1 : 0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-senat-fonctions failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: unlink-wrong-legislature
// =============================================================================
program
  .command('unlink-wrong-legislature')
  .description('Casser les liens scrutin AN → dossier d\'une autre législature (réparation one-shot)')
  .action(async () => {
    try {
      logger.info('Starting AN legislature guard cleanup...');
      const result = await unlinkANScrutinsWrongLegislature();
      console.log(`\n🔗 Garde-fou législature (AN):`);
      console.log(`   Liens cassés: ${result.unlinked}`);
      console.log(`   Les scrutins concernés sont redevenus orphelins.`);
      console.log(`   Relancer generate-sujets pour purger les sujets devenus vides.`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'unlink-wrong-legislature failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: unlink-dossiers-sans-vote
// =============================================================================
program
  .command('unlink-procedure-incompatible')
  .description('Casser les liens scrutin → dossier incompatibles avec la procédure du dossier : rapport ou mission d\'information, 49.3 hors motion de censure (réparation one-shot)')
  .action(async () => {
    try {
      logger.info('Starting procedure guard cleanup...');
      const result = await unlinkScrutinsProcedureIncompatible();
      console.log(`\n🔗 Garde-fou procédure:`);
      console.log(`   Liens cassés: ${result.unlinked}`);
      console.log(`   Relancer relink-voterefs, puis link-scrutins-tfidf, link-scrutins-dossiers, link-by-texte-numero et link-by-loi-titre pour les reposer.`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'unlink-procedure-incompatible failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDES: separer-homonyme, lier-identifiant, fusionner-fiches (identité des fiches)
// =============================================================================
program
  .command('separer-homonyme <slug> <sourceId>')
  .description("Rendre à l'homonyme de l'autre chambre (matricule ou PA) sa fiche, avec ses mandats et ses votes de cette chambre")
  .option('--appliquer', 'Écrire (sans : compte seulement)')
  .action(async (slug: string, sourceId: string, opts: { appliquer?: boolean }) => {
    try {
      const r = await separerHomonyme({ slug, sourceId, appliquer: !!opts.appliquer });
      console.log(`\n👥 ${r.fiche} → ${r.ficheSeparee}${r.creee ? ' (nouvelle fiche)' : ''}`);
      console.log(`   Mandats déplacés: ${r.mandats} · votes déplacés: ${r.votes}${r.groupeRetabli ? ' · groupe/circo de la fiche rétablis' : ''}`);
      console.log(r.appliquee ? '   ✅ Appliqué' : '   (simulation : relancer avec --appliquer)');
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'separer-homonyme failed');
      process.exit(1);
    }
  });

program
  .command('lier-identifiant <slug> <chambre> <sourceId>')
  .description("Ranger sur la fiche l'identifiant de l'autre chambre d'un élu passé de l'une à l'autre")
  .option('--appliquer', 'Écrire (sans : vérifie seulement)')
  .action(async (slug: string, chambre: string, sourceId: string, opts: { appliquer?: boolean }) => {
    try {
      if (chambre !== 'assemblee' && chambre !== 'senat') throw new Error('chambre : assemblee ou senat');
      const r = await lierIdentifiant({ slug, chambre, sourceId, appliquer: !!opts.appliquer });
      console.log(`🔗 ${r.fiche} ${r.chambre}:${r.sourceId} ${r.deja ? 'déjà lié' : r.appliquee ? 'lié' : '(simulation)'}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'lier-identifiant failed');
      process.exit(1);
    }
  });

program
  .command('fusionner-fiches <garder> <absorbee>')
  .description("Fondre dans une fiche la fiche en double de la même personne dans l'autre chambre (votes, mandats, prises de parole), puis la supprimer")
  .option('--appliquer', 'Écrire (sans : la même transaction, annulée)')
  .action(async (garder: string, absorbee: string, opts: { appliquer?: boolean }) => {
    try {
      const r = await fusionnerFiches({ garder, absorbee, appliquer: !!opts.appliquer });
      console.log(`\n🧬 ${r.absorbee} → ${r.garder} (identifiant ${r.identifiant} rangé)`);
      for (const [colonne, n] of Object.entries(r.deplaces)) console.log(`   ${colonne.padEnd(42)} ${n}`);
      for (const [table, n] of Object.entries(r.doublons)) console.log(`   ${`${table} (déjà sur la fiche gardée, retirées)`.padEnd(42)} ${n}`);
      console.log(r.appliquee ? '   ✅ Appliqué' : '   (simulation : relancer avec --appliquer)');
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'fusionner-fiches failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: relink-voterefs
// =============================================================================
program
  .command('relink-voterefs')
  .description('Rattacher chaque scrutin AN au dossier qui le référence (voteRefs de la source), en corrigeant les liens approximatifs contraires')
  .action(async () => {
    try {
      const result = await relinkScrutinsParVoteRefs();
      console.log(`\n🔗 Rattachement par voteRefs:`);
      console.log(`   Scrutins rattachés ou corrigés: ${result.relinked}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'relink-voterefs failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: clore-mandats-an
// =============================================================================
program
  .command('clore-mandats-an')
  .description("Clore les mandats de député des sortants (y compris élus sénateurs) et les mandats d'organe AN qui survivent au mandat de député")
  .option('--dry-run', 'Compter sans rien écrire')
  .action(async (options: { dryRun?: boolean }) => {
    try {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();
      try {
        const { AssembleeNationaleDeputesClient } = await import('./sources/assemblee-nationale/deputes-client.js');
        const { LEGISLATURE_AN_COURANTE, LEGISLATURE_FIN } = await import('./workers/mandats.js');
        const { cloturerDeputesSortants, cloreOrganesANHorsMandat } = await import('./workers/mandats-an-sortants.js');
        const { deputes } = await new AssembleeNationaleDeputesClient(LEGISLATURE_AN_COURANTE).getDeputes();
        const decisions = await cloturerDeputesSortants(prisma, deputes.map((d) => d.uid), {
          finLegislature: LEGISLATURE_FIN[LEGISLATURE_AN_COURANTE],
          dryRun: options.dryRun,
        });
        const organes = await cloreOrganesANHorsMandat(prisma, { dryRun: options.dryRun });
        console.log(`\n🏛️  Mandats AN${options.dryRun ? ' (DRY RUN)' : ''} :`);
        console.log(`   Députés listés par la source : ${deputes.length}`);
        console.log(`   Sortants                     : ${decisions.length} (dont passés au Sénat : ${decisions.filter((d) => !d.desactiver).length})`);
        console.log(`   Mandats d'organe à clore     : ${organes}`);
      } finally {
        await prisma.$disconnect();
      }
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'clore-mandats-an failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: link-scrutins-tfidf
// =============================================================================
program
  .command('link-scrutins-tfidf')
  .description('Lier les scrutins orphelins aux dossiers par TF-IDF (cosine similarity sur titres)')
  .action(async () => {
    try {
      logger.info('Starting TF-IDF scrutin-dossier linking...');
      const result = await linkOrphanScrutinsByTFIDF();
      console.log(`\n📊 TF-IDF scrutin-dossier linking:`);
      console.log(`   Liés: ${result.linked}`);
      console.log(`   Ignorés (score trop bas): ${result.skipped}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'link-scrutins-tfidf failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: link-scrutins-jour-de-vote
// =============================================================================
program
  .command('link-scrutins-jour-de-vote')
  .description("Lier les scrutins de l'Assemblée restés sans dossier à celui examiné en séance le jour du vote (14e législature, hors smart-sync)")
  .option('--legislature <numero>', 'Législature, avant la 15e', '14')
  .action(async (options: { legislature: string }) => {
    try {
      const result = await rattacherScrutinsAuDossierDuJour(Number.parseInt(options.legislature, 10));
      console.log(`\nScrutins sans dossier: ${result.orphelins}`);
      console.log(`   Rattachés au dossier du jour du vote: ${result.rattaches}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'link-scrutins-jour-de-vote failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: link-by-texte-numero
// =============================================================================
program
  .command('link-by-texte-numero')
  .description('Lier les scrutins orphelins aux dossiers par texte_numero partagé')
  .action(async () => {
    try {
      logger.info('Starting texte_numero orphan linking...');
      const result = await linkOrphanScrutinsByTexteNumero();
      console.log(`\nScrutins liés par texte_numero: ${result.linked}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'link-by-texte-numero failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: link-by-loi-titre
// =============================================================================
program
  .command('link-by-loi-titre')
  .description('Lier les scrutins orphelins aux dossiers par loi_titre (titre de la loi promulguée)')
  .action(async () => {
    try {
      logger.info('Starting loi_titre orphan linking...');
      const result = await linkOrphansByLoiTitre();
      console.log(`\nScrutins liés par loi_titre: ${result.linked}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'link-by-loi-titre failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: link-amendements-dossiers
// =============================================================================
program
  .command('link-amendements-dossiers')
  .description("Rattacher les amendements à leur dossier : texte de la source d'abord, puis scrutins et voisins")
  .action(async () => {
    try {
      const { effaces } = await effacerDossiersDAutreLegislature();
      console.log(`\nLiens inter-législatures effacés: ${effaces}`);
      // Même ordre que le batch : le dossier du texte fait foi, les
      // propagations ne comblent que ce qui reste vide.
      const result2 = await linkAmendementsToDossiersByTexteRef();
      console.log(`Amendements liés via texteRef: ${result2.linked} (dont corrigés : ${result2.corriges})`);
      const result = await linkAmendementsToDossiers();
      console.log(`Amendements liés via scrutins: ${result.linked}`);
      const result3 = await propagateDossierIdBySiblingTexteRef();
      console.log(`Amendements liés via sibling texteRef (safe): ${result3.linked}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'link-amendements-dossiers failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: rattacher-amendements-senat
// =============================================================================
program
  .command('rattacher-amendements-senat')
  .description(
    "Rattacher les amendements du Sénat au dossier de leur texte (AMELI), effacer les liens scrutin → amendement impossibles, puis relier de nouveau les scrutins sans lien",
  )
  .option('--dry-run', "Mesurer ce qui changerait sans rien écrire (textes_senat doit être rempli)")
  .option('--sans-ameli', 'Ne pas retélécharger AMELI : utiliser textes_senat tel quel')
  .option('--concurrence <n>', 'Pages de scrutin lues en parallèle', (v: string) => parseInt(v, 10), 5)
  .action(async (options: { dryRun?: boolean; sansAmeli?: boolean; concurrence: number }) => {
    try {
      const {
        ecrireTextesSenat, effacerLiensSenatHorsDossierDuTexte, mesurerRattachementSenat,
        rattacherAmendementsSenatAuDossierDuTexte,
      } = await import('./workers/textes-senat.js');
      const afficher = (titre: string, m: Awaited<ReturnType<typeof mesurerRattachementSenat>>) => {
        console.log(`\n${titre}`);
        console.log(`  textes AMELI : ${m.textes}`);
        console.log(`  amendements : ${m.amendements}, rattachés : ${m.amendementsRattaches}`);
        console.log(`  hors du dossier de leur texte : ${m.horsDossierDuTexte}, avant la session de leur dossier : ${m.avantSessionDuDossier}`);
        console.log(`  liens scrutin → amendement : ${m.liens}, après le vote : ${m.liensApresLeVote}, hors dossier : ${m.liensHorsDossierDuTexte}`);
      };

      if (!options.sansAmeli && !options.dryRun) {
        const { SenatAmendementsClient } = await import('./sources/senat/amendements-client.js');
        const { textesSenat } = await new SenatAmendementsClient().getAmeliMappings();
        const r = await ecrireTextesSenat(textesSenat);
        console.log(`Textes AMELI : ${r.crees} créés, ${r.modifies} modifiés, ${r.inchanges} inchangés`);
      }

      afficher('Avant', await mesurerRattachementSenat());
      if (options.dryRun) {
        const r = await rattacherAmendementsSenatAuDossierDuTexte({ dryRun: true });
        const l = await effacerLiensSenatHorsDossierDuTexte({ dryRun: true });
        console.log(`\nÀ rattacher : ${r.poses}, à corriger : ${r.corriges}, à retirer (dossier absent) : ${r.retires}`);
        console.log(`Liens hors dossier à effacer : ${l.effaces} (plus les liens après le vote ci-dessus)`);
        process.exit(0);
      }

      const apres = await effacerLiensAmendementApresLeVote();
      const rattachement = await rattacherAmendementsSenatAuDossierDuTexte();
      const horsDossier = await effacerLiensSenatHorsDossierDuTexte();
      console.log(`\nLiens effacés : ${apres.effaces} après le vote, ${horsDossier.effaces} hors dossier`);
      console.log(`Amendements : ${rattachement.poses} rattachés, ${rattachement.corriges} corrigés, ${rattachement.retires} retirés`);

      // Les scrutins privés de lien se relient de nouveau, par leur page puis
      // par leur libellé, et les propagations comblent ce que la source ne couvre pas.
      const html = await enrichScrutinsSenatAmendements({ concurrency: options.concurrence });
      console.log(`Scrutins reliés par leur page : ${html.enriched} (sans lien : ${html.notFound}, erreurs : ${html.errors})`);
      const cte = await linkScrutinsToAmendements({ chambre: 'senat' });
      console.log(`Scrutins reliés par leur libellé : ${cte.linked}`);
      const parScrutin = await linkAmendementsToDossiers();
      const parVoisin = await propagateDossierIdBySiblingTexteRef();
      console.log(`Amendements hors source rattachés : ${parScrutin.linked} par scrutin, ${parVoisin.linked} par voisin`);

      afficher('Après', await mesurerRattachementSenat());
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'rattacher-amendements-senat failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: fusionner-amendements-senat
// =============================================================================
program
  .command('fusionner-amendements-senat')
  .description(
    "Ramener chaque amendement du Sénat à son uid stable (sans rectification) et fusionner les doublons : versions rectifiées, lignes de l'ancien import AMELI",
  )
  .option('--dry-run', 'Mesurer ce qui changerait sans rien écrire (textes_senat doit être rempli)')
  .action(async (options: { dryRun?: boolean }) => {
    try {
      const { fusionnerAmendementsSenat, mesurerAmendementsSenatUid } = await import('./workers/amendements-senat-uid.js');
      const { rattacherAmendementsSenatAuDossierDuTexte } = await import('./workers/textes-senat.js');
      const afficher = (titre: string, m: Awaited<ReturnType<typeof mesurerAmendementsSenatUid>>) => {
        console.log(`\n${titre}`);
        console.log(`  amendements du Sénat : ${m.amendements}, dont de commission : ${m.commission}`);
        console.log(`  en double : ${m.enDouble}, uid instable : ${m.uidInstable}`);
        console.log(`  de commission déposés depuis 90 jours : ${m.commissionRecents}`);
      };

      afficher('Avant', await mesurerAmendementsSenatUid());
      const r = await fusionnerAmendementsSenat({ dryRun: options.dryRun });
      console.log(`\n${options.dryRun ? 'À faire' : 'Fait'} : ${r.groupes} amendements en double, ${r.supprimees} lignes en trop, ${r.renommees} uid repris, ${r.ignores} ignorés`);
      if (options.dryRun) process.exit(0);
      console.log(`Liens scrutin reportés sur la ligne gardée : ${r.liensScrutinReportes}`);

      // La ligne gardée prend le dossier de son texte si elle ne l'avait pas.
      const rattachement = await rattacherAmendementsSenatAuDossierDuTexte();
      console.log(`Dossiers : ${rattachement.poses} posés, ${rattachement.corriges} corrigés`);

      afficher('Après', await mesurerAmendementsSenatUid());
      console.log("\nLes amendements de commission arrivent par la synchro CSV : `sync --se --am` (ou la nuit).");
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'fusionner-amendements-senat failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: verifier-amendements-scrutins-an
// =============================================================================
program
  .command('verifier-amendements-scrutins-an')
  .description(
    "Fiabiliser les liens scrutin AN → amendement : effacer les impossibles, revérifier sur la page AN les scrutins douteux, puis aligner leur dossier",
  )
  .option('--dry-run', 'Lister les scrutins douteux sans rien écrire')
  .option('--concurrence <n>', 'Pages AN lues en parallèle', (v: string) => parseInt(v, 10), 3)
  .option('--articles', "Seulement les liens dont l'article contredit le libellé : remplacer, retirer ou garder")
  .action(async (options: { dryRun?: boolean; concurrence: number; articles?: boolean }) => {
    try {
      if (options.articles) {
        const { corrigerLiensArticleDiscordant } = await import('./workers/liens-amendements-discordants.js');
        const r = await corrigerLiensArticleDiscordant({ dryRun: options.dryRun });
        console.log(`\nLiens comparables : ${r.comparables}, discordants : ${r.discordants}`);
        console.log(`  remplacés : ${r.remplaces}, retirés : ${r.retires}, gardés : ${r.gardes}${options.dryRun ? ' (dry-run)' : ''}`);
        process.exit(0);
      }
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();
      // Les scrutins douteux, relevés AVANT d'effacer quoi que ce soit : ceux
      // qui pointent vers un amendement déposé après le vote, et ceux dont le
      // dossier diffère de celui de tous leurs amendements.
      const douteux = await prisma.$queryRaw<{ id: string; motif: string }[]>`
        SELECT DISTINCT s.id, 'apres_le_vote' AS motif
        FROM scrutins s
        JOIN "_AmendementToScrutin" ats ON ats."B" = s.id
        JOIN amendements a ON a.id = ats."A"
        WHERE s.chambre = 'assemblee' AND a.date_depot::date > s.date::date
        UNION
        SELECT s.id, 'dossier_different'
        FROM scrutins s
        JOIN "_AmendementToScrutin" ats ON ats."B" = s.id
        JOIN amendements a ON a.id = ats."A"
        WHERE s.chambre = 'assemblee'
        GROUP BY s.id, s.dossier_id
        HAVING count(DISTINCT a.dossier_id) = 1 AND count(*) = count(a.dossier_id)
           AND s.dossier_id IS DISTINCT FROM min(a.dossier_id)
      `;
      const ids = [...new Set(douteux.map((d) => d.id))];
      console.log(`\nScrutins douteux : ${ids.length}`);
      console.log(`  amendement déposé après le vote : ${douteux.filter((d) => d.motif === 'apres_le_vote').length}`);
      console.log(`  dossier différent de celui des amendements : ${douteux.filter((d) => d.motif === 'dossier_different').length}`);
      await prisma.$disconnect();
      if (options.dryRun || ids.length === 0) process.exit(0);

      const { effaces } = await effacerLiensAmendementApresLeVote();
      console.log(`Liens impossibles effacés : ${effaces}`);
      // La page du scrutin fait foi ; elle ne remplace les liens que si elle en publie.
      const html = await enrichScrutinsANAmendements({ only: ids, remplacer: true, concurrency: options.concurrence });
      console.log(`Revérifiés sur la page AN : ${html.enriched} (sans lien publié : ${html.notFound}, erreurs : ${html.errors})`);
      const cte = await linkScrutinsToAmendements({ chambre: 'assemblee' });
      console.log(`Comblés par le repli : ${cte.linked}`);
      const { alignes } = await alignerDossierDesScrutinsSurLeursAmendements();
      console.log(`Scrutins alignés sur le dossier de leurs amendements : ${alignes}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'verifier-amendements-scrutins-an failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: generate-sujets
// =============================================================================
program
  .command('generate-sujets')
  .description('Générer les sujets parlementaires par cross-référence déterministe AN ↔ Sénat')
  .option('--reset', 'Vider les sujet_id existants avant de regénérer')
  .option('--dry-run', 'Afficher les stats sans modifier la DB')
  .action(async (options) => {
    try {
      logger.info({ options }, 'Starting sujet generation...');
      const { generateSujets } = await import('./workers/sujet-generator.js');
      const result = await generateSujets({
        reset: options.reset,
        dryRun: options.dryRun,
      });

      console.log(`\n📊 Sujets parlementaires${options.dryRun ? ' (DRY RUN)' : ''}:`);
      console.log(`   Créés: ${result.created}`);
      console.log(`   Mis à jour: ${result.updated}`);
      console.log(`   Cross-chambre: ${result.crossRef}`);
      console.log(`   Solo: ${result.solo}`);
      console.log(`   Dossiers couverts: ${result.totalDossiers}`);
      console.log(`   Scrutins couverts: ${result.totalScrutins}`);

      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Sujet generation failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: relabel-sujets
// =============================================================================
program
  .command('relabel-sujets')
  .description('Recalculer le label des sujets restés sur un UID technique (DLR5L…). Ne touche pas aux slugs')
  .option('--dry-run', 'Afficher les changements sans modifier la DB')
  .action(async (options) => {
    try {
      const { relabelTechnicalSujets } = await import('./workers/sujet-generator.js');
      const result = await relabelTechnicalSujets({ dryRun: options.dryRun });

      console.log(`\n🏷️  Labels techniques${options.dryRun ? ' (DRY RUN)' : ''}:`);
      console.log(`   Examinés: ${result.examined}`);
      console.log(`   Renommés: ${result.relabeled}`);
      console.log(`   Sans intitulé exploitable: ${result.stillTechnical}`);
      for (const c of result.changes) {
        console.log(`   ${c.slug}`);
        console.log(`      ${c.before}  →  ${c.after}`);
      }

      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'relabel-sujets failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: reslug-sujets
// =============================================================================
program
  .command('reslug-sujets')
  .description('Recalculer le slug des sujets restés sur un identifiant technique. CASSE les anciennes URLs')
  .option('--dry-run', 'Afficher les changements sans modifier la DB')
  .action(async (options) => {
    try {
      const { reslugTechnicalSujets } = await import('./workers/sujet-generator.js');
      const result = await reslugTechnicalSujets({ dryRun: options.dryRun });

      console.log(`\n🔗 Slugs techniques${options.dryRun ? ' (DRY RUN)' : ''}:`);
      console.log(`   Examinés: ${result.examined}`);
      console.log(`   Renommés: ${result.reslugged}`);
      console.log(`   Laissés en l'état: ${result.skipped}`);
      for (const c of result.changes) {
        console.log(`   [${String(c.scrutinCount).padStart(4)} scrutins]  ${c.before}  →  ${c.after}`);
      }
      if (!options.dryRun && result.reslugged > 0) {
        console.log(`\n   ⚠️  ${result.reslugged} URLs publiques ont changé. Purger Redis (sujets:*, sitemap:*).`);
      }

      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'reslug-sujets failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: generate-sujet-links
// =============================================================================
program
  .command('generate-sujet-links')
  .description('Générer les liens sortants des sujets — famille "construction" (documents officiels AN)')
  .option('--no-validate', 'Ne pas vérifier (HEAD) que les URLs résolvent')
  .option('--dry-run', 'Afficher les stats sans modifier la DB')
  .action(async (options) => {
    try {
      logger.info({ options }, 'Starting sujet links generation...');
      const { generateSujetLinks } = await import('./workers/sujet-links-generator.js');
      const result = await generateSujetLinks({
        validate: options.validate,
        dryRun: options.dryRun,
      });

      console.log(`\n🔗 Liens sujets — construction${options.dryRun ? ' (DRY RUN)' : ''}:`);
      console.log(`   Sujets traités: ${result.sujetsProcessed}`);
      console.log(`   Liens créés: ${result.created}`);
      console.log(`   Liens supprimés: ${result.deleted}`);
      console.log(`   URLs validées: ${result.validated}`);
      console.log(`   Écartés (URL morte): ${result.dropped}`);

      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Sujet links generation failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: generate-sujet-context
// =============================================================================
program
  .command('generate-sujet-context')
  .description('Résoudre les liens "contexte" des sujets (vie-publique + Wikipédia FR)')
  .option('--dry-run', 'Afficher les stats sans modifier la DB')
  .option('--incremental', 'Ne traiter que les sujets nouveaux/modifiés (défaut: tous)')
  .option('-l, --limit <number>', 'Nombre max de sujets à traiter (test)', parseInt)
  .option('-c, --concurrency <number>', 'Appels externes en parallèle (défaut: 3)', parseInt)
  .action(async (options) => {
    try {
      logger.info({ options }, 'Starting sujet context links generation...');
      const { generateSujetContextLinks } = await import('./workers/sujet-links-generator.js');
      const result = await generateSujetContextLinks({
        dryRun: options.dryRun,
        limit: options.limit,
        concurrency: options.concurrency,
        incremental: options.incremental,
      });

      console.log(`\n📚 Liens sujets — contexte${options.dryRun ? ' (DRY RUN)' : ''}:`);
      console.log(`   Sujets traités: ${result.sujetsProcessed}`);
      console.log(`   Sujets avec ≥1 lien: ${result.resolved}`);
      console.log(`   vie-publique: ${result.viePublique}   ·   Wikipédia: ${result.wikipedia}`);
      if (result.viePubliqueReportes > 0) {
        console.log(`   vie-publique reportés (budget Tavily): ${result.viePubliqueReportes}`);
      }
      console.log(`   Liens créés: ${result.created}`);
      console.log(`   Liens supprimés: ${result.deleted}`);

      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Sujet context links generation failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: enrich-ia
// =============================================================================
program
  .command('enrich-ia')
  .description('Résumés IA (Mistral) des scrutins, dossiers et sujets. Parcours des parlementaires : sync-parcours')
  .option('--scrutins', 'Enrichir uniquement les scrutins')
  .option('--dossiers', 'Enrichir uniquement les dossiers')
  .option('--sujets', 'Enrichir uniquement les sujets')
  .option('--groupe-amendements', 'Enrichir les descriptions d\'amendements par groupe pour les sujets')
  .option('-l, --limit <number>', 'Nombre max d\'entités à traiter', parseInt)
  .option('--dry-run', 'Mode simulation (calcule mais n\'écrit pas)')
  .option('--force', 'Ignorer le hash, regénérer tout')
  .option('--only <ids...>', 'Restreindre à des entités précises (id de scrutin, uid de dossier, slug de sujet). Corrige un résumé fautif sans relancer tout le corpus')
  .option('--rehash', 'Recalculer et stocker le hash de contenu SANS appeler le LLM ni modifier les textes. À utiliser après un changement de formule de hash sur un corpus déjà correct')
  .option('--preview', 'Scrutins, dossiers et sujets : générer et AFFICHER les textes sans rien écrire, pour valider un prompt (avec --only et --force)')
  .option('-c, --concurrency <number>', 'Nombre d\'appels LLM en parallèle (défaut: 3)', parseInt)
  .action(async (options) => {
    try {
      logger.info({ options }, 'Starting IA enrichment command');

      const enrichOptions = {
        limit: options.limit,
        dryRun: options.dryRun,
        force: options.force,
        concurrency: options.concurrency,
        only: options.only,
        rehashOnly: options.rehash,
        preview: options.preview,
      };

      // Sans flag spécifique → cascade complète : scrutins → dossiers → sujets
      const enrichAll = !options.scrutins && !options.dossiers && !options.sujets && !options.groupeAmendements;

      if (options.scrutins || enrichAll) {
        const { enrichScrutinsIA } = await import('./workers/ia-enrichment.js');
        const result = await enrichScrutinsIA(enrichOptions);
        console.log(`\n📊 Enrichissement IA des scrutins${options.dryRun ? ' (DRY RUN)' : ''}:`);
        console.log(`   Enrichis: ${result.enriched}`);
        console.log(`   Inchangés (skip): ${result.skipped}`);
        console.log(`   Erreurs: ${result.errors}`);
        console.log(`   Tokens IN: ${result.totalTokensIn} | OUT: ${result.totalTokensOut}`);
      }

      if (options.dossiers || enrichAll) {
        const { enrichDossiersIA } = await import('./workers/ia-enrichment.js');
        const result = await enrichDossiersIA(enrichOptions);
        console.log(`\n📊 Enrichissement IA des dossiers${options.dryRun ? ' (DRY RUN)' : ''}:`);
        console.log(`   Enrichis: ${result.enriched}`);
        console.log(`   Inchangés (skip): ${result.skipped}`);
        console.log(`   Erreurs: ${result.errors}`);
        console.log(`   Tokens IN: ${result.totalTokensIn} | OUT: ${result.totalTokensOut}`);
      }

      if (options.sujets || enrichAll) {
        const { enrichSujetsIA } = await import('./workers/ia-enrichment.js');
        const result = await enrichSujetsIA(enrichOptions);
        console.log(`\n📊 Enrichissement IA des sujets${options.dryRun ? ' (DRY RUN)' : ''}:`);
        console.log(`   Enrichis: ${result.enriched}`);
        console.log(`   Inchangés (skip): ${result.skipped}`);
        console.log(`   Erreurs: ${result.errors}`);
        console.log(`   Tokens IN: ${result.totalTokensIn} | OUT: ${result.totalTokensOut}`);
      }

      if (options.groupeAmendements || enrichAll) {
        const { enrichSujetGroupeAmendements } = await import('./workers/ia-enrichment.js');
        const result = await enrichSujetGroupeAmendements(enrichOptions);
        console.log(`\n📊 Enrichissement descriptions amendements par groupe${options.dryRun ? ' (DRY RUN)' : ''}:`);
        console.log(`   Enrichis: ${result.enriched}`);
        console.log(`   Inchangés (skip): ${result.skipped}`);
        console.log(`   Erreurs: ${result.errors}`);
        console.log(`   Tokens IN: ${result.totalTokensIn} | OUT: ${result.totalTokensOut}`);
      }

      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'IA enrichment failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: sync-evenements
// =============================================================================
program
  .command('sync-evenements')
  .description('Événements institutionnels de l\'agenda (élections, sessions, suspensions, budget) — liste curée, idempotent')
  .action(async () => {
    try {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();

      try {
        const { syncEvenements } = await import('./workers/evenements.js');
        const result = await syncEvenements(prisma);
        console.log('\n📅 Événements institutionnels :');
        console.log(`   Créés      : ${result.created}`);
        console.log(`   Mis à jour : ${result.updated}`);
        console.log(`   Total      : ${result.total}`);
        process.exit(0);
      } finally {
        await prisma.$disconnect();
      }
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-evenements failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: check-quality
// =============================================================================
program
  .command('check-quality')
  .description('Vérifier la qualité des données en base')
  .action(async () => {
    try {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();

      try {
        console.log('\n🔍 Vérification de la qualité des données...\n');
        const { runDataQualityChecks, printReport } = await import('./checks/data-quality.js');
        const report = await runDataQualityChecks(prisma, { checkSujetLinksHttp: true, checkPhotosHttp: true });
        printReport(report);
        process.exit(report.passed ? 0 : 1);
      } finally {
        await prisma.$disconnect();
      }
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Quality check failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: bilan-nuit
// =============================================================================
program
  .command('bilan-nuit')
  .description('Recomposer le bilan du dernier passage nocturne et l\'afficher (sans les erreurs journalisées, que seul le passage connaît)')
  .option('--envoyer', 'L\'envoyer aussi dans le salon Discord (CLAIR_NUIT_DISCORD_WEBHOOK_URL), depuis n\'importe quel environnement')
  .action(async (options: { envoyer?: boolean }) => {
    try {
      const { PrismaClient } = await import('@prisma/client');
      const { composerBilan, controlerLaQualite, controlerLesResumes, dernierPassage } = await import('./bilan-nuit/suivi.js');
      const { messageDuBilan } = await import('./bilan-nuit/message.js');
      const prisma = new PrismaClient();
      const passage = await dernierPassage(prisma);
      if (!passage) throw new Error('Aucun passage enregistré dans sync_logs');
      const qualite = await controlerLaQualite(prisma);
      const resumes = await controlerLesResumes(prisma);
      const message = messageDuBilan(await composerBilan(prisma, { ...passage, interrompu: null, erreurs: [], qualite, resumes, aLaUne: null }));
      console.log(JSON.stringify(message, null, 2));
      if (options.envoyer) {
        const webhook = process.env.CLAIR_NUIT_DISCORD_WEBHOOK_URL;
        if (!webhook) throw new Error('CLAIR_NUIT_DISCORD_WEBHOOK_URL non définie');
        const { envoyerDiscord } = await import('./utils/discord.js');
        if (!(await envoyerDiscord(webhook, message))) throw new Error('Message refusé par Discord');
        console.log('\n✅ Bilan envoyé');
      }
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'bilan-nuit failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: check-ia-quality
// =============================================================================
program
  .command('check-ia-quality')
  .description('Vérifier la qualité des résumés IA (détection d\'inversions de positions)')
  .action(async () => {
    try {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();

      try {
        console.log('\n🤖 Vérification de la qualité des résumés IA...\n');
        const { runIAQualityChecks, printIAQualityReport } = await import('./checks/ia-quality.js');
        const report = await runIAQualityChecks(prisma);
        printIAQualityReport(report);
        process.exit(report.passed ? 0 : 1);
      } finally {
        await prisma.$disconnect();
      }
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'IA quality check failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: sync-textes-articles
// =============================================================================
program
  .command('segmenter-debats-senat')
  .description("Situer les interventions du Sénat dans la structure du débat (index debats.zip)")
  .option('--depuis-annee <n>', 'Année de départ', (v: string) => parseInt(v, 10), 2024)
  .option('--chemin <fichier>', 'Dump debats.sql déjà décompressé')
  .option('--dry-run', "Ne rien écrire, compter ce qui serait rapproché")
  .action(async (options: { depuisAnnee: number; chemin?: string; dryRun?: boolean }) => {
    try {
      const { segmenterDebatsSenat } = await import('./workers/segmenter-debats-senat.js');
      const result = await segmenterDebatsSenat({
        depuisAnnee: options.depuisAnnee,
        cheminLocal: options.chemin,
        dryRun: options.dryRun,
      });
      console.log(`\nSegments dans l'index          : ${result.segments}`);
      console.log(`Interventions rapprochées      : ${result.interventionsVisees}`);
      console.log(`Lots traités / en échec        : ${result.lots} / ${result.lotsEnEchec}`);
      console.log(
        `Lignes ${options.dryRun ? 'qui seraient modifiées' : 'modifiées'}         : ${result.lignesModifiees}`,
      );
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'segmenter-debats-senat failed');
      process.exit(1);
    }
  });

program
  .command('link-debats-scrutins')
  .description("Rattacher les débats AN aux scrutins qu'ils ont précédés")
  .option('--legislature <n>', 'Législature à traiter', (v: string) => parseInt(v, 10), 17)
  .option('--max-seances <n>', 'Borne de sécurité pour les essais', (v: string) => parseInt(v, 10))
  .option('--repertoire <chemin>', 'Archive déjà décompressée, au lieu de la retélécharger')
  .option('--dry-run', 'Tout mesurer sans rien écrire')
  .option('--refaire-tout', 'Refaire les séances déjà rattachées')
  .option('--sortie <fichier>', 'Écrire les liens dans un fichier TSV au lieu de la base')
  .action(async (options: { legislature: number; maxSeances?: number; repertoire?: string; dryRun?: boolean; refaireTout?: boolean; sortie?: string }) => {
    try {
      // Chargé à l'exécution, comme sync-debats-an : le module instancie son
      // client Prisma et le conteneur tourne déjà au bord de l'OOM.
      const { linkDebatsScrutins } = await import('./workers/link-debats-scrutins.js');
      const result = await linkDebatsScrutins({
        legislature: options.legislature,
        maxSeances: options.maxSeances,
        repertoireLocal: options.repertoire,
        dryRun: options.dryRun,
        refaireTout: options.refaireTout,
        sortie: options.sortie,
      });
      console.log(`\nSéances traitées      : ${result.seances}`);
      console.log(`Séances déjà faites   : ${result.seancesIgnorees}`);
      console.log(`Mises aux voix        : ${result.misesAuxVoix}`);
      console.log(`  rattachées          : ${result.votesApparies}`);
      console.log(`  indiscernables      : ${result.votesAmbigus}`);
      console.log(`  sans scrutin        : ${result.votesSansScrutin}`);
      console.log(`Bornés à la journée   : ${result.seancesParLaJournee}`);
      console.log(`Liens débat-scrutin   : ${result.liens}${options.dryRun ? ' (dry-run)' : ''}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'link-debats-scrutins failed');
      process.exit(1);
    }
  });

program
  .command('link-debats-scrutins-senat')
  .description('Rattacher les débats du Sénat aux scrutins, par le sujet examiné')
  .option('--depuis-annee <n>', 'Borne basse des séances à lire', (v: string) => parseInt(v, 10), 2024)
  .option('--debats <chemin>', 'Dump debats.sql déjà décompressé')
  .option('--dosleg <chemin>', 'Dump dosleg.sql déjà décompressé')
  .option('--dry-run', 'Tout mesurer sans rien écrire')
  .option('--refaire-tout', 'Refaire les scrutins déjà rattachés')
  .option(
    '--remplacer-journees <jours>',
    'Jours AAAA-MM-JJ, séparés par des virgules, dont les liens sont remplacés (compte rendu révisé)',
  )
  .option('--sortie <fichier>', 'Écrire les liens dans un fichier TSV au lieu de la base')
  .action(async (options: { depuisAnnee: number; debats?: string; dosleg?: string; dryRun?: boolean; refaireTout?: boolean; remplacerJournees?: string; sortie?: string }) => {
    try {
      // Chargé à l'exécution, comme le rattachement de l'Assemblée : le module
      // instancie son client Prisma et le conteneur tourne au bord de l'OOM.
      const { linkDebatsScrutinsSenat } = await import('./workers/link-debats-scrutins-senat.js');
      const result = await linkDebatsScrutinsSenat({
        depuisAnnee: options.depuisAnnee,
        cheminDebats: options.debats,
        cheminDosleg: options.dosleg,
        dryRun: options.dryRun,
        refaireTout: options.refaireTout,
        journeesARemplacer: options.remplacerJournees
          ? new Set(options.remplacerJournees.split(',').map((j) => j.trim()).filter(Boolean))
          : undefined,
        sortie: options.sortie,
      });
      console.log(`\nSections lues         : ${result.sections}`);
      console.log(`Scrutins examinés     : ${result.scrutins}`);
      console.log(`Scrutins déjà faits   : ${result.scrutinsIgnores}`);
      console.log(`  rattachés           : ${result.rattaches}`);
      console.log(`  sans débat          : ${result.sansDebat}`);
      console.log(`  sans intervention   : ${result.rattachesSansIntervention}`);
      console.log(`Liens périmés retirés : ${result.liensRetires}`);
      for (const [via, n] of Object.entries(result.parVia).sort((a, b) => b[1] - a[1])) {
        console.log(`    par ${via.padEnd(15)} ${n}`);
      }
      console.log(`Liens débat-scrutin   : ${result.liens}${options.dryRun ? ' (dry-run)' : ''}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'link-debats-scrutins-senat failed');
      process.exit(1);
    }
  });

program
  .command('sync-debats-an')
  .description("Ingérer les comptes rendus de séance AN (source syceron, remplace DILA)")
  .option('--legislature <n>', 'Législature à moissonner', (v: string) => parseInt(v, 10), 17)
  .option('--max-seances <n>', 'Borne de sécurité pour les essais', (v: string) => parseInt(v, 10))
  .option('--repertoire <chemin>', 'Archive déjà décompressée, au lieu de la retélécharger')
  .option('--reingerer', 'Relire les séances déjà en base et y remplacer les interventions')
  .option('--desordonnees', "Avec --reingerer : seulement les séances dont l'ordre_absolu_seance ne suit pas le document")
  .action(async (options: { legislature: number; maxSeances?: number; repertoire?: string; reingerer?: boolean; desordonnees?: boolean }) => {
    if (options.desordonnees && !options.reingerer) {
      console.error('--desordonnees ne va pas sans --reingerer');
      process.exit(1);
    }
    try {
      // Chargé à l'exécution : le module instancie son client Prisma, et le
      // conteneur d'ingestion tourne déjà au bord de l'OOM.
      const { syncInterventionsSyceron } = await import('./workers/interventions-syceron.js');
      const result = await syncInterventionsSyceron({
        legislature: options.legislature,
        maxSeances: options.maxSeances,
        repertoireLocal: options.repertoire,
        reingerer: options.reingerer,
        desordonnees: options.desordonnees,
      });
      console.log(`\nSéances lues          : ${result.seances}`);
      console.log(`Séances déjà en base  : ${result.seancesIgnorees}`);
      console.log(`Séances récentes relues : ${result.relues} (remplacées : ${result.remplacees})`);
      console.log(`Comptes rendus provisoires : ${result.provisoires}`);
      console.log(`Interventions écrites : ${result.interventions}`);
      console.log(`Orateurs non résolus  : ${result.sansParlementaire}`);
      console.log(`Fiches écartées (nom de l'orateur contraire) : ${result.fichesEcartees}`);
      // Les liens vers les scrutins des séances écrites se réalignent ici :
      // la relecture ne les efface plus pour que le batch les repose.
      if (result.seancesEcrites.length > 0) {
        const { linkDebatsScrutins } = await import('./workers/link-debats-scrutins.js');
        const liens = await linkDebatsScrutins({
          legislature: options.legislature,
          repertoireLocal: options.repertoire,
          aRealigner: result.seancesEcrites,
        });
        console.log(`Liens débat → scrutin : ${liens.liens} (séances réalignées : ${result.seancesEcrites.length})`);
      }
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-debats-an failed');
      process.exit(1);
    }
  });

program
  .command('link-interventions-dossiers')
  .description("Rattacher les prises de parole à leur texte (numéro de dépôt → dossier)")
  .option('--dry-run', "Ne rien écrire, dire ce qui serait posé")
  .action(async (options: { dryRun?: boolean }) => {
    try {
      const { lierInterventionsAuxDossiers } = await import('./workers/link-interventions-dossiers.js');
      const r = await lierInterventionsAuxDossiers({ dryRun: options.dryRun });
      console.log(`\nNuméros de texte vus     : ${r.numerosVus}`);
      console.log(`Numéros résolus          : ${r.numerosResolus}`);
      console.log(`Prises de parole situées : ${r.interventions}`);
      console.log(`  dont liens corrigés    : ${r.corrigees}`);
      console.log(`Liens inter-législatures effacés : ${r.effaces}`);
      if (r.ordreDuJour) {
        const o = r.ordreDuJour;
        console.log(`\nPoints d'ordre du jour   : ${o.points}`);
        console.log(`  rattachés par numéro   : ${o.rattaches}`);
        console.log(`  sans dossier           : ${o.sansDossier}`);
        console.log(`Prises sans numéro situées : ${o.interventions}${options.dryRun ? ' (dry-run)' : ''}`);
      }
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'link-interventions-dossiers failed');
      process.exit(1);
    }
  });

program
  .command('sync-avis-commission')
  .description("Ingérer les avis de commission sur les amendements (réunions articles 86/88/91)")
  .option('--depuis <date>', 'Ne regarder que les réunions tenues depuis cette date (AAAA-MM-JJ)')
  .option('--max-reunions <n>', 'Borne de sécurité pour les essais', (v: string) => parseInt(v, 10))
  .option('--seulement <refs...>', 'Ne traiter que ces références de compte rendu')
  .option('--reingerer', 'Relire les réunions déjà ingérées et y remplacer les avis')
  .option('--dry-run', "Ne rien écrire, compter ce qui serait ingéré")
  .action(async (options: {
    depuis?: string;
    maxReunions?: number;
    seulement?: string[];
    reingerer?: boolean;
    dryRun?: boolean;
  }) => {
    try {
      const { syncAvisCommission } = await import('./workers/avis-commission.js');
      const r = await syncAvisCommission({
        depuis: options.depuis ? new Date(options.depuis) : undefined,
        maxReunions: options.maxReunions,
        seulement: options.seulement,
        reingerer: options.reingerer,
        dryRun: options.dryRun,
      });
      console.log(`\nRéunions lues            : ${r.reunionsLues}`);
      console.log(`Avis écrits              : ${r.avis}`);
      console.log(`  dont liés à un amdt    : ${r.avisRattaches}`);
      console.log(`Sans compte rendu publié : ${r.sansCompteRendu}`);
      console.log(`Sans tableau (débats)    : ${r.sansTableau}`);
      console.log(`Tableaux illisibles      : ${r.tableauxNonLus}`);
      console.log(`Sans texte nommé         : ${r.sansTexteNomme}`);
      console.log(`Hors article 86/88/91    : ${r.horsArticle88}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-avis-commission failed');
      process.exit(1);
    }
  });

program
  .command('sync-videos-an')
  .description("Rattacher les vidéos de l'Assemblée (videos.assemblee-nationale.fr)")
  .option(
    '--jours-avant <n>',
    "Parcourir les N derniers jours un à un, pour rattraper l'historique. Sans cette option, seule la fenêtre récente (~120 vidéos) est lue.",
    (v: string) => parseInt(v, 10)
  )
  .action(async (options: { joursAvant?: number }) => {
    try {
      const { syncAnVideos } = await import('./workers/sync.js');
      const r = await syncAnVideos({ joursAvant: options.joursAvant });
      console.log(`\nRéunions et séances liées : ${r.linked}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-videos-an failed');
      process.exit(1);
    }
  });

program
  .command('sync-intraday')
  .description("Rafraîchir ce qui bouge dans la journée : agendas du jour et vidéos (AN + Sénat)")
  .action(async () => {
    // Chaque étape journalise son propre échec et laisse tourner la suite ;
    // À la une passe même si le rafraîchissement a échoué en entier.
    let code = 0;
    // D'abord : une panne plus loin ne doit pas taire celle de la nuit.
    const { PrismaClient } = await import('@prisma/client');
    const { surveillerLaNuit } = await import('./bilan-nuit/suivi.js');
    await surveillerLaNuit(new PrismaClient());
    try {
      const { syncIntraday } = await import('./workers/sync.js');
      const r = await syncIntraday();
      const n = (x: number | null) => x ?? 'échec';
      console.log(`\nAgenda Sénat — réunions  : ${n(r.agendaSenatReunions)}`);
      console.log(`Agenda Sénat — séances   : ${n(r.agendaSenatSeances)}`);
      console.log(`Vidéos Sénat (séance)    : ${n(r.videosSenatSeance)}`);
      console.log(`Vidéos Sénat (commission): ${n(r.videosSenatCommission)}`);
      console.log(`Vidéos AN                : ${n(r.videosAn)}`);
      console.log(`Auditions du Gouvernement: ${n(r.auditionsGouvernement)}`);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-intraday failed');
      code = 1;
    }
    // À la une (U2) : ne fait jamais échouer le passage.
    const { lancerALaUneSansEchec } = await import('./workers/a-la-une/index.js');
    const une = await lancerALaUneSansEchec('intraday');
    if (une) console.log(`À la une                 : ${une.aLaUne.map((s) => s.intitule).join(' · ') || 'aucun sujet'}`);
    process.exit(code);
  });

program
  .command('sync-agenda-senat')
  .description("Moissonner l'agenda du Sénat sur une fenêtre de jours (API senat.fr, 1 requête par jour)")
  .option('--jours-avant <n>', 'Jours à remonter dans le passé', (v: string) => parseInt(v, 10), 45)
  .option('--jours-apres <n>', 'Jours à couvrir dans le futur', (v: string) => parseInt(v, 10), 30)
  .action(async (options: { joursAvant: number; joursApres: number }) => {
    try {
      const { syncSenatAgenda } = await import('./workers/sync.js');
      const r = await syncSenatAgenda({
        daysBack: options.joursAvant,
        daysAhead: options.joursApres,
      });
      console.log(`\nSéances créées   : ${r.created}`);
      console.log(`Séances mises à jour : ${r.updated}`);
      console.log(`Réunions créées  : ${r.reunionsCreated}`);
      console.log(`Réunions mises à jour : ${r.reunionsUpdated}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-agenda-senat failed');
      process.exit(1);
    }
  });

program
  .command('sync-videos-commission-senat')
  .description('Rattacher les vidéos de réunion de commission du Sénat (videos.senat.fr)')
  .action(async () => {
    try {
      const { syncSenatVideosCommission } = await import('./workers/sync.js');
      const r = await syncSenatVideosCommission();
      console.log(`\nVidéos au catalogue      : ${r.videos}`);
      console.log(`Réunions liées           : ${r.liees}`);
      console.log(`Commission inconnue      : ${r.commissionInconnue}`);
      console.log(`Aucune réunion ce jour   : ${r.sansReunion}`);
      console.log(`Réunion ambiguë          : ${r.reunionAmbigue}`);
      console.log(`Plusieurs vidéos         : ${r.plusieursVideos}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-videos-commission-senat failed');
      process.exit(1);
    }
  });

program
  .command('sync-debats-commission')
  .description("Ingérer les comptes rendus de réunion de commission AN (source : PDF du portail)")
  .option('--max-reunions <n>', 'Borne de sécurité pour les essais', (v: string) => parseInt(v, 10))
  .option('--depuis <date>', 'Ne regarder que les réunions tenues depuis cette date (AAAA-MM-JJ)')
  .option('--seulement <refs...>', 'Ne traiter que ces références de compte rendu')
  .option('--reingerer', 'Relire les réunions déjà ingérées et y remplacer les prises de parole')
  .option('--dry-run', "Ne rien écrire, compter ce qui serait ingéré")
  .action(async (options: {
    maxReunions?: number;
    depuis?: string;
    seulement?: string[];
    reingerer?: boolean;
    dryRun?: boolean;
  }) => {
    try {
      // Chargé à l'exécution, comme les débats de séance : le module instancie
      // son client Prisma et le conteneur d'ingestion tourne au bord de l'OOM.
      const { syncInterventionsCommission } = await import('./workers/interventions-commission.js');
      const r = await syncInterventionsCommission({
        maxReunions: options.maxReunions,
        depuis: options.depuis ? new Date(options.depuis) : undefined,
        seulement: options.seulement,
        reingerer: options.reingerer,
        dryRun: options.dryRun,
      });
      console.log(`\nRéunions lues            : ${r.reunionsLues}`);
      console.log(`Prises de parole écrites : ${r.interventions}`);
      console.log(`Sans compte rendu publié : ${r.sansCompteRendu}`);
      console.log(`Réunions d'amendements   : ${r.reunionsDAmendements}`);
      console.log(`Renvoyées à la vidéo     : ${r.videoSeule}`);
      console.log(`Forme inconnue           : ${r.formeInconnue}`);
      console.log(`Orateurs non résolus     : ${r.sansParlementaire}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-debats-commission failed');
      process.exit(1);
    }
  });

program
  .command('sync-textes-articles')
  .description("Récupérer le texte des articles des textes législatifs AN (matière des résumés IA)")
  .option('--texte <ref>', 'Ne traiter que ce texteRef (ex: PIONANR5L17BTC1364)')
  .option('--limit <n>', 'Nombre maximum de textes traités', (v: string) => parseInt(v, 10))
  .option('--force', 'Retraiter les textes déjà en base et relire en entier les pages sans article')
  .option('--dry-run', "Ne rien écrire, afficher ce qui serait ingéré")
  .action(async (options: { texte?: string; limit?: number; force?: boolean; dryRun?: boolean }) => {
    try {
      const result = await syncTextesArticles({
        texteRef: options.texte,
        limit: options.limit,
        force: options.force,
        dryRun: options.dryRun,
      });
      console.log(`\nTextes considérés   : ${result.textesConsideres}`);
      console.log(`Textes traités      : ${result.textesTraites}`);
      console.log(`Textes déjà ingérés : ${result.textesIgnores}`);
      console.log(`Textes non servis    : ${result.textesNonServis}`);
      console.log(`Gabarit non couvert : ${result.textesGabaritInconnu}`);
      console.log(`Pages inchangées    : ${result.pagesInchangees}`);
      console.log(`Articles écrits     : ${result.articlesEcrits}`);
      console.log(`Articles remplacés  : ${result.articlesRemplaces}`);
      if (result.refsGabaritInconnu.length > 0) {
        console.log(`\nTextes au gabarit non couvert (budgets) :`);
        for (const ref of result.refsGabaritInconnu) console.log(`  - ${ref}`);
      }
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-textes-articles failed');
      process.exit(1);
    }
  });

program
  .command('sync-textes-deposes')
  .description("Récupérer les articles des propositions déposées à l'AN depuis la 15e législature (matière des textes repris, #165)")
  .option('--tous', 'Tous les dépôts (premier remplissage, ~40 min), et non les 60 derniers jours')
  .option('--limit <n>', 'Nombre maximum de textes téléchargés', (v: string) => parseInt(v, 10))
  .option('--dry-run', 'Ne rien écrire')
  .action(async (options: { tous?: boolean; limit?: number; dryRun?: boolean }) => {
    try {
      const { syncTextesDeposes } = await import('./workers/textes-articles.js');
      const result = await syncTextesDeposes(options);
      console.log(`\nTextes déposés      : ${result.textesConsideres}`);
      console.log(`Déjà en base        : ${result.textesIgnores}`);
      console.log(`Textes lus          : ${result.textesTraites}`);
      console.log(`Non servis          : ${result.textesNonServis}`);
      console.log(`Couverture seule    : ${result.textesGabaritInconnu}`);
      console.log(`Articles écrits     : ${result.articlesEcrits}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-textes-deposes failed');
      process.exit(1);
    }
  });

program
  .command('rapprocher-textes-repris')
  .description('Textes déposés qui reprennent, en tout ou en partie, un texte déposé avant eux (#165, sans IA)')
  .option('--dry-run', 'Ne rien écrire')
  .option('--sortie <chemin>', 'Écrire les liens calculés dans ce fichier TSV')
  .action(async (options: { dryRun?: boolean; sortie?: string }) => {
    try {
      const { rapprocherTextesRepris, calculerTextesRepris } = await import('./workers/textes-repris.js');
      if (options.sortie) {
        const { liens } = await calculerTextesRepris();
        const fs = await import('fs');
        fs.writeFileSync(options.sortie, liens.map((l) => [
          l.relation, l.texteRef, l.texteReprisRef, l.partRetrouvee, l.partReprise, l.motsCommuns,
        ].join('\t')).join('\n') + '\n');
        console.log(`Liens : ${options.sortie}`);
      }
      const b = await rapprocherTextesRepris({ dryRun: options.dryRun });
      const verbe = options.dryRun ? 'à ' : '';
      console.log(`${b.textes} textes (${b.sansDispositif} sans dispositif), ${b.candidats} paires comparées`);
      console.log(`${b.reprend} « reprend », ${b.enPartie} « en partie », ${b.ecartesSansFond} écartés faute de mots de fond`);
      console.log(`${b.crees} ${verbe}créés, ${b.modifies} ${verbe}modifiés, ${b.supprimes} ${verbe}supprimés, en ${(b.dureeMs / 1000).toFixed(1)} s`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'rapprocher-textes-repris failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: sync-index-legi
// =============================================================================
program
  .command('sync-index-legi')
  .description(
    "Tenir l'index de la base LEGI (DILA) : textes et articles de loi, pour les liens vers Légifrance. " +
      'Le premier passage charge le dump global (1,1 Go), les suivants les seuls incréments quotidiens',
  )
  .option('--limite <n>', "Nombre maximum d'incréments appliqués", (v: string) => parseInt(v, 10))
  .option('--reinitialiser', "Vider l'index et repartir du dernier dump global")
  .action(async (options: { limite?: number; reinitialiser?: boolean }) => {
    try {
      const r = await synchroniserIndexLegi(options);
      if (r.global) console.log(`\nDump global chargé  : ${r.global}`);
      console.log(`Incréments appliqués : ${r.incrementsAppliques}`);
      console.log(`Incréments restants  : ${r.incrementsRestants}`);
      console.log(`Dernière archive     : ${r.archive ?? 'aucune'}`);
      console.log(`Textes écrits        : ${r.textesEcrits}`);
      console.log(`Articles écrits      : ${r.articlesEcrits}`);
      console.log(`Lignes supprimées    : ${r.lignesSupprimees}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-index-legi failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: sync-renvois-legi
// =============================================================================
program
  .command('sync-renvois-legi')
  .description(
    "Repérer dans le dispositif et l'exposé des amendements, dans le titre des scrutins et dans les résumés IA " +
      "les textes et articles de loi cités, rattachés à l'index LEGI. Traite les amendements nouveaux, modifiés " +
      "ou récents, puis --rattrapage amendements calculés par une version antérieure de la détection, puis les " +
      "titres et les résumés nouveaux, modifiés ou récents, sauf --tout",
  )
  .option('--limite <n>', "Nombre maximum d'amendements traités", (v: string) => parseInt(v, 10))
  .option('--tout', 'Tout recalculer, même ce qui est à jour')
  .option(
    '--rattrapage <n>',
    "Amendements d'une version antérieure de la détection repris en fin de passage (60 000 par défaut, 0 pour aucun)",
    (v: string) => parseInt(v, 10),
  )
  .option('--uid <uid>', 'Ne traiter que cet amendement (ni les titres des scrutins, ni les résumés)')
  .option('--seulement <cible>', 'Ne traiter que les amendements, que les titres des scrutins, ou que les résumés IA (amendements | scrutins | resumes)')
  .option('--dry-run', 'Calculer sans rien écrire')
  .action(async (options: {
    limite?: number; tout?: boolean; rattrapage?: number; uid?: string; seulement?: string; dryRun?: boolean;
  }) => {
    try {
      const cibles = ['amendements', 'scrutins', 'resumes'] as const;
      type Cible = typeof cibles[number];
      if (options.seulement !== undefined && !cibles.includes(options.seulement as Cible)) {
        throw new Error(`--seulement : « amendements », « scrutins » ou « resumes », pas « ${options.seulement} »`);
      }
      const { synchroniserRenvoisLegi } = await import('./workers/renvois-legi.js');
      const r = await synchroniserRenvoisLegi({ ...options, seulement: options.seulement as Cible | undefined });
      console.log(`\nAmendements traités   : ${r.amendements}${options.dryRun ? ' (dry-run, rien écrit)' : ''}`);
      console.log(`  dont rattrapés       : ${r.rattrapes}`);
      console.log(`  lus avec leur article: ${r.avecContexte}`);
      console.log(`  illisibles           : ${r.erreurs}`);
      console.log(`Dispositif : ${r.avecRenvoi} amendements liés, ${r.renvois.article} liens vers un article, ${r.renvois.texte} vers un texte`);
      console.log(`Exposé     : ${r.expose.avecRenvoi} amendements liés, ${r.expose.renvois.article} liens vers un article, ${r.expose.renvois.texte} vers un texte`);
      console.log(`Titres LEGI écartés   : ${r.titresEcartes}`);
      console.log(`Lignes effacées (amendement sans dispositif) : ${r.effaces}`);
      console.log(`Titres de scrutins lus : ${r.scrutins.lus} (illisibles : ${r.scrutins.erreurs}), ${r.scrutins.avecRenvoi} liés, ` +
        `${r.scrutins.renvois.article} liens vers un article, ${r.scrutins.renvois.texte} vers un texte`);
      console.log(`Résumés IA lus : ${r.resumes.lus} (illisibles : ${r.resumes.erreurs}), ${r.resumes.avecRenvoi} liés, ` +
        `${r.resumes.renvois.article} liens vers un article, ${r.resumes.renvois.texte} vers un texte, ` +
        `${r.resumes.ecartes} références absentes de la source non liées, ${r.resumes.effaces} lignes effacées`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-renvois-legi failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: fill-article-vise-senat
// =============================================================================
program
  .command('fill-article-vise-senat')
  .description("Combler l'article visé des amendements du Sénat depuis le dump AMELI, sans écraser une valeur existante")
  .option('--depuis-annee <annee>', 'Amendements AMELI déposés depuis cette année (défaut : 3 ans)', (v: string) => parseInt(v, 10))
  .option('--dry-run', 'Compter sans rien écrire')
  .action(async (options: { depuisAnnee?: number; dryRun?: boolean }) => {
    try {
      const { PrismaClient } = await import('@prisma/client');
      const { SenatAmendementsClient } = await import('./sources/senat/amendements-client.js');
      const { remplirArticlesVisesSenat } = await import('./workers/article-vise-senat.js');
      const prisma = new PrismaClient();
      const ameli = await new SenatAmendementsClient().getAmeliMappings({ minYear: options.depuisAnnee });
      const r = await remplirArticlesVisesSenat(prisma, ameli, { dryRun: options.dryRun });
      console.log(`\nAmendements Sénat sans article visé : ${r.sansArticle}`);
      console.log(`Comblés depuis AMELI                : ${r.remplis}${options.dryRun ? ' (dry-run)' : ''}`);
      await prisma.$disconnect();
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'fill-article-vise-senat failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: fill-metadonnees-senat
// =============================================================================
program
  .command('fill-metadonnees-senat')
  .description("Aligner discussions, numéro d'alinéa et sous-amendement parent des amendements du Sénat sur le dump AMELI (tout l'historique)")
  .option('--dry-run', 'Compter sans rien écrire')
  .action(async (options: { dryRun?: boolean }) => {
    try {
      const { PrismaClient } = await import('@prisma/client');
      const { SenatAmendementsClient } = await import('./sources/senat/amendements-client.js');
      const { alignerMetadonneesSenat } = await import('./workers/metadonnees-amendements-senat.js');
      const prisma = new PrismaClient();
      const ameli = await new SenatAmendementsClient().getAmeliMappings();
      const r = await alignerMetadonneesSenat(prisma, ameli, { dryRun: options.dryRun });
      console.log(`\nAmendements Sénat                : ${r.lignes}`);
      console.log(`Connus d'AMELI                   : ${r.connuesAmeli}`);
      console.log(`Sous-amendements / parent trouvé : ${r.sousAmendements} / ${r.parentsResolus}`);
      console.log(`Lignes écrites                   : ${r.ecrites}${options.dryRun ? ' (dry-run)' : ''}`);
      await prisma.$disconnect();
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'fill-metadonnees-senat failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: sync-candidatures
// =============================================================================
program
  .command('sync-candidatures')
  .description(
    'Candidatures à une élection, depuis le classeur XLSX du ministère de l\'Intérieur (data.gouv)'
  )
  .requiredOption(
    '--fichier <chemin|url...>',
    'Fichiers du ministère : chemins locaux ou URLs, CSV ou XLSX. Répétable — ' +
      'l\'édition 2026 publie un CSV par mode de scrutin.'
  )
  .option('--scrutin <slug>', 'Identifiant du scrutin', 'senatoriales-2026')
  .option('--simulation', 'Analyser et rapporter sans rien écrire en base')
  .option(
    '--forcer-chute',
    'Écrire même si le fichier contient beaucoup moins de candidats que la base. ' +
      'À n\'utiliser qu\'après avoir vérifié que la baisse est réelle : l\'ingestion ' +
      'aligne l\'intégralité du scrutin sur le fichier, et supprime ce qu\'il ne contient plus.'
  )
  .action(
    async (options: {
      fichier: string[];
      scrutin: string;
      simulation?: boolean;
      forcerChute?: boolean;
    }) => {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    const fichiersTemporaires: string[] = [];

    try {
      const os = await import('os');
      const path = await import('path');

      // Les fichiers vivent sur data.gouv : accepter l'URL évite un
      // aller-retour par curl le jour de la publication, où chaque étape
      // manuelle est un risque.
      const fichiers: string[] = [];
      for (const entree of options.fichier) {
        if (!/^https?:\/\//.test(entree)) {
          fichiers.push(entree);
          continue;
        }

        const { downloadWithRetry } = await import('./utils/download.js');
        // L'extension décide du lecteur : la conserver depuis l'URL est ce qui
        // fait qu'un CSV n'est pas lu comme une archive.
        const extension = path.extname(new URL(entree).pathname) || '.xlsx';
        const destination = path.join(
          os.tmpdir(),
          `candidatures-${Date.now()}-${fichiers.length}${extension}`
        );
        console.log(`\n⬇️  Téléchargement de ${entree}`);
        await downloadWithRetry(entree, destination);
        fichiersTemporaires.push(destination);
        fichiers.push(destination);
      }

      const { ingererCandidatures } = await import('./sources/senatoriales/candidatures-client.js');
      const rapport = await ingererCandidatures(prisma, {
        fichiers,
        scrutin: options.scrutin,
        simulation: options.simulation ?? false,
        forcerChute: options.forcerChute ?? false,
      });

      const { rattachement: r } = rapport;
      console.log(`\n🗳️  Candidatures — ${rapport.scrutin}${rapport.simulation ? ' (SIMULATION, rien écrit)' : ''}`);
      console.log(`   Unités de vote     : ${rapport.listes}`);
      console.log(`   Candidats          : ${rapport.candidats}`);
      console.log(`   Circonscriptions   : ${rapport.circonscriptions}`);
      console.log('\n   Rattachement aux parlementaires connus :');
      console.log(`     niveau A (nom + prénom + date) : ${r.niveauA}`);
      console.log(`     niveau B (prénom divergent)    : ${r.niveauB}`);
      console.log(`     ambigus (non rattachés)        : ${r.ambigus}`);
      console.log(`     sans date de naissance         : ${r.sansDate}`);
      console.log(`     inconnus du corpus             : ${r.inconnus}`);

      // Le contrôle qui compte : le fichier désigne lui-même les sortants, et
      // ceux-là doivent tous se retrouver dans notre corpus. Un écart ici
      // signale un rapprochement cassé, pas une réalité politique.
      const ecart = rapport.sortantsDeclares - rapport.sortantsDeclaresRattaches;
      console.log(
        `\n   Sortants déclarés par le fichier : ${rapport.sortantsDeclares}, ` +
          `rattachés : ${rapport.sortantsDeclaresRattaches}` +
          (ecart > 0 ? `  ⚠️  ${ecart} non rattaché(s)` : '  ✅')
      );

      if (rapport.nuancesInconnues.length > 0) {
        console.log(
          `\n   ⚠️  Nuances absentes de la grille, écrites sans famille : ${rapport.nuancesInconnues.join(', ')}`
        );
        console.log('      → compléter services/ingestion/src/sources/senatoriales/nuances.ts');
      }

      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-candidatures failed');
      process.exit(1);
    } finally {
      await prisma.$disconnect();
      if (fichiersTemporaires.length > 0) {
        const fs = await import('fs');
        await Promise.all(
          fichiersTemporaires.map(fichier => fs.promises.rm(fichier, { force: true }))
        );
      }
    }
  });

// =============================================================================
// COMMANDE: sync-mandats-locaux
// =============================================================================
program
  .command('sync-mandats-locaux')
  .description(
    'Mandats locaux des candidats titulaires, depuis le Répertoire national des élus (data.gouv). ' +
      'À relancer à chaque publication trimestrielle du répertoire.'
  )
  .option('--scrutin <slug>', 'Identifiant du scrutin', 'senatoriales-2026')
  .option('--simulation', 'Rapprocher et rapporter sans rien écrire en base')
  .option('--dossier-local <dossier>', 'Lire les fichiers <mai|cm|epci|cd|cr|ma|rpe|afe|consfde>.csv de ce dossier')
  .action(async (options: { scrutin: string; simulation?: boolean; dossierLocal?: string }) => {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    try {
      const { synchroniserMandatsLocaux } = await import('./sources/senatoriales/mandats-locaux-client.js');
      const rapport = await synchroniserMandatsLocaux(prisma, {
        scrutin: options.scrutin,
        simulation: options.simulation ?? false,
        dossierLocal: options.dossierLocal,
      });
      console.log(
        `\n🏛️  Mandats locaux — ${rapport.scrutin}${rapport.simulation ? ' (SIMULATION, rien écrit)' : ''}`
      );
      console.log(`   Répertoire du              : ${rapport.sourceDate}`);
      console.log(`   Candidats titulaires       : ${rapport.titulaires}`);
      console.log(`   Avec mandats, niveau A     : ${rapport.niveauA}`);
      console.log(`   Avec mandats, niveau B     : ${rapport.niveauB}  (prénom divergent, à relire)`);
      console.log(`   Sans mandat local connu    : ${rapport.sansMandat}`);
      console.log(`   Lignes retenues par fichier: ${JSON.stringify(rapport.lignesLues)}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-mandats-locaux failed');
      process.exit(1);
    } finally {
      await prisma.$disconnect();
    }
  });

// =============================================================================
// COMMANDE: sync-mandats-locaux-parlementaires (#198)
// =============================================================================
program
  .command('sync-mandats-locaux-parlementaires')
  .description(
    'Mandats locaux des parlementaires, en exercice et anciens, depuis le Répertoire national des élus (data.gouv), ' +
      'confrontés au fichier du Sénat pour les sénateurs en exercice'
  )
  .option('--dossier <chemin>', 'Lire les fichiers <mai|cm|epci|cd|cr|ma|rpe|afe|consfde|ca|dep|sen>.csv de ce dossier')
  .option('--dry-run', 'Tout calculer et compter, sans rien écrire')
  .option('--autoriser-disparitions', "Accepter que plus de la moitié des mandats disparaissent (renouvellement général)")
  .action(async (options: { dossier?: string; dryRun?: boolean; autoriserDisparitions?: boolean }) => {
    try {
      const { syncMandatsLocaux } = await import('./workers/mandats-locaux.js');
      const { updateSourceState } = await import('./utils/source-freshness.js');
      const r = await syncMandatsLocaux({
        dossier: options.dossier,
        simulation: options.dryRun,
        autoriserDisparitions: options.autoriserDisparitions,
      });
      const lister = (titre: string, lignes: string[]) => {
        console.log(`${titre} : ${lignes.length}`);
        for (const l of lignes) console.log(`  ${l}`);
      };
      console.log(`Répertoire : maires au ${r.dates['mai']}, conseillers municipaux au ${r.dates['cm']}`);
      console.log(`Fiches : ${r.fiches.total}, ${r.fiches.niveauA} de niveau A, ${r.fiches.niveauB} de niveau B, ${r.fiches.sansMandat} sans mandat local connu`);
      lister('Niveau B, à relire', r.aRelire);
      lister('Homonymes écartés', r.ecartes);
      lister('Présumés finis, non publiés', r.reserves);
      lister('Publiés avec une fonction interdite de cumul, à relire', r.cumuls);
      console.log(
        `Mandats en cours : ${r.mandatsEnCours} (${r.ecritures.crees} créés, ${r.ecritures.modifies} modifiés, ` +
          `${r.ecritures.clos} clos, ${r.ecritures.inchanges} inchangés)${r.simulation ? ' SIMULATION, rien écrit' : ''}`
      );
      // Un dossier local n'est pas forcément la version du jour : la nuit la relira.
      if (!options.dryRun && !options.dossier) {
        await updateSourceState('interieur:mandats_locaux', r.version, new Date(`${r.dates['mai']}T00:00:00Z`), {
          created: r.ecritures.crees,
          updated: r.ecritures.modifies + r.ecritures.clos,
        });
      }
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-mandats-locaux-parlementaires failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: sync-resultats-senatoriales
// =============================================================================
program
  .command('sync-resultats-senatoriales')
  .description(
    'Résultats des sénatoriales, lus sur le site de résultats du ministère de l\'Intérieur ' +
      '(à relancer toutes les 5 minutes le soir du scrutin)'
  )
  .option('--scrutin <slug>', 'Identifiant du scrutin', 'senatoriales-2026')
  .option('--base-url <url>', 'Racine du site de résultats', 'https://www.resultats-elections.interieur.gouv.fr/Senatoriales2026/')
  .option('--departement <codes...>', 'Restreindre à ces circonscriptions (codes : 01, 2A, 997…)')
  .option('--a-blanc', 'Lire et contrôler sans rien écrire')
  .option(
    '--dossier-local <dossier>',
    'Lire un site simulé depuis ce dossier (cf. simuler-soiree-senatoriales). Base locale uniquement.'
  )
  .option('--boucle <secondes>', 'Relancer indéfiniment toutes les N secondes (poste allumé, plan B du cron)')
  .action(
    async (options: {
      scrutin: string;
      baseUrl: string;
      departement?: string[];
      aBlanc?: boolean;
      dossierLocal?: string;
      boucle?: string;
    }) => {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();

      // Des résultats fictifs portent sur de vrais noms : ils ne doivent jamais
      // atteindre une autre base que celle du poste.
      if (options.dossierLocal) {
        const hote = new URL(process.env.DATABASE_URL ?? 'postgresql://inconnu').hostname;
        if (hote !== 'localhost' && hote !== '127.0.0.1') {
          console.error(`❌ Site simulé refusé : la base « ${hote} » n'est pas locale.`);
          process.exit(1);
        }
      }

      const { synchroniserResultats } = await import('./sources/senatoriales/resultats-client.js');
      const lirePage = options.dossierLocal
        ? async (url: string) => {
            const fs = await import('fs/promises');
            const path = await import('path');
            const relatif = new URL(url).pathname.replace(new URL(options.baseUrl).pathname, '');
            try {
              return await fs.readFile(path.join(options.dossierLocal as string, relatif), 'utf-8');
            } catch {
              return null;
            }
          }
        : undefined;

      const passage = async (): Promise<boolean> => {
        const debut = Date.now();
        const rapport = await synchroniserResultats(prisma, {
          scrutin: options.scrutin,
          baseUrl: options.baseUrl,
          departements: options.departement,
          simulation: options.aBlanc ?? false,
          lirePage,
          // L'heure simulée ne vaut qu'avec un site simulé, donc une base locale.
          maintenant:
            options.dossierLocal && process.env.SENATORIALES_HORLOGE
              ? new Date(process.env.SENATORIALES_HORLOGE)
              : undefined,
        });

        const ecrites = rapport.etats.filter((e) => e.ecrit).length;
        console.log(
          `\n🗳️  Résultats ${rapport.scrutin} — ${new Date().toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris' })}` +
            `${rapport.simulation ? ' (À BLANC, rien écrit)' : ''} — ${Math.round((Date.now() - debut) / 1000)} s`
        );
        console.log(`   Circonscriptions lues      : ${rapport.circonscriptions}`);
        console.log(`   Avec résultats publiés     : ${rapport.avecResultats} (écrites : ${ecrites})`);
        console.log(`   Pas encore publiées        : ${rapport.sansResultats}`);
        if (rapport.inaccessibles.length > 0) {
          console.log(`   Pages absentes (404)       : ${rapport.inaccessibles.join(', ')}`);
        }
        if (rapport.anomalies.length > 0) {
          console.log(`\n   ⚠️  ${rapport.anomalies.length} anomalie(s) — circonscriptions concernées NON écrites, sauf ligne non rattachée :`);
          for (const a of rapport.anomalies) console.log(`     ${a.code} : ${a.message}`);
        }
        // Chaque circonscription a sa page depuis la publication des
        // candidatures : un 404 veut dire une URL fausse, jamais « pas encore ».
        return rapport.anomalies.length === 0 && rapport.inaccessibles.length === 0;
      };

      try {
        if (!options.boucle) {
          const propre = await passage();
          process.exit(propre ? 0 : 1);
        }

        const intervalle = Math.max(60, Number(options.boucle)) * 1000;
        for (;;) {
          try {
            await passage();
          } catch (erreur) {
            logger.error({ error: errorMessage(erreur) }, 'sync-resultats-senatoriales : passage en échec');
          }
          await new Promise((r) => setTimeout(r, intervalle));
        }
      } catch (error) {
        logger.error({ error: errorMessage(error) }, 'sync-resultats-senatoriales failed');
        process.exit(1);
      } finally {
        await prisma.$disconnect();
      }
    }
  );

// =============================================================================
// COMMANDE: simuler-soiree-senatoriales
// =============================================================================
program
  .command('simuler-soiree-senatoriales')
  .description(
    'Fabrique un faux site de résultats (RÉSULTATS FICTIFS) à partir des candidatures en base, ' +
      'pour tester la chaîne en local'
  )
  .requiredOption('--etape <etape>', 'matin | midi | soir | complet')
  .requiredOption('--dossier <dossier>', 'Dossier où écrire le site simulé')
  .option('--scrutin <slug>', 'Identifiant du scrutin', 'senatoriales-2026')
  .action(async (options: { etape: string; dossier: string; scrutin: string }) => {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    try {
      const { genererSiteSimule, HORLOGE_ETAPE } = await import(
        './sources/senatoriales/resultats-simulation.js'
      );
      if (!(options.etape in HORLOGE_ETAPE)) {
        console.error(`❌ Étape inconnue : ${options.etape}`);
        process.exit(1);
      }
      const etape = options.etape as keyof typeof HORLOGE_ETAPE;
      const { pages, publiees } = await genererSiteSimule(prisma, {
        scrutin: options.scrutin,
        etape,
        dossier: options.dossier,
      });
      console.log(`\n🧪 Site simulé « ${etape} » : ${pages} pages, ${publiees} avec résultats — ${options.dossier}`);
      console.log(`   Heure à donner à l'API : SENATORIALES_HORLOGE=${HORLOGE_ETAPE[etape]}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'simuler-soiree-senatoriales failed');
      process.exit(1);
    } finally {
      await prisma.$disconnect();
    }
  });

// =============================================================================
// COMMANDE: generer-reference-hemicycle
// =============================================================================
program
  .command('generer-reference-hemicycle')
  .description(
    'Répartition du Sénat par nuance à l\'élection (série 1 : 2023, série 2 : 2020), ' +
      'depuis les résultats du ministère sur data.gouv — pour l\'hémicycle avant/après'
  )
  .requiredOption('--sortie <fichier>', 'Fichier JSON à écrire')
  .action(async (options: { sortie: string }) => {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    const os = await import('os');
    const path = await import('path');
    const fs = await import('fs/promises');
    const temporaires: string[] = [];
    try {
      const { downloadWithRetry } = await import('./utils/download.js');
      const { lireClasseurXlsx } = await import('./utils/xlsx.js');
      const ref = await import('./sources/senatoriales/hemicycle-reference.js');

      const telecharger = async (url: string) => {
        const destination = path.join(os.tmpdir(), `reference-${Date.now()}-${temporaires.length}.xlsx`);
        await downloadWithRetry(url, destination);
        temporaires.push(destination);
        return lireClasseurXlsx(destination);
      };

      // Sièges de chaque circonscription de la série 2 : les mandats ouverts la
      // veille du scrutin, la référence de toute la page.
      const lignes = await prisma.$queryRaw<{ departement: string; n: bigint }[]>`
        SELECT c.departement, COUNT(*)::bigint AS n
        FROM mandats_parlementaires m
        JOIN circonscriptions c ON c.id = m.circonscription_id
        WHERE m.chambre = 'senat' AND m.serie = '2' AND m.mandature = 2020
          AND m.date_debut <= '2026-09-26' AND (m.date_fin IS NULL OR m.date_fin >= '2026-09-26')
        GROUP BY c.departement
      `;
      const sieges = new Map(lignes.map((l) => [l.departement, Number(l.n)]));

      const serie1 = ref.serie1DepuisResultats2023(await telecharger(ref.SOURCES_REFERENCE.resultats2023));
      const serie2Avant = ref.serie2DepuisResultats2020(
        await telecharger(ref.SOURCES_REFERENCE.resultats2020),
        sieges
      );
      if (serie1.length !== 170 || serie2Avant.length !== 178) {
        throw new Error(`Effectifs inattendus : série 1 ${serie1.length}/170, série 2 ${serie2Avant.length}/178`);
      }

      const compterNuances = (s: typeof serie1) => {
        const c: Record<string, number> = {};
        for (const x of s) if (x.nuance) c[x.nuance] = (c[x.nuance] ?? 0) + 1;
        return c;
      };
      const sortie = {
        description:
          'Sièges du Sénat classés par la famille de la nuance attribuée par le ministère de l\'Intérieur ' +
          'à l\'élection de leur titulaire. Généré par `generer-reference-hemicycle`, ne pas éditer à la main.',
        sources: ref.SOURCES_REFERENCE,
        serie1: { election: 2023, sieges: serie1.length, parFamille: ref.compterParFamille(serie1), parNuance: compterNuances(serie1) },
        serie2Avant: {
          election: 2020,
          sieges: serie2Avant.length,
          parFamille: ref.compterParFamille(serie2Avant),
          parNuance: compterNuances(serie2Avant),
          note: 'Les 6 sièges des Français établis hors de France ont été pourvus en 2021, sans nuance publiée par le ministère.',
        },
      };
      await fs.writeFile(options.sortie, JSON.stringify(sortie, null, 2) + '\n');
      console.log(`\n🏛️  Référence écrite : ${options.sortie}`);
      console.log('   Série 1 (2023) :', sortie.serie1.parFamille);
      console.log('   Série 2 (2020) :', sortie.serie2Avant.parFamille);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'generer-reference-hemicycle failed');
      process.exit(1);
    } finally {
      await prisma.$disconnect();
      await Promise.all(temporaires.map((f) => fs.rm(f, { force: true })));
    }
  });

// =============================================================================
// COMMANDES: pétitions citoyennes (#84)
// =============================================================================
const CHAMBRES_PETITIONS = ['assemblee', 'senat'] as const;

function chambresPetitions(option?: string): Array<(typeof CHAMBRES_PETITIONS)[number]> {
  if (!option) return [...CHAMBRES_PETITIONS];
  if (!(CHAMBRES_PETITIONS as readonly string[]).includes(option)) {
    throw new Error(`--chambre : ${CHAMBRES_PETITIONS.join(' ou ')}`);
  }
  return [option as (typeof CHAMBRES_PETITIONS)[number]];
}

program
  .command('sync-petitions')
  .description('Synchroniser les pétitions (jeux data.gouv.fr) puis recalculer leur parcours')
  .option('--chambre <chambre>', 'assemblee ou senat (défaut : les deux)')
  .option('--fichier <chemin>', 'Lire ce fichier au lieu de télécharger le fichier courant (une seule chambre)')
  .option('--date-fichier <date>', 'Date des relevés écrits depuis --fichier (AAAA-MM-JJ)')
  .option('--sans-pages', 'Ne pas lire les pages officielles des pétitions suivies')
  .action(async (options: { chambre?: string; fichier?: string; dateFichier?: string; sansPages?: boolean }) => {
    try {
      const { syncPetitions, calculerParcoursPetitions } = await import('./workers/petitions.js');
      const chambres = chambresPetitions(options.chambre);
      if (options.fichier && chambres.length !== 1) throw new Error('--fichier demande --chambre');
      if (options.fichier && !/^\d{4}-\d{2}-\d{2}$/.test(options.dateFichier ?? '')) {
        throw new Error('--fichier demande --date-fichier AAAA-MM-JJ (date des relevés)');
      }

      for (const chambre of chambres) {
        const r = await syncPetitions(chambre, {
          fichier: options.fichier,
          dateFichier: options.dateFichier ? new Date(`${options.dateFichier}T00:00:00Z`) : null,
        });
        console.log(`${chambre} : ${r.lignes} lignes, ${r.crees} créées, ${r.modifies} modifiées, ${r.inchanges} inchangées, ${r.retirees} retirées, ${r.releves} relevés`);
        if (r.nbInvalides > 0) console.log(`  ${r.nbInvalides} lignes illisibles :`, r.invalides.slice(0, 5));
        if (r.commissionsInconnues.length > 0) console.log('  commissions inconnues :', r.commissionsInconnues);
      }

      const p = await calculerParcoursPetitions({ lirePages: !options.sansPages });
      console.log(`Parcours : ${p.etapes.total} étapes (${p.etapes.crees} créées, ${p.etapes.modifies} modifiées, ${p.etapes.supprimes} supprimées), ${p.petitions.suivies} pétitions suivies, ${p.pages.lues} pages lues (${p.pages.echecs} échecs)`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-petitions failed');
      process.exit(1);
    }
  });

program
  .command('petitions-parcours')
  .description('Recalculer le parcours des pétitions (agenda AN, dossiers « Pétitions », plateforme)')
  .option('--dry-run', 'Afficher ce qui changerait sans rien écrire (aucune page lue)')
  .option('--pages', 'Lire la réponse officielle des pétitions suivies (une page par seconde)')
  .option('--limite-pages <n>', 'Nombre maximal de pages lues', (v: string) => parseInt(v, 10))
  .action(async (options: { dryRun?: boolean; pages?: boolean; limitePages?: number }) => {
    try {
      const { calculerParcoursPetitions } = await import('./workers/petitions.js');
      const p = await calculerParcoursPetitions({ dryRun: options.dryRun, lirePages: options.pages, limitePages: options.limitePages });
      console.log(`Étapes : ${p.etapes.total} (${p.etapes.crees} à créer, ${p.etapes.modifies} à modifier, ${p.etapes.supprimes} à supprimer)`);
      console.log(`Pétitions : ${p.petitions.modifiees} modifiées, ${p.petitions.suivies} suivies ; pages : ${p.pages.lues} lues, ${p.pages.echecs} échecs`);
      console.log('Rattachées par titre exact :', p.parTitre);
      console.log('Rejets agenda :', p.rejetsAgenda);
      console.log('Titres non rattachés :', p.titresNonRattaches);
      console.log('Rejets dossiers :', p.rejetsDossiers);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'petitions-parcours failed');
      process.exit(1);
    }
  });

program
  .command('rattraper-releves-petitions')
  .description('Relever les signatures dans les archives hebdomadaires de data.gouv.fr (rattrapage, hors cron)')
  .option('--chambre <chambre>', 'assemblee ou senat (défaut : les deux)')
  .option('--depuis <date>', 'Archives à partir de cette date (AAAA-MM-JJ)')
  .action(async (options: { chambre?: string; depuis?: string }) => {
    try {
      const { rattraperRelevesPetitions } = await import('./workers/petitions.js');
      for (const chambre of chambresPetitions(options.chambre)) {
        const r = await rattraperRelevesPetitions(chambre, { depuis: options.depuis });
        console.log(`${chambre} : ${r.archives} archives, ${r.releves} relevés écrits, ${r.redondantsSupprimes} relevés redondants retirés`);
      }
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'rattraper-releves-petitions failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDE: déclarations HATVP (G4, #127)
// =============================================================================
function afficherRapportDeclarations(r: import('./workers/declarations-hatvp.js').RapportDeclarationsHatvp): void {
  const c = (e: { crees: number; modifiees: number; inchangees: number; supprimees: number }) =>
    `${e.crees} ${r.simulation ? 'à créer' : 'créées'}, ${e.modifiees} ${r.simulation ? 'à modifier' : 'modifiées'}, ${e.inchangees} inchangées, ${e.supprimees} ${r.simulation ? 'à supprimer' : 'supprimées'}`;
  console.log(`Liste : ${r.liste.lignes} lignes, ${r.liste.dansLePerimetre} dans le périmètre, ${r.liste.nbInvalides} illisibles`);
  if (r.liste.nbInvalides > 0) console.log('  ', r.liste.invalides.slice(0, 5));
  console.log(`XML : ${r.xml.total} déclarations, ${r.xml.dansLePerimetre} dans le périmètre, ${r.xml.nbInvalides} illisibles`);
  if (r.xml.nbInvalides > 0) console.log('  ', r.xml.invalides.slice(0, 5));
  console.log(`Personnes : ${r.personnes.total}, ${r.personnes.parIdentifiant} par identifiant, ${r.personnes.parNom} par nom unique, ${r.personnes.nonRattachees} non rattachées`);
  for (const k of r.personnes.conflits) console.log(`  ${k}`);
  console.log(`Déclarations : ${r.declarations.total}, dont ${r.declarations.interetsPubliees} déclarations d'intérêts publiées, ${r.declarations.avecContenu} avec leur contenu`);
  for (const k of r.declarations.sansContenu) console.log(`  sans contenu : ${k}`);
  console.log(`Écriture des personnes : ${c(r.declarants)}`);
  console.log(`Écriture des déclarations : ${c(r.ecritures)}`);
}

program
  .command('sync-declarations-hatvp')
  .description('Synchroniser les déclarations HATVP des parlementaires et des membres du Gouvernement (liste et contenu)')
  .option('--dossier <chemin>', 'Lire liste.csv et declarations.xml dans ce dossier au lieu de les télécharger')
  .option('--dry-run', 'Tout calculer et compter, sans rien écrire')
  .action(async (options: { dossier?: string; dryRun?: boolean }) => {
    try {
      const { syncDeclarationsHatvp } = await import('./workers/declarations-hatvp.js');
      const { checkSourceFreshness, updateSourceState } = await import('./utils/source-freshness.js');
      // Les en-têtes AVANT le téléchargement, comme la nuit : la date du fichier
      // lu (« fichier du … » sur le site) et ce que la nuit comparera ensuite.
      const enTetes = options.dossier || options.dryRun ? null : await checkSourceFreshness('hatvp:declarations');
      const r = await syncDeclarationsHatvp({ dossier: options.dossier, simulation: options.dryRun });
      afficherRapportDeclarations(r);
      if (enTetes) {
        await updateSourceState('hatvp:declarations', enTetes.currentEtag, enTetes.currentLastModified, {
          created: r.declarants.crees + r.ecritures.crees,
          updated: r.declarants.modifiees + r.declarants.supprimees + r.ecritures.modifiees + r.ecritures.supprimees,
        });
      }
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-declarations-hatvp failed');
      process.exit(1);
    }
  });

program
  .command('reprendre-registre-lobbying')
  .argument('<fichier>', 'Ancien agora_repertoire_opendata.json')
  .requiredOption('--jour <AAAA-MM-JJ>', 'Date de publication de ce fichier')
  .option('--constat <AAAA-MM-JJ>', "Date où l'absence a été constatée (défaut : aujourd'hui)")
  .description('Reprendre d\'un ancien répertoire HATVP les déclarations retirées depuis (après une synchro du lobbying)')
  .action(async (fichier: string, options: { jour: string; constat?: string }) => {
    try {
      const { reprendreRepertoireAncien } = await import('./workers/registre-lobbying.js');
      const { lireRepertoire } = await import('./sources/hatvp/repertoire.js');
      const fs = await import('fs');
      const constat = options.constat ?? new Date().toISOString().slice(0, 10);
      for (const jour of [options.jour, constat]) if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) throw new Error(`Date illisible : ${jour}`);
      const r = await reprendreRepertoireAncien(lireRepertoire(JSON.parse(await fs.promises.readFile(fichier, 'utf-8'))), { jourDuFichier: options.jour, constat });
      console.log(`${r.activites} activités, ${r.exercices} exercices et ${r.clients} clients repris ; ${r.sansOrganisation} organisations inconnues en base`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'reprendre-registre-lobbying failed');
      process.exit(1);
    }
  });

program
  .command('masquer-activite-lobbying')
  .argument('<fiche>', "Identifiant HATVP de la fiche d'activité")
  .option('--retablir', 'La montrer de nouveau')
  .description('Masquer une fiche de lobbying retirée du répertoire, sur demande de rectification')
  .action(async (fiche: string, options: { retablir?: boolean }) => {
    try {
      const { masquerActivite } = await import('./workers/registre-lobbying.js');
      await masquerActivite(fiche, !options.retablir);
      console.log(`Fiche ${fiche} ${options.retablir ? 'visible' : 'masquée'}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'masquer-activite-lobbying failed');
      process.exit(1);
    }
  });

program
  .command('importer-preuves-lobbying')
  .option('--dossier <chemin>', 'Livraison à importer (défaut : celle du dépôt)')
  .option('--dry-run', 'Compter sans écrire')
  .description("Importer les sources citées, amendements jumeaux et passages communs avec les déclarations HATVP (après une synchro du lobbying)")
  .action(async (options: { dossier?: string; dryRun?: boolean }) => {
    try {
      const { importerPreuves, verifierPreuves } = await import('./workers/preuves-lobbying.js');
      const { DOSSIER_LIVRAISON, lireLivraison } = await import('./sources/lobbying-preuves/livraison.js');
      const { ecarts, ...comptes } = await importerPreuves(await lireLivraison(options.dossier ?? DOSSIER_LIVRAISON), { dryRun: options.dryRun });
      for (const [nom, c] of Object.entries(comptes)) console.log(`${nom} : ${c.attendus} livrés, ${c.crees} créés, ${c.modifies} modifiés, ${c.inchanges} inchangés, ${c.absents} en base mais absents de la livraison`);
      for (const [nom, liste] of Object.entries(ecarts)) console.log(`${nom} : ${liste.length}${liste.length > 0 ? ` (${liste.slice(0, 20).join(', ')}${liste.length > 20 ? '…' : ''})` : ''}`);
      if (!options.dryRun) console.log('vérification :', JSON.stringify(await verifierPreuves()));
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'importer-preuves-lobbying failed');
      process.exit(1);
    }
  });

program
  .command('verifier-preuves-lobbying')
  .description("Retirer les citations et passages communs dont le texte a changé, rétablir ceux dont il est revenu (chaque nuit par le smart-sync)")
  .action(async () => {
    try {
      const { verifierPreuves } = await import('./workers/preuves-lobbying.js');
      console.log(JSON.stringify(await verifierPreuves(), null, 2));
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'verifier-preuves-lobbying failed');
      process.exit(1);
    }
  });

program
  .command('recalculer-citations')
  .option('--dry-run', 'Compter sans écrire')
  .description('Relire les exposés des amendements : organisations citées comme source, amendements de même texte, noms inconnus à relire (chaque nuit par le smart-sync)')
  .action(async (options: { dryRun?: boolean }) => {
    try {
      const { recalculerCitations } = await import('./workers/citations-amendements.js');
      console.log(JSON.stringify(await recalculerCitations({ dryRun: options.dryRun }), null, 2));
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'recalculer-citations failed');
      process.exit(1);
    }
  });

program
  .command('preparer-relecture-ecritures')
  .argument('<dossier>', 'Dossier où écrire lot.json, consigne.md et cle.json')
  .option('--max <n>', 'Nombre de noms, les plus cités d\'abord', '100')
  .description('Préparer un lot de noms inconnus à relire, cités comme source dans des exposés, avec des leurres')
  .action(async (dossier: string, options: { max: string }) => {
    try {
      const max = Number(options.max);
      if (!Number.isInteger(max) || max < 1) throw new Error(`--max invalide : ${options.max}`);
      const { preparerRelecture } = await import('./workers/relecture-ecritures.js');
      const r = await preparerRelecture(dossier, max);
      console.log(r.noms === 0 ? 'Rien à relire' : `${r.noms} noms, ${r.elements} éléments à lire (leurres compris) ; ${r.restants} noms restent en attente`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'preparer-relecture-ecritures failed');
      process.exit(1);
    }
  });

program
  .command('importer-relecture-ecritures')
  .argument('<dossier>', 'Dossier qui contient cle.json et verdicts.json')
  .option('--dry-run', 'Contrôler le lot sans écrire')
  .description('Ajouter au dictionnaire les noms relus, ou les refuser. Leurs citations se publient au recalcul suivant')
  .action(async (dossier: string, options: { dryRun?: boolean }) => {
    try {
      const { importerRelecture } = await import('./workers/relecture-ecritures.js');
      console.log(JSON.stringify(await importerRelecture(dossier, { dryRun: options.dryRun }), null, 2));
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'importer-relecture-ecritures failed');
      process.exit(1);
    }
  });

program
  .command('chercher-concordances')
  .option('--dry-run', 'Compter sans écrire')
  .description('Chercher les passages communs aux déclarations HATVP et aux amendements, et les ranger dans la file de relecture (chaque semaine par le smart-sync)')
  .action(async (options: { dryRun?: boolean }) => {
    try {
      const { rechercherConcordances } = await import('./workers/concordances-candidates.js');
      console.log(JSON.stringify(await rechercherConcordances({ dryRun: options.dryRun }), null, 2));
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'chercher-concordances failed');
      process.exit(1);
    }
  });

program
  .command('preparer-relecture-concordances')
  .argument('<dossier>', 'Dossier où écrire lot.json, consigne.md et cle.json')
  .option('--max <n>', 'Nombre de couples, les plus anciens en attente d\'abord', '100')
  .description('Préparer un lot de passages communs à relire, avec des leurres')
  .action(async (dossier: string, options: { max: string }) => {
    try {
      const max = Number(options.max);
      if (!Number.isInteger(max) || max < 1) throw new Error(`--max invalide : ${options.max}`);
      const { preparerRelecture } = await import('./workers/relecture-concordances.js');
      const r = await preparerRelecture(dossier, max);
      console.log(r.couples === 0 ? 'Rien à relire' : `${r.couples} couples, ${r.elements} éléments à lire (leurres compris) ; ${r.restants} couples restent en attente`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'preparer-relecture-concordances failed');
      process.exit(1);
    }
  });

program
  .command('importer-relecture-concordances')
  .argument('<dossier>', 'Dossier qui contient cle.json et verdicts.json')
  .option('--dry-run', 'Contrôler le lot sans écrire')
  .description('Poser les verdicts d\'un lot relu, refusé si plus de 10 % des leurres sont acceptés')
  .action(async (dossier: string, options: { dryRun?: boolean }) => {
    try {
      const { importerRelecture } = await import('./workers/relecture-concordances.js');
      console.log(JSON.stringify(await importerRelecture(dossier, { dryRun: options.dryRun }), null, 2));
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'importer-relecture-concordances failed');
      process.exit(1);
    }
  });

program
  .command('verifier-citations')
  .option('--dry-run', 'Interroger Mistral sans rien publier ni mettre de côté (les appels sont payés)')
  .description('Faire vérifier par Mistral les citations à risque en attente, et publier celles qu\'il confirme')
  .action(async (options: { dryRun?: boolean }) => {
    try {
      const { verifierCitations } = await import('./workers/garde-fou-citations.js');
      console.log(JSON.stringify(await verifierCitations({ dryRun: options.dryRun }), null, 2));
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'verifier-citations failed');
      process.exit(1);
    }
  });

program
  .command('preparer-relecture-citations')
  .argument('<dossier>', 'Dossier où écrire lot.json, consigne.md et cle.json')
  .option('--max <n>', 'Nombre de textes, les plus anciens en attente d\'abord', '100')
  .description('Préparer un lot de citations que Mistral n\'a pas confirmées, avec des leurres')
  .action(async (dossier: string, options: { max: string }) => {
    try {
      const max = Number(options.max);
      if (!Number.isInteger(max) || max < 1) throw new Error(`--max invalide : ${options.max}`);
      const { preparerRelecture } = await import('./workers/relecture-citations.js');
      const r = await preparerRelecture(dossier, max);
      console.log(r.citations === 0 ? 'Rien à relire' : `${r.citations} citations, ${r.elements} éléments à lire (leurres compris) ; ${r.restantes} citations restent en attente`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'preparer-relecture-citations failed');
      process.exit(1);
    }
  });

program
  .command('importer-relecture-citations')
  .argument('<dossier>', 'Dossier qui contient cle.json et verdicts.json')
  .option('--dry-run', 'Contrôler le lot sans écrire')
  .description('Publier ou écarter les citations d\'un lot relu, refusé si plus de 10 % des leurres sont acceptés')
  .action(async (dossier: string, options: { dryRun?: boolean }) => {
    try {
      const { importerRelecture } = await import('./workers/relecture-citations.js');
      console.log(JSON.stringify(await importerRelecture(dossier, { dryRun: options.dryRun }), null, 2));
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'importer-relecture-citations failed');
      process.exit(1);
    }
  });

program
  .command('depublier-preuve-lobbying')
  .argument('<type>', 'acteur (toutes ses mentions), source, jumeau ou concordance')
  .option('--amendement <uid>', "Uid de l'amendement qui affiche le lien")
  .option('--acteur <slug>', "Identifiant de l'acteur cité (« fnsea »)")
  .option('--fiche <identifiant>', "Fiche d'activité HATVP (concordances)")
  .option('--motif <texte>', 'Raison du retrait, gardée en base')
  .option('--retablir', 'Republier')
  .description("Dépublier un lien de « D'où vient ce texte ? », sur demande de rectification")
  .action(async (type: string, options: { amendement?: string; acteur?: string; fiche?: string; motif?: string; retablir?: boolean }) => {
    try {
      const types = ['acteur', 'source', 'jumeau', 'concordance'] as const;
      const connu = types.find((t) => t === type);
      if (!connu) throw new Error(`Type inconnu : ${type} (attendu : ${types.join(', ')})`);
      const motif = options.motif?.trim();
      if (!options.retablir && !motif) throw new Error('--motif est obligatoire pour dépublier');
      const { depublierPreuve } = await import('./workers/preuves-lobbying.js');
      const n = await depublierPreuve({ type: connu, amendement: options.amendement, acteur: options.acteur, fiche: options.fiche }, options.retablir ? null : motif!);
      console.log(`${n} lien(s) ${options.retablir ? 'republié(s)' : 'dépublié(s)'}`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'depublier-preuve-lobbying failed');
      process.exit(1);
    }
  });

// =============================================================================
// COMMANDES: application des lois (G3, #126)
// =============================================================================
program
  .command('sync-application-lois')
  .description("Synchroniser l'application des lois (baromètre LexImpact) puis recalculer son rattachement")
  .option('--dossier <chemin>', 'Lire les deux fichiers dans ce dossier au lieu de les télécharger')
  .action(async (options: { dossier?: string }) => {
    try {
      const { syncApplicationLois, lierApplicationLois } = await import('./workers/application-lois.js');
      const r = await syncApplicationLois({ dossier: options.dossier });
      for (const [nom, c] of [['Lois', r.lois], ['Mesures', r.mesures]] as const) {
        console.log(`${nom} : ${c.lignes} lignes, ${c.crees} créées, ${c.modifiees} modifiées, ${c.inchangees} inchangées, ${c.supprimees} supprimées, ${c.nbInvalides} illisibles`);
        if (c.nbInvalides > 0) console.log('  ', c.invalides.slice(0, 5));
      }
      if (r.mesures.orphelines > 0) console.log(`  ${r.mesures.orphelines} mesures d'une loi absente du fichier des lois`);
      if (r.mesures.etatsInconnus.length > 0) console.log('  états inconnus :', r.mesures.etatsInconnus);
      const l = await lierApplicationLois();
      console.log(`Rattachement : ${l.lois} lois, ${l.avecDossierAN} avec dossier AN, ${l.avecDossierSenat} avec dossier Sénat, ${l.sansDossier} sans dossier, ${l.avecGouvernement} avec gouvernement, ${l.nbConflits} conflits, ${l.modifiees} modifiées`);
      if (l.nbConflits > 0) console.log('  conflits :', l.conflits);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'sync-application-lois failed');
      process.exit(1);
    }
  });

program
  .command('lier-application-lois')
  .description("Recalculer le dossier AN, le dossier Sénat et le gouvernement de chaque loi du baromètre")
  .option('--dry-run', 'Afficher ce qui changerait sans rien écrire')
  .action(async (options: { dryRun?: boolean }) => {
    try {
      const { lierApplicationLois } = await import('./workers/application-lois.js');
      const l = await lierApplicationLois({ dryRun: options.dryRun });
      console.log(`${l.lois} lois, ${l.avecDossierAN} avec dossier AN, ${l.avecDossierSenat} avec dossier Sénat, ${l.sansDossier} sans dossier, ${l.avecGouvernement} avec gouvernement, ${l.nbConflits} conflits, ${l.modifiees} ${options.dryRun ? 'à modifier' : 'modifiées'}`);
      if (l.nbConflits > 0) console.log('conflits :', l.conflits);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'lier-application-lois failed');
      process.exit(1);
    }
  });

program
  .command('lier-auditions-gouvernement')
  .description("Recalculer les membres du Gouvernement entendus par les organes parlementaires (ordres du jour des réunions)")
  .option('--dry-run', 'Afficher ce qui changerait sans rien écrire')
  .action(async (options: { dryRun?: boolean }) => {
    try {
      const { lierAuditionsGouvernement } = await import('./workers/auditions-gouvernement.js');
      const a = await lierAuditionsGouvernement({ dryRun: options.dryRun });
      const [c, m, s] = options.dryRun ? ['à créer', 'à modifier', 'à supprimer'] : ['créées', 'modifiées', 'supprimées'];
      console.log(`${a.reunions} réunions, ${a.reunionsAvecAudition} avec audition, ${a.auditions} auditions : ${a.crees} ${c}, ${a.modifiees} ${m}, ${a.supprimees} ${s}, ${a.inchangees} inchangées`);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'lier-auditions-gouvernement failed');
      process.exit(1);
    }
  });

program
  .command('rapprocher-petitions-textes')
  .description('Textes parlementaires que les pétitions suivies citent ou désignent (citations chaque fois, jugement de Mistral si la pétition ou les règles ont changé)')
  .option('--petition <chambre:numero...>', 'Seulement ces pétitions (ex. assemblee:3014)')
  .option('--force', 'Rejuger même si la pétition et les règles n’ont pas changé')
  .option('--dry-run', 'Ne rien écrire')
  .option('--modele <modele>', 'Modèle Mistral (défaut : mistral-large-latest)')
  .option('--sortie <chemin>', 'Écrire le détail des pétitions jugées (candidats, liens, écartés) dans ce fichier JSON')
  .option('--cache-embeddings <chemin>', 'Fichier de cache des embeddings (développement)')
  .action(async (options: { petition?: string[]; force?: boolean; dryRun?: boolean; modele?: string; sortie?: string; cacheEmbeddings?: string }) => {
    try {
      const { rapprocherPetitionsTextes, fermerRapprochement } = await import('./workers/petitions-textes.js');
      const { libererArchivesAMO30 } = await import('./sources/assemblee-nationale/amo30-archive.js');
      const b = await rapprocherPetitionsTextes({
        petitions: options.petition, force: options.force, dryRun: options.dryRun, modele: options.modele, cacheEmbeddings: options.cacheEmbeddings,
      });
      await libererArchivesAMO30();
      const verbe = options.dryRun ? 'à ' : '';
      console.log(`${b.petitions} pétitions`);
      console.log(`Citations : ${b.citations.liens} liens (${b.citations.crees} ${verbe}créés, ${b.citations.modifies} ${verbe}modifiés, ${b.citations.supprimes} ${verbe}supprimés), ${b.citations.nonResolues} références introuvables`);
      console.log(b.designations.sautees
        ? 'Désignations : non jugées (MISTRAL_API_KEY absente)'
        : `Désignations : ${b.designations.jugees} pétitions jugées, ${b.designations.liens} liens (${b.designations.crees} ${verbe}créés, ${b.designations.modifies} ${verbe}modifiés, ${b.designations.supprimes} ${verbe}supprimés), ${b.designations.erreurs} erreurs`);
      if (options.sortie) {
        const fs = await import('fs');
        fs.writeFileSync(options.sortie, JSON.stringify(b.resultats, null, 2));
        console.log(`Détail : ${options.sortie}`);
      }
      await fermerRapprochement();
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'rapprocher-petitions-textes failed');
      process.exit(1);
    }
  });

program
  .command('a-la-une')
  .description("À la une au Parlement (U2) : signaux, rattachements, chaleur, état des sujets, titres et chapôs (servis par GET /a-la-une)")
  .option('--dry-run', "N'écrire aucune table de la une (les vecteurs calculés restent en cache et l'appel est journalisé)")
  .option('--sans-presse', 'Passage sans Google Actualités')
  .option('--sans-juge', 'Rattacher au seul plus proche voisin par embedding, sans modèle juge (comme au lot 0)')
  .option('--modele-juge <modele>', 'Modèle Mistral du juge de rattachement (banc d’essai) ; défaut : mistral-large-4-0')
  .option('--sans-redaction', 'Ne pas écrire de titre ni de chapô')
  .option('--modele-redaction <modele>', 'Modèle Mistral de la rédaction (banc d’essai) ; défaut : mistral-large-4-0')
  .option('--rediger <cles>', 'Rédiger ces sujets (clés séparées par des virgules), même à faits inchangés ou dans un passage rejoué')
  .option('--maintenant <date>', 'Rejouer le calcul à cette date (ISO 8601) ; implique --dry-run et --sans-presse au-delà de 6 h d’écart')
  .option('--sortie <chemin>', 'Écrire le bilan complet du passage dans ce fichier JSON')
  .action(async (options: {
    dryRun?: boolean; sansPresse?: boolean; sansJuge?: boolean; modeleJuge?: string; sansRedaction?: boolean; modeleRedaction?: string;
    rediger?: string; maintenant?: string; sortie?: string;
  }) => {
    try {
      const { calculerALaUne, fermerALaUne } = await import('./workers/a-la-une/index.js');
      const maintenant = options.maintenant ? new Date(options.maintenant) : undefined;
      if (maintenant && Number.isNaN(maintenant.getTime())) throw new Error(`Date illisible : ${options.maintenant}`);
      const b = await calculerALaUne({
        declencheur: 'manuel', maintenant, dryRun: options.dryRun, sansPresse: options.sansPresse,
        sansJuge: options.sansJuge, modeleJuge: options.modeleJuge,
        sansRedaction: options.sansRedaction, modeleRedaction: options.modeleRedaction,
        rediger: options.rediger?.split(',').map((c) => c.trim()).filter(Boolean),
      });
      await fermerALaUne();

      const f = (x: number) => x.toFixed(2).padStart(6);
      const detail = (d: Record<string, number | undefined>) =>
        Object.entries(d).filter(([k]) => k !== 'medias').map(([k, v]) => `${k} ${v}`).join(', ') + (d.medias ? ` (${d.medias} médias)` : '');
      console.log(`\nPassage du ${b.maintenant}${b.ecrit ? '' : ' (rien écrit)'} ; presse : ${b.presse}`);
      console.log(`Textes actifs : ${b.textesActifs} ; signaux : ${Object.entries(b.signaux).map(([k, v]) => `${k} ${v}`).join(', ')} (${b.nouveaux} nouveaux)`);
      const ecartes = Object.entries(b.presseEcartee).map(([k, v]) => `${k} ${v}`).join(', ');
      if (ecartes) console.log(`Presse écartée : ${ecartes}`);
      console.log(
        `Rattachés : ${b.rattaches.identifiant} par identifiant, ${b.rattaches.juge} par le juge (${b.rattaches.aucun} « aucun »), ` +
          `${b.rattaches.embedding} par similarité seule, ${b.rattaches.nonRattaches} non rattachés (dont ${b.rattaches.isolesNonJuges} articles isolés hors du juge) ; ${b.histoires} histoires de presse`,
      );
      if (b.juge) {
        console.log(`Juge ${b.juge.modele} : ${b.juge.appels} appels (${b.juge.echecs} en échec), ${b.juge.rattaches} rattachés, ${b.juge.aucun} « aucun », ${b.juge.reportes} reportés`);
      }
      if (b.redaction) {
        const r = b.redaction;
        console.log(`Rédaction ${r.modele} : ${r.appels} appels (${r.echecs} en échec), ${r.ecrits} écrits, ${r.refuses} refusés, ${r.inchanges} inchangés, ${r.reportes} reportés`);
      }
      console.log(`Modèles : ${b.appelsLlm} appels, ${b.jetons} jetons, ${b.coutEstime.toFixed(4)} $`);
      console.log('\nÀ LA UNE');
      for (const s of b.aLaUne) console.log(`  [${s.piste}] ${f(s.chaleur)}  ${s.intitule}  — ${detail(s.detail)}`);
      if (b.aLaUne.length === 0) console.log('  (aucun sujet)');
      if (b.textes.length > 0) {
        console.log('\nTITRES ET CHAPÔS ÉCRITS PAR CE PASSAGE');
        for (const x of b.textes) {
          console.log(`  ${x.cle}`);
          if (x.titre) console.log(`    ${x.titre}\n    ${x.chapo}`);
          else console.log(`    refusé : ${x.motifs.join(' ; ')}`);
        }
      }
      console.log('\nCANDIDATS');
      for (const s of b.candidats) console.log(`  ${f(s.chaleur)}  ${s.intitule}  — ${detail(s.detail)}`);
      if (b.transitions.length > 0) {
        console.log('\nTRANSITIONS');
        for (const x of b.transitions) console.log(`  ${x.de} → ${x.vers}  ${x.intitule}`);
      }
      console.log('\nHISTOIRES DE PRESSE (les plus reprises)');
      for (const h of b.rapprochements.presse.slice(0, 15)) {
        const v = h.candidats[0];
        console.log(`  ${String(h.medias).padStart(2)} médias  ${h.libelle.slice(0, 90)}`);
        console.log(
          `           → ${h.intitule ? `${h.intitule.slice(0, 80)} (${h.mode}, ${h.rattaches}/${h.articles} articles)` : `non rattachée (${h.mode ?? 'non jugée'} ; plus proche : ${v ? `${v.intitule.slice(0, 60)} ${v.similarite}` : 'aucun'})`}`,
        );
      }
      if (b.erreurs.length > 0) console.log(`\n⚠️  ${b.erreurs.join('\n⚠️  ')}`);
      if (options.sortie) {
        const fs = await import('fs');
        fs.writeFileSync(options.sortie, JSON.stringify(b, null, 2));
        console.log(`\nBilan complet : ${options.sortie}`);
      }
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'a-la-une failed');
      process.exit(1);
    }
  });

/**
 * Contrôle humain de la une (D12) : il n'y a pas d'interface d'administration.
 * Épingler met un sujet à la une au passage suivant, quelle que soit sa
 * chaleur ; l'accueil le signale. Retirer le masque tout de suite : l'API ne
 * sert plus un sujet masqué (après les 5 min de son cache).
 */
async function marquerSujetALaUne(slug: string, champ: 'epingle' | 'masque', valeur: boolean): Promise<void> {
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const s = await prisma.uneSujet.findUnique({ where: { slug }, select: { id: true, intitule: true, etat: true, epingle: true, masque: true } });
    if (!s) throw new Error(`Aucun sujet « ${slug} » (voir a-la-une-liste)`);
    if (s[champ] === valeur) {
      console.log(`Rien à faire : « ${s.intitule} » est déjà ${champ === 'epingle' ? (valeur ? 'épinglé' : 'non épinglé') : valeur ? 'retiré' : 'affichable'}.`);
      return;
    }
    await prisma.uneSujet.update({ where: { id: s.id }, data: { [champ]: valeur } });
    console.log(`« ${s.intitule} » (${s.etat}) : ${champ} = ${valeur}. Pris en compte au prochain passage (ou lancer a-la-une).`);
  } finally {
    await prisma.$disconnect();
  }
}

program
  .command('a-la-une-liste')
  .description('À la une : les sujets à la une et les candidats les plus chauds, avec leur slug')
  .option('--limite <n>', 'Nombre de sujets', '15')
  .action(async (options: { limite: string }) => {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    try {
      const sujets = await prisma.uneSujet.findMany({
        where: { etat: { in: ['a_la_une', 'candidat', 'en_retrait'] } },
        orderBy: [{ etat: 'asc' }, { chaleur: 'desc' }, { cle: 'asc' }],
        take: Number(options.limite) || 15,
        select: { slug: true, intitule: true, etat: true, piste: true, chaleur: true, epingle: true, masque: true, titreIA: true },
      });
      for (const s of sujets) {
        const marques = [s.epingle ? 'épinglé' : null, s.masque ? 'retiré' : null, s.titreIA ? 'rédigé' : null].filter(Boolean).join(', ');
        console.log(`${s.etat.padEnd(10)} ${(s.piste ?? '-').padEnd(5)} ${s.chaleur.toFixed(2).padStart(6)}  ${s.slug}  ${s.intitule}${marques ? `  [${marques}]` : ''}`);
      }
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'a-la-une-liste failed');
      process.exit(1);
    } finally {
      await prisma.$disconnect();
    }
  });

program
  .command('a-la-une-epingler <slug>')
  .description('À la une : mettre ce sujet à la une à la main, quelle que soit sa chaleur (signalé sur le site)')
  .option('--annuler', "Le désépingler : il suit de nouveau le score")
  .action(async (slug: string, options: { annuler?: boolean }) => {
    try {
      await marquerSujetALaUne(slug, 'epingle', !options.annuler);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'a-la-une-epingler failed');
      process.exit(1);
    }
  });

program
  .command('a-la-une-retirer <slug>')
  .description("À la une : retirer ce sujet (rattachement faux, sujet sensible) ; l'API cesse de le servir")
  .option('--annuler', 'Le rendre de nouveau affichable')
  .action(async (slug: string, options: { annuler?: boolean }) => {
    try {
      await marquerSujetALaUne(slug, 'masque', !options.annuler);
      process.exit(0);
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'a-la-une-retirer failed');
      process.exit(1);
    }
  });

// pnpm forwards '--' from 'pnpm run script -- args' into the child process argv.
// Commander treats '--' as end-of-options, so flags after it are ignored.
// Strip the first '--' that appears after the subcommand name.
const argv = process.argv.slice();
const firstDoubleDash = argv.indexOf('--', 3);
if (firstDoubleDash !== -1) {
  argv.splice(firstDoubleDash, 1);
}
program.parse(argv);
