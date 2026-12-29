// =============================================================================
// Source Freshness Checker - Vérifie si une source a changé via ETag/Last-Modified
// =============================================================================

import axios from 'axios';
import { PrismaClient, Prisma } from '@prisma/client';
import { logger } from './logger';
import { errorMessage, httpStatus } from './errors';
import { estOpenDataAN, lireEnTetesParGet, urlSansCacheAN } from './cdn-an';
import { LEGISLATURE_AN_COURANTE } from '../workers/mandats';
import { urlArchiveAMO30 } from '../sources/assemblee-nationale/amo30-archive';
import { archivesQuestionsAN } from '../sources/assemblee-nationale/questions-client';

const prisma = new PrismaClient();

// =============================================================================
// TYPES
// =============================================================================

export interface SourceConfig {
  source: string;
  dataType: string;
  url: string;
  /**
   * Source sans signal de fraîcheur exploitable en amont (ni ETag ni
   * Last-Modified). On saute le HEAD et on sync systématiquement, au lieu de
   * laisser le check échouer chaque nuit sur une URL qui ne répondra jamais.
   */
  alwaysSync?: boolean;
  /** Avec `alwaysSync` : pas plus d'une fois tous les N jours. */
  intervalleJours?: number;
}

export interface FreshnessCheckResult {
  hasChanged: boolean;
  currentEtag: string | null;
  currentLastModified: Date | null;
  previousEtag: string | null;
  previousLastModified: Date | null;
  lastSyncAt: Date | null;
}

// =============================================================================
// SOURCES CONFIGURATION
// =============================================================================

// Dérivée du calendrier des législatures (`workers/mandats`), et NON d'une variable
// d'environnement : les checks de fraîcheur doivent viser exactement la législature
// que le sync ingère. Deux réglages séparés finissaient tôt ou tard par diverger.
const LEGISLATURE = String(LEGISLATURE_AN_COURANTE);

export const SOURCES: Record<string, SourceConfig> = {
  // ==========================================================================
  // ASSEMBLÉE NATIONALE (Open Data)
  // ==========================================================================
  'assemblee_nationale:deputes': {
    source: 'assemblee_nationale',
    dataType: 'deputes',
    url: `https://data.assemblee-nationale.fr/static/openData/repository/${LEGISLATURE}/amo/deputes_actifs_mandats_actifs_organes/AMO10_deputes_actifs_mandats_actifs_organes.json.zip`,
  },
  'assemblee_nationale:scrutins': {
    source: 'assemblee_nationale',
    dataType: 'scrutins',
    url: `https://data.assemblee-nationale.fr/static/openData/repository/${LEGISLATURE}/loi/scrutins/Scrutins.json.zip`,
  },
  'assemblee_nationale:amendements': {
    source: 'assemblee_nationale',
    dataType: 'amendements',
    url: `https://data.assemblee-nationale.fr/static/openData/repository/${LEGISLATURE}/loi/amendements_div_legis/Amendements.json.zip`,
  },
  'assemblee_nationale:dossiers': {
    source: 'assemblee_nationale',
    dataType: 'dossiers',
    url: `https://data.assemblee-nationale.fr/static/openData/repository/${LEGISLATURE}/loi/dossiers_legislatifs/Dossiers_Legislatifs.json.zip`,
  },
  'assemblee_nationale:commissions': {
    source: 'assemblee_nationale',
    dataType: 'commissions',
    // Les commissions viennent de l'AMO30 (organes historiques), pas de l'AMO10.
    url: urlArchiveAMO30(LEGISLATURE_AN_COURANTE),
  },
  'assemblee_nationale:gouvernements': {
    source: 'assemblee_nationale',
    dataType: 'gouvernements',
    // Même archive que les commissions, téléchargée une fois pour les deux.
    url: urlArchiveAMO30(LEGISLATURE_AN_COURANTE),
  },
  'assemblee_nationale:reunions': {
    source: 'assemblee_nationale',
    dataType: 'reunions',
    url: `https://data.assemblee-nationale.fr/static/openData/repository/${LEGISLATURE}/vp/reunions/Agenda.json.zip`,
  },
  'assemblee_nationale:seances_odj': {
    source: 'assemblee_nationale',
    dataType: 'seances_odj',
    url: `https://data.assemblee-nationale.fr/static/openData/repository/${LEGISLATURE}/vp/seances/seances_publique_excel.csv`,
  },

  // ==========================================================================
  // SÉNAT (data.senat.fr + API)
  // ==========================================================================
  'senat:senateurs': {
    source: 'senat',
    dataType: 'senateurs',
    url: 'https://www.senat.fr/api-senat/senateurs.json',
  },
  'senat:senateurs_histo': {
    source: 'senat',
    dataType: 'senateurs_histo',
    // Open data ODSEN (anciens sénateurs + mandats historiques). ELUSEN sert de signal
    // de fraîcheur : re-daté quotidiennement, donc le sync (idempotent) repasse chaque
    // jour et rattrape tout rafraîchissement de la source (nouveaux renouvellements…).
    url: 'https://data.senat.fr/data/senateurs/ODSEN_ELUSEN.csv',
  },
  'senat:scrutins': {
    source: 'senat',
    dataType: 'scrutins',
    // Page d'index des scrutins 2024 - on vérifie si elle change
    url: 'https://www.senat.fr/scrutin-public/scr2024.html',
  },
  'senat:amendements': {
    source: 'senat',
    dataType: 'amendements',
    // AMELI zip sert à la fois de signal de fraîcheur et de source pour le mapping texteId→{num,session}.
    // Les amendements eux-mêmes viennent des CSV senat.fr (commission + séance), mais AMELI change
    // quand de nouveaux textes/amendements existent, ce qui est un bon proxy.
    url: 'https://data.senat.fr/data/ameli/ameli.zip',
  },
  'senat:interventions': {
    source: 'senat',
    dataType: 'interventions',
    // Comptes rendus intégraux (~500MB)
    url: 'https://data.senat.fr/data/debats/cri.zip',
  },
  'senat:dossiers': {
    source: 'senat',
    dataType: 'dossiers',
    // Base DOSLEG (dossiers législatifs)
    url: 'https://data.senat.fr/data/dosleg/dosleg.zip',
  },
  'senat:agenda': {
    source: 'senat',
    dataType: 'agenda',
    url: 'https://www.senat.fr/api/v1/agenda/events',
  },
  // ==========================================================================
  // APPLICATION DES LOIS (baromètre LexImpact, data.gouv.fr, G3 #126)
  // ==========================================================================
  // Deux fichiers régénérés ensemble chaque jour vers 05:05 UTC, avec ETag et
  // Last-Modified : celui des mesures (la mise à jour d'un état change aussi
  // les comptes du fichier des lois) décide pour les deux.
  'leximpact:application_lois': {
    source: 'leximpact',
    dataType: 'application_lois',
    url: 'https://barometre.assemblee-nationale.fr/barometre_application_mesures_assemblee.csv',
  },
  'clair:application_lois_liaison': {
    source: 'clair',
    dataType: 'application_lois_liaison',
    // Calculé depuis la base : les dossiers et les gouvernements bougent
    // indépendamment du baromètre (une loi parue la veille trouve son dossier
    // plus tard). Moins d'une seconde.
    url: 'https://barometre.assemblee-nationale.fr/barometre_application_lois_assemblee.csv',
    alwaysSync: true,
  },
  'clair:auditions_gouvernement': {
    source: 'clair',
    dataType: 'auditions_gouvernement',
    // Calculé depuis la base (ordres du jour des réunions, postes) : les deux
    // bougent chaque jour, donc à refaire à chaque passage. Quelques secondes,
    // écriture par différence. L'URL n'est qu'un repère : celle de l'agenda AN.
    url: `https://data.assemblee-nationale.fr/static/openData/repository/${LEGISLATURE}/vp/reunions/Agenda.json.zip`,
    alwaysSync: true,
  },
  'clair:bilan_gouvernement': {
    source: 'clair',
    dataType: 'bilan_gouvernement',
    // Calculé depuis la base (postes, dossiers, scrutins, débats) et le dump
    // DOSLEG : il suit des sources déjà vérifiées plus haut, donc à refaire
    // chaque nuit. Quelques secondes, écriture par différence.
    url: 'https://data.senat.fr/data/dosleg/dosleg.zip',
    alwaysSync: true,
  },
  'assemblee_nationale:questions': {
    source: 'assemblee_nationale',
    dataType: 'questions',
    // Trois archives (écrites, au Gouvernement, orales sans débat), régénérées
    // ensemble chaque nuit entre 1 h 20 et 2 h 10 UTC : celle des écrites sert
    // de signal.
    url: archivesQuestionsAN(LEGISLATURE_AN_COURANTE)[0]!.url,
  },
  'senat:questions': {
    source: 'senat',
    dataType: 'questions',
    // Dump de la base Questions (284 Mo), régénéré chaque nuit vers 3 h 20 UTC.
    url: 'https://data.senat.fr/data/questions/questions.zip',
  },
  'clair:questions_liaison': {
    source: 'clair',
    dataType: 'questions_liaison',
    // Fiches, échanges en séance et postes des questions, recalculés depuis la
    // base : le poste d'une question en attente dépend du jour, donc chaque
    // nuit. ~15 s sans changement.
    url: 'https://data.senat.fr/data/questions/questions.zip',
    alwaysSync: true,
  },
  'senat:fonctions': {
    source: 'senat',
    dataType: 'fonctions',
    // Dump de la base des sénateurs : bureau du Sénat, commissions et groupes,
    // datés. Régénéré chaque nuit vers 2h30, avec un Last-Modified exploitable.
    url: 'https://data.senat.fr/data/senateurs/export_sens.zip',
  },
  'senat:dossier_commissions': {
    source: 'senat',
    dataType: 'dossier_commissions',
    // Scraping des pages dossier-legislatif : aucune URL amont n'expose d'ETag
    // ni de Last-Modified. Le worker est incrémental (il saute les dossiers
    // déjà liés), donc un passage systématique reste peu coûteux.
    url: 'https://www.senat.fr/dossiers-legislatifs/textes-recents.html',
    alwaysSync: true,
  },
  'senat:reunions': {
    source: 'senat',
    dataType: 'reunions',
    // Le listing du répertoire est bloqué (403 systématique), mais chaque
    // commission publie une page d'index de ses comptes rendus : c'est de là que
    // partent les URLs réelles, dont le slug hebdomadaire varie (etra/etrang/etran).
    // Aucun de ces index n'expose d'ETag ni de Last-Modified exploitable, donc
    // pas de check de fraîcheur possible.
    url: 'https://www.senat.fr/compte-rendu-commissions/lois.html',
    alwaysSync: true,
  },
  'senat:videos': {
    source: 'senat',
    dataType: 'videos',
    // Cette étape couvre DEUX catalogues : les séances publiques et les travaux
    // de commission. La sonde ci-dessous ne regarde que le premier — un jour
    // sans séance mais avec auditions ne l'aurait pas fait bouger, et les
    // vidéos de commission auraient été sautées. Le moteur de recherche qui
    // sert les commissions n'expose ni ETag ni Last-Modified, donc rien à
    // interroger : on resynchronise systématiquement. Le coût est de l'ordre de
    // la minute, pour 384 vidéos de commission et 512 de séance sur un an.
    url: 'https://videos.senat.fr/chaine.seance-publique',
    alwaysSync: true,
  },
  'interieur:candidatures': {
    source: 'interieur',
    dataType: 'candidatures',
    // Le jeu de données du ministère sur data.gouv, et non l'URL d'un fichier :
    // les ressources sont versionnées par horodatage, donc une republication
    // corrigée crée une NOUVELLE url. Sonder l'ancienne répondrait 200 avec le
    // même ETag et ne signalerait jamais rien.
    //
    // L'API du jeu de données, elle, n'expose ni ETag ni Last-Modified : pas de
    // check possible, d'où `alwaysSync`. Le coût est négligeable — 330 Ko et
    // quelques secondes — et l'écriture est idempotente.
    url: 'https://www.data.gouv.fr/api/1/datasets/elections-senatoriales-2026-candidatures-aux-scrutins-majoritaire-tour-1-et-proportionnel/',
    alwaysSync: true,
  },
  // ==========================================================================
  // PÉTITIONS CITOYENNES (jeux data.gouv.fr, #84)
  // ==========================================================================
  // Republiés chaque semaine (le lundi vers 2 h UTC, pas toujours) sur le
  // stockage S3 de data.gouv.fr, qui répond ETag et Last-Modified : vérifiés
  // chaque nuit, retéléchargés seulement quand ils ont bougé.
  'datagouv:petitions_an': {
    source: 'datagouv',
    dataType: 'petitions_an',
    url: 'https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/an_petitions/petitions.csv',
  },
  'datagouv:petitions_senat': {
    source: 'datagouv',
    dataType: 'petitions_senat',
    url: 'https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/senat_petitions/petitions.csv',
  },
  'clair:petitions_parcours': {
    source: 'clair',
    dataType: 'petitions_parcours',
    // Calculé depuis la base (agenda AN, dossiers « Pétitions », pétitions) et
    // les pages officielles des pétitions suivies : l'agenda bouge chaque jour,
    // donc à refaire chaque nuit. Quelques secondes, plus une page par seconde
    // pour les pétitions dont la page n'a pas été lue depuis six jours.
    url: 'https://petitions.assemblee-nationale.fr/initiatives',
    alwaysSync: true,
  },
  'clair:petitions_textes': {
    source: 'clair',
    dataType: 'petitions_textes',
    // Calculé depuis la base : les citations (SQL) à chaque passage, pour qu'une
    // référence se résolve dès que son dossier arrive ; le jugement de Mistral
    // seulement pour les pétitions suivies nouvelles ou modifiées.
    url: 'https://www.assemblee-nationale.fr/dyn/17/dossiers',
    alwaysSync: true,
  },
  'clair:auteurs_textes': {
    source: 'clair',
    dataType: 'auteurs_textes',
    // Auteurs des propositions : `initiateur` des dossiers AN en base et premier
    // signataire du texte de dépôt dans le dump DOSLEG, écrits par différence.
    url: 'https://data.senat.fr/data/dosleg/dosleg.zip',
    alwaysSync: true,
  },
  'clair:parcours': {
    source: 'clair',
    dataType: 'parcours',
    // Cinquante articles de Wikipédia par nuit, les plus anciennement vérifiés
    // d'abord ; Mistral n'est appelé que pour un article qui a changé.
    url: 'https://fr.wikipedia.org/w/api.php',
    alwaysSync: true,
  },
  'clair:textes_repris': {
    source: 'clair',
    dataType: 'textes_repris',
    // Calculé depuis la base : articles des dépôts récents (une requête par
    // texte nouveau, quelques-uns par jour), puis comparaison de tous les
    // textes déposés, environ une minute, écrite par différence.
    url: 'https://www.assemblee-nationale.fr/dyn/opendata/',
    alwaysSync: true,
  },
  'clair:citations': {
    source: 'clair',
    dataType: 'citations',
    // Calculé depuis la base : organisations que les exposés citent comme
    // source, amendements de même texte, noms inconnus à relire. Tout le corpus
    // en une minute environ, écrit par différence.
    url: 'https://www.assemblee-nationale.fr/dyn/opendata/',
    alwaysSync: true,
  },
  'clair:garde_fou_citations': {
    source: 'clair',
    dataType: 'garde_fou_citations',
    // Mistral relit les citations nouvelles et à risque que `clair:citations`
    // a mises en attente : quelques dizaines tous les trois jours.
    url: 'https://www.assemblee-nationale.fr/dyn/opendata/',
    alwaysSync: true,
    intervalleJours: 3,
  },
  'clair:preuves_lobbying': {
    source: 'clair',
    dataType: 'preuves_lobbying',
    // Relu dans la base, une dizaine de secondes : la phrase citée est-elle
    // toujours dans l'exposé, le passage commun toujours des deux côtés ?
    url: 'https://www.hatvp.fr/le-repertoire/',
    alwaysSync: true,
  },
  'clair:concordances': {
    source: 'clair',
    dataType: 'concordances',
    // Calculé depuis la base : les passages communs aux déclarations HATVP et
    // aux amendements, rangés dans la file de relecture. Une à deux minutes et
    // tout le texte des amendements à lire : une fois par semaine suffit.
    url: 'https://www.hatvp.fr/le-repertoire/',
    alwaysSync: true,
    intervalleJours: 7,
  },
  'assemblee_nationale:videos': {
    source: 'assemblee_nationale',
    dataType: 'videos',
    // Page des vidéos AN (mise à jour quotidienne)
    url: 'https://videos.assemblee-nationale.fr/',
  },

  // ==========================================================================
  // DILA (Débats AN - echanges.dila.gouv.fr)
  // ==========================================================================
  // Conservée pour la commande manuelle `sync --interventions` : la source ne
  // publie plus rien depuis janvier 2026 (13 archives pour l'année, contre 219
  // séances au portail AN), et le cron lit désormais syceron ci-dessous.
  'dila:interventions': {
    source: 'dila',
    dataType: 'interventions',
    // Index de l'année courante (fallback vers année précédente géré dans checkSourceFreshness)
    url: `https://echanges.dila.gouv.fr/OPENDATA/Debats/AN/${new Date().getFullYear()}/`,
  },

  // Comptes rendus de séance du portail AN (syceron), qui remplacent DILA :
  // même matière, mais segmentée — article, amendement, texte et orateur y
  // sont déclarés, ce que le compte rendu DILA ne portait pas.
  'assemblee_nationale:interventions': {
    source: 'assemblee_nationale',
    dataType: 'interventions',
    url: `https://data.assemblee-nationale.fr/static/openData/repository/${LEGISLATURE}/vp/syceronbrut/syseron.xml.zip`,
  },

  // ==========================================================================
  // HATVP (Lobbying)
  // ==========================================================================
  'hatvp:lobbyistes': {
    source: 'hatvp',
    dataType: 'lobbyistes',
    url: 'https://www.hatvp.fr/agora/opendata/agora_repertoire_opendata.json',
  },
  // Mandats locaux des parlementaires (#198). Le Répertoire national des élus
  // change d'URL à chaque version trimestrielle : `syncMandatsLocaux` lit les
  // adresses du jour et ne télécharge que si elles ont changé (l'empreinte est
  // gardée dans `last_etag`). Le fichier du Sénat est relu à chaque passage.
  'interieur:mandats_locaux': {
    source: 'interieur',
    dataType: 'mandats_locaux',
    url: 'https://www.data.gouv.fr/datasets/5c34c4d1634f4173183a64f1',
    alwaysSync: true,
  },
  // Déclarations des parlementaires et des membres du Gouvernement (G4, #127) :
  // `liste.csv` et `declarations.xml`, régénérés ensemble par la HATVP (même
  // Last-Modified), par vagues de publication. Celui de la liste décide.
  'hatvp:declarations': {
    source: 'hatvp',
    dataType: 'declarations',
    url: 'https://www.hatvp.fr/livraison/opendata/liste.csv',
  },
};

// =============================================================================
// FUNCTIONS
// =============================================================================

/**
 * Vérifie si une source a changé en utilisant les headers HTTP (ETag, Last-Modified)
 */
export async function checkSourceFreshness(
  sourceKey: string
): Promise<FreshnessCheckResult> {
  const config = SOURCES[sourceKey];
  if (!config) {
    throw new Error(`Unknown source: ${sourceKey}`);
  }

  const { source, dataType } = config;
  const url = config.url;

  // Récupérer l'état précédent
  const previousState = await prisma.sourceState.findUnique({
    where: { source_dataType: { source, dataType } },
  });

  // Sources sans signal de fraîcheur : inutile de tenter un HEAD qui échouera.
  if (config.alwaysSync) {
    // Une demi-journée de marge : la synchro ne part pas à la minute près.
    const attente = ((config.intervalleJours ?? 0) - 0.5) * 24 * 3600 * 1000;
    const hasChanged = !previousState?.lastSyncAt || Date.now() - previousState.lastSyncAt.getTime() >= attente;
    logger.info({ sourceKey, hasChanged }, 'Source sans signal de fraîcheur');
    return {
      hasChanged,
      currentEtag: null,
      currentLastModified: null,
      previousEtag: previousState?.lastEtag || null,
      previousLastModified: previousState?.lastModified || null,
      lastSyncAt: previousState?.lastSyncAt || null,
    };
  }

  // Faire une requête HEAD pour obtenir les headers
  let currentEtag: string | null = null;
  let currentLastModified: Date | null = null;

  try {
    const response = await lireEnTetes(url);

    currentEtag = response.headers['etag'] || null;
    const lastModHeader = response.headers['last-modified'];
    if (lastModHeader) {
      currentLastModified = new Date(lastModHeader);
      if (isNaN(currentLastModified.getTime())) {
        currentLastModified = null;
      }
    }

    logger.debug(
      { sourceKey, currentEtag, currentLastModified },
      'Source headers fetched'
    );
  } catch (error) {
    // Pour DILA: si 404 sur l'année courante, essayer l'année précédente
    if (
      sourceKey === 'dila:interventions' &&
      httpStatus(error) === 404
    ) {
      const previousYearUrl = url.replace(
        `/${new Date().getFullYear()}/`,
        `/${new Date().getFullYear() - 1}/`
      );
      logger.info(
        { sourceKey, fallbackUrl: previousYearUrl },
        'DILA current year not found, trying previous year...'
      );

      try {
        const fallbackResponse = await lireEnTetes(previousYearUrl);

        currentEtag = fallbackResponse.headers['etag'] || null;
        const lastModHeader = fallbackResponse.headers['last-modified'];
        if (lastModHeader) {
          currentLastModified = new Date(lastModHeader);
          if (isNaN(currentLastModified.getTime())) {
            currentLastModified = null;
          }
        }

        logger.debug(
          { sourceKey, currentEtag, currentLastModified, url: previousYearUrl },
          'Source headers fetched (fallback year)'
        );
      } catch (fallbackError) {
        logger.error(
          { sourceKey, error: errorMessage(fallbackError) },
          'Failed to check source freshness (fallback also failed)'
        );
        return {
          hasChanged: true,
          currentEtag: null,
          currentLastModified: null,
          previousEtag: previousState?.lastEtag || null,
          previousLastModified: previousState?.lastModified || null,
          lastSyncAt: previousState?.lastSyncAt || null,
        };
      }
    } else {
      logger.error(
        { sourceKey, error: errorMessage(error) },
        'Failed to check source freshness'
      );
      // En cas d'erreur, on considère que la source a changé (pour ne pas bloquer)
      return {
        hasChanged: true,
        currentEtag: null,
        currentLastModified: null,
        previousEtag: previousState?.lastEtag || null,
        previousLastModified: previousState?.lastModified || null,
        lastSyncAt: previousState?.lastSyncAt || null,
      };
    }
  }

  // Déterminer si la source a changé
  let hasChanged = true;

  if (previousState) {
    // Priorité à ETag si disponible
    if (currentEtag && previousState.lastEtag) {
      hasChanged = currentEtag !== previousState.lastEtag;
    }
    // Sinon utiliser Last-Modified
    else if (currentLastModified && previousState.lastModified) {
      hasChanged = currentLastModified.getTime() > previousState.lastModified.getTime();
    }
    // Si pas d'info, considérer comme changé
  }

  logger.info(
    {
      sourceKey,
      hasChanged,
      currentEtag,
      previousEtag: previousState?.lastEtag,
      currentLastModified,
      previousLastModified: previousState?.lastModified,
    },
    hasChanged ? 'Source has changed' : 'Source unchanged, skipping sync'
  );

  return {
    hasChanged,
    currentEtag,
    currentLastModified,
    previousEtag: previousState?.lastEtag || null,
    previousLastModified: previousState?.lastModified || null,
    lastSyncAt: previousState?.lastSyncAt || null,
  };
}

/**
 * En-têtes de fraîcheur d'une source, sans télécharger le fichier.
 *
 * Un HEAD partout, sauf sur le portail open data de l'Assemblée : son cache
 * renvoyait l'en-tête de la VEILLE, et le contrôle pouvait conclure « source
 * inchangée » et sauter la synchro. Un paramètre inédit force l'origine, mais
 * celle-ci répond 503 à un HEAD qui en porte un ; on lit donc l'en-tête d'un
 * GET réduit au premier octet (cf. cdn-an.ts).
 */
async function lireEnTetes(url: string) {
  const headers = { 'User-Agent': 'CLAIR-Bot/1.0 (https://github.com/clair)' };
  if (!estOpenDataAN(url)) {
    return axios.head(url, { timeout: 30000, headers });
  }
  return lireEnTetesParGet(urlSansCacheAN(url));
}

/**
 * Met à jour l'état d'une source après un sync réussi
 */
export async function updateSourceState(
  sourceKey: string,
  etag: string | null,
  lastModified: Date | null,
  metadata?: Record<string, unknown>
): Promise<void> {
  const config = SOURCES[sourceKey];
  if (!config) {
    throw new Error(`Unknown source: ${sourceKey}`);
  }

  const { source, dataType, url } = config;
  const now = new Date();

  await prisma.sourceState.upsert({
    where: { source_dataType: { source, dataType } },
    create: {
      source,
      dataType,
      resourceUrl: url,
      lastEtag: etag,
      lastModified,
      lastSyncAt: now,
      lastCheckAt: now,
      metadata: metadata ? (metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
    },
    update: {
      resourceUrl: url,
      lastEtag: etag,
      lastModified,
      lastSyncAt: now,
      lastCheckAt: now,
      metadata: metadata ? (metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
    },
  });

  logger.debug({ sourceKey, etag, lastModified }, 'Source state updated');
}

/**
 * Met à jour uniquement la date de dernière vérification (quand pas de changement)
 */
export async function updateSourceCheckTime(sourceKey: string): Promise<void> {
  const config = SOURCES[sourceKey];
  if (!config) return;

  const { source, dataType } = config;

  await prisma.sourceState.updateMany({
    where: { source, dataType },
    data: { lastCheckAt: new Date() },
  });
}

/**
 * Récupère tous les états des sources
 */
export async function getAllSourceStates(): Promise<
  Array<{
    source: string;
    dataType: string;
    lastSyncAt: Date | null;
    lastModified: Date | null;
  }>
> {
  return prisma.sourceState.findMany({
    select: {
      source: true,
      dataType: true,
      lastSyncAt: true,
      lastModified: true,
    },
    orderBy: { source: 'asc' },
  });
}

/**
 * Vérifie toutes les sources et retourne celles qui ont changé
 */
export async function checkAllSourcesFreshness(): Promise<string[]> {
  const changedSources: string[] = [];

  for (const sourceKey of Object.keys(SOURCES)) {
    try {
      const result = await checkSourceFreshness(sourceKey);
      if (result.hasChanged) {
        changedSources.push(sourceKey);
      }
    } catch (error) {
      logger.error({ sourceKey, error: errorMessage(error) }, 'Error checking source');
      // En cas d'erreur, on inclut la source pour ne pas bloquer
      changedSources.push(sourceKey);
    }
  }

  return changedSources;
}

export default {
  checkSourceFreshness,
  updateSourceState,
  updateSourceCheckTime,
  getAllSourceStates,
  checkAllSourcesFreshness,
  SOURCES,
};
