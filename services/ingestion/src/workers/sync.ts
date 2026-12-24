// =============================================================================
// Ingestion Workers - Synchronisation des données
// Sources: API Assemblée Nationale + Sénat
// =============================================================================

import { empreinte } from '../utils/empreinte';
import { lireRefScrutinAN } from '../utils/chambre-scrutin';
import { PrismaClient, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import pLimit from 'p-limit';
import { AssembleeNationaleDeputesClient, TransformedGroupe, TransformedParlementaire } from '../sources/assemblee-nationale/deputes-client';
import { AssembleeNationaleOrganesClient } from '../sources/assemblee-nationale/organes-client.js';
import { AssembleeNationaleScrutinsClient } from '../sources/assemblee-nationale/scrutins-client';
import { DossiersLegislatifsClient, caducAuSenat, dernierActeDuDossier } from '../sources/assemblee-nationale/dossiers-client';
import { SenatSenateursClient, TransformedSenateur } from '../sources/senat/senateurs-client';
import { SenatScrutinsClient } from '../sources/senat/scrutins-client';
import { DILAInterventionsClient } from '../sources/dila/interventions-client';
import {
  SenatInterventionsClient,
  uidInterventionSenat,
  type TransformedInterventionSenat,
} from '../sources/senat/interventions-client';
import { SenatDossiersClient } from '../sources/senat/dossiers-client';
import { syncSenateursHistoriques } from './senat-histo';
import { completerPhotosSenateurs, verifierPhoto } from './photos-senat';
import { syncPhotosGouvernement, type RapportPhotosGouvernement } from './photos-gouvernement';
import { syncSenatFonctions } from './senat-fonctions';
import { calculerParcoursPetitions, syncPetitions } from './petitions';
import { rapprocherPetitionsTextes } from './petitions-textes';
import { lierApplicationLois, syncApplicationLois } from './application-lois';
import { lierAuditionsGouvernement } from './auditions-gouvernement';
import { syncDeclarationsHatvp } from './declarations-hatvp';
import { syncMandatsLocaux } from './mandats-locaux';
import { syncBilanGouvernement } from './bilan-gouvernement';
import { lierQuestions, syncQuestionsAN, syncQuestionsSenat } from './questions';
import { syncGouvernements } from './gouvernements';
import { libererArchivesAMO30 } from '../sources/assemblee-nationale/amo30-archive';
import { syncSenatDossierCommissions } from './senat-dossier-commissions';
import { logger } from '../utils/logger';
import { choisirFiche, slugLibre } from '../utils/rapprochement-fiche';
import { errorMessage, errorProp, httpStatus } from '../utils/errors';
import { typeSelonOrateur } from '../utils/interventions';
import { dateFinMandatAN } from '../utils/date-fin-mandat-an';
import { asArray, isRecord, readString } from '../utils/json';
import { extractCommissionSaisines } from '../utils/dossier-commissions';
import { cleMotion, dossierMotionSansReferences } from '../utils/motions-censure';
import { classifyNatureScrutin } from '../utils/nature-scrutin';
import { CTE_LEGISLATURES_DOSSIER, CTE_TEXTE_DU_DOSSIER, dossierANClosAvant, dossierValantPour } from '../utils/legislatures-dossier';
import { choisirAmendement, deposeApresLeVote, type CandidatAmendement } from '../utils/amendement-scrutin';
import {
  anneeDeSessionSenat,
  choisirAmendementSenat,
  cleTexteSenat,
  extraireLiensAmendementsSenat,
  memeNumeroAmendement,
} from '../utils/amendement-scrutin-senat';
import { CTE_DOSSIER_DU_TEXTE_SENAT, dossierSenatPossiblePour, texteSenatCouvert } from '../utils/textes-senat-db';
import {
  ecrireTextesSenat,
  effacerLiensSenatHorsDossierDuTexte,
  rattacherAmendementsSenatAuDossierDuTexte,
} from './textes-senat';
import { fusionnerAmendementsSenat } from './amendements-senat-uid';
import { uidCanoniqueAmendement, uneEmissionParAmendement } from '../utils/uid-amendement';
import {
  LEGISLATURE_AN_COURANTE,
  LEGISLATURE_FIN,
  SENAT_SESSION_MIN,
  senatSessionQuotidienDepuis,
  sessionSenatCourante,
  MandatContext,
  deriveMandatContextAN,
  deriveMandatContextSenat,
  dateDerivationAnnuaireSenat,
  isLegislatureCourante,
  mandatContextANDepuisSource,
  senatMandatFinTheorique,
  upsertMandatParlementaire,
} from './mandats';
import { ajouterIdentifiantsConserves, ficheDeLAutreChambre, rattacherDeputeElu } from './changement-chambre';
import { cloreOrganesANHorsMandat, cloturerDeputesSortants } from './mandats-an-sortants';
import { ecrireVotesDuScrutin } from './ecriture-votes';
import { alignerLiens, differencier, tranches } from '../utils/synchro-differentielle';
import { actionRetenue, type ActionCandidate } from '../utils/action-lobby-retenue';
import { typeDeCategorie } from '../sources/hatvp/categories';
import { defautSurDernierExerciceClos, dernierExerciceDeclare, type ExerciceHatvp } from '../sources/hatvp/exercices';
import { mouvementsDuRegistre, refusDuRegistre } from '../sources/hatvp/registre';
import { libelleRetenu } from '../utils/libelle-secteur';
import { dossiersDuJourDeVote, type ScrutinSansDossier } from '../utils/dossier-du-jour-de-vote';
import {
  checkSourceFreshness,
  updateSourceState,
  updateSourceCheckTime,
  SOURCES,
} from '../utils/source-freshness';

const prisma = new PrismaClient();
const anClient = new AssembleeNationaleDeputesClient(17);
const senatClient = new SenatSenateursClient();

// Limiter les requêtes parallèles
// Réduit de 5 à 2 pour éviter les OOM sur les syncs avec gros payloads
const limit = pLimit(2);

// Redirections COMSENAT PO* → SENAT-* commissionId
// Rempli par syncCommissions()/syncSenatCommissions(), consommé par syncDossiers()
const comsenatRedirects = new Map<string, string>();

/**
 * Fenêtre de la moisson nocturne des comptes rendus de commission, en jours.
 *
 * Deux mois : l'Assemblée publie un compte rendu quelques jours à quelques
 * semaines après la réunion, et au-delà il n'en viendra plus. Le rattrapage de
 * l'historique se lance à la main, sans borne.
 */
const FENETRE_COMPTES_RENDUS_COMMISSION_JOURS = 60;

// =============================================================================
// SYNC COMMISSIONS (depuis les organes AMO10)
// =============================================================================

const COMMISSION_CODE_TYPES = [
  'COMPER', 'COMSENAT',
  'CNPE',
  'CNPS', 'COMSPSENAT',
  'CMP',
  'OFFPAR',
  'DELEG', 'DELEGBUREAU', 'DELEGSENAT',
  'MISINFO', 'MISINFOCOM', 'MISINFOPRE',
  'GE', 'GEVI',
  'GA',
  'API',
  'ASSEMBLEE', 'SENAT',
  'COMNL', 'BUREAU', 'CONFPT',
] as const;

/**
 * Un amendement peut être déposé par le Gouvernement ou une commission, qui ne
 * sont pas des parlementaires. Sans ce garde-fou, le repli par nom leur trouve
 * un homonyme : « LE GOUVERNEMENT » a été rattaché au sénateur Alain Le Vern
 * sur 514 amendements.
 */
function estAuteurNonParlementaire(libelle: string | null | undefined): boolean {
  if (!libelle) return false;
  return /^\s*(le\s+)?gouvernement\b|^\s*(la\s+)?commission\b|^\s*(m\.\s+)?le\s+rapporteur\b/i
    .test(libelle.trim());
}

function slugifyCommission(nom: string, chambre: string): string {
  const base = nom
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .substring(0, 70);
  return `${chambre}-${base}`;
}

/**
 * Scrutin dont le smart-sync entretient les candidatures.
 *
 * Une constante et non une option : tant qu'une seule élection est en cours,
 * la rendre configurable inviterait à se tromper de valeur une nuit sans que
 * rien ne le signale — l'ingestion aligne l'intégralité du périmètre qu'on
 * lui nomme sur le fichier, et supprime ce qu'il ne contient pas.
 */
const SCRUTIN_CANDIDATURES = 'senatoriales-2026';

export async function syncCommissions(): Promise<{ created: number; updated: number; mandatsLinked: number }> {
  logger.info('Starting commissions sync (from AMO30 organes historiques)...');

  // AMO30: tous les organes historiques (actifs + clos) — couvre AN + 52 Sénat
  const organesClient = new AssembleeNationaleOrganesClient();
  const amo30Organes = await organesClient.getOrganes();

  // AMO10 (via anClient): nécessaire uniquement pour la map PM→PO des mandats actifs
  const { mandateRefs: pmToPo } = await anClient.getOrganesAndMandateRefs();

  let created = 0;
  let updated = 0;

  logger.info({ total: amo30Organes.length }, 'AMO30 organes found (all types)');

  // Load existing commissions for slug collision avoidance AND COMSENAT dedup
  const existingCommissions = await prisma.commission.findMany({
    select: { slug: true, uid: true, id: true, nom: true, chambre: true, type: true },
  });
  const usedSlugs = new Set(existingCommissions.map((c) => c.slug));

  // Build SENAT-* permanente lookup for COMSENAT dedup (by normalized name)
  const nameNormalize = (s: string) =>
    s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const senatPermByName = new Map<string, string>();
  for (const c of existingCommissions) {
    if (c.uid.startsWith('SENAT-') && c.chambre === 'senat' && c.type === 'permanente') {
      senatPermByName.set(nameNormalize(c.nom), c.id);
    }
  }

  // Track counts by type for logging
  const countsByType: Record<string, { created: number; updated: number; redirected: number }> = {};

  for (const organe of amo30Organes) {
    const type = organe.type;
    if (!countsByType[type]) countsByType[type] = { created: 0, updated: 0, redirected: 0 };

    // COMSENAT: si une commission SENAT-* équivalente existe, ne pas créer de doublon PO*
    if (organe.codeType === 'COMSENAT') {
      const existingPo = await prisma.commission.findUnique({ where: { uid: organe.uid } });
      const matchingSenatId = senatPermByName.get(nameNormalize(organe.libelle));
      if (matchingSenatId && !existingPo) {
        comsenatRedirects.set(organe.uid, matchingSenatId);
        countsByType[type].redirected++;
        continue;
      }
    }

    // Generate unique slug with collision handling
    let slug = slugifyCommission(organe.libelle, organe.chambre);
    const existing = await prisma.commission.findUnique({ where: { uid: organe.uid } });

    // Only generate new slug if creating (to avoid slug drift on updates)
    if (!existing) {
      if (usedSlugs.has(slug)) {
        let counter = 1;
        while (usedSlugs.has(`${slug}-${counter}`)) counter++;
        slug = `${slug}-${counter}`;
      }
      usedSlugs.add(slug);
    } else {
      slug = existing.slug; // preserve existing slug on update
      usedSlugs.add(slug);
    }

    const data = {
      uid: organe.uid,
      organeRef: organe.uid,
      slug,
      chambre: organe.chambre,
      type,
      nom: organe.libelle,
      nomCourt: organe.libelleAbrev || organe.libelleAbrege || null,
      dateDebut: organe.dateDebut,
      dateFin: organe.dateFin,
      actif: organe.actif,
    };

    if (existing) {
      await prisma.commission.update({ where: { id: existing.id }, data });
      updated++;
      countsByType[type].updated++;
    } else {
      await prisma.commission.create({ data });
      created++;
      countsByType[type].created++;
    }
  }

  logger.info({ created, updated, byType: countsByType }, 'AMO30 commissions upserted');

  // Compléter le Sénat via l'API Sénat (AMO30 ne couvre qu'une fraction des commissions Sénat)
  await syncSenatCommissions();

  // Link existing Mandats to Commissions
  // Step 1: Build PM→PO mapping from AMO10 to get organeRef for existing mandats
  let mandatsLinked = 0;
  const commissions = await prisma.commission.findMany({
    select: { id: true, uid: true, nom: true, nomCourt: true },
  });
  const commissionByUid = new Map<string, string>(commissions.map((c) => [c.uid, c.id]));

  // Also build name-based lookup as fallback
  const normalize = (s: string) =>
    s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const commissionByName = new Map<string, string>();
  for (const c of commissions) {
    commissionByName.set(normalize(c.nom), c.id);
    if (c.nomCourt) commissionByName.set(normalize(c.nomCourt), c.id);
  }

  // Step 2: Find mandats that need linking (no commissionId yet) or organeRef backfill
  // (pmToPo already built from the single AMO10 download above)
  const mandatsToProcess = await prisma.mandat.findMany({
    where: {
      OR: [
        // Either no commissionId linked yet
        { commissionId: null, typeOrgane: { in: Array.from(COMMISSION_CODE_TYPES) } },
        // Or missing organeRef (backfill needed)
        { organeRef: null, typeOrgane: { in: Array.from(COMMISSION_CODE_TYPES) } },
      ],
    },
    select: { id: true, sourceUid: true, institution: true, organeRef: true },
  });

  for (const mandat of mandatsToProcess) {
    let commissionId: string | null = null;
    let organeRef: string | null = null;

    // Use already stored organeRef directly if available (most reliable path)
    if (mandat.organeRef) {
      organeRef = mandat.organeRef;
      commissionId = commissionByUid.get(organeRef) || null;
    }

    // Fallback: PM→PO mapping from AMO10 (covers mandats created without organeRef)
    if (!commissionId && mandat.sourceUid && pmToPo.has(mandat.sourceUid)) {
      organeRef = pmToPo.get(mandat.sourceUid)!;
      commissionId = commissionByUid.get(organeRef) || null;
    }

    // Fallback: name-based matching (for CNPE/CNPS which have specific institution names)
    if (!commissionId && mandat.institution) {
      const normalized = normalize(mandat.institution);
      commissionId = commissionByName.get(normalized) || null;
      if (!commissionId) {
        for (const [name, id] of commissionByName) {
          if (normalized.includes(name) || name.includes(normalized)) {
            commissionId = id;
            break;
          }
        }
      }
    }

    const updateData: { commissionId?: string; organeRef?: string } = {};
    if (commissionId) updateData.commissionId = commissionId;
    if (organeRef) updateData.organeRef = organeRef;

    if (Object.keys(updateData).length > 0) {
      await prisma.mandat.update({ where: { id: mandat.id }, data: updateData });
      if (commissionId) mandatsLinked++;
    }
  }

  // Re-backfill all AN députés' mandats with fresh commission map.
  // Critical for cases where syncDeputes() updated sourceData but crashed before backfill ran.
  const backfilled = await backfillCommissionMandats(commissionByUid);
  logger.info({ created, updated, mandatsLinked, backfilled }, 'Commissions sync completed');
  return { created, updated, mandatsLinked };
}

// =============================================================================
// SYNC RÉUNIONS (depuis Agenda.json.zip)
// =============================================================================

export async function syncReunions(options: { limit?: number } = {}): Promise<{
  created: number;
  updated: number;
  participantsLinked: number;
}> {
  const { AssembleeNationaleReunionsClient } = await import('../sources/assemblee-nationale/reunions-client.js');

  logger.info({ limit: options.limit }, 'Starting reunions sync...');

  const reunionsClient = new AssembleeNationaleReunionsClient(17);
  const reunions = await reunionsClient.getReunions(options.limit);

  // Load commissions for organeReuniRef → commissionId mapping
  const commissions = await prisma.commission.findMany({ select: { id: true, uid: true } });
  const commissionByUid = new Map(commissions.map((c) => [c.uid, c.id]));

  // Load parlementaires for acteurRef → parlementaireId mapping
  const parlementaires = await prisma.parlementaire.findMany({
    where: { chambre: 'assemblee' },
    select: { id: true, sourceId: true },
  });
  const parlementaireByRef = new Map<string, string>();
  for (const p of parlementaires) {
    if (p.sourceId) parlementaireByRef.set(p.sourceId, p.id);
  }
  await ajouterIdentifiantsConserves(prisma, 'assemblee', parlementaireByRef);

  let created = 0;
  let updated = 0;
  let participantsLinked = 0;

  const batchSize = 100;
  for (let i = 0; i < reunions.length; i += batchSize) {
    const batch = reunions.slice(i, i + batchSize);

    for (const r of batch) {
      try {
        const commissionId = r.organeReuniRef ? (commissionByUid.get(r.organeReuniRef) || null) : null;

        const reunionData = {
          uid: r.uid,
          type: r.type,
          dateDebut: r.dateDebut,
          dateFin: r.dateFin,
          lieu: r.lieu,
          etat: r.etat,
          odjResume: r.odjResume,
          odjComplet: r.odjComplet,
          captationVideo: r.captationVideo,
          ouvertePresse: r.ouvertePresse,
          compteRenduRef: r.compteRenduRef,
          organeRef: r.organeReuniRef || null,
          commissionId,
        };

        const existing = await prisma.reunion.findUnique({ where: { uid: r.uid } });

        let reunionId: string;
        if (existing) {
          await prisma.reunion.update({ where: { id: existing.id }, data: reunionData });
          reunionId = existing.id;
          updated++;
        } else {
          const createdReunion = await prisma.reunion.create({ data: reunionData });
          reunionId = createdReunion.id;
          created++;
        }

        // Dedup: when a RUSN (Sénat séance from AN archive) arrives, replace matching SENAT_AGENDA_* entry
        if (r.uid.startsWith('RUSN')) {
          const reunionDate = new Date(reunionData.dateDebut);
          const marginMs = 60 * 60 * 1000; // ±1h window

          const deleted = await prisma.reunion.deleteMany({
            where: {
              uid: { startsWith: 'SENAT_AGENDA_' },
              type: 'seance',
              dateDebut: {
                gte: new Date(reunionDate.getTime() - marginMs),
                lt: new Date(reunionDate.getTime() + marginMs),
              },
            },
          });
          if (deleted.count > 0) {
            logger.info({ rusnUid: r.uid, deletedAgenda: deleted.count }, 'Replaced SENAT_AGENDA entries with RUSN');
          }
        }

        // Sync participants — skip for past meetings that already exist (participants are final)
        const isPastAndExisting = existing && reunionData.dateDebut < new Date();
        if (r.participants.length > 0 && !isPastAndExisting) {
          const seen = new Set<string>();
          const participantRecords: Array<{ reunionId: string; parlementaireId: string; presence: string }> = [];
          for (const p of r.participants) {
            const parlementaireId = parlementaireByRef.get(p.acteurRef);
            if (!parlementaireId || seen.has(parlementaireId)) continue;
            seen.add(parlementaireId);
            participantRecords.push({ reunionId, parlementaireId, presence: p.presence });
          }

          if (participantRecords.length > 0) {
            // Par différence : un participant garde son identifiant d'une
            // lecture à l'autre, seule sa présence est mise à jour.
            await prisma.$transaction(async (tx) => {
              const existants = await tx.reunionParticipant.findMany({
                where: { reunionId },
                select: { id: true, parlementaireId: true, presence: true },
              });
              const d = differencier(
                existants,
                participantRecords,
                { existant: (p) => p.parlementaireId, voulu: (p) => p.parlementaireId },
                ['presence'],
              );
              if (d.aSupprimer.length > 0) {
                await tx.reunionParticipant.deleteMany({ where: { id: { in: d.aSupprimer.map((p) => p.id) } } });
              }
              for (const { existant, voulu } of d.aModifier) {
                await tx.reunionParticipant.update({ where: { id: existant.id }, data: { presence: voulu.presence } });
              }
              if (d.aCreer.length > 0) {
                await tx.reunionParticipant.createMany({ data: d.aCreer });
              }
            });
            participantsLinked += participantRecords.length;
          }
        }
      } catch (error) {
        logger.warn({ uid: r.uid, error: errorMessage(error) }, 'Error syncing reunion');
      }
    }

    if ((i + batchSize) % 1000 === 0 || i + batchSize >= reunions.length) {
      logger.info(
        { processed: Math.min(i + batchSize, reunions.length), total: reunions.length, created, updated },
        'Reunions sync progress',
      );
    }
  }

  logger.info({ created, updated, participantsLinked, total: reunions.length }, 'Reunions sync completed');
  return { created, updated, participantsLinked };
}

// =============================================================================
// SYNC GROUPES POLITIQUES (via API Assemblée Nationale)
// =============================================================================

export async function syncGroupes(): Promise<{ created: number; updated: number }> {
  logger.info('Starting groupes sync (from Assemblée Nationale API)...');

  const { groupes } = await anClient.getDeputes();
  let created = 0;
  let updated = 0;

  // Groupes AN → législature courante (la boucle multi-législatures arrive en 1c).
  const legislature = LEGISLATURE_AN_COURANTE;

  for (const g of groupes) {
    const data: Prisma.GroupePolitiqueCreateInput = {
      slug: g.slug,
      chambre: g.chambre,
      nom: g.nom,
      nomComplet: g.nomComplet,
      couleur: g.couleur,
      position: g.position || 'centre',
      ordre: 0,
      actif: true,
      legislature,
      sourceId: g.uid,
    };

    // Match par (slug, chambre, législature) : un même sigle existe sur plusieurs
    // législatures avec des uid d'organe distincts → ne pas écraser entre législatures.
    const existing = await prisma.groupePolitique.findFirst({
      where: { OR: [{ sourceId: g.uid }, { slug: g.slug, chambre: g.chambre, legislature }] },
      select: { id: true },
    });

    if (existing) {
      // Le slug est l'URL publique du groupe : il est posé à la création et n'est
      // plus retouché. Réécrit ici, il suivait `libelleAbrev` de la source, et un
      // simple changement de sigle en amont tuait /groupes/assemblee/<slug> au
      // matin, sans redirection.
      const { slug: _slug, ...sansSlug } = data;
      await prisma.groupePolitique.update({
        where: { id: existing.id },
        data: sansSlug,
      });
      updated++;
    } else {
      await prisma.groupePolitique.create({ data });
      created++;
    }
  }

  logger.info({ created, updated }, 'Groupes sync completed');
  return { created, updated };
}



// =============================================================================
// HELPERS - Mandats commission sync
// =============================================================================

/**
 * Extract commission-type mandats from AN acteur sourceData and upsert them.
 * Also sets commissionId if the organeRef is already in organeRefToCommissionId.
 */
async function syncMandatsFromSourceData(
  parlementaireId: string,
  sourceData: unknown,
  organeRefToCommissionId: Map<string, string>
): Promise<number> {
  if (!sourceData || typeof sourceData !== 'object') return 0;

  const data = sourceData as Record<string, unknown>;
  const mandatsRaw = isRecord(data.mandats) ? data.mandats.mandat : undefined;
  if (!mandatsRaw) return 0;

  const mandats = Array.isArray(mandatsRaw) ? mandatsRaw : [mandatsRaw];
  const activeSourceUids: string[] = [];
  let count = 0;

  for (const m of mandats) {
    if (!m?.uid || !m?.typeOrgane) continue;
    if (!COMMISSION_CODE_TYPES.includes(m.typeOrgane as (typeof COMMISSION_CODE_TYPES)[number])) continue;

    const organeRefRaw = m.organes?.organeRef;
    const organeRef: string | undefined = Array.isArray(organeRefRaw)
      ? (organeRefRaw[0] || undefined)
      : (organeRefRaw || undefined);
    const commissionId: string | undefined = organeRef
      ? (organeRefToCommissionId.get(organeRef) || undefined)
      : undefined;
    const newDateDebut = m.dateDebut ? new Date(m.dateDebut) : new Date();
    const qualite: string | null = m.infosQualite?.libQualite || null;
    const dateFin = dateFinMandatAN({ typeOrgane: m.typeOrgane, qualite, dateDebut: m.dateDebut || null, dateFin: m.dateFin || null });

    await prisma.mandat.upsert({
      where: { sourceUid: m.uid },
      update: {
        typeOrgane: m.typeOrgane,
        qualite,
        dateDebut: newDateDebut,
        dateFin: dateFin ? new Date(dateFin) : null,
        organeRef: organeRef || null,
        commissionId: commissionId || null,
      },
      create: {
        id: randomUUID(),
        parlementaireId,
        typeOrgane: m.typeOrgane,
        qualite,
        dateDebut: newDateDebut,
        dateFin: dateFin ? new Date(dateFin) : null,
        sourceUid: m.uid,
        organeRef: organeRef || null,
        commissionId: commissionId || null,
      },
    });
    activeSourceUids.push(m.uid);
    count++;
  }

  // Mark stale mandats as ended (date_fin = now) instead of deleting — preserves history.
  // Only marks active ones (dateFin: null) that are no longer in AMO10.
  if (activeSourceUids.length > 0) {
    await prisma.mandat.updateMany({
      where: {
        parlementaireId,
        typeOrgane: { in: Array.from(COMMISSION_CODE_TYPES) },
        sourceUid: { notIn: activeSourceUids, startsWith: 'PM' },
        dateFin: null,
      },
      data: { dateFin: new Date() },
    });
  }

  return count;
}

/**
 * Sync commission mandats for AN députés EN EXERCICE from their stored sourceData (AMO10).
 * Runs on every sync to keep PM IDs fresh (deputies get reassigned to different commissions).
 *
 * Les anciens députés sont exclus : leur `sourceData` est l'instantané de l'AMO10
 * du temps où ils siégeaient, où leurs mandats d'organe n'ont pas de fin. Le
 * repasser chaque nuit rouvrait ces mandats (9 885 au 8 octobre 2026).
 */
async function backfillCommissionMandats(
  organeRefToCommissionId: Map<string, string>
): Promise<number> {
  const deputes = await prisma.parlementaire.findMany({
    where: {
      chambre: 'assemblee',
      actif: true,
      sourceData: { not: Prisma.JsonNull },
    },
    select: { id: true, sourceData: true },
  });

  let total = 0;
  for (const p of deputes) {
    const count = await syncMandatsFromSourceData(p.id, p.sourceData, organeRefToCommissionId);
    total += count;
  }

  return total;
}

// =============================================================================
// SYNC PARLEMENTAIRES AN (via API Assemblée Nationale)
// =============================================================================

export async function syncDeputes(
  fullSync: boolean = false,
  legislature: number = LEGISLATURE_AN_COURANTE,
): Promise<{ created: number; updated: number }> {
  const ctxLegislature = legislature;
  const isCurrent = isLegislatureCourante(ctxLegislature);
  logger.info({ fullSync, legislature: ctxLegislature, isCurrent }, 'Starting parlementaires AN sync (from Assemblée Nationale API)...');

  // Réutilise le singleton pour la législature courante ; sinon client dédié en mode
  // historique (dataset AMO30 « tous acteurs/mandats », mandats terminés acceptés).
  const client = isCurrent
    ? anClient
    : new AssembleeNationaleDeputesClient(ctxLegislature, { historical: true, groupesSansPeriode: true });
  const { deputes: parlementaires, groupes } = await client.getDeputes();

  // D'abord synchroniser les groupes (AN → législature courante en 1b).
  await creerGroupesAN(groupes, ctxLegislature);

  // Récupérer les maps pour les relations (groupes AN uniquement)
  const groupeMap = await carteGroupesAN();

  const circosDb = await prisma.circonscription.findMany({
    where: { type: 'legislative' },
  });
  const circoMap = new Map(circosDb.map((c) => [`${c.departement}-${c.numero}`, c.id]));

  // Construire le mapping organeRef→commissionId (depuis commissions déjà en DB)
  const commissionsDb = await prisma.commission.findMany({ select: { id: true, uid: true } });
  const organeRefToCommissionId = new Map<string, string>(commissionsDb.map((c) => [c.uid, c.id]));

  let created = 0;
  let updated = 0;
  let mandatsCreated = 0;

  // Contexte de mandat de la législature ingérée.
  const ctx = deriveMandatContextAN(ctxLegislature);

  // Process en parallèle avec limite
  const results = await Promise.all(
    parlementaires.map((p) =>
      limit(async () => {
        try {
          return await syncSingleParlementaireAN(
            p,
            groupeMap,
            circoMap,
            ctx,
            isCurrent ? 'courante' : 'historique',
          );
        } catch (error) {
          logger.error({ slug: p.slug, error: errorMessage(error) }, 'Error syncing parlementaire');
          return null;
        }
      })
    )
  );

  for (const result of results) {
    if (!result) continue;
    if (result.person === 'created') created++;
    if (result.person === 'updated') updated++;
    if (result.mandatCreated) mandatsCreated++;
  }

  // Sortants + backfill commissions : uniquement pour la législature courante.
  // Rejouer ces passes pour une législature historique désactiverait à tort des
  // personnes du mandat courant / produirait des mandats de commission incohérents.
  let sortants = 0;
  let periodesCloses: { fiches: number; mandatsCrees: number; echecs: number } | null = null;
  if (isCurrent) {
    // AMO10 ne liste QUE les députés en exercice : un partant (ministre, démission,
    // décès, élection au Sénat) disparaît de la source sans date de fin → passe
    // sortants, puis fermeture des mandats d'organe qui survivraient à son mandat.
    const decisions = await cloturerDeputesSortants(prisma, parlementaires.map((p) => p.uid), {
      finLegislature: LEGISLATURE_FIN[LEGISLATURE_AN_COURANTE],
    });
    sortants = decisions.length;

    // Les députés partis et les périodes closes de la législature courante, que
    // l'AMO10 (en exercice seulement) ne donne pas. Sans cette passe, un député
    // parti avant le chargement de la législature n'avait aucun mandat de la 17e
    // (21 fiches en prod le 28/11/2026, dont Mathieu Lefèvre et ses 874 votes),
    // et 21 députés passés n'avaient même pas de fiche. Après la clôture des
    // sortants, qu'elle précise par la vraie date de fin ; avant la fermeture
    // des mandats d'organe, qui s'appuie sur les mandats de député.
    periodesCloses = await syncPeriodesClosesAN(ctxLegislature, ctx, circoMap);

    logger.info('Backfilling commission mandats for existing deputes...');
    const backfilled = await backfillCommissionMandats(organeRefToCommissionId);
    logger.info({ backfilled }, 'Commission mandats backfill completed');

    // En dernier : rien après ne doit rouvrir ce qu'elle ferme.
    await cloreOrganesANHorsMandat(prisma);
  }

  logger.info(
    { created, updated, mandatsCreated, sortants, periodesCloses, legislature: ctxLegislature, total: parlementaires.length },
    'Parlementaires AN sync completed',
  );
  return { created, updated };
}

/** Les groupes AN de la source absents de la base, créés pour la législature lue. */
async function creerGroupesAN(groupes: readonly TransformedGroupe[], legislature: number): Promise<void> {
  for (const g of groupes) {
    const existing = await prisma.groupePolitique.findFirst({
      where: {
        OR: [
          { sourceId: g.uid },
          { slug: g.slug, chambre: g.chambre, legislature },
        ],
      },
      select: { id: true },
    });

    if (!existing) {
      await prisma.groupePolitique.create({
        data: {
          slug: g.slug,
          chambre: g.chambre,
          nom: g.nom,
          nomComplet: g.nomComplet,
          couleur: g.couleur,
          position: g.position || 'centre',
          ordre: 0,
          // Inactif : groupe d'aucune période (cf. groupesSansPeriode), nommé
          // par la ventilation des scrutins mais absent des listes.
          actif: g.actif ?? true,
          legislature,
          sourceId: g.uid,
        },
      });
    }
  }
}

/** Les groupes AN par uid de la source, slug et nom. */
async function carteGroupesAN(): Promise<Map<string, string>> {
  const groupesDb = await prisma.groupePolitique.findMany({
    where: { chambre: 'assemblee' },
  });
  const groupeMap = new Map<string, string>();
  for (const g of groupesDb) {
    if (g.sourceId) groupeMap.set(g.sourceId, g.id);
    groupeMap.set(g.slug, g.id);
    groupeMap.set(g.nom, g.id);
  }
  return groupeMap;
}

/**
 * Passe historique de la législature courante (AMO30) : les périodes closes de
 * chaque député, et la fiche, inactive, de ceux qui n'en ont pas. N'écrit ni la
 * période en cours ni les champs affichés d'une fiche active (cf.
 * `syncSingleParlementaireAN`). Un échec est journalisé en erreur sans bloquer la
 * synchro des députés en exercice ; `check-quality` le voit
 * (`deputes_votants_sans_mandat`).
 */
async function syncPeriodesClosesAN(
  legislature: number,
  ctx: MandatContext,
  circoMap: Map<string, string>,
): Promise<{ fiches: number; mandatsCrees: number; echecs: number } | null> {
  try {
    const { deputes, groupes } = await new AssembleeNationaleDeputesClient(legislature, { historical: true }).getDeputes();
    // Un groupe dissous en cours de législature n'est plus dans l'AMO10.
    await creerGroupesAN(groupes, legislature);
    const groupeMap = await carteGroupesAN();
    let fiches = 0;
    let mandatsCrees = 0;
    let echecs = 0;
    const resultats = await Promise.all(
      deputes.map((p) =>
        limit(async () => {
          try {
            return await syncSingleParlementaireAN(p, groupeMap, circoMap, ctx, 'historique');
          } catch (error) {
            logger.error({ slug: p.slug, error: errorMessage(error) }, 'Période close AN non écrite');
            echecs++;
            return null;
          }
        }),
      ),
    );
    for (const r of resultats) {
      if (r?.person === 'created') fiches++;
      if (r?.mandatCreated) mandatsCrees++;
    }
    logger.info({ legislature, deputes: deputes.length, fiches, mandatsCrees, echecs }, 'Périodes closes AN synchronisées');
    return { fiches, mandatsCrees, echecs };
  } catch (error) {
    logger.error({ legislature, error: errorMessage(error) }, 'Périodes closes AN : AMO30 illisible, passe sautée');
    return null;
  }
}

// =============================================================================
// SYNC SÉNATEURS
// =============================================================================

async function syncSingleParlementaireAN(
  p: TransformedParlementaire,
  groupeMap: Map<string, string>,
  circoMap: Map<string, string>,
  ctx: MandatContext,
  passe: PasseDeputes = 'courante',
): Promise<{ person: 'created' | 'updated'; mandatCreated: boolean } | null> {
  // La passe courante (AMO10, députés en exercice) alimente la table
  // `parlementaires` (groupe/circo/actif affichés). Une passe historique (AMO30,
  // législature close ou députés partis de la législature courante) ne doit PAS
  // écraser ces champs : l'identité (PA uid) est stable entre législatures → un
  // re-run du 16e retrouverait la personne et écraserait son groupe/circo du 17e
  // (bug d'écrasement). On n'écrit alors que la bio stable + les mandats.
  const isCurrent = passe === 'courante' && ctx.legislature != null && isLegislatureCourante(ctx.legislature);

  // Trouver le groupe par sourceId (uid AN) ou sigle
  let groupeId: string | undefined;
  if (p.groupeRef) {
    groupeId = groupeMap.get(p.groupeRef);
  }
  if (!groupeId && p.groupeSigle) {
    groupeId = groupeMap.get(p.groupeSigle);
  }

  // Trouver ou créer la circonscription
  const circonscriptionDe = async (departement: string | null, numCirco: number | null): Promise<string | undefined> => {
    if (!departement || !numCirco) return undefined;
    const circoKey = `${departement}-${numCirco}`;
    const connue = circoMap.get(circoKey);
    if (connue) return connue;
    const newCirco = await prisma.circonscription.create({
      data: {
        departement,
        numero: numCirco,
        nom: `${departement} - Circonscription ${numCirco}`,
        type: 'legislative',
      },
    });
    circoMap.set(circoKey, newCirco.id);
    return newCirco.id;
  };
  const circonscriptionId = await circonscriptionDe(p.departement, p.numCirco);

  // Champs de bio « identité » (stables entre législatures).
  const bioData = {
    chambre: p.chambre,
    nom: p.nom,
    prenom: p.prenom,
    sexe: p.sexe,
    dateNaissance: p.dateNaissance,
    lieuNaissance: p.lieuNaissance,
    profession: p.profession,
    photoUrl: p.photoUrl,
    twitter: p.twitter,
    facebook: p.facebook,
    email: p.email,
    sourceId: p.uid,
    sourceData: p.sourceData as object,
  } satisfies Partial<Prisma.ParlementaireUncheckedCreateInput>;

  // Candidats larges, choix strict (utils/rapprochement-fiche) : identifiant
  // d'abord, puis slug ou nom exact dans la même chambre avec la même date de
  // naissance. Le OU sans priorité d'avant pouvait retenir un homonyme et
  // l'écraser (Jean-Louis Masson, député, sur la fiche du sénateur de Moselle).
  const candidats = await prisma.parlementaire.findMany({
    where: {
      OR: [
        { sourceId: p.uid },
        { AND: [{ chambre: p.chambre }, { slug: p.slug }] },
        { AND: [{ chambre: p.chambre }, { prenom: { equals: p.prenom, mode: 'insensitive' } }, { nom: { equals: p.nom, mode: 'insensitive' } }] },
        // Député parti au Sénat : sa fiche porte désormais son matricule, et
        // son identifiant de l'Assemblée est conservé à part.
        { identifiants: { some: { chambre: p.chambre, sourceId: p.uid } } },
      ],
    },
    select: {
      id: true,
      chambre: true,
      sourceId: true,
      slug: true,
      prenom: true,
      nom: true,
      dateNaissance: true,
      actif: true,
      identifiants: { where: { chambre: p.chambre, sourceId: p.uid }, select: { id: true } },
    },
  });
  const existing =
    choisirFiche(
      candidats.map((c) => ({ ...c, identifiantRange: c.identifiants.length > 0 })),
      { uid: p.uid, chambre: p.chambre, slug: p.slug, prenom: p.prenom, nom: p.nom, dateNaissance: p.dateNaissance },
    ) ?? (passe === 'historique' ? await ficheDeLAutreChambreAN(p) : null);

  let personneId: string;
  let person: 'created' | 'updated';

  if (existing && existing.chambre !== p.chambre) {
    // La fiche appartient à l'autre chambre : on n'y réécrit ni l'identité ni
    // la chambre, seulement le mandat de député, plus bas, et l'identifiant de
    // l'Assemblée, que les votes et les amendements rattachent ensuite.
    personneId = existing.id;
    person = 'updated';
    if (!existing.identifiantRange && existing.sourceId !== p.uid) {
      await prisma.parlementaireIdentifiant.upsert({
        where: { chambre_sourceId: { chambre: p.chambre, sourceId: p.uid } },
        create: { personneId, chambre: p.chambre, sourceId: p.uid },
        update: {},
      });
      logger.info({ fiche: existing.slug, identifiant: p.uid }, "Identifiant de l'Assemblée rangé sur la fiche de l'autre chambre");
    }
  } else if (existing && !isCurrent && existing.actif) {
    // Passe historique sur une fiche active (député en exercice, ministre revenu
    // siéger) : la passe courante possède sa bio. Réécrire `sourceData` avec
    // l'AMO30, qui porte TOUS ses mandats d'organe depuis son premier mandat,
    // ferait rouvrir à `backfillCommissionMandats` des commissions quittées
    // depuis longtemps (cf. mandats-an-sortants.ts). Seuls ses mandats s'écrivent.
    personneId = existing.id;
    person = 'updated';
  } else if (existing) {
    // Une personne déjà en base : on rafraîchit toujours la bio. Les champs de mandat
    // courant (groupe/circo/actif) ne sont touchés que par la législature courante.
    //
    // Le slug n'est plus du lot. Recalculé chaque nuit depuis prénom+nom de la
    // source, il faisait de /deputes/<slug> une URL révocable : une correction
    // d'accent ou un nom d'usage ajouté en amont suffisait à la tuer au matin,
    // et rien ne redirige les pages de personnes.
    // Passe historique : pas la photo. Celle d'un ancien député est figée : les
    // adresses tribun/15 mortes ont été vidées à la main le 16/11/2026, qu'une
    // passe historique réécrivait à chaque passage.
    const { photoUrl: _photo, ...bioSansPhoto } = bioData;
    await prisma.parlementaire.update({
      where: { id: existing.id },
      data: isCurrent
        ? {
            ...bioData,
            actif: true,
            groupe: groupeId ? { connect: { id: groupeId } } : { disconnect: true },
            circonscription: circonscriptionId
              ? { connect: { id: circonscriptionId } }
              : undefined,
          }
        : bioSansPhoto,
    });
    personneId = existing.id;
    person = 'updated';
  } else {
    // Création : la législature courante affiche groupe/circo/actif=true ; une
    // personne connue uniquement via une législature historique est créée inactive,
    // avec son dernier groupe/circo connus comme valeur d'affichage par défaut.
    // Slug pris par un homonyme : suffixé de l'identifiant plutôt qu'en échec.
    const slugPris = candidats.some((c) => c.slug === p.slug) ||
      (await prisma.parlementaire.findUnique({ where: { slug: p.slug }, select: { id: true } })) !== null;
    // Une fiche créée par la passe historique (député parti) : l'Assemblée ne
    // publie pas toujours sa photo (tribun/17 en 404 pour un suppléant passé).
    // Vérifiée une fois, à la création ; « erreur » (réseau) la garde, le
    // contrôle `photos_adresses_mortes` la revoit.
    const photoUrl = !isCurrent && p.photoUrl && (await verifierPhoto(p.photoUrl)) === 'absente' ? null : p.photoUrl;
    const created = await prisma.parlementaire.create({
      data: {
        ...bioData,
        photoUrl,
        slug: slugLibre(p.slug, p.uid, slugPris),
        actif: isCurrent,
        groupe: groupeId ? { connect: { id: groupeId } } : undefined,
        circonscription: circonscriptionId ? { connect: { id: circonscriptionId } } : undefined,
      },
    });
    personneId = created.id;
    person = 'created';
  }

  // Une ligne par période de la législature ingérée (groupe/circo de CETTE période),
  // datée par les VRAIES bornes du mandat source quand elles sont disponibles : un
  // député parti en cours de législature ne doit pas être noté « présent sur toute
  // la législature ». La passe historique de la législature courante n'écrit que
  // les périodes closes : la période en cours appartient à la passe courante, qui
  // la ferme quand le député quitte l'AMO10 (cloturerDeputesSortants). L'écrire ici
  // depuis une AMO30 en retard d'un jour la rouvrirait.
  const legislatureCourante = ctx.legislature != null && isLegislatureCourante(ctx.legislature);
  const periodes = p.periodes.filter((per) => !(passe === 'historique' && legislatureCourante && per.dateFin === null));
  let mandatCreated = false;
  for (const per of periodes) {
    const mandatCtx = mandatContextANDepuisSource(ctx, per.dateDebut, per.dateFin);
    const groupePeriode = (per.groupeRef && groupeMap.get(per.groupeRef)) || groupeId;
    const { created } = await upsertMandatParlementaire(prisma, {
      personneId,
      chambre: p.chambre,
      ctx: mandatCtx,
      groupeId: groupePeriode ?? null,
      circonscriptionId: (await circonscriptionDe(per.departement, per.numCirco)) ?? circonscriptionId ?? null,
      commissionPermanente: null,
      mandatUid: per.uid,
    });
    mandatCreated ||= created;
  }

  return { person, mandatCreated };
}

/**
 * La fiche de l'autre chambre d'un député sans fiche à l'Assemblée
 * (`ficheDeLAutreChambre`). Passe historique seulement.
 */
async function ficheDeLAutreChambreAN(p: TransformedParlementaire) {
  const fiche = await ficheDeLAutreChambre(prisma, p);
  return fiche ? { ...fiche, identifiantRange: false } : null;
}

/**
 * `courante` : l'AMO10 (députés en exercice), qui possède les champs affichés de
 * la fiche et la période en cours. `historique` : l'AMO30 d'une législature, qui
 * n'écrit que la bio des fiches inactives et les mandats.
 */
type PasseDeputes = 'courante' | 'historique';

// =============================================================================
// SYNC SÉNATS - CommissionsSenate depuis API Sénat
// =============================================================================

/**
 * Sync Senate commissions from the Senate API data embedded in senateurs.
 * Also backfills organeRef on existing Senate commissions.
 */
export async function syncSenatCommissions(): Promise<{ created: number; updated: number }> {
  // Cleanup: merge PO* (AMO30 COMSENAT) duplicates into SENAT-* canonical entries
  // Match by normalized name since PO* and SENAT-* have different organeRef values
  const allSenatCommissions = await prisma.commission.findMany({
    where: { chambre: 'senat', type: 'permanente' },
    select: { id: true, uid: true, slug: true, nom: true, organeRef: true },
  });
  const nameNorm = (s: string) =>
    s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  const senatEntries = allSenatCommissions.filter(c => c.uid.startsWith('SENAT-'));
  const poEntries = allSenatCommissions.filter(c => c.uid.startsWith('PO'));

  for (const po of poEntries) {
    const poNorm = nameNorm(po.nom);
    const match = senatEntries.find(s => nameNorm(s.nom) === poNorm);
    if (!match) continue;

    // Transfer dossier_commissions, mandats, reunions from PO* → SENAT-*
    const [dcCount, mandatCount, reunionCount] = await Promise.all([
      prisma.dossierCommission.updateMany({ where: { commissionId: po.id }, data: { commissionId: match.id } }),
      prisma.mandat.updateMany({ where: { commissionId: po.id }, data: { commissionId: match.id } }),
      prisma.reunion.updateMany({ where: { commissionId: po.id }, data: { commissionId: match.id } }),
    ]);

    // Copy SEO-friendly slug from PO* if the SENAT-* still has its generated one
    await prisma.$transaction(async (tx) => {
      if (match.slug.startsWith('senat-com-') && po.slug.startsWith('senat-commission-')) {
        await tx.commission.update({ where: { id: po.id }, data: { slug: `tmp-del-${po.uid}` } });
        await tx.commission.update({ where: { id: match.id }, data: { slug: po.slug } });
      }
      await tx.commission.delete({ where: { id: po.id } });
    });
    comsenatRedirects.set(po.uid, match.id);

    logger.info(
      { deletedUid: po.uid, keptUid: match.uid, dossiers: dcCount.count, mandats: mandatCount.count, reunions: reunionCount.count },
      'Merged PO* COMSENAT duplicate into SENAT-* commission',
    );
  }

  // Load all senateurs to extract commission data from sourceData
  const senateurs = await prisma.parlementaire.findMany({
    where: { chambre: 'senat' },
    select: { id: true, sourceData: true },
  });

  // Extract unique commissions from senateurs' organismes
  const commissionData = new Map<string, { code: string; libelle: string }>();
  for (const p of senateurs) {
    const data = p.sourceData as Record<string, unknown> | null;
    if (!data) continue;
    for (const org of asArray(data.organismes)) {
      if (!isRecord(org) || org.type !== 'COMMISSION') continue;
      const code = readString(org, 'code');
      if (!code) continue;
      if (!commissionData.has(code)) {
        commissionData.set(code, { code, libelle: readString(org, 'libelle') ?? '' });
      }
    }
  }

  // Load existing Senate commissions (for matching by organeRef or name)
  const existing = await prisma.commission.findMany({
    where: { chambre: 'senat' },
    select: { id: true, uid: true, organeRef: true, nom: true, nomCourt: true },
  });
  const byOrganeRef = new Map<string, string>();
  const byUid = new Map<string, string>();
  for (const c of existing) {
    if (c.organeRef) byOrganeRef.set(c.organeRef, c.id);
    byUid.set(c.uid, c.id);
  }

  let created = 0;
  let updated = 0;
  const defaultDateDebut = new Date('2017-10-01'); // Start of current Senate term

  for (const [, { code, libelle }] of commissionData) {
    const uid = `SENAT-${code}`;
    const slug = `senat-${code.toLowerCase()}`;
    const data = {
      uid,
      slug,
      chambre: 'senat' as const,
      type: 'permanente',
      nom: libelle,
      organeRef: code,
      dateDebut: defaultDateDebut,
      actif: true,
    };

    // `uid` est la vraie clé unique de la table : il faut la consulter AUSSI.
    // Un organeRef divergent (hérité du merge COMSENAT PO* → SENAT-*) faisait
    // manquer le lookup, partait en `create` et violait la contrainte unique sur
    // `uid` → crash de tout le sync Sénat. Le même écart cassait silencieusement
    // le rattachement sénateur↔commission (map organeRef ≠ `code` de la source).
    const existingId = byOrganeRef.get(code) ?? byUid.get(uid);
    if (existingId) {
      await prisma.commission.update({
        where: { id: existingId },
        data: { organeRef: code },
      });
      updated++;
    } else {
      await prisma.commission.create({ data });
      created++;
    }
  }

  // Backfill organeRef on existing Senate commissions that don't have one yet
  const existingWithoutOrganeRef = existing.filter((c) => !c.organeRef);
  for (const c of existingWithoutOrganeRef) {
    const cNorm = nameNorm(c.nom);
    for (const [code, { libelle }] of commissionData) {
      if (nameNorm(libelle).includes(cNorm) || cNorm.includes(nameNorm(libelle))) {
        await prisma.commission.update({ where: { id: c.id }, data: { organeRef: code } });
        updated++;
        break;
      }
    }
  }

  logger.info({ created, updated, commissions: commissionData.size }, 'Senat commissions sync completed');
  return { created, updated };
}

// =============================================================================
// SYNC SÉNATEURS (via API Sénat)
// =============================================================================

export async function syncSenateurs(fullSync: boolean = false): Promise<{ created: number; updated: number }> {
  logger.info({ fullSync }, 'Starting sénateurs sync (from Sénat API)...');

  const { senateurs, groupes } = await senatClient.getSenateurs();

  // D'abord synchroniser les groupes du Sénat.
  //
  // Les libellés sont rafraîchis à chaque passage. Sans ça, une ligne créée une
  // fois restait figée : les neuf groupes du Sénat n'avaient plus bougé depuis
  // leur création, et un renommage de groupe ne serait jamais remonté.
  for (const g of groupes) {
    const existing = await prisma.groupePolitique.findFirst({
      where: { OR: [{ sourceId: g.uid }, { AND: [{ slug: g.slug }, { chambre: g.chambre }] }] },
      select: { id: true, couleur: true },
    });

    if (existing) {
      await prisma.groupePolitique.update({
        where: { id: existing.id },
        data: {
          nom: g.nom,
          // Même garde que `couleur` plus bas, et pour la même raison : la
          // source ne garantit pas `libelleCourt`. Une nuit où elle l'omet
          // suffirait à vider `nom_court` des neuf groupes — et tout le site
          // réafficherait les codes bruts (UMP, LREM, CRC) à la place des
          // libellés d'usage, puisque l'affichage repose sur ce champ.
          ...(g.nomCourt ? { nomCourt: g.nomCourt } : {}),
          nomComplet: g.nomComplet,
          position: g.position || 'centre',
          ordre: g.ordre,
          // `getGroupeColor` est indexée sur des codes modernes (LR, RDPI, INDEP)
          // que la source ne renvoie pas : elle rend null pour les neuf groupes.
          // Écraser sans garde effacerait les couleurs déjà en base.
          ...(g.couleur ? { couleur: g.couleur } : {}),
          // Un groupe que la source republie redevient actif (voir plus bas).
          actif: true,
        },
      });
      continue;
    }

    await prisma.groupePolitique.create({
      data: {
        slug: g.slug,
        chambre: g.chambre,
        nom: g.nom,
        nomCourt: g.nomCourt,
        nomComplet: g.nomComplet,
        couleur: g.couleur,
        position: g.position || 'centre',
        ordre: g.ordre,
        actif: true,
        sourceId: g.uid,
      },
    });
  }

  // Récupérer les maps pour les relations (groupes Sénat uniquement)
  const groupesDb = await prisma.groupePolitique.findMany({
    where: { chambre: 'senat' },
  });
  const groupeMap = new Map<string, string>();
  for (const g of groupesDb) {
    if (g.sourceId) groupeMap.set(g.sourceId, g.id);
    groupeMap.set(g.slug, g.id);
    groupeMap.set(g.nom, g.id);
  }

  // Récupérer les circonscriptions sénatoriales
  const circosDb = await prisma.circonscription.findMany({
    where: { type: 'senatoriale' },
  });
  const circoMap = new Map(circosDb.map((c) => [c.departement, c.id]));

  // Les commissions elles-mêmes (table `commissions`). Les appartenances et les
  // fonctions des sénateurs viennent du dump export_sens (`senat-fonctions.ts`),
  // datées : l'annuaire du jour, gardé dans `source_data`, n'en est plus que le
  // contrôle.
  await syncSenatCommissions();

  let created = 0;
  let updated = 0;
  let mandatsCreated = 0;

  const maintenant = new Date();
  const derivation = dateDerivationAnnuaireSenat(maintenant, await annuaireSenatRenouvele(senateurs, maintenant));
  if (derivation.getTime() !== maintenant.getTime()) {
    logger.warn(
      { derivation: derivation.toISOString() },
      "Annuaire du Sénat pas encore renouvelé : mandature dérivée à la veille du renouvellement",
    );
  }

  // Process en parallèle avec limite
  const results = await Promise.all(
    senateurs.map((s) =>
      limit(async () => {
        try {
          return await syncSingleSenateur(s, groupeMap, circoMap, derivation);
        } catch (error) {
          logger.error({ slug: s.slug, error: errorMessage(error) }, 'Error syncing sénateur');
          return null;
        }
      })
    )
  );

  for (const result of results) {
    if (!result) continue;
    if (result.person === 'created') created++;
    if (result.person === 'updated') updated++;
    if (result.mandatCreated) mandatsCreated++;
  }

  const sortants = await cloturerSenateursSortants(senateurs.map((s) => s.uid));

  // Un groupe que la source ne publie plus et qui ne porte plus aucun mandat ne
  // vit plus que dans la liste des groupes. C'est le pseudo-groupe « AUCUN »
  // (« Nouveaux Sénateurs ») une fois les groupes constitués après un
  // renouvellement : resté actif, il s'affichait vide parmi les groupes du Sénat.
  // Un groupe dissous qui garde des mandats reste actif : les vues par session
  // le comptent encore.
  const { count: groupesDesactives } = await prisma.groupePolitique.updateMany({
    where: {
      chambre: 'senat',
      actif: true,
      sourceId: { notIn: groupes.map((g) => g.uid) },
      mandatsParlementaires: { none: {} },
    },
    data: { actif: false },
  });

  logger.info(
    { created, updated, mandatsCreated, sortants, groupesDesactives, total: senateurs.length },
    'Sénateurs sync completed',
  );
  return { created, updated };
}

/**
 * L'annuaire reçu reflète-t-il le dernier renouvellement ? Voir
 * `dateDerivationAnnuaireSenat`. Oui dès qu'il contient une personne qui n'est
 * pas sénateur en exercice chez nous, ou qu'un mandat de la mandature de
 * l'année est déjà ouvert (le renouvellement a été constaté par un run passé).
 */
async function annuaireSenatRenouvele(senateurs: TransformedSenateur[], maintenant: Date): Promise<boolean> {
  const dejaOuvert = await prisma.mandatParlementaire.count({
    where: { chambre: 'senat', dateFin: null, mandature: maintenant.getUTCFullYear() },
  });
  if (dejaOuvert > 0) return true;

  const enExercice = await prisma.parlementaire.findMany({
    where: { chambre: 'senat', actif: true },
    select: { sourceId: true },
  });
  const connus = new Set(enExercice.map((p) => p.sourceId));
  return senateurs.some((s) => !connus.has(s.uid));
}

/** Effectif plancher attendu du Sénat (348 sièges). En dessous, on considère le
 *  fetch source comme dégradé et on REFUSE de désactiver qui que ce soit. */
const SENAT_EFFECTIF_MIN = 300;

/**
 * Sortants : sénateurs actifs en base absents de la source (non réélus au
 * renouvellement, démissions, décès). On ne supprime JAMAIS : on désactive la
 * personne et on clôt son mandat ouvert à sa fin de droit (ou à la date
 * d'observation en cas de départ anticipé). Votes et historique restent intacts.
 */
async function cloturerSenateursSortants(sourceUids: string[]): Promise<number> {
  // Garde-fou : un fetch partiel/dégradé ne doit pas désactiver le Sénat en masse.
  if (sourceUids.length < SENAT_EFFECTIF_MIN) {
    logger.warn(
      { recus: sourceUids.length, minimum: SENAT_EFFECTIF_MIN },
      'Effectif Sénat source anormalement bas — passe sortants ANNULÉE',
    );
    return 0;
  }

  const sortants = await prisma.parlementaire.findMany({
    where: { chambre: 'senat', actif: true, sourceId: { notIn: sourceUids } },
    select: { id: true },
  });
  if (sortants.length === 0) return 0;

  const ids = sortants.map((p) => p.id);
  const now = new Date();

  await prisma.parlementaire.updateMany({ where: { id: { in: ids } }, data: { actif: false } });

  const mandatsOuverts = await prisma.mandatParlementaire.findMany({
    where: { personneId: { in: ids }, chambre: 'senat', dateFin: null },
    select: { id: true, mandature: true },
  });

  for (const m of mandatsOuverts) {
    const finDroit = m.mandature !== null ? senatMandatFinTheorique(m.mandature) : now;
    await prisma.mandatParlementaire.update({
      where: { id: m.id },
      // Renouvellement passé → fin de droit ; départ anticipé → date d'observation.
      data: { dateFin: now >= finDroit ? finDroit : now },
    });
  }

  logger.info(
    { sortants: ids.length, mandatsClos: mandatsOuverts.length },
    'Sénateurs sortants désactivés et mandats clos',
  );
  return ids.length;
}

async function syncSingleSenateur(
  s: TransformedSenateur,
  groupeMap: Map<string, string>,
  circoMap: Map<string, string>,
  derivation: Date,
): Promise<{ person: 'created' | 'updated'; mandatCreated: boolean } | null> {
  // Trouver le groupe par sigle
  let groupeId: string | undefined;
  if (s.groupeRef) {
    groupeId = groupeMap.get(s.groupeRef) || groupeMap.get(`SENAT-${s.groupeRef}`);
  }
  if (!groupeId && s.groupeSigle) {
    groupeId = groupeMap.get(s.groupeSigle);
  }

  // Trouver ou créer la circonscription sénatoriale
  let circonscriptionId: string | undefined;
  if (s.departement) {
    circonscriptionId = circoMap.get(s.departement);

    if (!circonscriptionId) {
      // Créer la circonscription sénatoriale pour ce département
      const libelle = s.sourceData.circonscription?.libelle || s.departement;
      const newCirco = await prisma.circonscription.create({
        data: {
          departement: s.departement,
          numero: 0, // Pas de numéro pour les sénatoriales
          nom: libelle,
          type: 'senatoriale',
        },
      });
      circonscriptionId = newCirco.id;
      circoMap.set(s.departement, newCirco.id);
    }
  }

  const data: Prisma.ParlementaireCreateInput = {
    slug: s.slug,
    chambre: s.chambre,
    nom: s.nom,
    prenom: s.prenom,
    sexe: s.sexe,
    dateNaissance: s.dateNaissance,
    lieuNaissance: s.lieuNaissance,
    profession: s.profession,
    photoUrl: s.photoUrl,
    twitter: s.twitter,
    facebook: s.facebook,
    email: s.email,
    serie: s.serie,
    commissionPermanente: s.commissionPermanente,
    actif: true,
    groupe: groupeId ? { connect: { id: groupeId } } : undefined,
    circonscription: circonscriptionId ? { connect: { id: circonscriptionId } } : undefined,
    sourceId: s.uid,
    sourceData: s.sourceData as object,
  };

  const existing = await prisma.parlementaire.findFirst({
    where: {
      OR: [
        { sourceId: s.uid },
        // Borné à la chambre, cf. le même rapprochement côté Assemblée.
        { AND: [{ chambre: s.chambre }, { slug: s.slug }] },
        {
          AND: [
            { chambre: s.chambre },
            { prenom: s.prenom },
            { nom: { contains: s.nom } },
          ],
        },
      ],
    },
  });

  // Inconnu au Sénat : c'est peut-être un député qui vient d'y être élu. Sa
  // fiche passe alors au Sénat par le chemin de mise à jour ci-dessous, au lieu
  // d'une création qui échouerait sur son slug, déjà pris par cette fiche.
  const personneAutreChambre = existing
    ? null
    : await rattacherDeputeElu(prisma, s, deriveMandatContextSenat(s.serie, derivation).dateDebut);
  const aMettreAJour = existing ?? (personneAutreChambre ? { id: personneAutreChambre } : null);

  let parlementaireId: string;

  if (aMettreAJour) {
    // Le slug reste celui de la création, cf. le gel côté Assemblée. Ici il n'y
    // avait même pas le garde-fou `isCurrent` : la réécriture touchait toutes
    // les lignes rencontrées, chaque nuit. `data` sert aussi à la création, où
    // le slug est requis : on ne l'écarte que sur ce chemin de mise à jour.
    const { slug: _slug, ...donneesSansSlug } = data;
    await prisma.parlementaire.update({
      where: { id: aMettreAJour.id },
      data: {
        ...donneesSansSlug,
        // L'annuaire du Sénat ne publie ni date ni lieu de naissance, ni
        // adresse : le client les met à `null` faute de mieux. Les écrire tels
        // quels EFFAÇAIT à chaque passage ce que l'open data ODSEN avait
        // rempli — les 348 sénateurs en exercice y perdaient leur date de
        // naissance toutes les nuits.
        //
        // `undefined` dit à Prisma de ne pas toucher au champ. Ici `null` ne
        // veut pas dire « vide » mais « cette source ne sait pas », et les deux
        // ne doivent pas s'écrire pareil.
        dateNaissance: donneesSansSlug.dateNaissance ?? undefined,
        lieuNaissance: donneesSansSlug.lieuNaissance ?? undefined,
        email: donneesSansSlug.email ?? undefined,
        groupe: groupeId ? { connect: { id: groupeId } } : { disconnect: true },
        circonscription: circonscriptionId ? { connect: { id: circonscriptionId } } : undefined,
      },
    });
    parlementaireId = aMettreAJour.id;
  } else {
    const created = await prisma.parlementaire.create({ data });
    parlementaireId = created.id;
  }

  // Mandat parlementaire (mandature dérivée de la série électorale).
  const ctx = deriveMandatContextSenat(s.serie, derivation);

  const { created: mandatCreated } = await upsertMandatParlementaire(prisma, {
    personneId: parlementaireId,
    chambre: s.chambre,
    ctx,
    groupeId: groupeId ?? null,
    circonscriptionId: circonscriptionId ?? null,
    commissionPermanente: s.commissionPermanente ?? null,
  });

  return { person: aMettreAJour ? 'updated' : 'created', mandatCreated };
}

// =============================================================================
// SYNC SCRUTINS (via API Assemblée Nationale)
// =============================================================================


/**
 * Fenêtre du sync quotidien des scrutins.
 *
 * Un scrutin clos ne change plus : ses votes sont figés dès la séance. Or le
 * sync remplace intégralement les votes de chaque scrutin qu'il traite, sans
 * comparer. Mesure du 2026-08-06 : 1 482 204 votes supprimés puis réinsérés en
 * une nuit, dont 1 220 081 (82 %) sur des scrutins vieux de plus de trois mois,
 * le plus ancien datant d'octobre 2024.
 *
 * On borne donc le passage quotidien à une fenêtre récente. Les scrutins plus
 * anciens restent rattrapables explicitement via `sync --scrutins` (sans
 * `sinceMonths`), qui reste non borné.
 */
export const SCRUTINS_DAILY_WINDOW_MONTHS = 6;

/**
 * Fenêtre du scraping des pages de scrutin AN dans le batch de 5 h : trente
 * nuits d'essai par scrutin. Au-delà, le stock sans lien (6 734 scrutins, 0
 * enrichi deux nuits de suite) ne fait que charger le site de l'AN ; il reste
 * rattrapable par la commande manuelle.
 */
export const FENETRE_ENRICHISSEMENT_SCRUTINS_AN_JOURS = 30;

/** Date plancher d'une fenêtre exprimée en mois, `null` si non bornée. */
export function windowFloor(sinceMonths?: number): Date | null {
  if (!sinceMonths || sinceMonths <= 0) return null;
  const floor = new Date();
  floor.setMonth(floor.getMonth() - sinceMonths);
  return floor;
}

export async function syncScrutins(
  options: {
    limit?: number; fromNumero?: number; legislature?: number;
    /** Ne traiter que les scrutins des N derniers mois (cf. SCRUTINS_DAILY_WINDOW_MONTHS). */
    sinceMonths?: number;
  } = {}
): Promise<{
  scrutins: number;
  created: number;
  updated: number;
  inchanges: number;
  votes: number;
  votesOrphelins: number;
}> {
  const legislature = options.legislature ?? LEGISLATURE_AN_COURANTE;
  logger.info({ limit: options.limit, legislature }, 'Starting scrutins AN sync (from Assemblée Nationale API)...');

  const scrutinsClient = new AssembleeNationaleScrutinsClient(legislature);
  const scrutinsData = await scrutinsClient.getScrutins({ limit: options.limit });

  // Charger les parlementaires AN pour le mapping acteurRef -> parlementaireId
  const parlementaires = await prisma.parlementaire.findMany({
    where: { chambre: 'assemblee' },
    select: { id: true, sourceId: true },
  });
  const parlementaireMap = new Map<string, string>();
  for (const p of parlementaires) {
    if (p.sourceId) parlementaireMap.set(p.sourceId, p.id);
  }
  await ajouterIdentifiantsConserves(prisma, 'assemblee', parlementaireMap);

  let scrutinsCreated = 0;
  let scrutinsUpdated = 0;
  let scrutinsInchanges = 0;
  let votesCreated = 0;
  let votesOrphelins = 0;

  const floor = windowFloor(options.sinceMonths);
  let scrutinsSkippedOld = 0;

  // Pour l'AN, la session est la législature : elle fait partie de la clé unique
  // (numero, chambre, session), ce qui isole les scrutins de chaque législature.
  // La chambre se lit scrutin par scrutin : l'archive publie aussi les votes du
  // Congrès (`VTCG…`), numérotés à part (cf. chambreScrutinAN).
  const session = String(legislature);
  const cle = (chambre: string, numero: number) => `${chambre}:${numero}`;

  // Les scrutins déjà en base, avec l'empreinte de leur dernière écriture.
  // L'AN republie chaque nuit toute la législature : sans cette comparaison, la
  // fenêtre quotidienne supprimait et réinsérait 1,5 million de votes pour une
  // poignée de scrutins nouveaux ou rectifiés.
  const connus = new Map(
    (await prisma.scrutin.findMany({
      where: { chambre: { in: ['assemblee', 'congres'] }, session },
      select: { numero: true, chambre: true, id: true, sourceHash: true },
    })).map((s) => [cle(s.chambre, s.numero), s]),
  );

  for (const [rang, data] of scrutinsData.entries()) {
    try {
      const { scrutin, votes } = data;
      const chambre = scrutin.chambre;

      // Hors fenêtre : on ne réécrit pas les votes d'un scrutin clos.
      if (floor && scrutin.date && new Date(scrutin.date) < floor) {
        scrutinsSkippedOld++;
        continue;
      }

      // Tags automatiques basés sur le titre
      const tags = extractTags(scrutin.titre);

      // Importance basée sur le type de vote et le nombre de votants
      let importance = 1;
      if (scrutin.typeVote === 'solennel') importance = 4;
      else if (scrutin.typeVote === 'motion') importance = 5;
      else if (scrutin.nombreVotants > 400) importance = 3;
      else if (scrutin.nombreVotants > 200) importance = 2;

      const scrutinData = {
        numero: scrutin.numero,
        chambre,
        session,
        legislature,
        date: scrutin.date,
        titre: scrutin.titre,
        typeVote: scrutin.typeVote,
        natureVote: classifyNatureScrutin(scrutin.objetLibelle, scrutin.titre),
        sort: scrutin.sort,
        nombreVotants: scrutin.nombreVotants,
        nombrePour: scrutin.nombrePour,
        nombreContre: scrutin.nombreContre,
        nombreAbstention: scrutin.nombreAbstention,
        // Enrichissement contexte
        objetLibelle: scrutin.objetLibelle,
        demandeurTexte: scrutin.demandeurTexte,
        seanceRef: scrutin.seanceRef,
        tags,
        importance,
        sourceUrl: scrutin.sourceUrl,
        sourceData: scrutin.sourceData as object,
      };

      // Les votes individuels, rapportés aux parlementaires connus.
      const votesRattaches = [];
      for (const vote of votes) {
        const parlementaireId = parlementaireMap.get(vote.acteurRef);
        if (!parlementaireId) continue; // Parlementaire non trouvé
        votesRattaches.push({
          parlementaireId,
          position: vote.position,
          parDelegation: vote.parDelegation,
          // Non-votant de droit (président, président de séance, gouvernement) :
          // absent du calcul de sa présence (#108). Clé omise sinon, pour que
          // l'empreinte des scrutins sans non-votant ne bouge pas.
          ...(vote.statutVotant ? { statutVotant: vote.statutVotant } : {}),
        });
      }

      // Votes incomplets (14e, dissidents seuls) : aucun vote écrit, la
      // ventilation publiée à la place. Clés omises de l'empreinte d'un scrutin
      // complet, pour que celle des scrutins déjà en base ne bouge pas.
      const publication = scrutin.votesComplets
        ? {}
        : { votesComplets: false, ventilationPubliee: scrutin.ventilationPubliee };

      // L'empreinte couvre ce qu'on ÉCRIT : un député nouvellement connu
      // rattache un vote de plus, et le scrutin doit alors être réécrit.
      const sourceHash = empreinte({ scrutinData: { ...scrutinData, ...publication }, votes: votesRattaches });
      const existing = connus.get(cle(chambre, scrutin.numero));
      if (existing && existing.sourceHash === sourceHash) {
        scrutinsInchanges++;
        continue;
      }

      let scrutinId: string;
      const colonnesPublication = {
        votesComplets: scrutin.votesComplets,
        ventilationPubliee: scrutin.ventilationPubliee
          ? (scrutin.ventilationPubliee as unknown as Prisma.InputJsonValue)
          : Prisma.DbNull,
      };

      // L'empreinte n'est PAS posée ici : elle ne l'est qu'avec les votes,
      // dans leur transaction. Un remplacement de votes qui échoue laisse donc
      // l'ancienne empreinte, et le scrutin sera repris la nuit suivante.
      if (existing) {
        await prisma.scrutin.update({
          where: { numero_chambre_session: { numero: scrutin.numero, chambre, session } },
          data: { ...scrutinData, ...colonnesPublication },
        });
        scrutinId = existing.id;
        scrutinsUpdated++;
      } else {
        const created = await prisma.scrutin.create({ data: { ...scrutinData, ...colonnesPublication } });
        scrutinId = created.id;
        connus.set(cle(chambre, scrutin.numero), { numero: scrutin.numero, chambre, id: created.id, sourceHash: null });
        scrutinsCreated++;
      }

      // Synchroniser les votes individuels, par différence : un vote retiré à
      // la source (mise au point) disparaît, les autres gardent leur identifiant.
      const voteRecords = votesRattaches;

      // La source annonce des votes mais aucun ne se rattache à un
      // parlementaire connu : la synchronisation viderait le scrutin, proprement
      // et sans erreur. Ce cas ne traduit jamais une réalité parlementaire,
      // seulement un décalage de notre côté (refs d'un format inattendu, ou
      // scrutins synchronisés avant les parlementaires après un renouvellement).
      // On préfère conserver les votes existants et le signaler.
      if (votes.length > 0 && voteRecords.length === 0) {
        logger.error({
          numero: data.scrutin.numero,
          chambre,
          votesSource: votes.length,
        }, 'Aucun vote rattachable à un parlementaire connu — remplacement annulé');
        votesOrphelins++;
        continue;
      }

      // L'écriture DOIT être atomique : hors transaction, le scrutin traverse un
      // état à moitié écrit, que l'API sert tel quel. C'est aussi l'invariant
      // « scrutins sans votes » (tolérance zéro) que les checks qualité font
      // respecter par ailleurs. L'empreinte est posée dans la même transaction.
      await ecrireVotesDuScrutin(prisma, scrutinId, voteRecords, sourceHash);
      votesCreated += voteRecords.length;

    } catch (error) {
      logger.warn({ numero: data.scrutin.numero, error: errorMessage(error) }, 'Error syncing scrutin');
    }

    // Pause tous les 100 scrutins pour laisser le GC respirer. Comptée sur le
    // rang, et non sur les écritures : un scrutin inchangé n'écrit rien, et un
    // compteur d'écritures resté à zéro déclenchait la pause à chaque tour.
    if (rang % 100 === 99) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  logger.info({
    scrutins: { created: scrutinsCreated, updated: scrutinsUpdated, inchanges: scrutinsInchanges },
    votes: votesCreated,
    total: scrutinsData.length,
    skippedHorsFenetre: scrutinsSkippedOld,
    fenetreMois: options.sinceMonths ?? null,
    votesOrphelins,
  }, 'Scrutins AN sync completed');

  return {
    scrutins: scrutinsCreated + scrutinsUpdated,
    created: scrutinsCreated,
    updated: scrutinsUpdated,
    inchanges: scrutinsInchanges,
    votes: votesCreated,
    votesOrphelins,
  };
}

// =============================================================================
// SYNC SCRUTINS SÉNAT
// =============================================================================

export async function syncScrutinsSenat(
  options: {
    limit?: number;
    session?: string;
    sessions?: string[];
    enrichDossiers?: boolean;
    /** Ne traiter que les scrutins des N derniers mois (cf. SCRUTINS_DAILY_WINDOW_MONTHS). */
    sinceMonths?: number;
  } = {}
): Promise<{ scrutins: number; votes: number; dossiersLinked: number; votesOrphelins: number }> {
  // Le client DOSLEG couvre par défaut SENAT_SESSION_MIN → année courante.
  // On peut restreindre à une/des sessions via options.session / options.sessions.
  logger.info({ limit: options.limit, enrichDossiers: options.enrichDossiers ?? true }, 'Starting scrutins Sénat sync (DOSLEG)...');

  const scrutinsClient = new SenatScrutinsClient();

  // Récupérer les scrutins depuis DOSLEG (bulk fetch)
  const scrutinsData = await scrutinsClient.getScrutins({
    limit: options.limit,
    session: options.session,
    sessions: options.sessions,
    enrichDossiers: options.enrichDossiers ?? true,
    parallelEnrichment: 3, // Limiter pour éviter surcharge
  });

  logger.info({ count: scrutinsData.length }, 'Scrutins fetched from DOSLEG');

  // Charger les sénateurs pour le mapping matricule -> parlementaireId
  const parlementaires = await prisma.parlementaire.findMany({
    where: { chambre: 'senat' },
    select: { id: true, sourceId: true },
  });
  const parlementaireMap = new Map<string, string>();
  for (const p of parlementaires) {
    if (p.sourceId) parlementaireMap.set(p.sourceId, p.id);
  }
  // Ancien sénateur devenu député : son matricule est rangé dans les identifiants.
  await ajouterIdentifiantsConserves(prisma, 'senat', parlementaireMap);

  // Charger les dossiers législatifs pour le mapping dossierRef -> dossierId
  const dossiers = await prisma.dossierLegislatif.findMany({
    select: { id: true, uid: true, titre: true },
  });
  const dossierMap = new Map<string, string>();
  for (const d of dossiers) {
    // Map par UID (ex: "pjlf2025")
    if (d.uid) {
      dossierMap.set(d.uid.toLowerCase(), d.id);
      // Aussi mapper sans préfixe si c'est un format court
      const shortRef = d.uid.replace(/^(pjl|ppl|cvn)/, '');
      if (shortRef !== d.uid) {
        dossierMap.set(shortRef.toLowerCase(), d.id);
      }
    }
  }

  let scrutinsCreated = 0;
  let scrutinsUpdated = 0;
  let votesCreated = 0;
  let votesOrphelins = 0;
  let dossiersLinked = 0;

  const floor = windowFloor(options.sinceMonths);
  let scrutinsSkippedOld = 0;

  const chambre = 'senat';

  for (const data of scrutinsData) {
    try {
      const { scrutin, votes } = data;

      // Hors fenêtre : on ne réécrit pas les votes d'un scrutin clos.
      if (floor && scrutin.date && new Date(scrutin.date) < floor) {
        scrutinsSkippedOld++;
        continue;
      }

      // Utiliser la session directement du client (format "2024-2025")
      // Extraire l'année de début pour la clé unique
      const sessionYear = scrutin.session.split('-')[0] || scrutin.session;

      // Tags automatiques basés sur le titre
      const tags = extractTags(scrutin.titre);

      // Importance basée sur le nombre de votants
      let importance = 1;
      if (scrutin.nombreVotants > 300) importance = 3;
      else if (scrutin.nombreVotants > 200) importance = 2;

      // Rechercher le dossier législatif par ref
      let dossierId: string | null = null;
      if (scrutin.dossierRef) {
        dossierId = dossierMap.get(scrutin.dossierRef.toLowerCase()) || null;
        if (dossierId) dossiersLinked++;
      }

      // Amendment linking is NOT done here — DOSLEG only provides amendment numbers
      // without texteRef, making numero-only matching imprecise (same numero exists
      // on different textes). Precise linking is handled later by:
      // - enrichScrutinsSenatAmendements() (HTML scraping + AMELI texteRef)
      // - linkScrutinsToAmendements() (CTE with dossier constraint)

      const scrutinBaseData = {
        numero: scrutin.numero,
        chambre,
        session: sessionYear, // Clé unique utilise l'année simple
        date: scrutin.date,
        titre: scrutin.titre,
        typeVote: scrutin.typeVote,
        natureVote: classifyNatureScrutin(scrutin.objetLibelle, scrutin.titre),
        sort: scrutin.sort,
        nombreVotants: scrutin.nombreVotants,
        nombrePour: scrutin.nombrePour,
        nombreContre: scrutin.nombreContre,
        nombreAbstention: scrutin.nombreAbstention,
        // Enrichissement contexte
        objetLibelle: scrutin.objetLibelle,
        demandeurTexte: scrutin.demandeurTexte,
        seanceRef: scrutin.seanceRef,
        // Liens
        dossierId,
        tags,
        importance,
        sourceUrl: scrutin.sourceUrl,
        sourceData: scrutin.sourceData as object,
      };

      const existing = await prisma.scrutin.findUnique({
        where: { numero_chambre_session: { numero: scrutin.numero, chambre, session: sessionYear } },
      });

      let scrutinId: string;

      if (existing) {
        await prisma.scrutin.update({
          where: { numero_chambre_session: { numero: scrutin.numero, chambre, session: sessionYear } },
          data: {
            ...scrutinBaseData,
            // Ne JAMAIS écraser un lien dossier existant avec null : DOSLEG ne fournit un
            // dossierRef que pour une minorité de scrutins, l'essentiel du rattachement
            // vient d'étapes séparées (title matching, CTE). Sans ce garde-fou, chaque
            // re-sync effaçait les liens jusqu'au prochain passage de ces étapes.
            dossierId: dossierId ?? existing.dossierId,
            // NEVER override amendment links here — DOSLEG numero matching is imprecise
            // (amendementByNumero is non-unique: same numero exists on different textes).
            // Precise amendment linking is handled by enrichScrutinsSenatAmendements() (HTML scraping)
            // and linkScrutinsToAmendements() (CTE with dossier constraint).
          },
        });
        scrutinId = existing.id;
        scrutinsUpdated++;
      } else {
        const created = await prisma.scrutin.create({
          data: {
            ...scrutinBaseData,
            // Amendment linking is deferred to enrichScrutinsSenatAmendements() (HTML scraping)
          },
        });
        scrutinId = created.id;
        scrutinsCreated++;
      }

      // Synchroniser les votes individuels (cf. syncScrutins pour le pourquoi
      // de la différence et de la transaction).
      const voteRecords = [];
      for (const vote of votes) {
        const parlementaireId = parlementaireMap.get(vote.matricule);
        if (!parlementaireId) continue;

        voteRecords.push({
          parlementaireId,
          position: vote.position,
          parDelegation: vote.parDelegation,
          statutVotant: vote.statutVotant ?? null,
        });
      }

      // Cf. syncScrutins : un scrutin dont aucun vote ne se rattache traduit un
      // décalage de notre côté, pas une réalité parlementaire. On garde
      // l'existant plutôt que de le vider en silence.
      if (votes.length > 0 && voteRecords.length === 0) {
        logger.error({
          numero: data.scrutin.numero,
          chambre: 'senat',
          votesSource: votes.length,
        }, 'Aucun vote rattachable à un parlementaire connu — remplacement annulé');
        votesOrphelins++;
        continue;
      }

      await ecrireVotesDuScrutin(prisma, scrutinId, voteRecords);
      votesCreated += voteRecords.length;

    } catch (error) {
      logger.warn({ numero: data.scrutin.numero, error: errorMessage(error) }, 'Error syncing scrutin Sénat');
    }

    // Pause tous les 100 scrutins pour laisser le GC respirer
    if ((scrutinsCreated + scrutinsUpdated) % 100 === 0) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  logger.info({
    scrutins: { created: scrutinsCreated, updated: scrutinsUpdated },
    votes: votesCreated,
    dossiersLinked,
    total: scrutinsData.length,
    skippedHorsFenetre: scrutinsSkippedOld,
    fenetreMois: options.sinceMonths ?? null,
    votesOrphelins,
  }, 'Scrutins Sénat sync completed');

  return { scrutins: scrutinsCreated + scrutinsUpdated, votes: votesCreated, dossiersLinked, votesOrphelins };
}

// =============================================================================
// SYNC INTERVENTIONS (via DILA Comptes Rendus)
// =============================================================================

export async function syncInterventions(
  options: { maxSeances?: number; year?: number } = {}
): Promise<{ interventions: number }> {
  logger.info({ maxSeances: options.maxSeances }, 'Starting interventions AN sync (from DILA)...');

  const dilaClient = new DILAInterventionsClient();
  const interventionsData = await dilaClient.getInterventions(options);

  // Charger les parlementaires AN pour le mapping nom -> parlementaireId
  const parlementaires = await prisma.parlementaire.findMany({
    where: { chambre: 'assemblee' },
    select: { id: true, sourceId: true, nom: true, prenom: true },
  });

  // Créer un map avec des clés fiables uniquement
  const parlementaireByRef = new Map<string, string>(); // PA ID -> parlementaire.id
  const parlementaireByFullName = new Map<string, string>(); // "prenom nom" normalisé -> parlementaire.id
  // nom seul -> { id, prenom } OU null si ambigu (2+ parlementaires avec le même nom)
  const parlementaireByNom = new Map<string, { id: string; prenom: string } | null>();

  const normalize = (s: string) => s.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/-/g, ' ').replace(/'/g, ' ').trim();

  for (const p of parlementaires) {
    // Par sourceId (PA123456) — toujours fiable
    if (p.sourceId) parlementaireByRef.set(p.sourceId, p.id);

    // Par nom complet normalisé (prenom + nom, nom + prenom)
    parlementaireByFullName.set(normalize(`${p.prenom} ${p.nom}`), p.id);
    parlementaireByFullName.set(normalize(`${p.nom} ${p.prenom}`), p.id);

    // Par nom seul — marquer comme ambigu si plusieurs parlementaires partagent le même nom
    const nomNorm = normalize(p.nom);
    if (parlementaireByNom.has(nomNorm)) {
      // Collision : marquer comme ambigu (null)
      parlementaireByNom.set(nomNorm, null);
    } else {
      parlementaireByNom.set(nomNorm, { id: p.id, prenom: p.prenom });
    }
  }
  await ajouterIdentifiantsConserves(prisma, 'assemblee', parlementaireByRef);

  let created = 0;
  let createdNonParlementaire = 0;
  let skippedPresident = 0;

  const chambre = 'assemblee';

  for (const intervention of interventionsData) {
    try {
      const orateurNom = intervention.orateurNom || '';
      const orateurLower = orateurNom.toLowerCase();

      // Ignorer les interventions du président/présidente de séance (pas informatif)
      if (orateurLower.includes('président') || orateurLower.includes('présidente') ||
          orateurLower === 'le président' || orateurLower === 'la présidente') {
        skippedPresident++;
        continue;
      }

      // Chercher le parlementaire — matching sécurisé, ordre de fiabilité décroissant
      let parlementaireId: string | null = null;

      // 1. Par orateurRef (PA ID) — le plus fiable
      if (intervention.orateurRef) {
        parlementaireId = parlementaireByRef.get(intervention.orateurRef) || null;
      }

      // 2. Par nom complet (prénom + nom)
      if (!parlementaireId && intervention.orateurPrenom && intervention.orateurNom) {
        const fullName = normalize(`${intervention.orateurPrenom} ${intervention.orateurNom}`);
        parlementaireId = parlementaireByFullName.get(fullName) || null;
      }

      // 3. Par nom seul — SEULEMENT si :
      //    - non ambigu (un seul parlementaire avec ce nom)
      //    - pas un non-parlementaire connu (qualité détectée)
      //    - prénom cohérent : si l'orateur a un prénom, il DOIT matcher celui du parlementaire
      //      (ex: "Philippe Tabarot" ≠ "Michèle Tabarot" → pas de fausse attribution)
      if (!parlementaireId && intervention.orateurNom && !intervention.orateurQualite) {
        const nomNorm = normalize(intervention.orateurNom);
        const candidate = parlementaireByNom.get(nomNorm);
        if (candidate) {
          if (intervention.orateurPrenom) {
            // Prénom disponible → vérifier la correspondance
            if (normalize(intervention.orateurPrenom) === normalize(candidate.prenom)) {
              parlementaireId = candidate.id;
            }
            // Prénom différent → ne pas matcher (homonyme ou non-parlementaire)
          } else {
            // Pas de prénom → matcher par nom seul (best effort)
            parlementaireId = candidate.id;
          }
        }
      }

      // Vérifier si l'intervention existe déjà (basé sur seanceId + contenu seul)
      // Pas de filtre par orateur : évite les doublons quand plusieurs CRI couvrent la même séance
      const contentHash = intervention.contenu.substring(0, 200);
      const existing = await prisma.intervention.findFirst({
        where: {
          seanceId: intervention.seanceId,
          contenu: { startsWith: contentHash },
        },
      });
      if (existing) continue;

      // Extraire les mots-clés
      const motsCles = extractKeywords(intervention.contenu);

      await prisma.intervention.create({
        data: {
          parlementaireId,
          orateurNom: intervention.orateurNom,
          orateurPrenom: intervention.orateurPrenom || null,
          orateurQualite: intervention.orateurQualite || null,
          chambre,
          seanceId: intervention.seanceId,
          date: intervention.date,
          ordre: intervention.ordre,
          type: intervention.type,
          contenu: intervention.contenu,
          motsCles,
          sourceUrl: intervention.sourceUrl,
        },
      });

      if (parlementaireId) {
        created++;
      } else {
        createdNonParlementaire++;
      }

    } catch (error) {
      logger.warn({ seance: intervention.seanceId, error: errorMessage(error) }, 'Error syncing intervention');
    }
  }

  logger.info({
    created,
    createdNonParlementaire,
    total: interventionsData.length,
    skippedPresident,
    matchRate: `${(((created + createdNonParlementaire) / (interventionsData.length || 1)) * 100).toFixed(1)}%`,
  }, 'Interventions AN sync completed');

  return { interventions: created + createdNonParlementaire };
}

// =============================================================================
// SYNC INTERVENTIONS SÉNAT (via data.senat.fr)
// =============================================================================

/**
 * Les journées de séance du Sénat déjà lues, par leur identifiant de compte
 * rendu (`d20260721`).
 *
 * Le Sénat publie un compte rendu par JOUR : la journée est donc l'unité
 * naturelle pour savoir ce qui reste à lire.
 */
async function journeesSenatDejaLues(): Promise<Set<string>> {
  const lignes = await prisma.intervention.findMany({
    where: { chambre: 'senat', seanceId: { not: null } },
    select: { seanceId: true },
    distinct: ['seanceId'],
  });
  return new Set(lignes.map((l) => l.seanceId).filter((id): id is string => id !== null));
}

/**
 * Ce qu'une prise du Sénat tire d'autre chose que son texte : l'annuaire et
 * les règles du parseur. Une relecture doit pouvoir le rafraîchir seul.
 */
const ATTRIBUTION_SELECT = {
  parlementaireId: true,
  orateurNom: true,
  orateurPrenom: true,
  orateurQualite: true,
  type: true,
  sourceUrl: true,
} as const;

type AttributionSenat = Prisma.InterventionGetPayload<{ select: typeof ATTRIBUTION_SELECT }>;

function attributionDe(d: Prisma.InterventionCreateManyInput): AttributionSenat {
  return {
    parlementaireId: d.parlementaireId ?? null,
    orateurNom: d.orateurNom ?? null,
    orateurPrenom: d.orateurPrenom ?? null,
    orateurQualite: d.orateurQualite ?? null,
    type: d.type,
    sourceUrl: d.sourceUrl ?? null,
  };
}

function attributionInchangee(existante: AttributionSenat, lue: AttributionSenat): boolean {
  return (Object.keys(ATTRIBUTION_SELECT) as Array<keyof AttributionSenat>)
    .every((champ) => existante[champ] === lue[champ]);
}

export async function syncInterventionsSenat(
  options: { maxSeances?: number; minYear?: number; rattrapage?: boolean } = {}
): Promise<{
  interventions: number;
  created: number;
  updated: number;
  supprimees: number;
  /** Jours (`AAAA-MM-JJ`) dont au moins une prise a été créée, révisée ou retirée. */
  journeesRevisees: string[];
}> {
  logger.info(
    { maxSeances: options.maxSeances, minYear: options.minYear, rattrapage: options.rattrapage },
    'Starting interventions Sénat sync (from data.senat.fr)...',
  );

  const senatInterClient = new SenatInterventionsClient();

  // Charger les sénateurs pour le mapping nom -> parlementaireId
  const parlementaires = await prisma.parlementaire.findMany({
    where: { chambre: 'senat' },
    select: { id: true, sourceId: true, nom: true, prenom: true },
  });

  // Créer un map avec des clés fiables uniquement
  const parlementaireByRef = new Map<string, string>(); // matricule -> parlementaire.id
  const parlementaireByFullName = new Map<string, string>(); // "prenom nom" normalisé -> parlementaire.id
  // nom seul -> { id, prenom } OU null si ambigu
  const parlementaireByNom = new Map<string, { id: string; prenom: string } | null>();

  const normalize = (s: string) => s.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/-/g, ' ').replace(/'/g, ' ').trim();

  for (const p of parlementaires) {
    // Par sourceId (matricule)
    if (p.sourceId) parlementaireByRef.set(p.sourceId, p.id);

    // Par nom complet normalisé (prenom + nom, nom + prenom)
    parlementaireByFullName.set(normalize(`${p.prenom} ${p.nom}`), p.id);
    parlementaireByFullName.set(normalize(`${p.nom} ${p.prenom}`), p.id);

    // Par nom seul — marquer comme ambigu si collision
    const nomNorm = normalize(p.nom);
    if (parlementaireByNom.has(nomNorm)) {
      parlementaireByNom.set(nomNorm, null);
    } else {
      parlementaireByNom.set(nomNorm, { id: p.id, prenom: p.prenom });
    }
  }
  // Ancien sénateur devenu député : son matricule est rangé dans les identifiants.
  await ajouterIdentifiantsConserves(prisma, 'senat', parlementaireByRef);

  let created = 0;
  let updated = 0;
  let inchangees = 0;
  let reattribuees = 0;
  let supprimees = 0;
  let lues = 0;
  let skippedPresident = 0;
  // Les journées réécrites cette nuit. Le rattachement aux scrutins retrouve
  // une prise par son ancre `par_N`, que la révision décale, et la purge a
  // emporté par cascade les liens des lignes retirées : ces journées doivent
  // être rattachées de nouveau, même si leurs scrutins ont déjà leur débat.
  const journeesRevisees = new Set<string>();

  const chambre = 'senat';

  /** Rapproche une prise d'un sénateur — matching sécurisé, jamais approximatif. */
  const resoudreParlementaire = (intervention: TransformedInterventionSenat): string | null => {
    // 1. Par orateurRef (matricule sénateur)
    if (intervention.orateurRef) {
      const parRef = parlementaireByRef.get(intervention.orateurRef);
      if (parRef) return parRef;
    }

    // 2. Par nom complet (prénom + nom)
    if (intervention.orateurPrenom && intervention.orateurNom) {
      const fullName = normalize(`${intervention.orateurPrenom} ${intervention.orateurNom}`);
      const parNom = parlementaireByFullName.get(fullName);
      if (parNom) return parNom;
    }

    // 3. Par nom seul — même garde-fou que pour l'AN : vérifier le prénom si disponible
    if (intervention.orateurNom && !intervention.orateurQualite) {
      const candidate = parlementaireByNom.get(normalize(intervention.orateurNom));
      if (candidate) {
        if (!intervention.orateurPrenom) return candidate.id;
        if (normalize(intervention.orateurPrenom) === normalize(candidate.prenom)) return candidate.id;
      }
    }

    return null;
  };

  // RATTRAPAGE. Le rattrapage vise des journées ABSENTES de la base. On passe la
  // liste des journées connues au client, qui les écarte AVANT son plafond : les
  // écarter après revenait à ne retenir que les journées les plus récentes,
  // c'est-à-dire précisément celles qu'on saute ensuite.
  const joursDejaLus = options.rattrapage ? await journeesSenatDejaLues() : undefined;
  if (joursDejaLus) {
    logger.info({ joursDejaLus: joursDejaLus.size }, 'Rattrapage : journées déjà lues');
  }

  /**
   * Écrit une journée, et une seule, avant que la suivante soit parsée.
   *
   * Hors rattrapage, la journée est déjà en base et le Sénat vient peut-être
   * d'en republier une version révisée. On CONVERGE vers cette version plutôt
   * que d'y ajouter : chaque prise est retrouvée par son `sourceUid`, mise à
   * jour si son texte a bougé, créée si elle est nouvelle, et celles que la
   * révision a retirées sont supprimées. La ligne garde son identifiant, donc
   * ses rattachements aux scrutins survivent.
   */
  const ecrireLaJournee = async (
    seanceId: string,
    lot: Prisma.InterventionCreateManyInput[],
  ): Promise<boolean> => {
    if (lot.length === 0) return false;

    if (joursDejaLus) {
      const res = await prisma.intervention.createMany({ data: lot, skipDuplicates: true });
      created += res.count;
      return res.count > 0;
    }
    const avant = created + updated + supprimees;

    const existantes = await prisma.intervention.findMany({
      where: { chambre, seanceId },
      select: { id: true, sourceUid: true, contenu: true, ...ATTRIBUTION_SELECT },
    });
    const parUid = new Map(
      existantes.filter((e): e is typeof e & { sourceUid: string } => e.sourceUid !== null)
        .map((e) => [e.sourceUid, e]),
    );

    const aCreer: Prisma.InterventionCreateManyInput[] = [];
    for (const donnees of lot) {
      const deja = donnees.sourceUid ? parUid.get(donnees.sourceUid) : undefined;
      if (!deja) {
        aCreer.push(donnees);
        continue;
      }
      if (deja.contenu === donnees.contenu) {
        // Le texte n'a pas bougé, mais ce qu'on en déduit a pu changer : un
        // sénateur absent de l'annuaire lors de la première lecture — au
        // renouvellement, typiquement — ou une règle de résolution corrigée.
        // Sans cette passe, la prise restait sans auteur pour toujours. Les
        // ancres `par_N` ne bougent pas : la journée n'a pas à être rattachée
        // de nouveau aux scrutins.
        const attribution = attributionDe(donnees);
        if (attributionInchangee(deja, attribution)) {
          inchangees++;
        } else {
          await prisma.intervention.update({ where: { id: deja.id }, data: attribution });
          reattribuees++;
        }
        continue;
      }
      const { sourceUid: _uid, ...revisable } = donnees;
      await prisma.intervention.update({ where: { id: deja.id }, data: revisable });
      updated++;
    }

    if (aCreer.length > 0) {
      const res = await prisma.intervention.createMany({ data: aCreer, skipDuplicates: true });
      created += res.count;
    }

    // Ce que la version publiée ne contient plus : les prises retirées par la
    // révision, et les lignes héritées d'avant l'identité stable, que le lot
    // qu'on vient d'écrire remplace.
    //
    // Un compte rendu tronqué en cours de téléchargement ressemblerait à une
    // journée vidée, alors on ne purge pas sur un parse manifestement trop
    // court. La comparaison ne peut pas se faire sur le nombre de lignes en
    // base : une journée héritée en porte jusqu'à trois fois trop, et s'en
    // servir de référence bloquerait pour toujours l'assainissement des
    // journées qui en ont justement besoin. On compare donc aux lignes déjà
    // identifiées, ou, quand il n'y en a pas encore, au nombre de prises
    // DISTINCTES qu'elles représentent.
    const publiees = new Set(lot.map((d) => d.sourceUid));
    const heritees = existantes.filter((e) => !e.sourceUid);
    const identifiees = existantes.filter((e) => e.sourceUid);
    const obsoletes = [
      ...heritees,
      ...identifiees.filter((e) => !publiees.has(e.sourceUid)),
    ];
    if (obsoletes.length > 0) {
      const reference = identifiees.length > 0
        ? identifiees.length
        : new Set(heritees.map((e) => e.contenu.slice(0, 200))).size;
      if (lot.length * 2 < reference) {
        logger.warn(
          { seanceId, parsees: lot.length, reference },
          'Parse trop court pour une purge : lignes obsolètes conservées',
        );
      } else {
        const res = await prisma.intervention.deleteMany({
          where: { id: { in: obsoletes.map((e) => e.id) } },
        });
        supprimees += res.count;
      }
    }
    return created + updated + supprimees > avant;
  };

  for await (const journee of senatInterClient.fluxParJournee({
    maxSeances: options.maxSeances,
    minYear: options.minYear,
    journeesDejaLues: joursDejaLus,
  })) {
    const lot: Prisma.InterventionCreateManyInput[] = [];

    for (const intervention of journee.interventions) {
      lues++;
      const orateurLower = (intervention.orateurNom || '').toLowerCase();

      // Ignorer les interventions du président de séance. « présidente »
      // commence par « président », un seul test couvre les deux.
      if (orateurLower.includes('président')) {
        skippedPresident++;
        continue;
      }

      lot.push({
        sourceUid: uidInterventionSenat(intervention.seanceId, intervention.ordre),
        parlementaireId: resoudreParlementaire(intervention),
        orateurNom: intervention.orateurNom,
        orateurPrenom: intervention.orateurPrenom || null,
        orateurQualite: intervention.orateurQualite || null,
        chambre,
        seanceId: intervention.seanceId,
        date: intervention.date,
        ordre: intervention.ordre,
        // Même règle que la segmentation, qui réécrit ce type depuis la
        // section : les deux doivent s'accorder, sinon la ligne changerait de
        // type à chaque nuit.
        type: typeSelonOrateur(intervention.type, intervention.orateurQualite),
        contenu: intervention.contenu,
        motsCles: extractKeywords(intervention.contenu),
        sourceUrl: intervention.sourceUrl,
      });
    }

    try {
      // La date est construite à minuit UTC : sa forme ISO est le jour même.
      if (await ecrireLaJournee(journee.seanceId, lot)) {
        journeesRevisees.add(journee.date.toISOString().slice(0, 10));
      }
    } catch (error) {
      // Une journée interrompue a pu être à moitié réécrite : on la rattache
      // de nouveau par prudence, le remplacement des liens est idempotent.
      journeesRevisees.add(journee.date.toISOString().slice(0, 10));
      logger.warn(
        { seance: journee.seanceId, error: errorMessage(error) },
        'Error syncing interventions Sénat',
      );
    }
  }

  logger.info({
    created,
    updated,
    inchangees,
    reattribuees,
    supprimees,
    lues,
    skippedPresident,
    journeesRevisees: journeesRevisees.size,
  }, 'Interventions Sénat sync completed');

  return {
    interventions: created + updated,
    created,
    updated,
    supprimees,
    journeesRevisees: [...journeesRevisees].sort(),
  };
}

// =============================================================================
// HELPERS
// =============================================================================

function extractTags(titre: string | null | undefined): string[] {
  if (!titre) return [];
  const tags: string[] = [];
  const titreLower = titre.toLowerCase();

  const keywords: Record<string, string[]> = {
    budget: ['budget', 'finances', 'fiscal', 'impôt'],
    securite: ['sécurité', 'police', 'terrorisme', 'défense'],
    sante: ['santé', 'hôpital', 'médecin', 'vaccination', 'sécu'],
    environnement: ['climat', 'environnement', 'écolog', 'énergie'],
    immigration: ['immigration', 'étranger', 'asile', 'migr'],
    travail: ['travail', 'emploi', 'chômage', 'retraite'],
    education: ['éducation', 'école', 'université', 'enseignement'],
    justice: ['justice', 'pénal', 'tribunal', 'magistrat'],
    europe: ['europe', 'européen', 'union européenne', 'ue'],
    agriculture: ['agricult', 'paysan', 'rural'],
  };

  for (const [tag, patterns] of Object.entries(keywords)) {
    if (patterns.some((p) => titreLower.includes(p))) {
      tags.push(tag);
    }
  }

  return tags;
}

function extractKeywords(text: string): string[] {
  const keywords: string[] = [];
  const textLower = text.toLowerCase();

  const patterns: Record<string, string[]> = {
    budget: ['budget', 'finances', 'fiscal', 'impôt', 'dette'],
    securite: ['sécurité', 'police', 'terrorisme', 'défense', 'armée'],
    sante: ['santé', 'hôpital', 'médecin', 'vaccination', 'sécu', 'médicament'],
    environnement: ['climat', 'environnement', 'écolog', 'énergie', 'carbone'],
    immigration: ['immigration', 'étranger', 'asile', 'migr', 'frontière'],
    travail: ['travail', 'emploi', 'chômage', 'retraite', 'salaire'],
    education: ['éducation', 'école', 'université', 'enseignement', 'étudiant'],
    justice: ['justice', 'pénal', 'tribunal', 'magistrat', 'prison'],
    europe: ['europe', 'européen', 'bruxelles', 'commission européenne'],
    agriculture: ['agricult', 'paysan', 'rural', 'ferme'],
  };

  for (const [keyword, patterns_list] of Object.entries(patterns)) {
    if (patterns_list.some((p) => textLower.includes(p))) {
      keywords.push(keyword);
    }
  }

  return keywords.slice(0, 5);
}

// =============================================================================
// FULL SYNC
// =============================================================================

// =============================================================================
// SYNC VIDÉOS AN (videos.assemblee-nationale.fr)
// =============================================================================

/** Les dates ISO des N derniers jours, aujourd'hui compris, de la plus ancienne à la plus récente. */
function joursEnArriere(n: number): string[] {
  const dates: string[] = [];
  const aujourdhui = new Date();
  for (let i = n; i >= 0; i--) {
    const d = new Date(aujourdhui);
    d.setUTCDate(d.getUTCDate() - i);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

/**
 * Rattache les vidéos de l'Assemblée aux séances et aux réunions de commission.
 *
 * SANS `joursAvant`, on interroge la fenêtre récente de l'endpoint — environ
 * 120 vidéos. C'est ce que fait le passage nocturne, et c'est suffisant au
 * quotidien.
 *
 * AVEC `joursAvant`, on parcourt les journées une à une. C'est le rattrapage :
 * la fenêtre récente n'enrichit que vers l'avant, si bien qu'aucune vidéo de
 * commission antérieure à avril 2026 n'était en base — la synchronisation n'a
 * jamais vu ces journées et ne les aurait jamais vues. L'archive de l'endpoint
 * remonte pourtant au moins à mars 2023.
 */
export async function syncAnVideos(
  options: { joursAvant?: number } = {}
): Promise<{ linked: number }> {
  const { AnVideosClient } = await import('../sources/assemblee-nationale/an-videos-client.js');

  logger.info({ joursAvant: options.joursAvant ?? null }, 'Starting AN videos sync...');

  const client = new AnVideosClient();
  const videos = options.joursAvant
    ? await client.getVideosForDates(joursEnArriere(options.joursAvant))
    : await client.getAllVideos();

  if (videos.length === 0) {
    logger.warn('No AN videos fetched — aborting');
    return { linked: 0 };
  }

  let linked = 0;

  // --- Séances AN ---
  // Build: "YYYY-MM-DD|order" → url
  const seanceVideoMap = new Map<string, string>();
  for (const v of videos) {
    if (v.videoType !== 'seance' || v.seanceOrder === null) continue;
    const key = `${v.isoDate}|${v.seanceOrder}`;
    if (!seanceVideoMap.has(key)) seanceVideoMap.set(key, v.url);
  }

  // Load AN séances with CRSA ref (only these have videos)
  const anSeances = await prisma.reunion.findMany({
    where: {
      type: 'seance',
      compteRenduRef: { startsWith: 'CRSA' },
    },
    select: { id: true, dateDebut: true, compteRenduRef: true },
    orderBy: { dateDebut: 'asc' },
  });

  // Group by date, sort by CRSA number suffix → determines 1ère/2ème/3ème order
  const seancesByDate = new Map<string, typeof anSeances>();
  for (const r of anSeances) {
    const isoDate = r.dateDebut.toISOString().slice(0, 10);
    if (!seancesByDate.has(isoDate)) seancesByDate.set(isoDate, []);
    seancesByDate.get(isoDate)!.push(r);
  }

  for (const [isoDate, daySeances] of seancesByDate) {
    // Sort by CRSA ref number (NXX suffix) → ascending = chronological order
    daySeances.sort((a, b) => {
      const na = parseInt(a.compteRenduRef?.match(/N(\d+)$/)?.[1] ?? '0', 10);
      const nb = parseInt(b.compteRenduRef?.match(/N(\d+)$/)?.[1] ?? '0', 10);
      return na - nb;
    });

    for (let i = 0; i < daySeances.length; i++) {
      const order = i + 1; // 1-indexed
      const url = seanceVideoMap.get(`${isoDate}|${order}`);
      if (url) {
        await prisma.reunion.update({ where: { id: daySeances[i]!.id }, data: { urlVideo: url } });
        linked++;
      }
    }
  }

  logger.info({ linked: linked }, 'AN séances videos linked');

  // --- Commissions AN ---
  // Build: "YYYY-MM-DD|organeRef" → url (first video per commission+day)
  const commissionVideoMap = new Map<string, string>();
  for (const v of videos) {
    if (v.videoType !== 'commission' || !v.organeRef) continue;
    const key = `${v.isoDate}|${v.organeRef}`;
    if (!commissionVideoMap.has(key)) commissionVideoMap.set(key, v.url);
  }

  // Load AN commission meetings
  const anCommissions = await prisma.reunion.findMany({
    where: {
      type: 'commission',
      commission: { chambre: 'assemblee' },
    },
    select: { id: true, dateDebut: true, commission: { select: { organeRef: true } } },
  });

  for (const r of anCommissions) {
    const organeRef = r.commission?.organeRef;
    if (!organeRef) continue;
    const isoDate = r.dateDebut.toISOString().slice(0, 10);
    const url = commissionVideoMap.get(`${isoDate}|${organeRef}`);
    if (url) {
      await prisma.reunion.update({ where: { id: r.id }, data: { urlVideo: url } });
      linked++;
    }
  }

  logger.info({ total: linked }, 'AN videos sync completed');
  return { linked };
}

// =============================================================================
// SYNC VIDÉOS SÉNAT (scraping videos.senat.fr)
// =============================================================================

/**
 * Libellés de commission du catalogue vidéo qui diffèrent des nôtres.
 *
 * Le moteur imprime tantôt le nom complet — « Commission de la culture, de
 * l'éducation, de la communication et du sport », qui correspond au nôtre mot
 * pour mot — tantôt une forme courte. Relevé sur les 384 vidéos d'un an : cinq
 * libellés seulement s'écartent, et les voici. Une table explicite plutôt qu'un
 * rapprochement flou : c'est la recherche approximative sur les noms qui avait
 * attribué 46 018 amendements au mauvais député.
 *
 * Restent non résolus, à dessein : l'OPECST, « Groupe d'études » et
 * « Présidence » — les deux derniers ne sont pas des commissions, et l'OPECST
 * n'a pas de réunion du Sénat en base.
 */
const VIDEO_SENAT_ALIAS_COMMISSION: Record<string, string> = {
  'commission des lois':
    "Commission des lois constitutionnelles, de législation, du suffrage universel, du Règlement et d'administration générale",
  'delegation aux droits des femmes':
    "Délégation aux droits des femmes et à l'égalité des chances entre les hommes et les femmes",
  'delegation senatoriale aux outre mer': "Délégation sénatoriale à l'Outre-mer",
  'delegation aux collectivites territoriales':
    'Délégation sénatoriale aux collectivités territoriales et à la décentralisation',
  'delegation aux entreprises': 'Délégation sénatoriale aux entreprises',
};

/** Clé de comparaison d'un nom de commission : sans accent, sans ponctuation. */
function cleDeCommission(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/[^a-zA-Z0-9]+/gu, ' ')
    .trim()
    .toLowerCase();
}

export interface ResultatVideosCommissionSenat {
  /** Vidéos lues au catalogue. */
  videos: number;
  /** Réunions qui ont reçu leur vidéo. */
  liees: number;
  /** Vidéos dont le libellé d'instance ne désigne aucune commission connue. */
  commissionInconnue: number;
  /** Vidéos sans réunion en base à leur date : notre agenda ne la couvre pas. */
  sansReunion: number;
  /** Vidéos que plusieurs réunions pourraient réclamer : on ne tranche pas. */
  reunionAmbigue: number;
  /** Réunions pour lesquelles le catalogue offre plusieurs vidéos. */
  plusieursVideos: number;
}

/**
 * Rattache les vidéos de réunion de commission du Sénat.
 *
 * POURQUOI CETTE ÉTAPE EXISTE. `videos.senat.fr` diffuse les auditions de
 * commission — 384 sur un an, contre 512 pour la séance publique — et nous n'en
 * lisions aucune : le client filtrait sur « Séance publique » et rejetait tout
 * slug qui ne commençait pas par `seance-publique-du-`. Les 459 réunions de
 * commission du Sénat en base n'avaient donc jamais de vidéo, et
 * `captationVideo` y était même écrit en dur à `false`.
 *
 * COMMENT ON RAPPROCHE. Le slug d'une vidéo de commission ne porte pas de date
 * — « violences-dans-le-periscolaire--audition-d-emmanuel-gregoire » — mais sa
 * fiche donne la commission et le jour. C'est donc (commission, date) qui
 * désigne la réunion, et on exige les deux : rapprocher sur la seule date
 * donnerait la vidéo d'une commission à une autre réunie le même jour.
 *
 * CE QU'ON NE RATTACHE PAS. 307 vidéos sur 384 n'ont aucune réunion à leur date
 * dans notre base. Ce n'est pas un défaut de ce rapprochement mais de notre
 * couverture de l'agenda du Sénat, qui n'est moissonné que sur une fenêtre
 * autour du jour : le 24 juin, l'API du Sénat annonce une dizaine de réunions
 * de commission et nous n'en avons aucune venant de l'agenda.
 */
/** Pages de catalogue vidéo lues par le passage intraday. Neuf fiches par page. */
const PAGES_VIDEO_INTRADAY = 3;

/** Chaque compte est null quand son étape a échoué. */
export interface ResultatIntraday {
  agendaSenatReunions: number | null;
  agendaSenatSeances: number | null;
  videosSenatSeance: number | null;
  videosSenatCommission: number | null;
  videosAn: number | null;
  /** Rapprochements écrits (créés, modifiés, supprimés) */
  auditionsGouvernement: number | null;
}

/**
 * Une étape du passage intraday, isolée des autres : son échec est journalisé
 * et la suite tourne. Le 17/12/2026 à 16h UTC, une requête des vidéos de
 * l'Assemblée a expiré et le passage entier s'est arrêté, À la une comprise.
 */
export async function etapeIntraday<T>(nom: string, etape: () => Promise<T>): Promise<T | null> {
  try {
    return await etape();
  } catch (error) {
    logger.error({ error: errorMessage(error) }, `Intraday : ${nom} en échec`);
    return null;
  }
}

/**
 * Le rafraîchissement de la journée en cours.
 *
 * POURQUOI IL EXISTE. Le lot complet ne tourne qu'à 5 h. Une audition qui
 * s'achève à 11 h voit sa vidéo mise en ligne dans l'heure, et nous l'ignorons
 * jusqu'au lendemain matin : dix-huit heures de retard sur une information déjà
 * publique. Ce passage-ci ne rattrape que ce qui bouge à l'échelle de l'heure.
 *
 * CE QU'IL NE FAIT PAS. Ni dossiers, ni amendements, ni scrutins, ni statistiques
 * — rien de ce qui pèse la nuit. Et pas les comptes rendus : l'Assemblée publie
 * ses PDF de commission avec plusieurs jours de retard et le Sénat par page
 * hebdomadaire, ils n'ont donc rien à faire dans un passage horaire.
 *
 * NI L'AGENDA DE L'ASSEMBLÉE. Il ne se moissonne qu'en bloc, par l'archive
 * `Agenda.json.zip` : 7 360 réunions réécrites à chaque passage, mesurées à
 * l'essentiel des neuf minutes qu'a coûté la première version de cette
 * fonction. L'Assemblée publie son agenda plusieurs jours à l'avance, le
 * rafraîchir toutes les deux heures n'apporte rien. Ce qui bouge chez elle dans
 * la journée, c'est la vidéo, et elle est ici.
 *
 * LA FENÊTRE EST VOLONTAIREMENT COURTE. Deux jours en arrière, deux en avant :
 * de quoi voir une réunion ajoutée le matin même, un ordre du jour amendé après
 * coup ou une séance qui déborde sur la nuit, sans refaire les 76 jours du
 * passage nocturne. C'est ce qui garde le coût à quelques requêtes.
 */
export async function syncIntraday(): Promise<ResultatIntraday> {
  logger.info('Rafraîchissement intraday : début');

  const agenda = await etapeIntraday('agenda du Sénat', () => syncSenatAgenda({ daysBack: 2, daysAhead: 2 }));

  // Les catalogues vidéo sont classés du plus récent au plus ancien : trois
  // pages couvrent largement la journée. Les balayer en entier coûtait près de
  // deux minutes pour retrouver, à chaque passage, des vidéos déjà en base.
  const videosSenat = await etapeIntraday('vidéos de séance du Sénat', () => syncSenatVideos({ maxPages: PAGES_VIDEO_INTRADAY }));
  const videosSenatCommission = await etapeIntraday('vidéos de commission du Sénat', () =>
    syncSenatVideosCommission({ maxPages: PAGES_VIDEO_INTRADAY })
  );

  // L'Assemblée sert ses vidéos en deux requêtes, sans pagination : rien à borner.
  const videosAn = await etapeIntraday("vidéos de l'Assemblée", () => syncAnVideos());

  // Les réunions du Sénat ajoutées ou réécrites ci-dessus : leurs auditions de
  // ministres, sans attendre la nuit. Tout est recalculé en quelques secondes.
  // Un échec ne coûte pas les vidéos déjà rattachées : il est journalisé et la
  // nuit refera le calcul.
  const auditions = await etapeIntraday('auditions du Gouvernement', () => lierAuditionsGouvernement());

  const resultat: ResultatIntraday = {
    agendaSenatReunions: agenda ? agenda.reunionsCreated + agenda.reunionsUpdated : null,
    agendaSenatSeances: agenda ? agenda.created + agenda.updated : null,
    videosSenatSeance: videosSenat?.linked ?? null,
    videosSenatCommission: videosSenatCommission?.liees ?? null,
    videosAn: videosAn?.linked ?? null,
    auditionsGouvernement: auditions ? auditions.crees + auditions.modifiees + auditions.supprimees : null,
  };

  logger.info(resultat, 'Rafraîchissement intraday terminé');
  return resultat;
}

/**
 * Les noms propres d'un libellé, pour départager deux réunions d'un même jour.
 *
 * Une commission auditionne souvent deux personnes dans la journée. La fiche
 * vidéo les nomme — « Violences dans le périscolaire : Jean-Michel Blanquer » —
 * et l'ordre du jour aussi — « Audition de M. Jean-Michel Blanquer, ancien
 * ministre… ». On ne retient que les mots capitalisés d'au moins quatre
 * lettres : ce sont les patronymes et les institutions, pas les « Audition »,
 * « Commission » ou « Mme » qui reviennent partout.
 */
export function nomsPropres(libelle: string): Set<string> {
  const mots = libelle.match(/\p{Lu}[\p{L}’'-]{3,}/gu) ?? [];
  const communs = new Set([
    'audition', 'auditions', 'commission', 'examen', 'rapport', 'table', 'ronde',
    'projet', 'proposition', 'mission', 'information', 'table_ronde', 'monsieur',
    'madame', 'president', 'presidente', 'ministre', 'ancien', 'ancienne',
  ]);
  const retenus = new Set<string>();
  for (const mot of mots) {
    const cle = mot.normalize('NFD').replace(/[\u0300-\u036f]/gu, '').toLowerCase();
    if (!communs.has(cle)) retenus.add(cle);
  }
  return retenus;
}

/**
 * La réunion dont l'ordre du jour partage le plus de noms propres avec le titre
 * de la vidéo, à condition qu'elle soit seule à ce score.
 *
 * C'est un DÉPARTAGE, pas une recherche : il ne s'applique qu'entre deux ou
 * trois réunions déjà retenues par leur commission et leur date. Sans nom
 * propre commun, ou à égalité, on ne tranche pas.
 */
export function departagerParOrdreDuJour(
  titreVideo: string,
  candidats: Array<{ id: string; odjResume: string | null }>
): string | null {
  const attendus = nomsPropres(titreVideo);
  if (attendus.size === 0) return null;

  let meilleur: string | null = null;
  let meilleurScore = 0;
  let exAequo = false;

  for (const candidat of candidats) {
    const presents = nomsPropres(candidat.odjResume ?? '');
    let score = 0;
    for (const mot of attendus) if (presents.has(mot)) score += 1;

    if (score > meilleurScore) { meilleurScore = score; meilleur = candidat.id; exAequo = false; }
    else if (score === meilleurScore && score > 0) exAequo = true;
  }

  return meilleurScore > 0 && !exAequo ? meilleur : null;
}

export async function syncSenatVideosCommission(
  options: { maxPages?: number } = {}
): Promise<ResultatVideosCommissionSenat> {
  const { SenatVideosClient } = await import('../sources/senat/videos-client.js');

  const resultat: ResultatVideosCommissionSenat = {
    videos: 0, liees: 0, commissionInconnue: 0, sansReunion: 0,
    reunionAmbigue: 0, plusieursVideos: 0,
  };

  const commissions = await prisma.commission.findMany({
    where: { chambre: 'senat' },
    select: { id: true, nom: true },
  });
  const parNom = new Map<string, string>();
  for (const c of commissions) parNom.set(cleDeCommission(c.nom), c.id);

  const resoudre = (libelle: string): string | null => {
    const cle = cleDeCommission(libelle);
    const alias = VIDEO_SENAT_ALIAS_COMMISSION[cle];
    return parNom.get(cle) ?? (alias ? parNom.get(cleDeCommission(alias)) ?? null : null);
  };

  const reunions = await prisma.reunion.findMany({
    where: { type: 'commission', commission: { chambre: 'senat' } },
    select: { id: true, dateDebut: true, commissionId: true, odjResume: true },
  });
  const parCle = new Map<string, Array<{ id: string; odjResume: string | null }>>();
  for (const r of reunions) {
    if (!r.commissionId) continue;
    const cle = `${r.dateDebut.toISOString().slice(0, 10)}|${r.commissionId}`;
    parCle.set(cle, [...(parCle.get(cle) ?? []), { id: r.id, odjResume: r.odjResume }]);
  }

  const fiches = await new SenatVideosClient().getCommissionVideos(options.maxPages);
  resultat.videos = fiches.length;

  const dejaServies = new Set<string>();

  for (const fiche of fiches) {
    // Une réunion conjointe s'écrit « Commission A • Commission B ».
    const ids = fiche.commission
      .split('•')
      .map((part) => resoudre(part.trim()))
      .filter((id): id is string => id !== null);

    if (ids.length === 0) { resultat.commissionInconnue += 1; continue; }

    const cibles = ids.flatMap((id) => parCle.get(`${fiche.isoDate}|${id}`) ?? []);
    if (cibles.length === 0) { resultat.sansReunion += 1; continue; }

    // Une commission auditionne souvent deux personnes dans la journée :
    // l'ordre du jour les nomme, la fiche vidéo aussi.
    const reunionId =
      cibles.length === 1 ? cibles[0]!.id : departagerParOrdreDuJour(fiche.titre, cibles);
    if (!reunionId) { resultat.reunionAmbigue += 1; continue; }
    // Plusieurs auditions d'une même commission le même jour donnent plusieurs
    // vidéos pour une seule réunion : on garde la première et on le compte,
    // plutôt que de laisser la dernière écraser les autres en silence.
    if (dejaServies.has(reunionId)) { resultat.plusieursVideos += 1; continue; }
    dejaServies.add(reunionId);

    await prisma.reunion.update({
      where: { id: reunionId },
      data: { urlVideo: fiche.url, captationVideo: true },
    });
    resultat.liees += 1;
  }

  logger.info(resultat, 'Vidéos de commission du Sénat rattachées');
  return resultat;
}

export async function syncSenatVideos(options: { maxPages?: number } = {}): Promise<{ linked: number }> {
  const { SenatVideosClient } = await import('../sources/senat/videos-client.js');

  logger.info('Starting Sénat videos sync...');

  const client = new SenatVideosClient();
  const videos = await client.getAllVideos(options.maxPages);

  if (videos.length === 0) {
    logger.warn('No Sénat videos fetched — aborting');
    return { linked: 0 };
  }

  // Build lookup: "YYYY-MM-DD|moment" → url
  const videoMap = new Map<string, string>();
  for (const v of videos) {
    const key = `${v.isoDate}|${v.moment}`;
    if (!videoMap.has(key)) videoMap.set(key, v.url);
  }

  // Load Sénat séances from DB
  const reunions = await prisma.reunion.findMany({
    where: { type: 'seance', commission: { chambre: 'senat' } },
    select: { id: true, dateDebut: true },
  });

  logger.info({ reunions: reunions.length, videos: videos.length }, 'Matching videos to séances...');

  let linked = 0;

  for (const r of reunions) {
    const date = r.dateDebut;
    const isoDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const parisHour = new Date(date.toLocaleString('en-US', { timeZone: 'Europe/Paris' })).getHours();

    // Heuristic: matin < 13h, apres-midi 13h–20h, soir ≥ 20h
    const moment = parisHour < 13 ? 'matin' : parisHour < 20 ? 'apres-midi' : 'soir';

    const url = videoMap.get(`${isoDate}|${moment}`) || videoMap.get(`${isoDate}|apres-midi`) || null;

    if (url) {
      await prisma.reunion.update({ where: { id: r.id }, data: { urlVideo: url } });
      linked++;
    }
  }

  logger.info({ linked }, 'Sénat videos sync completed');
  return { linked };
}

// =============================================================================
// SYNC RÉUNIONS SÉNAT (scraping comptes rendus HTML)
// =============================================================================

/**
 * Comptes rendus de commission Sénat.
 *
 * Ce sync n'est plus la source des réunions — c'est l'agenda (`syncSenatAgenda`)
 * qui les crée, avec heure, salle et ordre du jour. Il apporte ici trois choses
 * que l'agenda ne donne pas :
 *
 *   - le lien vers le compte rendu intégral ;
 *   - les sénateurs cités, appariés par matricule ;
 *   - les réunions antérieures à la fenêtre de l'agenda, qu'il crée au jour
 *     (sans heure connue) faute d'autre trace.
 *
 * Ordre d'exécution : APRÈS `senat:agenda`, pour se rattacher aux réunions
 * qu'il vient de créer plutôt que d'en créer des doublons.
 */
export async function syncSenatReunions(options: { maxWeeks?: number } = {}): Promise<{
  created: number;
  updated: number;
  participantsLinked: number;
  comptesRendusFound: number;
  indexesErrored: number;
  legacyMigrated: number;
  legacyMerged: number;
}> {
  const { SenatReunionsClient } = await import('../sources/senat/reunions-client.js');

  logger.info('Starting Sénat comptes rendus sync...');

  const legacy = await reconcileSenatCommissionReunions();

  const client = new SenatReunionsClient();
  const { refs, indexesErrored } = await client.discoverComptesRendus();

  // `maxWeeks` reste accepté pour compatibilité d'appel : on le convertit en
  // borne de date plutôt qu'en nombre de pages à deviner.
  const cutoff = options.maxWeeks
    ? new Date(Date.now() - options.maxWeeks * 7 * 86_400_000).toISOString().slice(0, 10)
    : null;
  const selected = cutoff ? refs.filter((r) => r.date >= cutoff) : refs;

  logger.info(
    { comptesRendus: refs.length, selected: selected.length, cutoff },
    'Comptes rendus discovered — starting DB sync...'
  );

  const commissions = await prisma.commission.findMany({
    where: { chambre: 'senat' },
    select: { id: true, organeRef: true },
  });
  const commissionByOrganeRef = new Map(
    commissions.filter((c) => c.organeRef).map((c) => [c.organeRef!, c.id])
  );

  const senateurs = await prisma.parlementaire.findMany({
    where: { chambre: 'senat', sourceId: { not: null } },
    select: { id: true, sourceId: true },
  });
  const idByMatricule = new Map<string, string>();
  for (const s of senateurs) {
    if (s.sourceId) idByMatricule.set(s.sourceId.toUpperCase(), s.id);
  }
  await ajouterIdentifiantsConserves(prisma, 'senat', idByMatricule);

  let created = 0;
  let updated = 0;
  let participantsLinked = 0;

  for (const ref of selected) {
    try {
      const dayStart = new Date(`${ref.date}T00:00:00.000Z`);
      const dayEnd = new Date(`${ref.date}T23:59:59.999Z`);

      // Les réunions déjà posées par l'agenda pour cette commission ce jour-là.
      const existing = await prisma.reunion.findMany({
        where: {
          organeRef: ref.organeRef,
          type: 'commission',
          dateDebut: { gte: dayStart, lte: dayEnd },
        },
        select: {
          id: true,
          compteRenduRef: true,
          odjResume: true,
          participants: { select: { id: true } },
        },
      });

      let targets = existing;

      if (targets.length === 0) {
        // Hors fenêtre de l'agenda : le compte rendu est la seule trace. On crée
        // une réunion au jour, sans heure (midi UTC pour éviter qu'un décalage
        // de fuseau la fasse basculer la veille à l'affichage).
        const uid = `SENAT_CR_${ref.organeRef}_${ref.date.replace(/-/g, '')}`;
        const commissionId = commissionByOrganeRef.get(ref.organeRef) || null;

        const createdRow = await prisma.reunion.upsert({
          where: { uid },
          create: {
            uid,
            type: 'commission',
            dateDebut: new Date(`${ref.date}T12:00:00.000Z`),
            dateFin: null,
            lieu: 'Sénat',
            etat: 'confirme',
            odjResume: null,
            odjComplet: null,
            captationVideo: false,
            ouvertePresse: false,
            compteRenduRef: ref.url,
            organeRef: ref.organeRef,
            commissionId,
          },
          update: { compteRenduRef: ref.url, commissionId },
          select: {
            id: true,
            compteRenduRef: true,
            odjResume: true,
            participants: { select: { id: true } },
          },
        });
        created++;
        targets = [createdRow];
      } else {
        const toUpdate = targets.filter((t) => t.compteRenduRef !== ref.url);
        if (toUpdate.length > 0) {
          await prisma.reunion.updateMany({
            where: { id: { in: toUpdate.map((t) => t.id) } },
            data: { compteRenduRef: ref.url },
          });
          updated += toUpdate.length;
        }
      }

      // Les sénateurs cités ne sont récupérés que si la réunion n'en a pas
      // encore : télécharger ~270 comptes rendus à chaque passage serait inutile.
      // On ne retélécharge un compte rendu que s'il manque quelque chose : sur
      // ~270 pages à chaque passage, tout refetch systématiquement serait
      // gratuit en base mais coûteux pour senat.fr.
      const needsParticipants = targets.filter((t) => t.participants.length === 0);
      const needsOdj = targets.filter((t) => !t.odjResume);
      if (needsParticipants.length === 0 && needsOdj.length === 0) continue;

      const content = await client.fetchCompteRendu(ref);
      if (!content) continue;

      // Ordre du jour : hors fenêtre de l'agenda, le compte rendu est la seule
      // source. Sans ça l'onglet Historique n'affiche qu'une date nue, et il
      // n'y a aucun texte exploitable pour rattacher la réunion à un dossier.
      if (content.odjItems.length > 0 && needsOdj.length > 0) {
        {
          await prisma.reunion.updateMany({
            where: { id: { in: needsOdj.map((t) => t.id) } },
            data: {
              odjResume: content.odjItems.join(' | ').substring(0, 500),
              odjComplet: content.odjItems.join('\n').substring(0, 5000),
            },
          });
        }
      }

      if (content.matricules.length === 0) continue;

      for (const target of needsParticipants) {
        for (const matricule of content.matricules) {
          const parlementaireId = idByMatricule.get(matricule);
          if (!parlementaireId) continue;

          await prisma.reunionParticipant.upsert({
            where: {
              reunionId_parlementaireId: { reunionId: target.id, parlementaireId },
            },
            create: { reunionId: target.id, parlementaireId, presence: 'present' },
            update: {},
          });
          participantsLinked++;
        }
      }
    } catch (err) {
      logger.warn({ url: ref.url, error: errorMessage(err) }, 'Error syncing compte rendu');
    }
  }

  const result = {
    created,
    updated,
    participantsLinked,
    comptesRendusFound: refs.length,
    indexesErrored,
    legacyMigrated: legacy.migrated,
    legacyMerged: legacy.merged,
  };
  logger.info(result, 'Sénat comptes rendus sync completed');
  return result;
}

/**
 * Réconcilie les réunions de commission Sénat issues des différentes sources.
 *
 * Deux catégories de lignes doivent céder la place à une réunion d'agenda quand
 * il en existe une le même jour pour la même commission — l'agenda est toujours
 * plus précis (heure, salle, ordre du jour détaillé) :
 *
 *   1. `SENAT_<date>_<slug>` — l'ancien scraping. Ces lignes portent un
 *      `organe_ref` au format des slugs de commission d'alors (`senat-com-lois`),
 *      qui ne correspond plus à rien depuis leur renommage : 141 des 144
 *      réunions en production sont orphelines de commission.
 *
 *   2. `SENAT_CR_<organeRef>_<date>` — les réunions au jour créées par le sync
 *      des comptes rendus hors fenêtre de l'agenda. La fenêtre glisse, et rien
 *      n'interdit qu'elle finisse par couvrir une date déjà pourvue.
 *
 * Dans les deux cas on transfère compte rendu et participants vers la réunion
 * d'agenda avant de supprimer le doublon. Sans jumelle, la ligne est conservée
 * (elle est alors la seule trace de la réunion) et son `organe_ref` corrigé.
 *
 * Idempotent, et sort immédiatement quand il n'y a rien à réconcilier.
 */
async function reconcileSenatCommissionReunions(): Promise<{ migrated: number; merged: number }> {
  const candidates = await prisma.reunion.findMany({
    where: {
      type: 'commission',
      OR: [{ organeRef: { startsWith: 'senat-' } }, { uid: { startsWith: 'SENAT_CR_' } }],
    },
    select: {
      id: true,
      uid: true,
      organeRef: true,
      dateDebut: true,
      compteRenduRef: true,
      participants: { select: { parlementaireId: true } },
    },
  });

  if (candidates.length === 0) return { migrated: 0, merged: 0 };

  const commissions = await prisma.commission.findMany({
    where: { chambre: 'senat' },
    select: { id: true, organeRef: true },
  });
  const commissionByOrganeRef = new Map(
    commissions.filter((c) => c.organeRef).map((c) => [c.organeRef!, c.id])
  );

  let migrated = 0;
  let merged = 0;

  for (const row of candidates) {
    try {
      // `senat-com-lois` → `COM-LOIS`, `senat-comeur-afeu` → `COMEUR-AFEU`.
      // Les `SENAT_CR_*` portent déjà le bon code : le remplacement est neutre.
      const organeRef = row.organeRef!.replace(/^senat-/, '').toUpperCase();
      const commissionId = commissionByOrganeRef.get(organeRef) || null;

      const day = row.dateDebut.toISOString().slice(0, 10);
      const twin = await prisma.reunion.findFirst({
        where: {
          organeRef,
          type: 'commission',
          uid: { startsWith: 'SENAT_AGENDA_' },
          dateDebut: {
            gte: new Date(`${day}T00:00:00.000Z`),
            lte: new Date(`${day}T23:59:59.999Z`),
          },
          id: { not: row.id },
        },
        // La plus matinale, pour rattacher le compte rendu à l'ouverture.
        orderBy: { dateDebut: 'asc' },
        select: { id: true, compteRenduRef: true },
      });

      if (!twin) {
        if (row.organeRef !== organeRef || !commissionId) {
          await prisma.reunion.update({
            where: { id: row.id },
            data: { organeRef, commissionId },
          });
          migrated++;
        }
        continue;
      }

      for (const p of row.participants) {
        await prisma.reunionParticipant.upsert({
          where: {
            reunionId_parlementaireId: {
              reunionId: twin.id,
              parlementaireId: p.parlementaireId,
            },
          },
          create: { reunionId: twin.id, parlementaireId: p.parlementaireId, presence: 'present' },
          update: {},
        });
      }

      if (!twin.compteRenduRef && row.compteRenduRef) {
        await prisma.reunion.update({
          where: { id: twin.id },
          data: { compteRenduRef: row.compteRenduRef },
        });
      }

      // Les participants du doublon partent en cascade avec lui.
      await prisma.reunion.delete({ where: { id: row.id } });
      merged++;
    } catch (err) {
      logger.warn({ uid: row.uid, error: errorMessage(err) }, 'Failed to reconcile reunion');
    }
  }

  if (migrated > 0 || merged > 0) {
    logger.info({ migrated, merged }, 'Sénat commission reunions reconciled');
  }
  return { migrated, merged };
}

// =============================================================================
// SYNC AGENDA SÉNAT (séances publiques à venir via API senat.fr)
// =============================================================================

/**
 * Agenda Sénat : séances publiques ET réunions de commission.
 *
 * L'API ne couvre qu'une fenêtre glissante correspondant en gros à la session
 * en cours (constaté : rien avant fin décembre 2025 depuis août 2026, et rien
 * au-delà de l'agenda publié). Elle est donc la source des réunions
 * RÉCENTES et À VENIR ; l'historique plus ancien reste du ressort des comptes
 * rendus (`syncSenatReunions`), qui sont rétrospectifs mais remontent loin.
 *
 * Une seule passe réseau alimente les deux types.
 */
export async function syncSenatAgenda(
  options: { daysBack?: number; daysAhead?: number } = {}
): Promise<{ created: number; updated: number; reunionsCreated: number; reunionsUpdated: number }> {
  const { SenatAgendaClient } = await import('../sources/senat/agenda-client.js');

  // La fenêtre déborde sur le passé : un ordre du jour est fréquemment amendé
  // après la réunion, et les comptes rendus arrivent avec quelques jours de retard.
  const daysBack = options.daysBack ?? 45;
  const daysAhead = options.daysAhead ?? 30;

  logger.info({ daysBack, daysAhead }, 'Starting Sénat agenda sync (séances + commissions)...');

  const client = new SenatAgendaClient();
  const { seances, reunions } = await client.getAgenda(daysBack, daysAhead);

  logger.info(
    { seances: seances.length, reunions: reunions.length },
    'Sénat agenda fetched — starting DB upsert...'
  );

  const hemicycle = await prisma.commission.findFirst({
    where: { slug: 'senat-senat-5eme-republique' },
    select: { id: true },
  });
  const hemicycleId = hemicycle?.id || null;

  if (!hemicycleId) {
    logger.warn('Commission "senat-senat-5eme-republique" not found — séances will have no commission link');
  }

  // Les réunions de commission se résolvent sur `organe_ref` (COM-FINC…), qui
  // est stable, et surtout pas sur le slug : les slugs des commissions Sénat
  // ont déjà été renommés une fois, ce qui avait orphelin 141 réunions.
  const commissions = await prisma.commission.findMany({
    where: { chambre: 'senat' },
    select: { id: true, organeRef: true },
  });
  const commissionByOrganeRef = new Map(
    commissions.filter((c) => c.organeRef).map((c) => [c.organeRef!, c.id])
  );

  let created = 0;
  let updated = 0;

  for (const s of seances) {
    try {
      const reunionData = {
        uid: s.uid,
        type: 'seance' as const,
        dateDebut: s.dateDebut,
        dateFin: null,
        lieu: 'Sénat',
        etat: s.etat,
        odjResume: s.odjResume,
        odjComplet: s.odjItems.join('\n') || null,
        captationVideo: true,
        ouvertePresse: false,
        organeRef: 'PO78718',
        commissionId: hemicycleId,
      };

      const existing = await prisma.reunion.findUnique({ where: { uid: s.uid } });

      if (existing) {
        await prisma.reunion.update({ where: { id: existing.id }, data: reunionData });
        updated++;
      } else {
        await prisma.reunion.create({ data: { ...reunionData, compteRenduRef: null } });
        created++;
      }
    } catch (err) {
      logger.warn({ uid: s.uid, error: errorMessage(err) }, 'Error syncing Sénat agenda séance');
    }
  }

  let reunionsCreated = 0;
  let reunionsUpdated = 0;

  for (const r of reunions) {
    try {
      const commissionId = commissionByOrganeRef.get(r.organeRef) || null;
      if (!commissionId) {
        logger.warn({ organeRef: r.organeRef, uid: r.uid }, 'No commission for organeRef — reunion left unlinked');
      }

      // `compteRenduRef` est volontairement absent de l'update : il est posé par
      // `syncSenatReunions` à partir des comptes rendus, l'agenda ne le connaît
      // pas et l'écraserait à null à chaque passage.
      const reunionData = {
        uid: r.uid,
        type: 'commission' as const,
        dateDebut: r.dateDebut,
        dateFin: null,
        lieu: r.lieu,
        etat: r.etat,
        odjResume: r.odjResume,
        odjComplet: r.odjItems.join('\n') || null,
        ouvertePresse: false,
        organeRef: r.organeRef,
        commissionId,
      };

      const existing = await prisma.reunion.findUnique({ where: { uid: r.uid } });

      if (existing) {
        // `captationVideo` est volontairement absent de l'update, comme
        // `compteRenduRef` : l'agenda du Sénat n'annonce pas si la réunion est
        // filmée, c'est `syncSenatVideosCommission` qui l'établit en trouvant
        // la vidéo. L'écrire à `false` ici défaisait ce qu'elle venait de
        // poser — 204 réunions avaient une vidéo tout en étant marquées non
        // filmées, et l'intraday refaisait le dégât toutes les deux heures.
        await prisma.reunion.update({ where: { id: existing.id }, data: reunionData });
        reunionsUpdated++;
      } else {
        await prisma.reunion.create({
          data: { ...reunionData, compteRenduRef: null, captationVideo: false },
        });
        reunionsCreated++;
      }
    } catch (err) {
      logger.warn({ uid: r.uid, error: errorMessage(err) }, 'Error syncing Sénat commission reunion');
    }
  }

  logger.info(
    { created, updated, reunionsCreated, reunionsUpdated },
    'Sénat agenda sync completed'
  );
  return { created, updated, reunionsCreated, reunionsUpdated };
}

// =============================================================================
// SYNC SÉANCES ODJ (enrichissement des réunions depuis le CSV AN)
// =============================================================================

export async function syncSeancesODJ(): Promise<{
  updated: number;
  totalCsvRows: number;
  matched: number;
}> {
  const { SeancesODJClient } = await import('../sources/assemblee-nationale/seances-odj-client.js');

  logger.info('Starting séances ODJ sync (CSV enrichment)...');

  const client = new SeancesODJClient(17);
  const seances = await client.getSeancesODJ();

  let updated = 0;
  let matched = 0;

  for (const seance of seances) {
    try {
      // Skip rows with no ODJ content — nothing to enrich
      if (!seance.odjResume && !seance.odjComplet) continue;

      // Find all séances publiques on the same calendar day
      const startOfDay = new Date(`${seance.date}T00:00:00.000Z`);
      const endOfDay = new Date(`${seance.date}T23:59:59.999Z`);

      const candidates = await prisma.reunion.findMany({
        where: {
          type: 'seance',
          dateDebut: { gte: startOfDay, lte: endOfDay },
        },
        select: { id: true, dateDebut: true, odjResume: true, odjComplet: true },
      });

      // seance.dateDebut is already correct UTC (timezone conversion handled by the client)
      const matchingReunions = candidates.filter(
        (r) => r.dateDebut.getUTCHours() === seance.dateDebut.getUTCHours()
      );

      for (const reunion of matchingReunions) {
        matched++;

        // Only enrich if currently empty — existing rich data from the AN ZIP takes priority
        if (reunion.odjResume || reunion.odjComplet) continue;

        await prisma.reunion.update({
          where: { id: reunion.id },
          data: {
            odjResume: seance.odjResume || null,
            odjComplet: seance.odjComplet || null,
          },
        });
        updated++;
      }
    } catch (err) {
      logger.warn({ date: seance.date, heure: seance.heure, error: errorMessage(err) }, 'Error processing séance ODJ row');
    }
  }

  logger.info({ updated, totalCsvRows: seances.length, matched }, 'Séances ODJ sync completed');

  return { updated, totalCsvRows: seances.length, matched };
}

export async function fullSync(): Promise<void> {
  logger.info('Starting full sync (Assemblée Nationale + Sénat)...');
  const startTime = Date.now();

  try {
    // Sync Assemblée Nationale
    const anSyncLog = await prisma.syncLog.create({
      data: {
        source: 'assemblee_nationale',
        dataType: 'deputes',
        type: 'full',
        statut: 'started',
        startedAt: new Date(),
      },
    });

    const deputes = await syncDeputes(true);

    // Mettre à jour l'état de la source
    const anFreshness = await checkSourceFreshness('assemblee_nationale:deputes');
    await updateSourceState(
      'assemblee_nationale:deputes',
      anFreshness.currentEtag,
      anFreshness.currentLastModified,
      { itemsCreated: deputes.created, itemsUpdated: deputes.updated }
    );

    await prisma.syncLog.update({
      where: { id: anSyncLog.id },
      data: {
        statut: 'completed',
        completedAt: new Date(),
        itemsCreated: deputes.created,
        itemsUpdated: deputes.updated,
        metadata: { deputes },
      },
    });

    // Sync Sénat
    const senatSyncLog = await prisma.syncLog.create({
      data: {
        source: 'senat',
        dataType: 'senateurs',
        type: 'full',
        statut: 'started',
        startedAt: new Date(),
      },
    });

    const senateurs = await syncSenateurs(true);

    // Mettre à jour l'état de la source Sénat
    const senatFreshness = await checkSourceFreshness('senat:senateurs');
    await updateSourceState(
      'senat:senateurs',
      senatFreshness.currentEtag,
      senatFreshness.currentLastModified,
      { itemsCreated: senateurs.created, itemsUpdated: senateurs.updated }
    );

    await prisma.syncLog.update({
      where: { id: senatSyncLog.id },
      data: {
        statut: 'completed',
        completedAt: new Date(),
        itemsCreated: senateurs.created,
        itemsUpdated: senateurs.updated,
        metadata: { senateurs },
      },
    });

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    logger.info({
      duration: `${duration}s`,
      deputes: deputes.created + deputes.updated,
      senateurs: senateurs.created + senateurs.updated,
    }, 'Full sync completed successfully');
  } catch (error) {
    logger.error({ error: errorMessage(error) }, 'Full sync failed');
    throw error;
  }
}

export async function incrementalSync(): Promise<void> {
  logger.info('Starting incremental sync (AN + Sénat)...');
  await syncDeputes(false);
  await syncSenateurs(false);
  logger.info('Incremental sync completed');
}

// =============================================================================
// SMART SYNC - Sync intelligent basé sur la fraîcheur des sources
// =============================================================================

export interface SmartSyncOptions {
  force?: boolean; // Forcer le sync même si pas de changement
  sources?: string[]; // Sources spécifiques à synchroniser
  all?: boolean; // Tout synchroniser dans le bon ordre
  includeScrutins?: boolean;
  includeAmendements?: boolean;
  includeInterventions?: boolean;
  includeDossiers?: boolean;
  includeLobbying?: boolean;
  includeDeclarations?: boolean; // Déclarations HATVP des parlementaires et des membres du Gouvernement
  includeMandatsLocaux?: boolean; // Mandats locaux des parlementaires (Répertoire national des élus, Sénat)
  includeCommissions?: boolean;
  includeSenatHisto?: boolean; // Anciens sénateurs (ODSEN)
  includeGouvernements?: boolean; // Gouvernements, postes ministériels, présidences de la République et de l'Assemblée (AMO30)
  includeBilanGouvernement?: boolean; // Bilan des gouvernements : projets de loi, 49.3, motions de censure, réponses en séance
  includeQuestions?: boolean; // Questions écrites, orales et au Gouvernement (AN, Sénat) et leurs rattachements
  includeApplicationLois?: boolean; // Application des lois (baromètre LexImpact) et rattachement aux dossiers
  includeReunions?: boolean;
  includeSenatReunions?: boolean;
  includeSenatAgenda?: boolean;
  includeSenatFonctions?: boolean; // Fonctions datées des sénateurs (export_sens)
  includeSenatDossierCommissions?: boolean; // Commissions saisies des dossiers Sénat
  includeSenatVideos?: boolean;
  includeAnVideos?: boolean;
  includeCandidatures?: boolean;
  includePetitions?: boolean; // Pétitions citoyennes (data.gouv.fr) et leur parcours
  includeSeancesODJ?: boolean;
  scrutinsLimit?: number;
  reunionsLimit?: number;
  amendementsLimit?: number;
  interventionsLimit?: number;
  dossiersLimit?: number;
  lobbyingLimit?: number;
  skipStatsCalculation?: boolean; // Ne pas recalculer les stats après le sync
  skipIAEnrichment?: boolean; // Aucun appel à Mistral ni à Tavily : ni enrichissement IA, ni liens « contexte » des sujets
}

export interface SmartSyncResult {
  sourcesChecked: string[];
  sourcesChanged: string[];
  sourcesSkipped: string[];
  /**
   * Sources dont la synchronisation a levé une exception.
   *
   * Sans cette liste, un échec était indiscernable d'un succès à zéro item : le
   * catch écrivait `{ created: 0, updated: 0 }` et la source restait dans
   * `sourcesChanged`, donc le récapitulatif l'affichait en ✅. Les amendements
   * AN ont ainsi échoué sept jours sur huit sans que rien ne le signale.
   */
  sourcesFailed: string[];
  results: Record<
    string,
    { created: number; updated: number; skipped?: boolean; failed?: boolean; error?: string }
  >;
  duration: string;
}

/**
 * Smart sync - Vérifie la fraîcheur des sources avant de synchroniser
 * Ne télécharge que les sources qui ont changé depuis le dernier sync
 */
export async function smartSync(options: SmartSyncOptions = {}): Promise<SmartSyncResult> {
  const startTime = Date.now();
  const results: SmartSyncResult = {
    sourcesChecked: [],
    sourcesChanged: [],
    sourcesSkipped: [],
    sourcesFailed: [],
    results: {},
    duration: '0s',
  };

  logger.info({ options }, 'Starting smart sync...');

  // Événements institutionnels : liste curée en dur, aucun appel réseau, quelques
  // millisecondes. Elle passe donc HORS de la boucle de fraîcheur (il n'y a aucune
  // source distante à interroger) et se rejoue à chaque batch, ce qui propage en
  // prod toute correction faite dans le code sans commande manuelle.
  // Ce que ça ne fait PAS : découvrir une date de décret. C'est le rôle du
  // contrôle `evenements_a_revoir` de data-quality.ts, qui signale les entrées
  // périmées au lieu de compter sur la mémoire de quelqu'un.
  if (options.all) {
    try {
      const { syncEvenements } = await import('./evenements.js');
      const evts = await syncEvenements(prisma);
      results.sourcesChecked.push('clair:evenements');
      results.sourcesChanged.push('clair:evenements');
      results.results['clair:evenements'] = { created: evts.created, updated: evts.updated };
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Échec de la synchronisation des événements');
      results.sourcesFailed.push('clair:evenements');
      results.results['clair:evenements'] = {
        created: 0,
        updated: 0,
        failed: true,
        error: errorMessage(error),
      };
    }
  }

  // Les journées du Sénat réécrites par l'étape des interventions, que le
  // rattachement aux scrutins, joué en fin de batch, doit reprendre.
  let journeesSenatRevisees: string[] = [];

  // Séances AN écrites ou réécrites par les lectures syceron de la nuit : le
  // rattachement des débats aux scrutins réaligne leurs liens par différence.
  const seancesANEcrites = new Set<string>();

  // Déterminer quelles sources vérifier (ordre important pour les relations)
  let sourcesToCheck: string[];

  if (options.all) {
    // Tout synchroniser dans le bon ordre (relations d'abord)
    sourcesToCheck = [
      // 1. Commissions en premier : syncDeputes() appelle backfillCommissionMandats()
      //    qui requiert que les commissions soient déjà en DB pour lier les mandats
      'assemblee_nationale:commissions',
      // 2. Parlementaires (nécessaires pour les autres sources)
      'assemblee_nationale:deputes',
      'senat:senateurs',
      // 2b. Anciens sénateurs (ODSEN) : après senateurs.json (réconcilie ses mandats
      //     courants), avant les scrutins (les votes historiques ont besoin du roster)
      'senat:senateurs_histo',
      // 2c. Fonctions datées des sénateurs (bureau du Sénat, commissions,
      //     groupes) : après 'senat:senateurs', dont l'annuaire du jour sert de
      //     contrôle aux appartenances de commission du dump export_sens
      'senat:fonctions',
      // 2d. Gouvernements (AMO30, archive déjà téléchargée pour les commissions) :
      //     après les parlementaires, que le rattachement des ministres lit.
      'assemblee_nationale:gouvernements',
      // 3. Scrutins et votes
      'assemblee_nationale:scrutins',
      'senat:scrutins',
      // 4. Amendements
      'assemblee_nationale:amendements',
      'senat:amendements',
      // 5. Dossiers législatifs (lie scrutins et amendements aux textes de loi)
      'assemblee_nationale:dossiers',
      'senat:dossiers',
      // 6. Interventions. Côté AN c'est syceron : DILA ne publie plus rien
      //    depuis janvier 2026, et sa matière n'était pas segmentée.
      'assemblee_nationale:interventions',
      'senat:interventions',
      // 6b. Bilan des gouvernements : lit les postes (2d), les scrutins (3), les
      //     dossiers (5) et les réponses en séance (6), plus le dump DOSLEG.
      'clair:bilan_gouvernement',
      // 6c. Questions au Gouvernement : après les parlementaires (fiches), les
      //     gouvernements (postes) et les débats (échange en séance d'une QG,
      //     poste de la réponse rattaché par le bilan 6b).
      'assemblee_nationale:questions',
      'senat:questions',
      'clair:questions_liaison',
      // 6d. Application des lois (baromètre LexImpact, data.gouv.fr), puis son
      //     rattachement : après les dossiers (5) et les gouvernements (2d).
      //     Le fichier est régénéré vers 05:05 UTC : la nuit lit celui de la veille.
      'leximpact:application_lois',
      'clair:application_lois_liaison',
      // 7. Lobbying, puis les déclarations HATVP : après les parlementaires (1)
      //    et les gouvernements (2d), auxquels elles se rattachent.
      'hatvp:lobbyistes',
      'hatvp:declarations',
      // 7b. Mandats locaux des parlementaires (Répertoire national des élus et
      //     Sénat, #198) : après les fiches des deux chambres (1), dont le
      //     statut décide si le Sénat doit confirmer un mandat.
      'interieur:mandats_locaux',
      // 8. Réunions / Agenda (nécessite commissions + parlementaires)
      'assemblee_nationale:reunions',
      // 9. Séances publiques ODJ (enrichissement CSV — doit venir après reunions)
      'assemblee_nationale:seances_odj',
      // 10. Agenda Sénat : crée les séances publiques ET les réunions de
      //     commission (API senat.fr). Doit précéder les comptes rendus.
      'senat:agenda',
      // 10b. Commissions saisies des dossiers Sénat (scraping) : après
      //      'senat:dossiers' qui crée les dossiers, et après les commissions
      // 11. Comptes rendus Sénat : rattache compte rendu et sénateurs cités aux
      //     réunions ci-dessus, et complète l'historique hors fenêtre de l'agenda
      'senat:reunions',
      'senat:dossier_commissions',
      // 11a. Membres du Gouvernement entendus en commission : lit les ordres du
      //      jour des deux chambres (8 à 11) et les postes (2d).
      'clair:auditions_gouvernement',
      // 11b. Pétitions citoyennes (data.gouv.fr), puis leur parcours : après
      //      les commissions (rattachement), les dossiers (procédure
      //      « Pétitions ») et l'agenda AN (étapes en commission).
      'datagouv:petitions_an',
      'datagouv:petitions_senat',
      'clair:petitions_parcours',
      // 11c. Textes que les pétitions suivies citent ou désignent : après le
      //      parcours, qui dit quelles pétitions sont suivies, et après les
      //      dossiers des deux chambres.
      'clair:petitions_textes',
      // 11d. Textes repris (#165) : les articles des propositions déposées ces
      //      derniers jours, puis la comparaison de tous les dépôts. Après les
      //      dossiers AN, qui donnent la référence du texte déposé.
      'clair:textes_repris',
      // 12. Vidéos Sénat (scraping videos.senat.fr — lie les replays aux séances)
      'senat:videos',
      // 12. Vidéos AN (videos.assemblee-nationale.fr — séances + commissions)
      'assemblee_nationale:videos',
      // 13. Candidatures aux élections. En dernier, et après les parlementaires :
      //     le rattachement d'un candidat à sa fiche lit le corpus, et un
      //     sénateur arrivé le matin même doit y être avant qu'on cherche à le
      //     reconnaître.
      'interieur:candidatures',
    ];
  } else {
    sourcesToCheck = options.sources || [
      'assemblee_nationale:deputes',
      'senat:senateurs',
      ...(options.includeSenatHisto ? ['senat:senateurs_histo'] : []),
      ...(options.includeGouvernements ? ['assemblee_nationale:gouvernements'] : []),
      ...(options.includeCommissions ? ['assemblee_nationale:commissions'] : []),
      ...(options.includeScrutins ? ['assemblee_nationale:scrutins', 'senat:scrutins'] : []),
      ...(options.includeAmendements ? ['assemblee_nationale:amendements', 'senat:amendements'] : []),
      ...(options.includeDossiers ? ['assemblee_nationale:dossiers', 'senat:dossiers'] : []),
      ...(options.includeInterventions ? ['assemblee_nationale:interventions', 'senat:interventions'] : []),
      ...(options.includeBilanGouvernement ? ['clair:bilan_gouvernement'] : []),
      ...(options.includeQuestions ? ['assemblee_nationale:questions', 'senat:questions', 'clair:questions_liaison'] : []),
      ...(options.includeApplicationLois ? ['leximpact:application_lois', 'clair:application_lois_liaison'] : []),
      ...(options.includeLobbying ? ['hatvp:lobbyistes'] : []),
      ...(options.includeDeclarations ? ['hatvp:declarations'] : []),
      ...(options.includeMandatsLocaux ? ['interieur:mandats_locaux'] : []),
      ...(options.includeReunions ? ['assemblee_nationale:reunions', 'clair:auditions_gouvernement'] : []),
      ...(options.includeSeancesODJ ? ['assemblee_nationale:seances_odj'] : []),
      ...(options.includeSenatAgenda ? ['senat:agenda'] : []),
      ...(options.includeSenatReunions ? ['senat:reunions'] : []),
      ...(options.includeSenatFonctions ? ['senat:fonctions'] : []),
      ...(options.includeSenatDossierCommissions ? ['senat:dossier_commissions'] : []),
      ...(options.includeSenatVideos ? ['senat:videos'] : []),
      ...(options.includeAnVideos ? ['assemblee_nationale:videos'] : []),
      ...(options.includeCandidatures ? ['interieur:candidatures'] : []),
      ...(options.includePetitions ? ['datagouv:petitions_an', 'datagouv:petitions_senat', 'clair:petitions_parcours', 'clair:petitions_textes'] : []),
    ];
  }

  for (const sourceKey of sourcesToCheck) {
    results.sourcesChecked.push(sourceKey);

    try {
      // Vérifier si la source a changé
      const freshness = await checkSourceFreshness(sourceKey);

      if (!freshness.hasChanged && !options.force) {
        logger.info({ sourceKey, lastSyncAt: freshness.lastSyncAt }, 'Source unchanged, skipping');
        results.sourcesSkipped.push(sourceKey);
        results.results[sourceKey] = { created: 0, updated: 0, skipped: true };

        // Mettre à jour la date de dernière vérification
        await updateSourceCheckTime(sourceKey);

        // Logger le skip
        const skipParts = sourceKey.split(':');
        const skipSource = skipParts[0] || 'unknown';
        const skipDataType = skipParts[1] || 'all';
        await prisma.syncLog.create({
          data: {
            source: skipSource,
            dataType: skipDataType,
            type: 'incremental',
            statut: 'skipped',
            startedAt: new Date(),
            completedAt: new Date(),
            metadata: {
              reason: 'source_unchanged',
              lastModified: freshness.currentLastModified,
              etag: freshness.currentEtag,
            },
          },
        });

        continue;
      }

      results.sourcesChanged.push(sourceKey);

      // Créer le log de sync
      const logParts = sourceKey.split(':');
      const logSource = logParts[0] || 'unknown';
      const logDataType = logParts[1] || 'all';
      const syncLog = await prisma.syncLog.create({
        data: {
          source: logSource,
          dataType: logDataType,
          type: 'incremental',
          statut: 'started',
          startedAt: new Date(),
        },
      });

      try {
        // Exécuter le sync approprié
        let syncResult = { created: 0, updated: 0 };

        switch (sourceKey) {
          case 'assemblee_nationale:deputes':
            syncResult = await syncDeputes(false);
            break;

          case 'senat:senateurs':
            syncResult = await syncSenateurs(false);
            break;

          case 'senat:senateurs_histo': {
            // Idem : le quotidien ne couvre que la fenêtre récente (il y réconcilie
            // et affine les mandats courants). Le rattrapage 2006+ est un one-shot
            // via `sync-senateurs-histo --depuis`.
            const histoResult = await syncSenateursHistoriques({
              perimetreDebut: new Date(Date.UTC(senatSessionQuotidienDepuis(), 9, 1)),
            });
            // Les anciens créés n'ont pas de photo : senat.fr la publie (#136).
            // Après le premier rattrapage, ne reste à examiner chaque nuit que
            // la poignée de fiches sans photo publiée.
            const photos = await completerPhotosSenateurs(prisma);
            syncResult = {
              created: histoResult.personnesCreees + histoResult.mandatsCrees,
              updated: histoResult.personnesEnrichies + histoResult.mandatsMisAJour + photos.renseignees,
            };
            break;
          }

          case 'assemblee_nationale:commissions': {
            const commissionsResult = await syncCommissions();
            syncResult = { created: commissionsResult.created, updated: commissionsResult.updated };
            break;
          }

          case 'assemblee_nationale:gouvernements': {
            const rapport = await syncGouvernements();
            const somme = (k: 'crees' | 'modifies') =>
              rapport.gouvernements[k] + rapport.membres[k] + rapport.postes[k] + rapport.presidences[k] +
              rapport.presidencesAssemblee[k];
            // Photos des membres sans fiche (Wikidata, #136). Une panne de
            // Wikidata ou de Commons ne fait pas échouer la source : rien n'est
            // effacé sur une lecture ratée, le passage suivant reprend.
            let photos: RapportPhotosGouvernement | { erreur: string };
            try {
              photos = await syncPhotosGouvernement(prisma);
            } catch (error) {
              photos = { erreur: errorMessage(error) };
              logger.warn({ error: photos.erreur }, 'Photos des membres du Gouvernement non synchronisées');
            }
            syncResult = {
              created: somme('crees'),
              updated: somme('modifies') + ('modifies' in photos ? photos.modifies : 0),
            };
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: { metadata: { ...rapport, photos } as unknown as Prisma.InputJsonValue },
            });
            break;
          }

          case 'assemblee_nationale:scrutins': {
            // Si --all et pas de limite explicite, on sync TOUT (undefined = pas de limite)
            // `sinceMonths` ne borne QUE le batch quotidien : `sync --scrutins`
            // reste non borné pour les rattrapages.
            const scrutinsResult = await syncScrutins({
              limit: options.scrutinsLimit,
              sinceMonths: SCRUTINS_DAILY_WINDOW_MONTHS,
            });
            // Créés et mis à jour comptés à part : les confondre faisait lire
            // « 2 606 créés » chaque nuit au rapport, pour des scrutins connus.
            syncResult = { created: scrutinsResult.created, updated: scrutinsResult.updated };
            break;
          }

          case 'senat:scrutins': {
            // Fenêtre courte : l'historique (jusqu'à SENAT_SESSION_MIN) est un
            // one-shot, il ne bouge plus et n'a pas à être réingéré chaque nuit.
            const depuis = senatSessionQuotidienDepuis();
            const sessions = Array.from(
              { length: sessionSenatCourante() - depuis + 1 },
              (_, i) => String(depuis + i),
            );
            const senatScrutinsResult = await syncScrutinsSenat({
              limit: options.scrutinsLimit,
              sessions,
              sinceMonths: SCRUTINS_DAILY_WINDOW_MONTHS,
            });
            syncResult = { created: senatScrutinsResult.scrutins, updated: 0 };
            break;
          }

          case 'assemblee_nationale:amendements': {
            const amendementsResult = await syncAmendements({ limit: options.amendementsLimit });
            syncResult = { created: amendementsResult.created, updated: amendementsResult.updated };
            break;
          }

          case 'senat:amendements': {
            const senatAmendementsResult = await syncAmendementsSenatCsv();
            syncResult = { created: senatAmendementsResult.created, updated: senatAmendementsResult.updated };
            break;
          }

          case 'assemblee_nationale:interventions': {
            // Chargé à l'exécution : le module instancie son client Prisma, et
            // le conteneur d'ingestion tourne déjà au bord de l'OOM.
            const { syncInterventionsSyceron } = await import('./interventions-syceron.js');
            const syceronResult = await syncInterventionsSyceron({
              legislature: LEGISLATURE_AN_COURANTE,
              maxSeances: options.interventionsLimit,
            });
            for (const uid of syceronResult.seancesEcrites) seancesANEcrites.add(uid);
            syncResult = { created: syceronResult.interventions, updated: 0 };
            break;
          }

          // Conservé pour la commande manuelle `sync --interventions` visant
          // explicitement cette source ; hors du parcours du cron.
          case 'dila:interventions': {
            const dilaInterventionsResult = await syncInterventions({ maxSeances: options.interventionsLimit });
            syncResult = { created: dilaInterventionsResult.interventions, updated: 0 };
            break;
          }

          case 'senat:interventions': {
            const senatInterventionsResult = await syncInterventionsSenat({ maxSeances: options.interventionsLimit });
            journeesSenatRevisees = senatInterventionsResult.journeesRevisees;
            // Le Sénat republie ses comptes rendus révisés : la relecture met à
            // jour bien plus souvent qu'elle ne crée. Confondre les deux ferait
            // lire au rapport nocturne des centaines de « créations » qui n'en
            // sont pas.
            syncResult = {
              created: senatInterventionsResult.created,
              updated: senatInterventionsResult.updated,
            };
            break;
          }

          case 'assemblee_nationale:dossiers': {
            const dossiersResult = await syncDossiers({ limit: options.dossiersLimit });
            syncResult = { created: dossiersResult.created, updated: dossiersResult.updated };
            break;
          }

          case 'senat:dossiers': {
            const senatDossiersResult = await syncDossiersSenat({ limit: options.dossiersLimit });
            syncResult = { created: senatDossiersResult.created, updated: senatDossiersResult.updated };
            break;
          }

          case 'hatvp:declarations': {
            const declarations = await syncDeclarationsHatvp();
            syncResult = {
              created: declarations.declarants.crees + declarations.ecritures.crees,
              updated: declarations.declarants.modifiees + declarations.declarants.supprimees
                + declarations.ecritures.modifiees + declarations.ecritures.supprimees,
            };
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: { metadata: declarations as unknown as Prisma.InputJsonValue },
            });
            break;
          }

          case 'interieur:mandats_locaux': {
            const mandats = await syncMandatsLocaux({ versionPrecedente: options.force ? null : freshness.previousEtag });
            syncResult = { created: mandats.ecritures.crees, updated: mandats.ecritures.modifies + mandats.ecritures.clos };
            // Gardées par `updateSourceState` : la version lue, qui dispense de
            // relire le répertoire demain, et la date du fichier des maires.
            freshness.currentEtag = mandats.version;
            freshness.currentLastModified = new Date(`${mandats.dates['mai']}T00:00:00Z`);
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: { metadata: mandats as unknown as Prisma.InputJsonValue },
            });
            break;
          }

          case 'hatvp:lobbyistes': {
            const lobbyingResult = await syncLobbyistes({
              limit: options.lobbyingLimit,
              includeActions: true,
            });
            syncResult = lobbyingResult.lobbyistes;
            break;
          }

          case 'assemblee_nationale:reunions': {
            const reunionsResult = await syncReunions({ limit: options.reunionsLimit });
            syncResult = { created: reunionsResult.created, updated: reunionsResult.updated };
            break;
          }

          case 'assemblee_nationale:seances_odj': {
            const odjResult = await syncSeancesODJ();
            syncResult = { created: 0, updated: odjResult.updated };
            break;
          }

          case 'senat:reunions': {
            const senatReunionsResult = await syncSenatReunions({ maxWeeks: options.reunionsLimit });
            syncResult = { created: senatReunionsResult.created, updated: senatReunionsResult.updated };
            break;
          }

          case 'senat:agenda': {
            const a = await syncSenatAgenda();
            syncResult = {
              created: a.created + a.reunionsCreated,
              updated: a.updated + a.reunionsUpdated,
            };
            break;
          }

          case 'clair:bilan_gouvernement': {
            const bilan = await syncBilanGouvernement();
            const tables = [bilan.projets, bilan.signataires, bilan.engagements, bilan.motions, bilan.reponses];
            syncResult = {
              created: tables.reduce((n, c) => n + c.crees, 0),
              updated: tables.reduce((n, c) => n + c.modifies + c.supprimes, 0),
            };
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: { metadata: bilan as unknown as Prisma.InputJsonValue },
            });
            break;
          }

          case 'leximpact:application_lois': {
            const application = await syncApplicationLois();
            syncResult = {
              created: application.lois.crees + application.mesures.crees,
              updated: application.lois.modifiees + application.lois.supprimees
                + application.mesures.modifiees + application.mesures.supprimees,
            };
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: { metadata: application as unknown as Prisma.InputJsonValue },
            });
            break;
          }

          case 'clair:auditions_gouvernement': {
            const auditions = await lierAuditionsGouvernement();
            syncResult = { created: auditions.crees, updated: auditions.modifiees + auditions.supprimees };
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: { metadata: auditions as unknown as Prisma.InputJsonValue },
            });
            break;
          }

          case 'clair:application_lois_liaison': {
            const liaison = await lierApplicationLois();
            syncResult = { created: 0, updated: liaison.modifiees };
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: { metadata: liaison as unknown as Prisma.InputJsonValue },
            });
            break;
          }

          case 'assemblee_nationale:questions': {
            const archives = await syncQuestionsAN();
            const somme = (k: 'creees' | 'modifiees') => archives.reduce((n, a) => n + a[k], 0);
            syncResult = { created: somme('creees'), updated: somme('modifiees') };
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: {
                metadata: {
                  disparues: archives.reduce((n, a) => n + a.disparues.length, 0),
                  illisibles: archives.reduce((n, a) => n + a.illisibles.length, 0),
                  archives: archives.map((a) => ({
                    ...a, disparues: a.disparues.slice(0, 50), illisibles: a.illisibles.slice(0, 50),
                    nbDisparues: a.disparues.length, nbIllisibles: a.illisibles.length,
                  })),
                } as unknown as Prisma.InputJsonValue,
              },
            });
            break;
          }

          case 'senat:questions': {
            const senat = await syncQuestionsSenat();
            syncResult = { created: senat.creees, updated: senat.modifiees };
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: {
                metadata: {
                  ...senat,
                  disparues: senat.disparues.length,
                  illisibles: senat.illisibles.length,
                  exemplesDisparues: senat.disparues.slice(0, 50),
                  exemplesIllisibles: senat.illisibles.slice(0, 50),
                } as unknown as Prisma.InputJsonValue,
              },
            });
            break;
          }

          case 'clair:questions_liaison': {
            const liaison = await lierQuestions();
            syncResult = {
              created: liaison.qg.liensCrees,
              updated: liaison.fiches.modifiees + liaison.postes.modifiees + liaison.attributions.modifiees + liaison.qg.liensModifies + liaison.qg.liensSupprimes,
            };
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: { metadata: liaison as unknown as Prisma.InputJsonValue },
            });
            break;
          }

          case 'senat:fonctions': {
            const fonctions = await syncSenatFonctions();
            // Bureau et groupes sont écrits ; les commissions, gelées, doivent
            // apparaître en échec dans le récapitulatif plutôt qu'en ✅.
            if (fonctions.commissionsGelees) {
              throw new Error(
                `${fonctions.ecartAnnuaire} appartenances de commission divergent de l'annuaire : commissions non mises à jour`,
              );
            }
            if (!fonctions.presidences) {
              throw new Error('Présidences du Sénat incomplètes dans export_sens : presidences_chambre non mise à jour');
            }
            const pr = fonctions.presidences;
            syncResult = {
              created: fonctions.crees + pr.crees,
              updated: fonctions.modifies + fonctions.supprimes + pr.modifies + pr.supprimes,
            };
            break;
          }

          case 'senat:dossier_commissions': {
            // Seuls les dossiers en cours peuvent encore recevoir une saisine :
            // relire chaque nuit les 4 700 caducs, promulgués ou retirés sans
            // saisine coûtait 46 minutes, pour un seul lien trouvé en septembre
            // 2026 — sur un dossier en cours.
            const dcResult = await syncSenatDossierCommissions({ seulementEnCours: true });
            syncResult = { created: dcResult.linksCreated, updated: 0 };
            break;
          }

          case 'senat:videos': {
            const senatVideosResult = await syncSenatVideos();
            // Les commissions sont un second catalogue : le moteur les range
            // sous « Travaux de commission », pas sous « Séance publique ».
            const senatVideosCommission = await syncSenatVideosCommission();
            syncResult = {
              created: 0,
              updated: senatVideosResult.linked + senatVideosCommission.liees,
            };
            break;
          }

          case 'interieur:candidatures': {
            const { resoudreRessourcesCandidatures } = await import(
              '../sources/senatoriales/datagouv.js'
            );
            const { ingererCandidatures } = await import(
              '../sources/senatoriales/candidatures-client.js'
            );
            const { downloadWithRetry } = await import('../utils/download.js');
            const os = await import('os');
            const nodePath = await import('path');
            const fs = await import('fs');

            const ressources = await resoudreRessourcesCandidatures();
            const fichiers: string[] = [];

            try {
              for (const [index, ressource] of ressources.entries()) {
                const destination = nodePath.join(
                  os.tmpdir(),
                  `candidatures-${Date.now()}-${index}.${ressource.extension}`,
                );
                await downloadWithRetry(ressource.url, destination);
                fichiers.push(destination);
              }

              const rapport = await ingererCandidatures(prisma, {
                fichiers,
                scrutin: SCRUTIN_CANDIDATURES,
              });

              // Le rapprochement est le seul endroit où une régression serait
              // invisible : le compte de candidats, lui, ne bougerait pas.
              if (rapport.sortantsDeclaresRattaches < rapport.sortantsDeclares) {
                logger.warn(
                  {
                    declares: rapport.sortantsDeclares,
                    rattaches: rapport.sortantsDeclaresRattaches,
                  },
                  'des sortants déclarés par le fichier ne sont pas rattachés à une personne',
                );
              }
              if (rapport.nuancesInconnues.length > 0) {
                logger.warn(
                  { nuances: rapport.nuancesInconnues },
                  'nuances absentes de la grille, écrites sans famille',
                );
              }

              syncResult = { created: rapport.candidats, updated: 0 };
            } finally {
              await Promise.all(
                fichiers.map((fichier) => fs.promises.rm(fichier, { force: true })),
              );
            }
            break;
          }

          case 'datagouv:petitions_an':
          case 'datagouv:petitions_senat': {
            const petitions = await syncPetitions(
              sourceKey === 'datagouv:petitions_an' ? 'assemblee' : 'senat',
              // Les relevés de signatures sont datés du fichier, pas du passage.
              { dateFichier: freshness.currentLastModified },
            );
            syncResult = { created: petitions.crees, updated: petitions.modifies + petitions.retirees };
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: { metadata: petitions as unknown as Prisma.InputJsonValue },
            });
            break;
          }

          case 'clair:petitions_parcours': {
            const parcours = await calculerParcoursPetitions({ lirePages: true });
            syncResult = {
              created: parcours.etapes.crees,
              updated: parcours.etapes.modifies + parcours.etapes.supprimes + parcours.petitions.modifiees,
            };
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: { metadata: parcours as unknown as Prisma.InputJsonValue },
            });
            break;
          }

          case 'clair:petitions_textes': {
            const { resultats: _detail, ...textes } = await rapprocherPetitionsTextes();
            syncResult = {
              created: textes.citations.crees + textes.designations.crees,
              updated: textes.citations.modifies + textes.citations.supprimes + textes.designations.modifies + textes.designations.supprimes,
            };
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: { metadata: textes as unknown as Prisma.InputJsonValue },
            });
            break;
          }

          case 'clair:textes_repris': {
            const { syncTextesDeposes } = await import('./textes-articles.js');
            const { rapprocherTextesRepris } = await import('./textes-repris.js');
            const depots = await syncTextesDeposes();
            const reprises = await rapprocherTextesRepris();
            syncResult = { created: reprises.crees, updated: reprises.modifies + reprises.supprimes };
            await prisma.syncLog.update({
              where: { id: syncLog.id },
              data: { metadata: { depots, reprises } as unknown as Prisma.InputJsonValue },
            });
            break;
          }

          case 'assemblee_nationale:videos': {
            const anVideosResult = await syncAnVideos();
            syncResult = { created: 0, updated: anVideosResult.linked };
            break;
          }

          default:
            logger.warn({ sourceKey }, 'Unknown source key');
        }

        results.results[sourceKey] = syncResult;

        // Mettre à jour l'état de la source
        await updateSourceState(
          sourceKey,
          freshness.currentEtag,
          freshness.currentLastModified,
          syncResult
        );

        // Mettre à jour le log
        await prisma.syncLog.update({
          where: { id: syncLog.id },
          data: {
            statut: 'completed',
            completedAt: new Date(),
            itemsCreated: syncResult.created,
            itemsUpdated: syncResult.updated,
          },
        });

        logger.info({ sourceKey, ...syncResult }, 'Source sync completed');

      } catch (error) {
        await prisma.syncLog.update({
          where: { id: syncLog.id },
          data: {
            statut: 'failed',
            completedAt: new Date(),
            error: errorMessage(error),
          },
        });
        throw error;
      }

    } catch (error) {
      const message = errorMessage(error);
      logger.error({ sourceKey, error: message }, 'Error syncing source');

      // La source avait été poussée dans sourcesChanged avant d'être
      // synchronisée : on l'en retire pour qu'elle ne compte pas comme un
      // succès, ni dans le récapitulatif, ni dans les `has*Changed` qui
      // décident de rejouer les étapes de liaison en aval.
      const changedIndex = results.sourcesChanged.indexOf(sourceKey);
      if (changedIndex !== -1) {
        results.sourcesChanged.splice(changedIndex, 1);
      }

      results.sourcesFailed.push(sourceKey);
      results.results[sourceKey] = { created: 0, updated: 0, failed: true, error: message };
    }
  }

  // L'archive AMO30, partagée par les commissions et les gouvernements, n'a plus
  // de lecteur : on libère le disque avant les étapes de liaison.
  await libererArchivesAMO30();

  // Lier les entités entre elles si des sources pertinentes ont changé
  const hasScrutinsChanged = results.sourcesChanged.some(s => s.includes('scrutins'));
  const hasInterventionsChanged = results.sourcesChanged.some(s => s.includes('interventions'));
  const hasAmendementsChanged = results.sourcesChanged.some(s => s.includes('amendements'));
  const hasDossiersChanged = results.sourcesChanged.some(s => s.includes('dossiers'));

  if (hasInterventionsChanged || hasScrutinsChanged) {
    // Rattachement des débats de l'Assemblée à leurs scrutins : on lit les
    // mises aux voix du compte rendu et on rend à chaque scrutin le débat qui
    // l'a précédé, ce qui est le seul moyen de distinguer les scrutins d'une
    // même journée — une séance en porte dix en moyenne, jusqu'à quatre-vingts.
    // Seconde lecture des comptes rendus juste avant le rattachement : sans
    // effet si rien n'a bougé (séances déjà en base sautées, relues remplacées
    // seulement si leur empreinte change), elle rattrape une première lecture
    // faite sur l'archive de la veille. Le 11 octobre 2026, l'origine du
    // portail répondait 503 à 3 h 19 UTC et plus à 3 h 34 : deux séances du 9
    // sont restées en compte rendu provisoire.
    if (hasInterventionsChanged) {
      try {
        const { syncInterventionsSyceron } = await import('./interventions-syceron.js');
        const relecture = await syncInterventionsSyceron({ legislature: LEGISLATURE_AN_COURANTE });
        for (const uid of relecture.seancesEcrites) seancesANEcrites.add(uid);
        logger.info({ ...relecture, seancesEcrites: relecture.seancesEcrites.length }, 'Seconde lecture des débats AN terminée');
      } catch (error) {
        logger.error({ error: errorMessage(error) }, 'Seconde lecture des débats AN échouée (non bloquante)');
      }
    }

    try {
      logger.info('Rattachement fin des débats AN aux scrutins...');
      const { linkDebatsScrutins } = await import('./link-debats-scrutins.js');
      const finResult = await linkDebatsScrutins({
        legislature: LEGISLATURE_AN_COURANTE,
        aRealigner: seancesANEcrites,
      });
      logger.info(finResult, 'Rattachement fin des débats terminé');
    } catch (error) {
      logger.error(
        { error: errorMessage(error) },
        'Rattachement fin des débats échoué (non bloquant)',
      );
    }

    // Le Sénat se rattache autrement : son compte rendu ne publie ni mise aux
    // voix ni décompte des votants. On rapproche donc ce que le libellé du
    // scrutin dit trancher de ce que la section de discussion dit examiner, les
    // deux bornés au même texte. Incrémental lui aussi : il ne reprend que les
    // scrutins qui n'ont pas encore leur débat — et ceux des journées que le
    // Sénat vient de réviser, dont les liens sont remplacés.
    try {
      logger.info('Rattachement des débats du Sénat aux scrutins...');
      const { linkDebatsScrutinsSenat } = await import('./link-debats-scrutins-senat.js');
      const senatResult = await linkDebatsScrutinsSenat({
        journeesARemplacer: new Set(journeesSenatRevisees),
      });
      logger.info(senatResult, 'Rattachement des débats du Sénat terminé');
    } catch (error) {
      logger.error(
        { error: errorMessage(error) },
        'Rattachement des débats du Sénat échoué (non bloquant)',
      );
    }
  }

  // Le texte dont on parle. Le compte rendu ne nomme le texte en discussion que
  // par son numéro de dépôt (« 1364 »), qui ne dit rien au lecteur : sans cette
  // étape, une prise de parole nouvelle s'affiche « Article 2 · Amendement
  // n° 512 » sans qu'on sache de quelle loi il s'agit. Les amendements comptent
  // autant que les interventions dans la condition : eux seuls portent le lien
  // entre un numéro de texte et un dossier, et un amendement ingéré cette nuit
  // peut résoudre un numéro qui ne l'était pas hier.
  if (hasInterventionsChanged || hasAmendementsChanged) {
    try {
      logger.info('Rattachement des prises de parole à leur texte...');
      const { lierInterventionsAuxDossiers } = await import('./link-interventions-dossiers.js');
      const texteResult = await lierInterventionsAuxDossiers({});
      logger.info(texteResult, 'Rattachement des prises de parole à leur texte terminé');
    } catch (error) {
      logger.error(
        { error: errorMessage(error) },
        'Rattachement des prises de parole à leur texte échoué (non bloquant)',
      );
    }
  }

  // Les débats de commission. Ils n'existent qu'en PDF et se téléchargent un par
  // un : le rattrapage des 3 443 réunions de la législature se lance à la main,
  // la nuit ne regarde que la fenêtre récente.
  //
  // Cette fenêtre n'est pas une commodité, c'est une correction. Le filtre
  // incrémental sélectionne les réunions sans prise de parole, et une réunion
  // dont le compte rendu n'est jamais publié n'en aura jamais : sans borne, on
  // la retesterait chaque nuit, pour toujours. C'est le défaut que le scraping
  // des saisines du Sénat traîne déjà — 5 995 pages par nuit pour zéro trouvaille.
  const hasReunionsChanged = results.sourcesChanged.some((s) => s.includes('reunions'));
  if (hasReunionsChanged) {
    try {
      const depuis = new Date();
      depuis.setDate(depuis.getDate() - FENETRE_COMPTES_RENDUS_COMMISSION_JOURS);
      logger.info({ depuis }, 'Ingestion des débats de commission AN...');
      const { syncInterventionsCommission } = await import('./interventions-commission.js');
      const commissionResult = await syncInterventionsCommission({ depuis });
      logger.info(commissionResult, 'Ingestion des débats de commission AN terminée');
    } catch (error) {
      logger.error(
        { error: errorMessage(error) },
        'Ingestion des débats de commission échouée (non bloquante)',
      );
    }

    // Les avis de commission sur les amendements. Même source, même fenêtre :
    // les réunions tenues au titre des articles 86, 88 ou 91 du Règlement ne
    // portent pas de débat mais un tableau, qui dit ce que la commission
    // recommande de chaque amendement avant le passage en séance. C'est une
    // information que `amendements.sort` ne porte pas : lui dit ce que
    // l'hémicycle a finalement décidé.
    try {
      const depuis = new Date();
      depuis.setDate(depuis.getDate() - FENETRE_COMPTES_RENDUS_COMMISSION_JOURS);
      logger.info({ depuis }, 'Ingestion des avis de commission...');
      const { syncAvisCommission } = await import('./avis-commission.js');
      const avisResult = await syncAvisCommission({ depuis });
      logger.info(avisResult, 'Ingestion des avis de commission terminée');
    } catch (error) {
      logger.error(
        { error: errorMessage(error) },
        'Ingestion des avis de commission échouée (non bloquante)',
      );
    }
  }

  if (hasAmendementsChanged || hasScrutinsChanged) {
    // D'abord retirer les liens impossibles : les rattacheurs qui suivent ne
    // comblent que les scrutins sans lien, et les reposent ainsi sur le bon
    // amendement.
    try {
      await effacerLiensAmendementApresLeVote();
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Liens amendement après le vote : nettoyage échoué (non bloquant)');
    }

    // Au Sénat, le dossier d'un amendement est celui de son texte (AMELI), et
    // il le reçoit avant tout rattachement : le repli par libellé de
    // linkScrutinsToAmendements exige que l'amendement ait le dossier du scrutin.
    // Puis on retire les liens vers un amendement d'un autre dossier.
    try {
      await rattacherAmendementsSenatAuDossierDuTexte();
      await effacerLiensSenatHorsDossierDuTexte();
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Amendements Sénat : rattachement au dossier du texte échoué (non bloquant)');
    }

    logger.info('Enriching scrutins with amendements (HTML scraping for new scrutins only)...');
    try {
      // Enrichissement AN: scrape les pages HTML des scrutins RÉCENTS sans lien
      // Pas de reset - on enrichit seulement ceux sans lien (amendements: none)
      // Pour corriger des liens existants, utiliser CLI: sync --enrich-amendements-an --reset
      logger.info('Enriching AN scrutins with HTML scraping...');
      const enrichANResult = await enrichScrutinsANAmendements({
        concurrency: 5,
        depuisJours: FENETRE_ENRICHISSEMENT_SCRUTINS_AN_JOURS,
      });
      logger.info({
        enriched: enrichANResult.enriched,
        notFound: enrichANResult.notFound,
        errors: enrichANResult.errors,
      }, 'AN scrutins enrichment completed');

      // Enrichissement Sénat: scrape les pages HTML pour les NOUVEAUX scrutins uniquement
      // Pas de reset - on enrichit seulement ceux sans lien (amendements: none)
      // Pour corriger des liens existants, utiliser CLI: sync --enrich-amendements-senat --reset
      logger.info('Enriching Sénat scrutins with HTML scraping...');
      const enrichSenatResult = await enrichScrutinsSenatAmendements({ concurrency: 5 });
      logger.info({
        enriched: enrichSenatResult.enriched,
        notFound: enrichSenatResult.notFound,
        errors: enrichSenatResult.errors,
      }, 'Sénat scrutins enrichment completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Scrutins-Amendements enrichment failed (non-blocking)');
    }
  }

  if (hasDossiersChanged || hasScrutinsChanged) {
    // Casser les liens AN inter-législatures AVANT tout matching : les étapes qui
    // suivent propagent de proche en proche, elles doivent partir d'un état sain.
    logger.info('Unlinking AN scrutins bound to another legislature...');
    try {
      const guardResult = await unlinkANScrutinsWrongLegislature();
      logger.info({
        unlinked: guardResult.unlinked,
      }, 'AN legislature guard completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'AN legislature guard failed (non-blocking)');
    }

    // Même logique pour la procédure du dossier : un rapport ne se vote pas, un
    // 49.3 ne porte que la motion de censure.
    logger.info('Unlinking scrutins incompatible with their dossier procedure...');
    try {
      const guardResult = await unlinkScrutinsProcedureIncompatible();
      logger.info({
        unlinked: guardResult.unlinked,
      }, 'Procedure guard completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Procedure guard failed (non-blocking)');
    }

    // Le lien publié par la source fait foi, avant que les rattacheurs ne
    // comblent les orphelins restants.
    try {
      const { relinked } = await relinkScrutinsParVoteRefs();
      logger.info({ relinked }, 'VoteRefs relink completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'VoteRefs relink failed (non-blocking)');
    }

    // Scrutin→dossier linking MUST run BEFORE scrutin→amendement linking
    // because the CTE requires dossier_id to avoid cross-dossier false positives.
    logger.info('Linking Sénat scrutins to dossiers...');
    try {
      const linkResult = await linkSenatScrutinsToDossiers();
      logger.info({
        linked: linkResult.linked,
      }, 'Sénat scrutins-dossiers linking completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Sénat scrutins-dossiers linking failed (non-blocking)');
    }

    // TF-IDF matching for ALL orphan scrutins (AN + Sénat) — high recall
    logger.info('Linking orphan scrutins to dossiers by TF-IDF...');
    try {
      const tfidfResult = await linkOrphanScrutinsByTFIDF();
      logger.info({
        linked: tfidfResult.linked,
        skipped: tfidfResult.skipped,
      }, 'TF-IDF scrutin-dossier linking completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'TF-IDF scrutin-dossier linking failed (non-blocking)');
    }

    // AN scrutins-dossiers title matching — safety net for remaining orphans
    logger.info('Linking AN scrutins to dossiers by title matching...');
    try {
      const anLinkResult = await linkANScrutinsByTitle();
      logger.info({
        linked: anLinkResult.linked,
      }, 'AN scrutins-dossiers title linking completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'AN scrutins-dossiers title linking failed (non-blocking)');
    }

    // Texte_numero linking — structural match via shared texte reference
    logger.info('Linking orphan scrutins by shared texte_numero...');
    try {
      const texteNumResult = await linkOrphanScrutinsByTexteNumero();
      logger.info({
        linked: texteNumResult.linked,
      }, 'Texte_numero orphan linking completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Texte_numero orphan linking failed (non-blocking)');
    }

    // Loi_titre matching — last resort matching against promulgated law title
    logger.info('Linking orphan scrutins by loi_titre...');
    try {
      const loiTitreResult = await linkOrphansByLoiTitre();
      logger.info({
        linked: loiTitreResult.linked,
      }, 'Loi_titre orphan linking completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Loi_titre orphan linking failed (non-blocking)');
    }
  }

  if (hasAmendementsChanged || hasScrutinsChanged || hasDossiersChanged) {
    // Link scrutins ↔ amendements via numero matching + dossier constraint
    // Must run AFTER dossier linking (needs dossier_id) and AFTER enrich (HTML scraping)
    logger.info('Linking scrutins to amendements (M:N join table)...');
    try {
      const linkAmResult = await linkScrutinsToAmendements();
      logger.info({
        linked: linkAmResult.linked,
        notFound: linkAmResult.notFound,
      }, 'Scrutins-amendements linking completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Scrutins-amendements linking failed (non-blocking)');
    }

    // Les passes suivantes ne comblent que les vides : on retire d'abord ce qui
    // pointe vers une autre législature, pour qu'elles puissent le reposer juste.
    try {
      await effacerDossiersDAutreLegislature();
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Amendements inter-législatures : nettoyage échoué (non bloquant)');
    }

    // D'abord le dossier où la source range le texte : il fait foi à
    // l'Assemblée, et corrige ce que les propagations avaient posé de travers.
    // Les propagations qui suivent ne comblent que ce qui reste vide.
    try {
      const texteRefResult = await linkAmendementsToDossiersByTexteRef();
      logger.info({
        linked: texteRefResult.linked,
        corriges: texteRefResult.corriges,
      }, 'Amendements-dossiers linking via texteRef completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Amendements-dossiers linking via texteRef failed (non-blocking)');
    }

    // Propagate dossier_id from scrutins to amendements (only fills NULL, never resets)
    logger.info('Propagating dossier_id from scrutins to amendements...');
    try {
      const amdtLinkResult = await linkAmendementsToDossiers();
      logger.info({
        linked: amdtLinkResult.linked,
      }, 'Amendements-dossiers linking via scrutins completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Amendements-dossiers linking via scrutins failed (non-blocking)');
    }

    // Propagate dossier_id between sibling amendments on same texte_ref (safe: unanimous only)
    try {
      const siblingResult = await propagateDossierIdBySiblingTexteRef();
      logger.info({
        linked: siblingResult.linked,
      }, 'Sibling texte_ref dossier propagation completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Sibling texte_ref dossier propagation failed (non-blocking)');
    }

    // Un lien dont l'article contredit le libellé du scrutin vise souvent un
    // homonyme (autre lecture, autre numéro) : on le remplace, ou on le retire
    // sur deux signaux concordants (workers/liens-amendements-discordants.ts).
    try {
      const { corrigerLiensArticleDiscordant } = await import('./liens-amendements-discordants.js');
      await corrigerLiensArticleDiscordant();
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Liens à l’article discordant : correction échouée (non bloquante)');
    }

    // Les amendements ont leur dossier de source : le scrutin qui les met aux
    // voix les suit, là où son titre l'avait rangé ailleurs.
    try {
      await alignerDossierDesScrutinsSurLeursAmendements();
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Alignement scrutins → dossier des amendements échoué (non bloquant)');
    }

  }

  // Le texte des articles des nouvelles versions de textes AN. Une version déjà
  // ingérée est sautée sans requête : elle ne bouge plus une fois publiée. Ne
  // repartent chaque nuit que les textes que la source ne sert pas ou dont le
  // gabarit n'est pas couvert (budgets), ~70 requêtes espacées, ~100 s.
  // Placé après le rattachement aux dossiers, dont il recopie le `dossier_id`,
  // et avant l'IA, qui met l'article dans le prompt des scrutins.
  if (hasAmendementsChanged) {
    try {
      const { syncTextesArticles } = await import('./textes-articles.js');
      const textesResult = await syncTextesArticles();
      logger.info({
        textesTraites: textesResult.textesTraites,
        articlesEcrits: textesResult.articlesEcrits,
        textesNonServis: textesResult.textesNonServis,
        textesGabaritInconnu: textesResult.textesGabaritInconnu,
      }, 'Textes-articles sync completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Textes-articles sync failed (non-blocking)');
    }
  }

  // Index de la base LEGI (DILA) : les incréments publiés depuis la veille,
  // quelques secondes. Seuls les renvois des amendements, juste après, en
  // dépendent : un échec ne bloque rien, mais il se voit dans le récapitulatif.
  // La source n'entre pas dans `sourcesChanged`, qui déclencherait le recalcul
  // des stats.
  if (options.all) {
    results.sourcesChecked.push('dila:legi');
    try {
      const { synchroniserIndexLegi } = await import('./index-legi.js');
      const legi = await synchroniserIndexLegi({ chargerGlobalSiVide: false });
      results.results['dila:legi'] = { created: legi.textesEcrits + legi.articlesEcrits, updated: 0 };
      logger.info(legi, 'Index LEGI à jour');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Index LEGI : mise à jour échouée (non bloquante)');
      results.sourcesFailed.push('dila:legi');
      results.results['dila:legi'] = { created: 0, updated: 0, failed: true, error: errorMessage(error) };
    }

    // Renvois au droit en vigueur dans le dispositif et l'exposé des
    // amendements : les amendements nouveaux, modifiés ou déposés depuis moins
    // de 45 jours (la DILA consolide une loi nouvelle avec retard), puis 60 000
    // au plus d'une version antérieure de la détection. Après les amendements, les
    // articles des textes (le contexte du dispositif) et l'index LEGI. Les
    // titres de l'index restent en mémoire jusqu'à la fin du batch (0,9 Go
    // pour le processus seul, mesuré sur 3 000 amendements). Puis les titres
    // des scrutins nouveaux, modifiés ou récents, écrits plus haut. Les résumés
    // IA sont lus après leur enrichissement, plus bas.
    try {
      const { synchroniserRenvoisLegi } = await import('./renvois-legi.js');
      const renvois = await synchroniserRenvoisLegi({ resumes: false });
      logger.info(renvois, 'Renvois LEGI des amendements et des titres de scrutins à jour');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Renvois LEGI : calcul échoué (non bloquant)');
    }
  }

  if (hasScrutinsChanged) {
    // Rattrapage de la nature des scrutins. Les scrutins écrits par ce sync la
    // portent déjà (elle est calculée à l'upsert) : ce passage ne concerne que
    // l'historique antérieur à la colonne, et les législatures anciennes qui ne
    // sont pas dans la fenêtre quotidienne. Il ne touche que les lignes à NULL,
    // donc il ne coûte plus rien une fois le corpus rattrapé.
    logger.info('Backfilling nature_vote on unclassified scrutins...');
    try {
      const { backfillNatureVote } = await import('./backfill-nature-vote.js');
      const natureResult = await backfillNatureVote();
      logger.info({
        scanned: natureResult.scanned,
        updated: natureResult.updated,
      }, 'Nature_vote backfill completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Nature_vote backfill failed (non-blocking)');
    }
  }

  // Recalculer les stats si des sources ont changé (sauf si skip demandé)
  if (results.sourcesChanged.length > 0 && !options.skipStatsCalculation) {
    logger.info('Recalculating parlementaire stats after sync...');
    try {
      const {
        reconcileActifFromMandats,
        calculateAllStats,
        calculateAllGroupeStats,
        calculateAllGroupeAlliances,
        calculateAllGroupeThematiques,
      } = await import('./stats-calculator.js');

      // Réconcilier `actif` AVANT les stats : les classements et les stats de groupe
      // se fondent sur `actif`, qui doit refléter « a un mandat en cours » (un élu
      // dont le mandat s'est clos en cours de route — sénateur devenu ministre — ne
      // doit plus compter comme siégeant).
      const actifResult = await reconcileActifFromMandats();
      logger.info({ corrected: actifResult.corrected }, 'Actif reconciliation completed');

      // Stats des parlementaires
      const statsResult = await calculateAllStats();
      logger.info({
        total: statsResult.total,
        updated: statsResult.updated,
        errors: statsResult.errors,
        duration: statsResult.duration,
      }, 'Parlementaire stats calculation completed');

      // Stats des groupes (doit être après les stats parlementaires)
      const groupeStatsResult = await calculateAllGroupeStats();
      logger.info({
        total: groupeStatsResult.total,
        updated: groupeStatsResult.updated,
        errors: groupeStatsResult.errors,
        duration: groupeStatsResult.duration,
      }, 'Groupe stats calculation completed');

      // Alliances entre groupes (paires de groupes)
      const alliancesResult = await calculateAllGroupeAlliances();
      logger.info({
        total: alliancesResult.total,
        duration: alliancesResult.duration,
      }, 'Groupe alliances calculation completed');

      // Stats thématiques pour radar chart
      const thematiquesResult = await calculateAllGroupeThematiques();
      logger.info({
        total: thematiquesResult.total,
        duration: thematiquesResult.duration,
      }, 'Groupe thematiques calculation completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Stats calculation failed (non-blocking)');
      // Ne pas faire échouer le sync complet si le calcul des stats échoue
    }
  }

  // Génération incrémentale des sujets (rattache les nouveaux dossiers, crée les sujets manquants)
  if (results.sourcesChanged.length > 0) {
    try {
      const { generateSujets } = await import('./sujet-generator.js');
      const sujetResult = await generateSujets();
      logger.info({
        created: sujetResult.created,
        updated: sujetResult.updated,
        totalDossiers: sujetResult.totalDossiers,
      }, 'Incremental sujet generation completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Sujet generation failed (non-blocking)');
    }
  }

  // Génération des liens sortants des sujets — famille "construction" (documents officiels AN)
  if (results.sourcesChanged.length > 0) {
    try {
      const { generateSujetLinks } = await import('./sujet-links-generator.js');
      const linksResult = await generateSujetLinks();
      logger.info({
        created: linksResult.created,
        deleted: linksResult.deleted,
        dropped: linksResult.dropped,
      }, 'Sujet links generation completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Sujet links generation failed (non-blocking)');
    }
  }

  // Liens "contexte" des sujets — vie-publique + Wikipédia FR.
  // INCRÉMENTAL : ne ré-interroge Tavily/Wikipédia que pour les sujets nouveaux,
  // au slug/statut changé, ou sans lien depuis >30j, dans la limite du budget
  // Tavily du jour (crédits restants étalés jusqu'à la fin du mois).
  // Appelle Tavily et mistral-embed : coupé par skipIAEnrichment.
  if (results.sourcesChanged.length > 0 && !options.skipIAEnrichment) {
    try {
      const { generateSujetContextLinks } = await import('./sujet-links-generator.js');
      const ctxResult = await generateSujetContextLinks({ incremental: true });
      logger.info({
        sujetsProcessed: ctxResult.sujetsProcessed,
        resolved: ctxResult.resolved,
        created: ctxResult.created,
        deleted: ctxResult.deleted,
        viePubliqueReportes: ctxResult.viePubliqueReportes,
      }, 'Sujet context links generation completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Sujet context links generation failed (non-blocking)');
    }
  }

  // Recalculer les stats dénormalisées des sujets (date_dernier_vote, scrutin_count, dossier_count)
  // Nécessaire car les nouveaux scrutins sont liés aux dossiers mais pas propagés aux sujets
  if (results.sourcesChanged.length > 0) {
    logger.info('Refreshing sujets denormalized stats...');
    try {
      const refreshStart = Date.now();
      const [sujetsResult] = await Promise.all([
        prisma.$executeRaw`
          UPDATE sujets s SET
            dossier_count = sub.dossier_count,
            scrutin_count = sub.scrutin_count,
            date_dernier_vote = sub.max_date
          FROM (
            SELECT dl.sujet_id,
                   COUNT(DISTINCT dl.id) AS dossier_count,
                   COUNT(sc.id) AS scrutin_count,
                   MAX(sc.date) AS max_date
            FROM dossiers_legislatifs dl
            LEFT JOIN scrutins sc ON sc.dossier_id = dl.id
            WHERE dl.sujet_id IS NOT NULL
            GROUP BY dl.sujet_id
          ) sub
          WHERE s.id = sub.sujet_id
            AND (s.date_dernier_vote IS DISTINCT FROM sub.max_date
                 OR s.scrutin_count IS DISTINCT FROM sub.scrutin_count
                 OR s.dossier_count IS DISTINCT FROM sub.dossier_count)
        `,
      ]);
      logger.info({
        updated: sujetsResult,
        duration: `${((Date.now() - refreshStart) / 1000).toFixed(1)}s`,
      }, 'Sujets stats refresh completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Sujets stats refresh failed (non-blocking)');
    }
  }

  // VACUUM ANALYZE les tables principales après le sync pour éviter le bloat
  // (les UPSERTs massifs créent des dead tuples → les Index Only Scans dégénèrent en heap fetches)
  if (results.sourcesChanged.length > 0) {
    logger.info('Running VACUUM ANALYZE on main tables...');
    try {
      const vacuumStart = Date.now();
      // `_AmendementCosignataires` et `questions` servent aussi des Index Only
      // Scans (fiches, questions d'un ministre) : sans VACUUM, leur carte de
      // visibilité vieillit et chaque ligne récente relit la table.
      const tables = [
        'scrutins', 'amendements', '"_AmendementCosignataires"', 'dossiers_legislatifs',
        'parlementaires', 'votes', 'interventions', 'questions',
      ];
      for (const table of tables) {
        await prisma.$executeRawUnsafe(`VACUUM ANALYZE ${table}`);
      }
      logger.info({ duration: `${((Date.now() - vacuumStart) / 1000).toFixed(1)}s` }, 'VACUUM ANALYZE completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'VACUUM ANALYZE failed (non-blocking)');
    }
  }

  // Textes de l'Assemblée devenus caducs : les archives des législatures closes
  // ne sont plus relues, et l'état publié par le Sénat change sans que le
  // dossier de l'Assemblée bouge. Avant le statut des sujets, qui en dépend.
  if (results.sourcesChanged.length > 0) {
    try {
      const { marquerDossiersCaducs } = await import('./dossiers-caducs.js');
      await marquerDossiersCaducs();
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Textes caducs : passe en échec (non bloquant)');
    }
  }

  // Recalcul des statuses des sujets après chaque sync de dossiers
  // (évite les statuses stales quand un dossier passe de adopte → promulgue/rejete)
  if (results.sourcesChanged.length > 0) {
    try {
      const { PrismaClient: PC } = await import('@prisma/client');
      const prismaLocal = new PC();
      await prismaLocal.$executeRaw`
        UPDATE sujets s SET status = (
          SELECT CASE
            WHEN bool_or(dl.etat = 'promulgue') THEN 'promulgue'
            WHEN bool_or(dl.etat = 'rejete')    THEN 'rejete'
            WHEN bool_or(dl.etat = 'adopte')    THEN 'adopte'
            WHEN bool_or(dl.etat = 'en_cours')  THEN 'en_cours'
            WHEN bool_or(dl.etat = 'caduc')     THEN 'caduc'
            ELSE 'retire'
          END
          FROM dossiers_legislatifs dl WHERE dl.sujet_id = s.id
        )
        WHERE EXISTS (SELECT 1 FROM dossiers_legislatifs dl WHERE dl.sujet_id = s.id)
      `;
      await prismaLocal.$disconnect();
      logger.info('Sujet statuses refreshed from dossier etats');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Sujet status refresh failed (non-blocking)');
    }
  }

  // IA Enrichment (cascade : scrutins → dossiers → sujets → parlementaires)
  if (results.sourcesChanged.length > 0 && !options.skipIAEnrichment) {
    try {
      const { enrichScrutinsIA, enrichDossiersIA, enrichSujetsIA, enrichSujetGroupeAmendements } = await import('./ia-enrichment.js');

      const iaScrutins = await enrichScrutinsIA({ concurrency: 3 });
      logger.info({
        enriched: iaScrutins.enriched, skipped: iaScrutins.skipped, errors: iaScrutins.errors,
        tokensIn: iaScrutins.totalTokensIn, tokensOut: iaScrutins.totalTokensOut,
      }, 'Scrutins IA enrichment completed');

      const iaDossiers = await enrichDossiersIA({ concurrency: 2 });
      logger.info({
        enriched: iaDossiers.enriched, skipped: iaDossiers.skipped, errors: iaDossiers.errors,
        tokensIn: iaDossiers.totalTokensIn, tokensOut: iaDossiers.totalTokensOut,
      }, 'Dossiers IA enrichment completed');

      const iaSujets = await enrichSujetsIA({ concurrency: 2 });
      logger.info({
        enriched: iaSujets.enriched, skipped: iaSujets.skipped, errors: iaSujets.errors,
        tokensIn: iaSujets.totalTokensIn, tokensOut: iaSujets.totalTokensOut,
      }, 'Sujets IA enrichment completed');

      const iaGroupeAmendements = await enrichSujetGroupeAmendements({ concurrency: 2 });
      logger.info({
        enriched: iaGroupeAmendements.enriched, skipped: iaGroupeAmendements.skipped, errors: iaGroupeAmendements.errors,
        tokensIn: iaGroupeAmendements.totalTokensIn, tokensOut: iaGroupeAmendements.totalTokensOut,
      }, 'Groupe amendement descriptions enrichment completed');

      // Fiches parlementaires enrichies (Wikipedia + Wikidata + Mistral)
      const { enrichParlementairesIA } = await import('./parlementaire-enrichment.js');

      // 1) Backfill : fiches jamais enrichies (resumeIA null), typiquement les nouveaux élus.
      //    Sans limite : traite TOUTES les fiches non enrichies en un passage.
      const iaParl = await enrichParlementairesIA({ concurrency: 2 });
      logger.info({
        enriched: iaParl.enriched, skipped: iaParl.skipped, errors: iaParl.errors,
        tokensIn: iaParl.totalTokensIn, tokensOut: iaParl.totalTokensOut,
      }, 'Parlementaires IA enrichment completed');

      // 2) Fiches périmées : celles dont un fait affirmé a changé (mandat terminé,
      //    groupe, commission, chambre) ou écrites avec une version antérieure du
      //    prompt. Plafond par nuit pour ne pas rallonger le batch : après un
      //    changement de prompt, le parc entier se régénère en quelques nuits, puis
      //    il ne reste que quelques fiches par semaine. Cf. llm/bio-parlementaire.ts.
      const iaParlPerimees = await enrichParlementairesIA({ concurrency: 2, perimees: 200 });
      logger.info({
        enriched: iaParlPerimees.enriched, errors: iaParlPerimees.errors,
        tokensIn: iaParlPerimees.totalTokensIn, tokensOut: iaParlPerimees.totalTokensOut,
      }, 'Parlementaires IA : fiches périmées régénérées');

      // 3) Rotation : ce que nos données ignorent (un ancien député devenu maire n'est
      // connu que de Wikidata) ne périme aucune empreinte. On régénère donc chaque jour un
      // échantillon aléatoire, élus en exercice et anciens qui ont une fiche, parmi les
      // fiches non rafraîchies depuis 25 jours.
      // Sources gratuites (Wikipedia + Wikidata, sans quota) : le seul coût est Mistral.
      const iaParlRefresh = await enrichParlementairesIA({
        concurrency: 2,
        randomSample: 25,
        skipRecentDays: 25,
      });
      logger.info({
        enriched: iaParlRefresh.enriched, errors: iaParlRefresh.errors,
        tokensIn: iaParlRefresh.totalTokensIn, tokensOut: iaParlRefresh.totalTokensOut,
      }, 'Parlementaires IA rotation refresh completed');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'IA enrichment failed (non-blocking)');
    }
  }

  // Renvois au droit dans les résumés IA (#149), juste après leur écriture :
  // un résumé réécrit cette nuit est lié dès ce matin. Seules les références
  // que la source du résumé cite aussi sont liées. Les résumés nouveaux,
  // réécrits ou dont la source bouge encore (vote de moins de 45 jours).
  if (options.all) {
    try {
      const { synchroniserRenvoisLegi } = await import('./renvois-legi.js');
      const renvois = await synchroniserRenvoisLegi({ seulement: 'resumes' });
      logger.info(renvois.resumes, 'Renvois LEGI des résumés IA à jour');
    } catch (error) {
      logger.error({ error: errorMessage(error) }, 'Renvois LEGI des résumés IA : calcul échoué (non bloquant)');
    }
  }

  results.duration = `${((Date.now() - startTime) / 1000).toFixed(2)}s`;

  logger.info({
    duration: results.duration,
    checked: results.sourcesChecked.length,
    changed: results.sourcesChanged.length,
    skipped: results.sourcesSkipped.length,
  }, 'Smart sync completed');

  return results;
}

/**
 * Affiche le statut de fraîcheur de toutes les sources
 */
export async function checkSourcesStatus(): Promise<void> {
  logger.info('Checking sources status...');

  for (const sourceKey of Object.keys(SOURCES)) {
    try {
      const freshness = await checkSourceFreshness(sourceKey);
      logger.info({
        source: sourceKey,
        hasChanged: freshness.hasChanged,
        currentLastModified: freshness.currentLastModified,
        previousLastModified: freshness.previousLastModified,
        lastSyncAt: freshness.lastSyncAt,
      }, freshness.hasChanged ? 'Source HAS CHANGED' : 'Source unchanged');
    } catch (error) {
      logger.error({ source: sourceKey, error: errorMessage(error) }, 'Error checking source');
    }
  }
}

// =============================================================================
// SYNC AMENDEMENTS (Assemblée Nationale Open Data)
// =============================================================================

export async function syncAmendements(
  options: { limit?: number; legislature?: number; archive?: string } = {}
): Promise<{ created: number; updated: number; linked: number }> {
  const { AssembleeNationaleClient } = await import('../sources/assemblee-nationale/client.js');

  const legislature = options.legislature || LEGISLATURE_AN_COURANTE;
  logger.info({ legislature, limit: options.limit }, 'Starting amendements AN sync...');

  const amendementClient = new AssembleeNationaleClient(legislature);
  // Deux émissions d'un même amendement se disputeraient sa ligne chaque nuit
  // (cf. uneEmissionParAmendement).
  const rawAmendements = uneEmissionParAmendement(
    await amendementClient.getAmendements(options.limit, options.archive),
  );

  let created = 0;
  let updated = 0;
  let linked = 0;

  const parlementaires = await prisma.parlementaire.findMany({
    where: { chambre: 'assemblee' },
    select: { id: true, nom: true, prenom: true, sourceId: true }
  });

  const normalize = (s: string) => s.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/-/g, ' ').replace(/'/g, ' ').trim();

  const parlementaireByRef = new Map<string, string>();
  // Un patronyme partagé par deux députés ne permet AUCUNE attribution fiable :
  // on le retire de la map plutôt que de laisser le dernier chargé l'emporter.
  const nameHits = new Map<string, Set<string>>();
  const addName = (raw: string | null | undefined, id: string) => {
    const key = normalize(raw ?? '');
    // Les patronymes d'une ou deux lettres (« O », « Ba ») ne discriminent rien.
    if (key.length < 3) return;
    if (!nameHits.has(key)) nameHits.set(key, new Set());
    nameHits.get(key)!.add(id);
  };

  for (const p of parlementaires) {
    if (p.sourceId) parlementaireByRef.set(p.sourceId, p.id);
    addName(p.nom, p.id);
    addName(`${p.prenom} ${p.nom}`, p.id);
    const parts = p.nom.trim().split(/\s+/);
    if (parts.length > 1) addName(parts[parts.length - 1], p.id);
  }
  await ajouterIdentifiantsConserves(prisma, 'assemblee', parlementaireByRef);

  const parlementaireNameMap = new Map<string, string>();
  for (const [name, ids] of nameHits) {
    const [seul] = [...ids];
    if (ids.size === 1 && seul) parlementaireNameMap.set(name, seul);
  }

  const chambre = 'assemblee';

  // Ce qui est déjà en base, avec l'empreinte de sa dernière écriture. L'AN
  // republie chaque nuit l'intégralité de la législature ; seules quelques
  // centaines d'amendements ont réellement bougé. Réécrire les autres — une
  // lecture, une écriture et le remplacement des cosignataires, pour 125 000
  // lignes — prenait deux heures du batch de 5 h.
  //
  // La recherche se fait sur la clé canonique, et non sur l'uid brut : l'AN
  // republie le même amendement sous un second uid quand le texte passe en
  // commission (cf. uidCanoniqueAmendement). Chercher l'uid créait une
  // deuxième ligne pour un amendement déjà en base.
  const connus = new Map(
    (await prisma.amendement.findMany({
      where: { chambre },
      select: { uidCanonique: true, sourceHash: true },
    })).map((a) => [a.uidCanonique, a.sourceHash]),
  );

  let inchanges = 0;

  // Les créations partent par lots : une à une, les 312 000 amendements de la
  // 15e législature demandaient plus de 600 000 allers-retours vers la base.
  // Amendements et cosignataires d'un lot s'écrivent dans la même transaction,
  // pour que l'empreinte ne soit jamais posée sur une ligne dont les
  // cosignataires n'auraient pas suivi.
  const LOT_CREATION = 1000;
  const aCreer: Array<{ data: Prisma.AmendementCreateManyInput & { uidCanonique: string }; cosignataireIds: string[] }> = [];
  const creerLeLot = async () => {
    if (aCreer.length === 0) return;
    const lot = aCreer.splice(0);
    try {
      const crees = await prisma.$transaction(async (tx) => {
        const lignes = await tx.amendement.createManyAndReturn({
          data: lot.map((l) => l.data),
          select: { id: true, uidCanonique: true },
          skipDuplicates: true,
        });
        const idParCle = new Map(lignes.map((l) => [l.uidCanonique, l.id]));
        const paires = lot.flatMap((l) => {
          const id = idParCle.get(l.data.uidCanonique);
          return id ? [...new Set(l.cosignataireIds)].map((B) => ({ A: id, B })) : [];
        });
        for (const chunk of tranches(paires, 5000)) {
          await tx.$executeRaw`
            INSERT INTO "_AmendementCosignataires" ("A", "B")
            SELECT * FROM unnest(${chunk.map((p) => p.A)}::text[], ${chunk.map((p) => p.B)}::text[])
            ON CONFLICT DO NOTHING
          `;
        }
        return idParCle;
      }, { timeout: 120_000 });
      for (const l of lot) {
        if (crees.has(l.data.uidCanonique)) connus.set(l.data.uidCanonique, l.data.sourceHash ?? null);
      }
      created += crees.size;
    } catch (error) {
      // Le lot sera repris à la prochaine synchro : rien n'en a été écrit.
      logger.warn({ lot: lot.length, error: errorMessage(error) }, 'Amendements AN : échec d\'un lot de créations');
    }
  };

  for (const raw of rawAmendements) {
    try {
      const transformed = amendementClient.transformAmendement(raw);

      // 1. `auteurRef` est l'identifiant d'acteur AN (PA…), renseigné sur ~99 %
      //    des amendements. C'est la seule attribution sûre.
      let parlementaireId: string | null = transformed.auteurRef
        ? parlementaireByRef.get(transformed.auteurRef) ?? null
        : null;

      // 2. Repli sur le nom, en ÉGALITÉ STRICTE. L'ancienne version comparait
      //    en sous-chaîne (`libelle.includes(name)`) et retenait le premier
      //    hit de la map : le patronyme « O » matchait « Brulebois »,
      //    « Falcon », « Rolland »… et a capté 30 221 amendements.
      if (!parlementaireId && transformed.auteurLibelle
          && !estAuteurNonParlementaire(transformed.auteurLibelle)) {
        const libelleRaw = transformed.auteurLibelle
          .replace(/^(M\.|Mme|Mme\.)\s*/i, '')
          .split(',')[0];
        const libelle = normalize(libelleRaw || '');

        if (libelle) {
          const mots = libelle.split(/\s+/);
          const dernier = mots[mots.length - 1];
          parlementaireId = parlementaireNameMap.get(libelle)
            ?? (dernier ? parlementaireNameMap.get(dernier) ?? null : null);
        }
      }

      const uidCanonique = uidCanoniqueAmendement(transformed.uid);
      const numeroOrdre = parseInt(transformed.numero.replace(/[^0-9]/g, ''), 10) || null;

      const data = {
        uid: transformed.uid,
        uidCanonique,
        numero: transformed.numero,
        legislature: transformed.legislature,
        chambre,
        parlementaireId,
        auteurRef: transformed.auteurRef,
        groupeRef: transformed.groupeRef,
        auteurLibelle: transformed.auteurLibelle,
        texteRef: transformed.texteLegislatifRef,
        articleVise: transformed.article,
        dispositif: transformed.dispositif,
        exposeSommaire: transformed.exposeSommaire,
        sort: transformed.sort,
        dateDepot: transformed.dateDepot,
        dateSort: transformed.dateSort,
        numeroOrdre,
        alinea: transformed.alinea,
        alineaNumero: transformed.alineaNumero,
        idDiscussionCommune: transformed.idDiscussionCommune,
        positionDiscussionCommune: transformed.positionDiscussionCommune,
        idDiscussionIdentique: transformed.idDiscussionIdentique,
        positionDiscussionIdentique: transformed.positionDiscussionIdentique,
        chronotag: transformed.chronotag,
        triAmendement: transformed.triAmendement,
        seanceDiscussionRef: transformed.seanceDiscussionRef,
        // La référence seule : l'id du parent est résolu après coup, une fois
        // tous les amendements écrits (cf. resoudreParentsAmendementsAN).
        amendementParentRef: transformed.amendementParentRef,
      };
      const cosignataireIds = transformed.cosignatairesRefs
        .map(ref => parlementaireByRef.get(ref))
        .filter((id): id is string => !!id);

      // L'empreinte couvre ce qu'on ÉCRIT, et non la source brute : un député
      // nouvellement connu change l'auteur résolu, une règle de résolution
      // corrigée aussi, et la ligne doit alors être réécrite.
      const sourceHash = empreinte({ data, cosignataireIds });
      const dejaEnBase = connus.has(uidCanonique);
      if (dejaEnBase && connus.get(uidCanonique) === sourceHash) {
        inchanges++;
        if (parlementaireId) linked++;
        continue;
      }

      // Une seule écriture, cosignataires compris : Prisma la joue en
      // transaction, si bien que l'empreinte n'est jamais posée sur une ligne
      // dont les cosignataires n'auraient pas suivi. Une liste vide ne remplace
      // rien — une résolution ratée ne doit pas effacer les cosignataires.
      if (dejaEnBase) {
        // Seuls les liens qui changent sont écrits : `set` réinsère toute la
        // liste et daterait l'amendement même à cosignataires inchangés.
        const liens = cosignataireIds.length > 0
          ? alignerLiens(
              (await prisma.amendement.findUniqueOrThrow({
                where: { uidCanonique },
                select: { cosignataires: { select: { id: true } } },
              })).cosignataires.map((c) => c.id),
              cosignataireIds,
            )
          : undefined;
        await prisma.amendement.update({
          where: { uidCanonique },
          data: { ...data, sourceHash, ...(liens ? { cosignataires: liens } : {}) },
        });
        connus.set(uidCanonique, sourceHash);
        updated++;
      } else {
        aCreer.push({ data: { ...data, sourceHash }, cosignataireIds });
      }

      if (parlementaireId) linked++;
    } catch (error) {
      logger.warn({ uid: raw.uid, error: errorMessage(error) }, 'Error syncing amendement');
    }
    if (aCreer.length >= LOT_CREATION) await creerLeLot();
  }
  await creerLeLot();

  logger.info(
    { created, updated, inchanges, linked, total: rawAmendements.length },
    'Amendements AN sync completed',
  );

  // Les parents se résolvent quand tous les amendements sont écrits : dans
  // l'archive, un sous-amendement peut précéder l'amendement qu'il modifie.
  try {
    const { resoudreParentsAmendementsAN } = await import('./parents-amendements.js');
    await resoudreParentsAmendementsAN(prisma);
  } catch (error) {
    logger.warn({ error: errorMessage(error) }, 'Sous-amendements AN : échec de la résolution des parents');
  }

  return { created, updated, linked };
}

// =============================================================================
// SYNC AMENDEMENTS SÉNAT (data.senat.fr AMELI)
// =============================================================================

export async function syncAmendementsSenat(
  options: { maxAmendements?: number; minYear?: number } = {}
): Promise<{ created: number; updated: number; linked: number }> {
  const { SenatAmendementsClient } = await import('../sources/senat/amendements-client.js');

  logger.info({ maxAmendements: options.maxAmendements, minYear: options.minYear }, 'Starting amendements Sénat sync...');

  const amendementClient = new SenatAmendementsClient();
  const rawAmendements = await amendementClient.getAmendements(options);

  let created = 0;
  let updated = 0;
  let linked = 0;

  // Charger les sénateurs pour le mapping matricule/nom -> parlementaireId
  const parlementaires = await prisma.parlementaire.findMany({
    where: { chambre: 'senat' },
    select: { id: true, sourceId: true, nom: true, prenom: true }
  });

  const normalize = (s: string) => s.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/-/g, ' ').replace(/'/g, ' ').trim();

  // Map par matricule et par nom
  const parlementaireByMatricule = new Map<string, string>();
  const parlementaireByName = new Map<string, string>();
  for (const p of parlementaires) {
    if (p.sourceId) parlementaireByMatricule.set(p.sourceId, p.id);
    parlementaireByName.set(normalize(p.nom), p.id);
    const parts = p.nom.trim().split(/\s+/);
    if (parts.length > 1) {
      const lastName = parts[parts.length - 1];
      if (lastName && lastName.length > 3) {
        parlementaireByName.set(normalize(lastName), p.id);
      }
    }
  }
  // Ancien sénateur devenu député : son matricule est rangé dans les identifiants.
  await ajouterIdentifiantsConserves(prisma, 'senat', parlementaireByMatricule);

  const chambre = 'senat';
  const batchSize = 100;
  const batches = Math.ceil(rawAmendements.length / batchSize);

  for (let i = 0; i < batches; i++) {
    const batch = rawAmendements.slice(i * batchSize, (i + 1) * batchSize);

    for (const amd of batch) {
      try {
        // Chercher le parlementaire
        let parlementaireId: string | null = null;

        // D'abord par matricule
        if (amd.auteurMatricule) {
          parlementaireId = parlementaireByMatricule.get(amd.auteurMatricule) || null;
        }

        // Sinon par nom
        if (!parlementaireId && amd.auteurNom && !estAuteurNonParlementaire(amd.auteurNom)) {
          const nomNorm = normalize(amd.auteurNom);
          parlementaireId = parlementaireByName.get(nomNorm) || null;

          // Repli sur le seul patronyme, en égalité stricte. Surtout PAS de
          // comparaison en sous-chaîne : côté AN, `nom.includes(...)` avec
          // premier-hit-gagne a capté 30 221 amendements sur un patronyme d'une
          // lettre. Le motif est le même ici, il n'a simplement pas encore de
          // sénateur au nom assez court pour exploser.
          if (!parlementaireId) {
            const mots = nomNorm.split(/\s+/);
            const dernier = mots[mots.length - 1];
            if (dernier && dernier.length >= 3) {
              parlementaireId = parlementaireByName.get(dernier) || null;
            }
          }
        }

        // Le schéma d'uid du Sénat ne porte pas la forme « texte de commission » :
        // la canonique y est l'uid lui-même. On passe malgré tout par la même
        // fonction, pour qu'il n'existe qu'une définition de la clé.
        const uidCanonique = uidCanoniqueAmendement(amd.uid);
        const existing = await prisma.amendement.findUnique({
          where: { uidCanonique },
        });

        const numeroOrdre = parseInt(amd.numero.replace(/[^0-9]/g, ''), 10) || null;

        const data = {
          uid: amd.uid,
          uidCanonique,
          numero: amd.numero,
          legislature: 0, // Non applicable pour le Sénat
          chambre,
          parlementaireId,
          auteurRef: amd.auteurMatricule,
          groupeRef: null,
          auteurLibelle: amd.auteurLibelle,
          texteRef: amd.texteRef,
          // Absent plutôt que null : une row sans subdivision AMELI garde
          // l'article qu'un autre chemin lui a donné.
          ...(amd.articleVise ? { articleVise: amd.articleVise } : {}),
          dispositif: amd.dispositif,
          exposeSommaire: amd.exposeSommaire,
          sort: amd.sort,
          dateDepot: amd.dateDepot,
          dateSort: null,
          numeroOrdre,
        };

        if (existing) {
          await prisma.amendement.update({
            where: { uidCanonique },
            data,
          });
          updated++;
        } else {
          await prisma.amendement.create({ data });
          created++;
        }

        // Lier les cosignataires
        if (amd.cosignatairesMatricules.length > 0) {
          const cosignataireIds = amd.cosignatairesMatricules
            .map(m => parlementaireByMatricule.get(m))
            .filter((id): id is string => !!id);
          if (cosignataireIds.length > 0) {
            const courants = await prisma.amendement.findUniqueOrThrow({
              where: { uidCanonique },
              select: { cosignataires: { select: { id: true } } },
            });
            const liens = alignerLiens(courants.cosignataires.map((c) => c.id), cosignataireIds);
            if (liens) {
              await prisma.amendement.update({ where: { uidCanonique }, data: { cosignataires: liens } });
            }
          }
        }

        if (parlementaireId) linked++;
      } catch (error) {
        logger.warn({ uid: amd.uid, error: errorMessage(error) }, 'Error syncing amendement Sénat');
      }
    }

    if ((i + 1) % 10 === 0) {
      logger.debug({ batch: i + 1, total: batches, created, updated, linked }, 'Batch processed');
    }
  }

  // Cet import écrit des uid `SENAT-AMD-{id AMELI}` : chaque ligne qu'il crée
  // doublonne celle que le CSV a déjà, jusqu'à la fusion.
  await fusionnerAmendementsSenat();

  logger.info({ created, updated, linked, total: rawAmendements.length }, 'Amendements Sénat sync completed');
  return { created, updated, linked };
}

// =============================================================================
// SYNC AMENDEMENTS SÉNAT (CSV - source complète commission + séance)
// =============================================================================

export async function syncAmendementsSenatCsv(
  options: { minYear?: number; texteIds?: number[]; } = {}
): Promise<{ created: number; updated: number; linked: number; texteMapping?: Map<number, { num: string; session: string }> }> {
  const { SenatAmendementsClient, normalizeSenatNumero } = await import('../sources/senat/amendements-client.js');

  logger.info({ options }, 'Starting amendements Sénat CSV sync...');

  const client = new SenatAmendementsClient();

  // 1. Get AMELI mappings: texteId → { num, session } + cosignataires par amendement
  // (un seul téléchargement du dump pour les deux)
  logger.info('Fetching AMELI mappings...');
  const {
    texteMapping, textesSenat, cosignatairesByKey, articlesVisesByKey, articlesVisesByAmdId, metadonneesByAmdId, metadonneesByKey,
  } = await client.getAmeliMappings();
  logger.info({
    textes: texteMapping.size,
    clesCosignataires: cosignatairesByKey.size,
    articlesVises: articlesVisesByAmdId.size,
  }, 'AMELI mappings loaded');

  // Les textes et le dossier de chacun : le rattachement des amendements
  // (rattacherAmendementsSenatAuDossierDuTexte) et celui des scrutins
  // (enrichScrutinsSenatAmendements) les lisent en base. Un échec ne prive pas
  // la nuit des amendements : la table de la veille reste valable.
  try {
    await ecrireTextesSenat(textesSenat);
  } catch (error) {
    logger.error({ error: errorMessage(error) }, 'Textes du Sénat (AMELI) : écriture échouée (non bloquante)');
  }

  // Avant d'écrire : chaque amendement déjà en base sous son uid stable, pour
  // que le CSV mette à jour sa ligne au lieu d'en créer une autre (versions
  // rectifiées, lignes de l'ancien import AMELI). Un échec ne bloque pas la
  // nuit : la passe est idempotente et fusionne le lendemain ce qui aurait été
  // créé en double.
  try {
    await fusionnerAmendementsSenat();
  } catch (error) {
    logger.error({ error: errorMessage(error) }, 'Amendements Sénat : fusion des doublons échouée (non bloquante)');
  }

  // 2. Determine which textes to fetch
  let texteIds: number[];

  if (options.texteIds && options.texteIds.length > 0) {
    texteIds = options.texteIds;
  } else {
    // Only fetch recent sessions (current + previous) — historical textes rarely change
    // For a full re-sync of all textes, use --texte-ids or a dedicated backfill command
    // Un texte est récent s'il a été déposé OU inscrit récemment : un texte
    // déposé en 2024-2025 peut être amendé en 2025-2026. L'adresse du CSV, elle,
    // porte toujours la session de dépôt (texteMapping).
    const minYear = options.minYear ?? new Date().getFullYear() - 1;
    const recentIds = new Set<number>();
    for (const t of textesSenat) {
      if (Math.max(t.sessionDepot, t.sessionInscription) >= minYear) {
        recentIds.add(t.id);
      }
    }

    texteIds = Array.from(recentIds);
    logger.info({ texteIds: texteIds.length, minYear }, 'Scoped to recent sessions only');
  }

  // Un CSV par (session de dépôt, numéro, commission ou séance) : plusieurs
  // textes AMELI (lectures, parties d'un PLF) partagent la même adresse, et le
  // plus grand identifiant devient le texte_ref de ses amendements. Un même
  // numéro peut porter un texte de commission et un texte de séance
  // (`ppl16-155`) : deux CSV, deux adresses.
  type TexteCsv = { texteId: number; texteNum: string; session: string; commission: boolean };
  const textes: TexteCsv[] = [];
  const unmapped: number[] = [];
  const csvDedup = new Map<string, TexteCsv>();
  const typeDuTexte = new Map(textesSenat.map((t) => [t.id, t.type]));

  for (const texteId of texteIds) {
    const mapping = texteMapping.get(texteId);
    if (mapping) {
      const commission = typeDuTexte.get(texteId) === 'C';
      const csvKey = `${mapping.session}/${mapping.num}/${commission ? 'C' : 'S'}`;
      const existing = csvDedup.get(csvKey);
      if (!existing || texteId > existing.texteId) {
        csvDedup.set(csvKey, { texteId, texteNum: mapping.num, session: mapping.session, commission });
      }
    } else {
      unmapped.push(texteId);
    }
  }

  textes.push(...csvDedup.values());

  if (unmapped.length > 0) {
    logger.warn({ count: unmapped.length, sample: unmapped.slice(0, 5) }, 'Texte IDs not found in AMELI mapping');
  }

  logger.info({
    textes: textes.length,
    commission: textes.filter((t) => t.commission).length,
    deduped: texteIds.length - unmapped.length - textes.length,
  }, 'Fetching CSV amendements (deduplicated by session/texteNum)...');

  // 3. Load sénateurs for author matching (once, kept in memory — ~350 entries)
  const parlementaires = await prisma.parlementaire.findMany({
    where: { chambre: 'senat' },
    select: { id: true, sourceId: true, nom: true, prenom: true }
  });

  const normalize = (s: string) => s.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/-/g, ' ').replace(/'/g, ' ').trim();

  const parlementaireByMatricule = new Map<string, string>();
  const parlementaireByName = new Map<string, string>();
  for (const p of parlementaires) {
    if (p.sourceId) parlementaireByMatricule.set(p.sourceId, p.id);
    parlementaireByName.set(normalize(p.nom), p.id);
    const parts = p.nom.trim().split(/\s+/);
    if (parts.length > 1) {
      const lastName = parts[parts.length - 1];
      if (lastName && lastName.length > 3) {
        parlementaireByName.set(normalize(lastName), p.id);
      }
    }
  }
  // Ancien sénateur devenu député : son matricule est rangé dans les identifiants.
  await ajouterIdentifiantsConserves(prisma, 'senat', parlementaireByMatricule);

  let created = 0;
  let updated = 0;
  let linked = 0;
  let cosignatairesLinked = 0;
  let totalAmendements = 0;
  const chambre = 'senat';

  // 4. Process each texte: fetch CSV → batch upsert → release memory
  // Uses batch queries per texte instead of individual findFirst+update/create per amendment
  // Reduces from 2*N queries per texte to 3 queries (1 findMany + 1 createMany + 1 batch update)
  type CsvAmendement = Awaited<ReturnType<typeof client.fetchCsvForTexte>>[number];

  // Helper: resolve parlementaire for an amendment
  const resolveParlementaire = (amd: CsvAmendement): string | null => {
    let parlementaireId: string | null = null;
    if (amd.auteurMatricule) {
      parlementaireId = parlementaireByMatricule.get(amd.auteurMatricule) || null;
    }
    if (!parlementaireId && amd.auteurNom && !estAuteurNonParlementaire(amd.auteurNom)) {
      const nomNorm = normalize(amd.auteurNom);
      parlementaireId = parlementaireByName.get(nomNorm) || null;
      // Repli en égalité stricte sur le patronyme (cf. sync AMELI ci-dessus).
      if (!parlementaireId) {
        const mots = nomNorm.split(/\s+/);
        const dernier = mots[mots.length - 1];
        if (dernier && dernier.length >= 3) {
          parlementaireId = parlementaireByName.get(dernier) || null;
        }
      }
    }
    return parlementaireId;
  };

  let amendments: CsvAmendement[] = [];

  for (let ti = 0; ti < textes.length; ti++) {
    const texte = textes[ti]!;

    try {
      amendments = await client.fetchCsvForTexte(texte.texteId, texte.texteNum, texte.session, { commission: texte.commission });

      if (amendments.length === 0) continue;

      const texteRef = `SENAT-TXT-${texte.texteId}`;

      // 1. Fetch ALL existing amendments in ONE query — lookup par uid (stable).
      // Pas par texteRef : le texteId canonique avance quand une nouvelle lecture
      // arrive, le lookup par texteRef ratait alors les rows existantes (update
      // silencieusement sauté via skipDuplicates, texteRef jamais rafraîchi).
      const existingAmds = await prisma.amendement.findMany({
        where: { uidCanonique: { in: amendments.map(a => uidCanoniqueAmendement(a.uid)) } },
        select: { id: true, uidCanonique: true, dateDepot: true },
      });
      const existingByUid = new Map(existingAmds.map(a => [a.uidCanonique, a.id]));
      const dateDepotExistante = new Map(existingAmds.map(a => [a.id, a.dateDepot]));

      // 2. Partition into creates and updates
      const toCreate: Array<{
        uid: string; uidCanonique: string; numero: string; legislature: number; chambre: string;
        parlementaireId: string | null; auteurRef: string | null; groupeRef: string | null;
        auteurLibelle: string | null; texteRef: string; articleVise: string | null;
        dispositif: string | null; exposeSommaire: string | null; sort: string | null;
        dateDepot: Date | null; dateSort: Date | null; sourceUrl: string | null;
        numeroOrdre: number | null; alinea: string | null;
      }> = [];
      const toUpdate: Array<{ id: string; data: Record<string, unknown> }> = [];

      for (const amd of amendments) {
        const parlementaireId = resolveParlementaire(amd);
        if (parlementaireId) linked++;

        const numeroOrdre = parseInt(amd.numero.replace(/[^0-9]/g, ''), 10) || null;
        // La colonne « Subdivision » du CSV fait foi ; AMELI la complète
        // quand elle est vide.
        const articleVise = amd.articleVise
          || articlesVisesByKey.get(`${texte.session}/${texte.texteNum}:${normalizeSenatNumero(amd.numero)}`)
          || null;

        const data = {
          numero: amd.numero,
          legislature: 0,
          chambre,
          parlementaireId,
          auteurRef: amd.auteurMatricule,
          groupeRef: null as string | null,
          auteurLibelle: amd.auteurLibelle,
          texteRef,
          articleVise,
          dispositif: amd.dispositif,
          exposeSommaire: amd.exposeSommaire,
          sort: amd.sort,
          dateDepot: amd.dateDepot,
          dateSort: null as Date | null,
          sourceUrl: amd.sourceUrl,
          numeroOrdre,
          // Le libellé du CSV ; le numéro, les discussions et le parent
          // viennent d'AMELI, chacun n'ayant qu'un écrivain (cf. plus bas).
          alinea: amd.alinea ?? null,
        };

        const uidCanonique = uidCanoniqueAmendement(amd.uid);
        const existingId = existingByUid.get(uidCanonique);
        if (existingId) {
          // La « Date de dépôt » du CSV est celle de la version courante
          // (« 1 rect. quinquies ») : on garde celle de la première version,
          // déjà en base. Voir workers/amendements-senat-uid.ts.
          const premiere = dateDepotExistante.get(existingId);
          if (premiere && (!data.dateDepot || premiere < data.dateDepot)) data.dateDepot = premiere;
          // Sans article ni d'un côté ni de l'autre, on n'efface pas celui
          // qu'un passage précédent a écrit.
          const { articleVise: _articleVise, ...sansArticle } = data;
          toUpdate.push({ id: existingId, data: articleVise ? data : sansArticle });
        } else {
          toCreate.push({ uid: amd.uid, uidCanonique, ...data });
        }
      }

      // 3. Batch create new amendments (single query)
      if (toCreate.length > 0) {
        await prisma.amendement.createMany({
          data: toCreate,
          skipDuplicates: true, // safety: skip if uidCanonique already exists
        });
        created += toCreate.length;
      }

      // 4. Batch update existing amendments in transaction chunks
      if (toUpdate.length > 0) {
        const CHUNK_SIZE = 200;
        for (let i = 0; i < toUpdate.length; i += CHUNK_SIZE) {
          const chunk = toUpdate.slice(i, i + CHUNK_SIZE);
          await prisma.$transaction(
            chunk.map(u => prisma.amendement.update({
              where: { id: u.id },
              data: u.data,
            }))
          );
        }
        updated += toUpdate.length;
      }

      // 5. Lier les cosignataires (matricules AMELI → parlementaires) via la table pivot
      const cosignRows: Array<{ uid: string; parlementaireIds: string[] }> = [];
      for (const amd of amendments) {
        const matricules = cosignatairesByKey.get(`${texte.session}/${texte.texteNum}:${normalizeSenatNumero(amd.numero)}`);
        if (!matricules || matricules.length === 0) continue;
        const ids = matricules
          .map(m => parlementaireByMatricule.get(m))
          .filter((id): id is string => !!id);
        if (ids.length > 0) cosignRows.push({ uid: amd.uid, parlementaireIds: ids });
      }

      if (cosignRows.length > 0) {
        // Résoudre les ids DB (inclut les créations du batch ci-dessus)
        const amdRecords = await prisma.amendement.findMany({
          where: { uid: { in: cosignRows.map(r => r.uid) } },
          select: { id: true, uid: true },
        });
        const idByUid = new Map(amdRecords.map(a => [a.uid, a.id]));

        const pairs: Array<[string, string]> = [];
        for (const row of cosignRows) {
          const amendementId = idByUid.get(row.uid);
          if (!amendementId) continue;
          for (const pid of row.parlementaireIds) pairs.push([amendementId, pid]);
        }

        if (pairs.length > 0) {
          // Par différence (gère les retraits de cosignataires) : effacer puis
          // réinsérer les mêmes paires réécrivait ~140 000 lignes chaque nuit, et
          // chaque réécriture marque l'amendement comme modifié (updated_at).
          const amendementIds = Array.from(new Set(pairs.map(p => p[0])));
          const existantes = await prisma.$queryRaw<Array<{ A: string; B: string }>>`
            SELECT "A", "B" FROM "_AmendementCosignataires" WHERE "A" = ANY(${amendementIds}::text[])
          `;
          const d = differencier(
            existantes,
            pairs.map(([A, B]) => ({ A, B })),
            { existant: (p) => `${p.A}:${p.B}`, voulu: (p) => `${p.A}:${p.B}` },
            [],
          );
          for (const chunk of tranches(d.aSupprimer, 1000)) {
            await prisma.$executeRaw`
              DELETE FROM "_AmendementCosignataires" c
              USING unnest(${chunk.map(p => p.A)}::text[], ${chunk.map(p => p.B)}::text[]) AS r("A", "B")
              WHERE c."A" = r."A" AND c."B" = r."B"
            `;
          }
          for (const chunk of tranches(d.aCreer, 1000)) {
            await prisma.$executeRaw`
              INSERT INTO "_AmendementCosignataires" ("A", "B")
              VALUES ${Prisma.join(chunk.map(({ A, B }) => Prisma.sql`(${A}, ${B})`))}
              ON CONFLICT DO NOTHING
            `;
          }
          cosignatairesLinked += pairs.length;
        }
      }

      totalAmendements += amendments.length;
    } catch (error) {
      logger.warn({ texteId: texte.texteId, error: errorMessage(error) }, 'Error processing texte CSV');
    }

    // Release references for GC
    amendments = [];

    if ((ti + 1) % 20 === 0 || ti === textes.length - 1) {
      logger.info({ texte: ti + 1, total: textes.length, created, updated, linked, totalAmendements }, 'CSV sync progress');
    }
  }

  // Les rows que ce passage n'a pas relues (full sync AMELI, textes des
  // sessions antérieures) prennent leur article du même dump, déjà en mémoire.
  try {
    const { remplirArticlesVisesSenat } = await import('./article-vise-senat.js');
    await remplirArticlesVisesSenat(prisma, { texteMapping, articlesVisesByKey, articlesVisesByAmdId });
  } catch (error) {
    logger.warn({ error: errorMessage(error) }, 'Article visé Sénat depuis AMELI : échec du comblement');
  }

  // Discussions, numéro d'alinéa et parent de TOUS les amendements du Sénat,
  // historique compris, depuis le même dump.
  try {
    const { alignerMetadonneesSenat } = await import('./metadonnees-amendements-senat.js');
    await alignerMetadonneesSenat(prisma, { texteMapping, metadonneesByAmdId, metadonneesByKey });
  } catch (error) {
    logger.warn({ error: errorMessage(error) }, 'Métadonnées Sénat depuis AMELI : échec de l\'alignement');
  }

  logger.info({ created, updated, linked, cosignatairesLinked, totalAmendements }, 'Amendements Sénat CSV sync completed');
  return { created, updated, linked, texteMapping };
}

// =============================================================================
// SYNC DOSSIERS LÉGISLATIFS (Assemblée Nationale)
// =============================================================================

/**
 * La législature la plus récente dont le dossier cite un texte ou un vote
 * (`…ANR5L17B0481`, `VTANR5L17V451`) ; 0 sans source.
 */
export function derniereLegislatureCitee(sourceData: unknown): number {
  if (!sourceData) return 0;
  let max = 0;
  for (const m of JSON.stringify(sourceData).matchAll(/ANR5L(\d+)[BV]/g)) {
    max = Math.max(max, Number(m[1]));
  }
  return max;
}

/**
 * Le jour du dernier acte du dossier (`dateActe`, AAAA-MM-JJ) ; '' sans acte daté.
 */
export function dernierActeDate(sourceData: unknown): string {
  if (!sourceData) return '';
  let max = '';
  for (const m of JSON.stringify(sourceData).matchAll(/"dateActe":"(\d{4}-\d{2}-\d{2})/g)) {
    if (m[1]! > max) max = m[1]!;
  }
  return max;
}

/**
 * Faut-il garder la version en base d'un dossier plutôt que celle de l'archive
 * de `legislature` ? Un dossier poursuivi figure dans les archives de
 * plusieurs législatures, et la plus récente porte tous ses actes.
 *
 * La législature des textes et votes cités ne suffit pas : un dossier de la
 * 16e achevé au Sénat en 17e (adoption conforme, promulgation) ne cite aucun
 * texte AN de la 17e. Rejouer l'archive de la 16e le ramenait à « adopté »,
 * sans numéro de loi (9 dossiers, mesuré le 05/12/2026). Pour l'archive d'une
 * législature close, une version en base dont le dernier acte est plus récent
 * est donc gardée aussi. Jamais pour la législature courante : une
 * correction de date par l'AN doit pouvoir passer.
 */
export function garderVersionEnBase(existante: unknown, archive: unknown, legislature: number): boolean {
  if (derniereLegislatureCitee(existante) > legislature) return true;
  return legislature < LEGISLATURE_AN_COURANTE && dernierActeDate(existante) > dernierActeDate(archive);
}

export async function syncDossiers(
  options: { limit?: number; linkScrutins?: boolean; legislature?: number } = {}
): Promise<{ created: number; updated: number; scrutinsLinked: number; amendementsLinked: number; commissionsLinked: number }> {
  const linkScrutins = options.linkScrutins ?? true;
  // Les législatures closes (15, 16) ne sont pas dans le batch quotidien : elles
  // s'ingèrent en one-shot, sinon leurs scrutins restent orphelins faute de
  // dossier de leur propre législature (cf. garde-fou AN_LEGISLATURE_MATCHES).
  const legislature = options.legislature ?? LEGISLATURE_AN_COURANTE;
  logger.info({ limit: options.limit, linkScrutins, legislature }, 'Starting dossiers législatifs sync...');

  const client = new DossiersLegislatifsClient(legislature);
  const dossiers = await client.getDossiers(options.limit);
  // Même règle que la passe nocturne des textes caducs : sans elle, chaque
  // synchro rendrait « en cours » un texte que le Sénat dit caduc.
  const { dossiersSenatCaducs, senatLeDitCaduc } = await import('./dossiers-caducs.js');
  const senatCaducs = await dossiersSenatCaducs(prisma);

  let created = 0;
  let updated = 0;
  let scrutinsLinked = 0;
  let amendementsLinked = 0;
  let commissionsLinked = 0;
  let plusRecentsGardes = 0;

  // Batch load all commissions for organeRef lookup (avoids N queries in the loop)
  const commissions = await prisma.commission.findMany({
    select: { id: true, organeRef: true },
  });
  const commissionByOrganeRef = new Map(
    commissions.filter(c => c.organeRef).map(c => [c.organeRef!, c.id]),
  );
  // COMSENAT redirects: PO* UIDs from dossier saisines → SENAT-* commission IDs
  for (const [poUid, senatId] of comsenatRedirects) {
    commissionByOrganeRef.set(poUid, senatId);
  }

  for (const dossier of dossiers) {
    try {
      const data = {
        uid: dossier.uid,
        legislature: dossier.legislature,
        titre: dossier.titre,
        titreCourt: dossier.titreCourt,
        procedureCode: dossier.procedureCode,
        procedureLibelle: dossier.procedureLibelle,
        urlAN: dossier.urlAN,
        urlSenat: dossier.urlSenat,
        etat: caducAuSenat(
          dossier.etat,
          dossier.procedureCode,
          dernierActeDuDossier((dossier.sourceData as { actesLegislatifs?: { acteLegislatif?: Parameters<typeof dernierActeDuDossier>[0] } } | null)?.actesLegislatifs?.acteLegislatif),
          senatLeDitCaduc(dossier.urlSenat, senatCaducs),
        ) ? 'caduc' : dossier.etat,
        dateDepot: dossier.dateDepot,
        dateAdoption: dossier.dateAdoption,
        loiNumero: dossier.loiNumero,
        loiTitre: dossier.loiTitre,
        loiDateJO: dossier.loiDateJO,
        urlLegifrance: dossier.urlLegifrance,
        sourceData: dossier.sourceData as object,
      };

      const existing = await prisma.dossierLegislatif.findUnique({
        where: { uid: dossier.uid },
      });

      // Une archive plus ancienne, rejouée à la main, ne remplace pas la
      // version plus complète d'un dossier poursuivi (voir garderVersionEnBase).
      if (existing && garderVersionEnBase(existing.sourceData, dossier.sourceData, legislature)) {
        plusRecentsGardes++;
        continue;
      }

      let dossierId: string;

      if (existing) {
        await prisma.dossierLegislatif.update({
          where: { uid: dossier.uid },
          data,
        });
        dossierId = existing.id;
        updated++;
      } else {
        const created_record = await prisma.dossierLegislatif.create({ data });
        dossierId = created_record.id;
        created++;
      }

      // Lier les scrutins au dossier via voteRefs. Jamais vers une procédure sans
      // vote : le garde-fou de procédure défairait le lien chaque nuit.
      const procedureSansVote = (PROCEDURES_SANS_VOTE as readonly string[]).includes(dossier.procedureCode ?? '');
      if (linkScrutins && !procedureSansVote && dossier.voteRefs.length > 0) {
        for (const voteRef of dossier.voteRefs) {
          // voteRef format: VTANR5L17V451 -> législature 17, numero 451 ; VTCG… pour
          // un vote du Congrès, numéroté à part.
          // Les deux sont nécessaires : les numéros de scrutin repartent de 1 à
          // chaque législature, matcher sur le seul numéro rattache le scrutin
          // n° 451 de TOUTES les législatures au dossier.
          const ref = lireRefScrutinAN(voteRef);
          if (ref) {
            const numero = ref.numero;
            const result = await prisma.scrutin.updateMany({
              where: {
                numero,
                chambre: ref.chambre,
                session: String(ref.legislature),
                dossierId: null, // Only update if not already linked
              },
              data: { dossierId },
            });
            if (result.count > 0) {
              scrutinsLinked += result.count;
              logger.debug({ voteRef, numero, dossierId }, 'Linked scrutin to dossier');
            }
          }
        }
      }

      // Lier les amendements au dossier via texteRefs
      if (dossier.texteRefs.length > 0) {
        const result = await prisma.amendement.updateMany({
          where: {
            texteRef: { in: dossier.texteRefs },
            dossierId: null,
          },
          data: { dossierId },
        });
        if (result.count > 0) {
          amendementsLinked += result.count;
        }
      }

      // Lier les commissions au dossier via sourceData
      if (dossier.sourceData) {
        const saisines = extractCommissionSaisines(dossier.sourceData);
        for (const saisine of saisines) {
          const commissionId = commissionByOrganeRef.get(saisine.organeRef);
          if (!commissionId) {
            logger.debug({ organeRef: saisine.organeRef, dossierUid: dossier.uid }, 'Commission not found for organeRef — skipping');
            continue;
          }
          const result = await prisma.dossierCommission.upsert({
            where: {
              dossierId_commissionId_role: {
                dossierId,
                commissionId,
                role: saisine.role,
              },
            },
            create: { dossierId, commissionId, role: saisine.role },
            update: {},
          });
          if (result) commissionsLinked++;
        }
      }

    } catch (e) {
      logger.warn({ uid: dossier.uid, error: errorMessage(e) }, 'Failed to upsert dossier');
    }
  }

  // Propagate urlLegifrance to Sénat dossiers sharing the same loi_numero
  // (Sénat source doesn't provide this field, but it's the same law)
  const propagated = await prisma.$executeRaw`
    UPDATE dossiers_legislatifs senat
    SET url_legifrance = an.url_legifrance
    FROM dossiers_legislatifs an
    WHERE senat.loi_numero = an.loi_numero
      AND senat.url_legifrance IS NULL
      AND an.url_legifrance IS NOT NULL
      AND senat.id != an.id
  `;
  if (propagated > 0) {
    logger.info({ propagated }, 'Propagated urlLegifrance to Sénat dossiers');
  }

  logger.info({ created, updated, scrutinsLinked, amendementsLinked, commissionsLinked, plusRecentsGardes, total: dossiers.length }, 'Dossiers législatifs sync completed');
  return { created, updated, scrutinsLinked, amendementsLinked, commissionsLinked };
}

// =============================================================================
// SYNC DOSSIERS SÉNAT (via DOSLEG)
// =============================================================================

// Même fenêtre que les scrutins Sénat : plancher partagé, plafond = année courante.
const SENAT_DOSSIERS_SESSION_START = SENAT_SESSION_MIN;
const SENAT_DOSSIERS_SESSION_END = new Date().getFullYear();

export async function syncDossiersSenat(
  options: { limit?: number; linkScrutins?: boolean } = {}
): Promise<{ created: number; updated: number; scrutinsLinked: number }> {
  const linkScrutins = options.linkScrutins ?? true;
  logger.info({ limit: options.limit, linkScrutins }, 'Starting dossiers Sénat sync (DOSLEG)...');

  const client = new SenatDossiersClient();
  const dossiers = await client.getDossiers({
    sessionStart: SENAT_DOSSIERS_SESSION_START,
    sessionEnd: SENAT_DOSSIERS_SESSION_END,
    limit: options.limit,
  });

  let created = 0;
  let updated = 0;
  let scrutinsLinked = 0;

  // Build a map of ref -> dossierId for linking scrutins
  const refToDossierId = new Map<string, string>();

  for (const dossier of dossiers) {
    try {
      const data = {
        uid: dossier.uid,
        legislature: 0, // Sénat n'a pas de législature
        titre: dossier.titre,
        titreCourt: dossier.titreCourt,
        procedureCode: dossier.procedureCode,
        procedureLibelle: dossier.procedureLibelle,
        urlSenat: dossier.urlSenat,
        urlAN: dossier.urlAN,
        etat: dossier.etat,
        loiNumero: dossier.loiNumero,
        loiDateJO: dossier.loiDateJO,
      };

      const existing = await prisma.dossierLegislatif.findUnique({
        where: { uid: dossier.uid },
      });

      let dossierId: string;

      if (existing) {
        await prisma.dossierLegislatif.update({
          where: { uid: dossier.uid },
          data,
        });
        dossierId = existing.id;
        updated++;
      } else {
        const created_record = await prisma.dossierLegislatif.create({ data });
        dossierId = created_record.id;
        created++;
      }

      // Store ref -> dossierId mapping
      refToDossierId.set(dossier.ref, dossierId);

    } catch (e) {
      logger.warn({ uid: dossier.uid, error: errorMessage(e) }, 'Failed to upsert dossier Sénat');
    }
  }

  // Link scrutins to dossiers via sourceData.dossierRef
  // Use a single SQL query to avoid loading all dossiers into memory
  if (linkScrutins) {
    logger.info('Linking Sénat scrutins to dossiers (SQL join)...');

    // Single UPDATE query with JOIN - no memory overhead!
    // Note: use snake_case table names (Prisma @@map)
    const result = await prisma.$executeRaw`
      UPDATE scrutins s
      SET dossier_id = d.id
      FROM dossiers_legislatifs d
      WHERE s.chambre = 'senat'
        AND s.dossier_id IS NULL
        AND s.source_data->>'dossierRef' IS NOT NULL
        AND d.uid = 'SENAT-' || LOWER(s.source_data->>'dossierRef')
    `;

    scrutinsLinked = result;
    logger.info({ scrutinsLinked }, 'Sénat scrutins linked to dossiers');
  }

  logger.info({ created, updated, scrutinsLinked, total: dossiers.length }, 'Dossiers Sénat sync completed');
  return { created, updated, scrutinsLinked };
}

// =============================================================================
// LINK SENAT SCRUTINS TO DOSSIERS
// =============================================================================

/**
 * Lie les scrutins Sénat aux dossiers législatifs existants via sourceData.dossierRef
 * Cette fonction peut être appelée indépendamment du sync des dossiers.
 * Utilise une requête SQL UPDATE avec JOIN pour éviter de charger tous les dossiers en mémoire.
 */
export async function linkSenatScrutinsToDossiers(): Promise<{ linked: number }> {
  logger.info('Linking Sénat scrutins to dossiers (SQL join)...');

  // Single UPDATE query with JOIN - no memory overhead!
  // Note: use snake_case table names (Prisma @@map)
  const result = await prisma.$executeRaw`
    UPDATE scrutins s
    SET dossier_id = d.id
    FROM dossiers_legislatifs d
    WHERE s.chambre = 'senat'
      AND s.dossier_id IS NULL
      AND s.source_data->>'dossierRef' IS NOT NULL
      AND d.uid = 'SENAT-' || LOWER(s.source_data->>'dossierRef')
  `;

  logger.info({ linked: result }, 'Sénat scrutins linked to dossiers');
  return { linked: result };
}

// =============================================================================
// GARDE-FOU LÉGISLATURE (AN)
// =============================================================================

/**
 * Un scrutin AN ne peut appartenir qu'à un dossier de SA législature : un dossier
 * de la 17e n'existait pas quand la 16e votait. Sans ce garde-fou, les scrutins
 * dont le dossier est absent de la base (législatures non ingérées) se raccrochent
 * au dossier textuellement le plus proche parmi ceux d'une AUTRE législature —
 * typiquement le rapport d'information *portant sur* la loi qu'ils ont votée.
 *
 * `scrutins.session` est un texte ('15', '16', '17') côté AN ; on ne compare que
 * lorsqu'il est numérique. Côté Sénat, `session` est une année et
 * `dossiers_legislatifs.legislature` vaut 0 : le garde-fou ne s'applique pas.
 *
 * « Sa » législature au sens de `legislatures-dossier-sql.ts` : un dossier ouvert
 * en 16e et poursuivi en 17e est candidat pour les scrutins de la 17e. Les
 * scrutins sur « simplification de la vie économique » (dossier de la 16e,
 * examiné en 17e) restaient orphelins. Suppose le CTE `legislatures_dossier`.
 */
const AN_LEGISLATURE_MATCHES = Prisma.sql`
  (s.session ~ '^[0-9]+$'
   AND ${dossierValantPour('d', "(CASE WHEN s.session ~ '^[0-9]+$' THEN s.session::int END)")})
`;

/**
 * Casse les liens scrutin AN → dossier d'une autre législature.
 *
 * Les scrutins concernés redeviennent orphelins, ce qui est l'état honnête tant
 * que les dossiers de leur législature ne sont pas ingérés. Doit tourner AVANT
 * les étapes de matching pour qu'elles ne repartent pas d'un état contaminé.
 *
 * « D'une autre législature » au sens de `legislatures-dossier.ts` : un dossier
 * ouvert en 16e et poursuivi en 17e vaut pour les scrutins de la 17e qu'il
 * cite. La comparaison de sa seule législature d'origine les déliait chaque
 * nuit, alors que ses `voteRefs` venaient de les poser.
 */
export async function unlinkANScrutinsWrongLegislature(): Promise<{ unlinked: number }> {
  const unlinked = await prisma.$executeRaw`
    WITH ${CTE_LEGISLATURES_DOSSIER}
    UPDATE scrutins s
    SET dossier_id = NULL
    FROM dossiers_legislatifs d
    WHERE s.dossier_id = d.id
      AND s.chambre = 'assemblee'
      AND d.uid NOT LIKE 'SENAT%'
      AND s.session ~ '^[0-9]+$'
      AND NOT ${dossierValantPour('d', "(CASE WHEN s.session ~ '^[0-9]+$' THEN s.session::int END)")}
  `;

  if (unlinked > 0) {
    logger.warn({ unlinked }, 'Unlinked AN scrutins pointing to a dossier from another legislature');
  }
  return { unlinked };
}

// =============================================================================
// GARDE-FOU PROCÉDURE (AN) : un rapport d'information ne se vote pas
// =============================================================================

/**
 * Procédures AN (`procedure_code`) qui ne passent jamais au vote : mission
 * d'information (10), message du Président de la République (12), pétitions
 * (16), rapport d'information sans mission (19), allocution du Président de
 * l'Assemblée (20).
 *
 * Leur titre reprend souvent mot pour mot celui du texte qu'elles étudient
 * (« Projet de loi de finances pour 2025 », « rapport d'information … sur la
 * proposition de loi apportant une réponse intégrale au phénomène des violences
 * sexuelles… »). Les rattacheurs par titre leur donnaient donc les scrutins du
 * texte, que le vrai dossier n'avait plus : 1 533 scrutins en prod au
 * 2026-10-06, dont 343 du PLF 2025 et les 101 de la PPL sur les violences
 * sexuelles et sexistes.
 *
 * La commission d'enquête (9) reste candidate : la résolution qui la crée se
 * vote, et l'AN la range dans le dossier de la commission. Les codes du Sénat
 * (PPL, PJL…) ne sont jamais dans la liste : le filtre est sans effet sur eux.
 */
export const PROCEDURES_SANS_VOTE = ['10', '12', '16', '19', '20'] as const;

/**
 * Engagement de la responsabilité du Gouvernement (art. 49, al. 3) : le seul
 * scrutin de ce dossier est la motion de censure. Son titre reprend celui du
 * texte (« … sur la troisième partie du projet de loi de financement de la
 * sécurité sociale pour 2023 »), et les rattacheurs y rangeaient les votes
 * d'articles et d'amendements du texte : 247 scrutins de la réforme des
 * retraites de 2020 en prod au 2026-10-06.
 */
export const PROCEDURE_ENGAGEMENT_RESPONSABILITE = '13';
export const MOTION_DE_CENSURE = /motion de censure/i;

/**
 * Rattachements APPROXIMATIFS (titre, TF-IDF, loi_titre) : jamais vers un
 * rapport ou une mission, jamais vers un dossier d'engagement de
 * responsabilité, et jamais pour une motion de censure.
 *
 * Une motion ne se rattache que par les `voteRefs` du dossier (voir
 * `relinkScrutinsParVoteRefs`). Son titre (« la motion de censure déposée en
 * application de l'article 49, alinéa 3, … par Mme X ») ne nomme pas le texte
 * et ressemble à celui de toutes les autres motions : le TF-IDF les empilait
 * sur le premier dossier « Motion de censure » venu. Au 2026-10-07, 39 motions
 * étaient sur un dossier de motion qui ne les référençait pas, dont 31 sur
 * DLR5L16N45938, parmi lesquelles les 49.3 budgétaires de 2022-2023.
 */
function procedureCompatible(alias: 'd' | 'd2'): Prisma.Sql {
  const col = Prisma.raw(`${alias}.procedure_code`);
  return Prisma.sql`(
    ${dossierVotable(alias)}
    AND ${col} IS DISTINCT FROM ${PROCEDURE_ENGAGEMENT_RESPONSABILITE}
    AND s.titre !~* 'motion de censure'
  )`;
}

/**
 * Lien EXISTANT acceptable au vu de la procédure (garde-fou) : un 49.3 ne porte
 * que des motions de censure. Plus large que `procedureCompatible`, qui ne régit
 * que les rattachements approximatifs : une motion posée par `voteRefs` sur son
 * dossier de 49.3 doit y rester.
 */
function lienProcedureValide(alias: 'd'): Prisma.Sql {
  const col = Prisma.raw(`${alias}.procedure_code`);
  return Prisma.sql`(
    ${dossierVotable(alias)}
    AND (${col} IS DISTINCT FROM ${PROCEDURE_ENGAGEMENT_RESPONSABILITE} OR s.titre ~* 'motion de censure')
  )`;
}

/**
 * Références de vote des dossiers AN (`acteLegislatif.voteRefs.voteRef`, une
 * chaîne ou une liste) : couples (dossier_id, uid du scrutin). C'est le seul
 * lien publié par la source elle-même ; il fait foi sur tout appariement.
 */
const VOTE_REFS_AN = Prisma.sql`
  SELECT d.id AS dossier_id, r.uid
  FROM dossiers_legislatifs d
  CROSS JOIN LATERAL jsonb_path_query(d.source_data, 'strict $.**.voteRefs.voteRef') v
  CROSS JOIN LATERAL jsonb_array_elements_text(
    CASE jsonb_typeof(v) WHEN 'array' THEN v ELSE jsonb_build_array(v) END
  ) AS r(uid)
  WHERE d.uid LIKE 'DL%' AND d.source_data IS NOT NULL
`;

/** uid AN du scrutin (`VTANR5L17V451`), dernier segment de son URL source. */
const UID_SCRUTIN_AN = Prisma.sql`regexp_replace(s.source_url, '^.*/', '')`;

/**
 * Rattache chaque scrutin AN au dossier qui le référence, quand un seul dossier
 * votable le fait, y compris en corrigeant un lien posé par un autre
 * rattacheur. Les rattacheurs ne comblent que les orphelins : sans cette étape,
 * un lien approximatif posé avant l'arrivée de la référence n'était jamais
 * corrigé (15 scrutins au 2026-10-07, dont 4 motions de censure que leur
 * propre dossier référençait).
 */
export async function relinkScrutinsParVoteRefs(): Promise<{ relinked: number }> {
  const relinked = await prisma.$executeRaw`
    WITH refs AS (${VOTE_REFS_AN}),
    uniques AS (
      SELECT r.uid, min(r.dossier_id) AS dossier_id
      FROM refs r JOIN dossiers_legislatifs d ON d.id = r.dossier_id
      WHERE ${dossierVotable('d')}
      GROUP BY r.uid
      HAVING count(DISTINCT r.dossier_id) = 1
    )
    UPDATE scrutins s
    SET dossier_id = u.dossier_id
    FROM uniques u
    WHERE s.chambre IN ('assemblee', 'congres')
      AND ${UID_SCRUTIN_AN} = u.uid
      AND s.dossier_id IS DISTINCT FROM u.dossier_id
  `;
  if (relinked > 0) logger.warn({ relinked }, 'Scrutins AN rattachés au dossier qui les référence');

  // Votes du Congrès : le dossier ne les cite pas (`voteRefs` vide sur sa
  // décision `CG…-DEBATS-DEC`), mais cette décision nomme la séance du Congrès
  // (`reunionRef`), la même que le scrutin (`seance_ref`). Rattachement quand un
  // seul dossier porte cette décision. Vote du 04/03/2024 : dossier de la
  // révision constitutionnelle sur l'IVG (DLR5L16N49095).
  const congres = await prisma.$executeRaw`
    WITH candidats AS (
      SELECT s.id AS scrutin_id, d.id AS dossier_id
      FROM scrutins s
      JOIN dossiers_legislatifs d
        ON d.uid LIKE 'DL%' AND d.source_data IS NOT NULL
       AND jsonb_path_exists(
             d.source_data,
             'lax $.**.acteLegislatif ? (@.codeActe like_regex "^CG[0-9]*-DEBATS-DEC$" && @.reunionRef == $r)',
             jsonb_build_object('r', s.seance_ref))
      WHERE s.chambre = 'congres' AND s.seance_ref IS NOT NULL
    ),
    uniques AS (
      SELECT scrutin_id, min(dossier_id) AS dossier_id FROM candidats
      GROUP BY scrutin_id HAVING count(DISTINCT dossier_id) = 1
    )
    UPDATE scrutins s SET dossier_id = u.dossier_id
    FROM uniques u
    WHERE s.id = u.scrutin_id AND s.dossier_id IS DISTINCT FROM u.dossier_id
  `;
  if (congres > 0) logger.info({ congres }, 'Votes du Congrès rattachés au dossier de leur séance');

  // Motions de censure dont le dossier ne publie pas de références : par les
  // auteurs, si l'appariement est unique des deux côtés (utils/motions-censure).
  const motions = await prisma.$executeRaw`
    WITH paires AS (
      SELECT s.id AS scrutin_id, d.id AS dossier_id
      FROM scrutins s
      JOIN dossiers_legislatifs d
        ON ${Prisma.raw(dossierMotionSansReferences('d'))}
       AND d.legislature = s.legislature
       AND ${Prisma.raw(cleMotion('d.titre'))} = ${Prisma.raw(cleMotion('s.titre'))}
      WHERE s.chambre = 'assemblee' AND s.dossier_id IS NULL AND s.titre ~* 'motion de censure'
        AND NOT EXISTS (SELECT 1 FROM scrutins s2 WHERE s2.dossier_id = d.id)
    ),
    uniques AS (
      SELECT p.scrutin_id, p.dossier_id FROM paires p
      WHERE (SELECT count(*) FROM paires p2 WHERE p2.scrutin_id = p.scrutin_id) = 1
        AND (SELECT count(*) FROM paires p3 WHERE p3.dossier_id = p.dossier_id) = 1
    )
    UPDATE scrutins s SET dossier_id = u.dossier_id FROM uniques u WHERE s.id = u.scrutin_id
  `;
  if (motions > 0) logger.info({ motions }, 'Motions de censure rattachées par leurs auteurs');
  return { relinked: relinked + congres + motions };
}

/** Le dossier d'alias `alias` peut porter des scrutins, quel que soit le scrutin. */
function dossierVotable(alias: 'd' | 'd2'): Prisma.Sql {
  const col = Prisma.raw(`${alias}.procedure_code`);
  return Prisma.sql`(${col} IS NULL OR ${col} NOT IN (${Prisma.join([...PROCEDURES_SANS_VOTE])}))`;
}

/**
 * Casse les liens scrutin → dossier incompatibles avec la procédure du dossier
 * (voir `procedureCompatible`). Les scrutins redeviennent orphelins et les
 * rattacheurs, qui appliquent la même règle, les reposent sur le texte voté.
 * Doit tourner AVANT le matching : le rattachement par numéro de texte et par
 * pairs propage les liens existants.
 */
export async function unlinkScrutinsProcedureIncompatible(): Promise<{ unlinked: number }> {
  const incompatibles = await prisma.$executeRaw`
    UPDATE scrutins s
    SET dossier_id = NULL
    FROM dossiers_legislatifs d
    WHERE s.dossier_id = d.id
      AND NOT ${lienProcedureValide('d')}
  `;
  // Une motion de censure n'est à sa place que sur un dossier qui la référence
  // (voir `procedureCompatible`).
  const motions = await prisma.$executeRaw`
    WITH refs AS (${VOTE_REFS_AN})
    UPDATE scrutins s
    SET dossier_id = NULL
    WHERE s.chambre = 'assemblee'
      AND s.dossier_id IS NOT NULL
      AND s.titre ~* 'motion de censure'
      AND NOT EXISTS (
        SELECT 1 FROM refs WHERE refs.dossier_id = s.dossier_id AND refs.uid = ${UID_SCRUTIN_AN}
      )
      -- Dossier de motion sans références : la clé d'auteurs fait foi.
      AND NOT EXISTS (
        SELECT 1 FROM dossiers_legislatifs d
        WHERE d.id = s.dossier_id
          AND ${Prisma.raw(dossierMotionSansReferences('d'))}
          AND d.legislature = s.legislature
          AND ${Prisma.raw(cleMotion('d.titre'))} = ${Prisma.raw(cleMotion('s.titre'))}
      )
  `;
  const unlinked = incompatibles + motions;

  if (unlinked > 0) {
    logger.warn({ unlinked }, 'Unlinked scrutins incompatible with their dossier procedure (rapport, mission, 49.3)');
  }
  return { unlinked };
}

// =============================================================================
// LINK AN SCRUTINS TO DOSSIERS BY TITLE MATCHING
// =============================================================================

/**
 * Les scrutins de l'Assemblée jusqu'à cette législature ne nomment aucun texte :
 * l'archive Scrutins_XIV laisse `referenceLegislative` vide sur ses 1 354
 * scrutins, et le libellé dit « du projet de loi pour la croissance… » sans
 * numéro. Un scrutin d'amendement n'y a donc ni numéro de texte ni, le plus
 * souvent, dossier, et le repli par numéro ne trouvait rien. Son amendement
 * est alors celui du numéro et de l'article lus au libellé dont le sort a été
 * saisi le jour du vote, ou le lendemain (séance levée après minuit), s'il
 * est le seul. Mesuré le 21/12/2026 : 868 scrutins sur 1 022 ; l'auteur que
 * nomme le libellé est celui de l'amendement 702 fois sur 704, et les 33
 * libellés qui nomment le Gouvernement tombent sur un amendement du
 * Gouvernement.
 */
const DERNIERE_LEGISLATURE_SCRUTINS_SANS_TEXTE = 14;

/**
 * Les rattacheurs approchés (titre, TF-IDF, numéro de texte, titre de loi) ne
 * comblent pas les scrutins de l'Assemblée d'avant la 15e législature : sur les
 * 3 432 dossiers de la 14e, le TF-IDF de la nuit se trompe près d'une fois sur
 * cinq (92 votes sur 112 justes, mesuré sur les `voteRefs`). Ces scrutins sont
 * rattachés par les `voteRefs`, par leur amendement, puis par le jour du vote
 * (`rattacherScrutinsAuDossierDuJour`), #188.
 */
export const PREMIERE_LEGISLATURE_RATTACHEMENT_APPROCHE = 15;
const RATTACHABLE_PAR_APPROCHE = (alias: string) =>
  Prisma.sql`(${Prisma.raw(alias)}.chambre <> 'assemblee' OR ${Prisma.raw(alias)}.legislature >= ${PREMIERE_LEGISLATURE_RATTACHEMENT_APPROCHE})`;

/**
 * Lie les scrutins AN orphelins aux dossiers législatifs par matching de titre.
 * Utilise le champ `titre` du dossier (pas titre_court qui est un slug pour les dossiers AN).
 * Ne matche que AN scrutins -> AN dossiers pour éviter le cross-chamber linking.
 * Pass 1: Matchs uniques (1 seul dossier matche)
 * Pass 2: Matchs ambigus (plusieurs dossiers) - disambiguë par proximité de date
 */
export async function linkANScrutinsByTitle(): Promise<{ linked: number }> {
  logger.info('Linking AN scrutins to dossiers by title matching...');

  // First: clean up any wrong cross-chamber links (AN scrutins on SENAT dossiers)
  const cleaned = await prisma.$executeRaw`
    UPDATE scrutins SET dossier_id = NULL
    FROM dossiers_legislatifs d
    WHERE scrutins.dossier_id = d.id
      AND scrutins.chambre = 'assemblee'
      AND d.uid LIKE 'SENAT%'
  `;
  if (cleaned > 0) {
    logger.info({ cleaned }, 'Cleaned cross-chamber AN→SENAT links');
  }

  // Pass 1: Match unique via titre du dossier (substring match dans scrutin.titre)
  // Only AN scrutins against AN dossiers (uid NOT LIKE 'SENAT%')
  const uniqueMatches = await prisma.$executeRaw`
    WITH ${CTE_LEGISLATURES_DOSSIER}, unique_matches AS (
      SELECT s.id as scrutin_id, MIN(d.id) as dossier_id
      FROM scrutins s
      CROSS JOIN dossiers_legislatifs d
      WHERE s.chambre = 'assemblee'
        AND s.dossier_id IS NULL
        AND ${RATTACHABLE_PAR_APPROCHE('s')}
        AND d.uid NOT LIKE 'SENAT%'
        AND d.titre IS NOT NULL
        AND LENGTH(d.titre) > 15
        AND LOWER(s.titre) LIKE '%' || LOWER(d.titre) || '%'
        AND ${AN_LEGISLATURE_MATCHES}
        AND ${procedureCompatible('d')}
      GROUP BY s.id
      HAVING COUNT(DISTINCT d.id) = 1
    )
    UPDATE scrutins SET dossier_id = um.dossier_id
    FROM unique_matches um WHERE scrutins.id = um.scrutin_id
  `;

  logger.info({ uniqueMatches }, 'Pass 1 (unique title matches) completed');

  // Pass 2: Ambigus - disambiguër par proximité de date
  // Same chamber filter: AN scrutins only match AN dossiers
  const dateMatches = await prisma.$executeRaw`
    WITH ${CTE_LEGISLATURES_DOSSIER}, ranked AS (
      SELECT s.id as scrutin_id, d.id as dossier_id,
        ROW_NUMBER() OVER (
          PARTITION BY s.id
          ORDER BY ABS(EXTRACT(EPOCH FROM (s.date - COALESCE(d.date_depot, d.created_at))))
        ) as rn
      FROM scrutins s
      CROSS JOIN dossiers_legislatifs d
      WHERE s.chambre = 'assemblee'
        AND s.dossier_id IS NULL
        AND ${RATTACHABLE_PAR_APPROCHE('s')}
        AND d.uid NOT LIKE 'SENAT%'
        AND d.titre IS NOT NULL
        AND LENGTH(d.titre) > 15
        AND LOWER(s.titre) LIKE '%' || LOWER(d.titre) || '%'
        AND ${AN_LEGISLATURE_MATCHES}
        AND ${procedureCompatible('d')}
    )
    UPDATE scrutins SET dossier_id = r.dossier_id
    FROM ranked r WHERE scrutins.id = r.scrutin_id AND r.rn = 1
  `;

  logger.info({ dateMatches }, 'Pass 2 (date-disambiguated matches) completed');

  const linked = uniqueMatches + dateMatches;
  logger.info({ linked }, 'AN scrutins-dossiers title linking completed');
  return { linked };
}

// =============================================================================
// LINK ORPHAN SCRUTINS TO DOSSIERS VIA TF-IDF
// =============================================================================

/** Minimum cosine similarity to accept a TF-IDF match.
 *  Benchmark: scores < 0.25 are clearly false positives,
 *  0.25-0.30 are borderline, 0.30+ are reliable matches. */
const MIN_TFIDF_SIMILARITY = 0.30;

/** TF-IDF score above which we skip Jaccard validation (rare tokens = high confidence). */
const HIGH_CONFIDENCE_TFIDF = 0.60;

/** Minimum Jaccard similarity (token-set overlap) for mid-confidence matches.
 *  Catches false positives where TF-IDF scores 0.30-0.60 on shared generic tokens. */
const MIN_JACCARD_SIMILARITY = 0.30;

/**
 * Lie les scrutins orphelins (dossier_id IS NULL) aux dossiers législatifs
 * via TF-IDF + cosine similarity sur les titres preprocessés.
 *
 * Matching par chambre séparé pour éviter le cross-chamber linking.
 * Les dossiers existent souvent en doublon AN/Sénat (même loi, deux UIDs).
 */
export async function linkOrphanScrutinsByTFIDF(): Promise<{ linked: number; skipped: number }> {
  const { preprocessTitle, tokenize, extractSubject, jaccardSimilarity } = await import('../utils/preprocess-scrutin.js');
  const { TfidfVectorizer, bestMatch } = await import('../utils/tfidf.js');

  let totalLinked = 0;
  let totalSkipped = 0;

  for (const chambre of ['assemblee', 'senat'] as const) {
    // 1. Load dossiers for this chamber. Ceux de l'Assemblée clos avant la 15e
    // (14e) n'entrent pas dans le corpus : aucun scrutin ici ne peut les
    // viser, et leurs 3 400 titres déplaceraient les poids IDF des autres.
    const dossierFilter = chambre === 'senat'
      ? Prisma.sql`d.uid LIKE 'SENAT%'`
      : Prisma.sql`d.uid NOT LIKE 'SENAT%' AND NOT ${dossierANClosAvant('d', PREMIERE_LEGISLATURE_RATTACHEMENT_APPROCHE)}`;

    const dossiers = await prisma.$queryRaw<{ id: string; titre: string; legislature: number; procedure_code: string | null }[]>`
      SELECT id, legislature, procedure_code,
        CASE
          WHEN titre ~ '^[a-zàâäéèêëïîôùûüÿçœæ]' AND procedure_libelle IS NOT NULL
          THEN procedure_libelle || ' ' || titre
          ELSE titre
        END AS titre
      FROM dossiers_legislatifs d
      WHERE ${dossierFilter}
        AND titre IS NOT NULL AND LENGTH(titre) > 5
        AND ${dossierVotable('d')}
    `;

    if (dossiers.length === 0) {
      logger.info({ chambre }, 'No dossiers found for TF-IDF matching, skipping');
      continue;
    }

    // 2. Load orphan scrutins for this chamber
    const orphans = await prisma.$queryRaw<{ id: string; titre: string; session: string }[]>`
      SELECT id, titre, session FROM scrutins
      WHERE chambre = ${chambre}
        AND dossier_id IS NULL
        AND ${RATTACHABLE_PAR_APPROCHE('scrutins')}
        AND titre IS NOT NULL AND LENGTH(titre) > 5
    `;

    if (orphans.length === 0) {
      logger.info({ chambre }, 'No orphan scrutins found for TF-IDF matching, skipping');
      continue;
    }

    logger.info({ chambre, dossiers: dossiers.length, orphans: orphans.length }, 'Starting TF-IDF matching');

    // 3. Preprocess titles
    const dossierTexts = dossiers.map(d => preprocessTitle(d.titre));
    const scrutinTexts = orphans.map(s => preprocessTitle(s.titre));

    // 4. TF-IDF: fit on dossiers (corpus), transform both
    const vectorizer = new TfidfVectorizer();
    const dossierVectors = vectorizer.fitTransform(dossierTexts);
    const scrutinVectors = vectorizer.transform(scrutinTexts);

    logger.info({ chambre, vocabularySize: vectorizer.vocabularySize }, 'TF-IDF vectors computed');

    // 5. For each orphan scrutin, find best matching dossier
    const updates: { scrutinId: string; dossierId: string; score: number }[] = [];

    // Pre-compute token sets for Jaccard validation
    const dossierTokenSets = dossiers.map(d => tokenize(extractSubject(d.titre)));
    const scrutinTokenSets = orphans.map(s => tokenize(extractSubject(s.titre)));

    // Garde-fou législature (AN uniquement) : un scrutin ne peut matcher qu'un
    // dossier de sa propre législature. L'IDF reste global (15e et suivantes) —
    // seuls les candidats sont restreints, ce qui garde des poids stables entre
    // législatures, et que le chargement d'une législature close ne bouge pas.
    const candidatesByLegislature = new Map<number, number[]>();
    if (chambre === 'assemblee') {
      for (const [i, d] of dossiers.entries()) {
        const bucket = candidatesByLegislature.get(d.legislature);
        if (bucket) bucket.push(i);
        else candidatesByLegislature.set(d.legislature, [i]);
      }
    }

    let jaccardRejected = 0;
    let legislatureSkipped = 0;

    for (const [i, orphan] of orphans.entries()) {
      const scrutinVector = scrutinVectors[i];
      const scrutinTokens = scrutinTokenSets[i];
      if (!scrutinVector || !scrutinTokens) continue;

      let candidates: number[] | undefined;
      if (chambre === 'assemblee') {
        const legislature = Number.parseInt(orphan.session, 10);
        // Session non numérique ou législature absente de la base : aucun dossier
        // légitime ne peut correspondre, on laisse le scrutin orphelin.
        candidates = Number.isNaN(legislature)
          ? undefined
          : candidatesByLegislature.get(legislature);
        if (!candidates || candidates.length === 0) {
          legislatureSkipped++;
          continue;
        }
      }

      // Une motion ne se rattache que par voteRefs, et un dossier de 49.3 ne
      // reçoit rien d'approximatif (voir procedureCompatible).
      if (MOTION_DE_CENSURE.test(orphan.titre)) continue;
      candidates = (candidates ?? dossiers.map((_, j) => j)).filter(
        (j) => dossiers[j]?.procedure_code !== PROCEDURE_ENGAGEMENT_RESPONSABILITE,
      );

      const match = bestMatch(scrutinVector, dossierVectors, candidates);
      if (match.index >= 0 && match.score >= MIN_TFIDF_SIMILARITY) {
        const dossier = dossiers[match.index];
        const dossierTokens = dossierTokenSets[match.index];
        if (!dossier || !dossierTokens) continue;

        // Jaccard post-validation: skip for high-confidence TF-IDF matches
        if (match.score < HIGH_CONFIDENCE_TFIDF) {
          const jaccard = jaccardSimilarity(scrutinTokens, dossierTokens);
          if (jaccard < MIN_JACCARD_SIMILARITY) {
            jaccardRejected++;
            continue;
          }
        }

        updates.push({
          scrutinId: orphan.id,
          dossierId: dossier.id,
          score: match.score,
        });
      }
    }

    if (jaccardRejected > 0) {
      logger.info({ chambre, jaccardRejected }, 'TF-IDF matches rejected by Jaccard validation');
    }

    if (legislatureSkipped > 0) {
      logger.info(
        { chambre, legislatureSkipped },
        'Orphan scrutins skipped: no dossier ingested for their legislature',
      );
    }

    // Log score distribution for monitoring
    if (updates.length > 0) {
      const scores = updates.map(u => u.score).sort((a, b) => a - b);
      const p10 = scores[Math.floor(scores.length * 0.1)] || 0;
      const p50 = scores[Math.floor(scores.length * 0.5)] || 0;
      const p90 = scores[Math.floor(scores.length * 0.9)] || 0;
      const min = scores[0] ?? 0;
      const max = scores[scores.length - 1] ?? 0;
      logger.info({
        chambre, count: updates.length,
        min: min.toFixed(3), p10: p10.toFixed(3),
        p50: p50.toFixed(3), p90: p90.toFixed(3), max: max.toFixed(3),
      }, 'TF-IDF score distribution');
    }

    // 6. Batch UPDATE via single SQL with VALUES — avoids N round-trips
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    let chambreLinked = 0;
    if (updates.length > 0) {
      for (let batch = 0; batch < updates.length; batch += 500) {
        const chunk = updates.slice(batch, batch + 500);
        // Safety: validate UUIDs before raw SQL interpolation
        for (const u of chunk) {
          if (!UUID_RE.test(u.scrutinId) || !UUID_RE.test(u.dossierId)) {
            throw new Error(`Invalid UUID in TF-IDF update: ${u.scrutinId} / ${u.dossierId}`);
          }
        }
        // Build VALUES clause: ('scrutin_id', 'dossier_id'), ...
        const valuesList = chunk
          .map(u => `('${u.scrutinId}','${u.dossierId}')`)
          .join(',');
        const result = await prisma.$executeRawUnsafe(`
          UPDATE scrutins s
          SET dossier_id = v.dossier_id
          FROM (VALUES ${valuesList}) AS v(scrutin_id, dossier_id)
          WHERE s.id = v.scrutin_id AND s.dossier_id IS NULL
        `);
        chambreLinked += result;
      }
    }

    const chambreSkipped = orphans.length - chambreLinked;
    totalLinked += chambreLinked;
    totalSkipped += chambreSkipped;

    logger.info({
      chambre,
      linked: chambreLinked,
      skipped: chambreSkipped,
      total: orphans.length,
    }, 'TF-IDF matching completed for chamber');
  }

  logger.info({ linked: totalLinked, skipped: totalSkipped }, 'TF-IDF scrutin-dossier linking completed');
  return { linked: totalLinked, skipped: totalSkipped };
}

/**
 * Rattache les scrutins d'une législature close, restés sans dossier, à celui
 * que l'Assemblée examinait le jour du vote (`utils/dossier-du-jour-de-vote`).
 *
 * L'agenda d'un dossier publie ses jours de séance publique : actes
 * `AN…-DEBATS-…`, et `CMP-DEBATS-AN-…` pour le texte d'une commission mixte
 * paritaire. Mesuré le 23/12/2026 sur les 976 scrutins de la 14e dont le dossier
 * est connu (`voteRefs` et amendements, motions de censure exclues) : 957
 * dossiers proposés, 957 justes. Les propositions faites aux 378 scrutins sans
 * dossier (326) ont été relues une à une.
 *
 * Commande dédiée, hors de la nuit : l'archive de la 14e ne bouge plus.
 * Réservée aux législatures que les rattacheurs approchés ne comblent pas. Les
 * deux liens plus sûrs passent d'abord, `voteRefs` puis amendement mis aux voix :
 * le jour du vote ne comble que les vides qu'ils laissent.
 */
export async function rattacherScrutinsAuDossierDuJour(
  legislature: number,
): Promise<{ orphelins: number; rattaches: number }> {
  if (!(legislature < PREMIERE_LEGISLATURE_RATTACHEMENT_APPROCHE)) {
    throw new Error(`Rattachement par le jour du vote : mesuré avant la ${PREMIERE_LEGISLATURE_RATTACHEMENT_APPROCHE}e législature seulement`);
  }

  await relinkScrutinsParVoteRefs();
  await alignerDossierDesScrutinsSurLeursAmendements();

  const scrutins = await prisma.$queryRaw<ScrutinSansDossier[]>`
    SELECT s.id, s.titre, to_char(s.date, 'YYYY-MM-DD') AS jour
    FROM scrutins s
    WHERE s.chambre = 'assemblee' AND s.legislature = ${legislature}
      AND s.dossier_id IS NULL AND s.titre !~* 'motion de censure'
  `;
  if (scrutins.length === 0) return { orphelins: 0, rattaches: 0 };

  const dossiers = await prisma.$queryRaw<{ id: string; titre: string; procedure_code: string | null; jours: string[] }[]>`
    SELECT d.id, d.procedure_code,
      CASE
        WHEN d.titre ~ '^[a-zàâäéèêëïîôùûüÿçœæ]' AND d.procedure_libelle IS NOT NULL
        THEN d.procedure_libelle || ' ' || d.titre
        ELSE d.titre
      END AS titre,
      ARRAY(
        SELECT DISTINCT left(acte->>'dateActe', 10)
        FROM jsonb_path_query(
          d.source_data,
          'lax $.**.acteLegislatif ? (@.codeActe like_regex "^(AN[^-]*-DEBATS|CMP-DEBATS-AN)-")'
        ) AS acte
        WHERE acte->>'dateActe' IS NOT NULL
      ) AS jours
    FROM dossiers_legislatifs d
    WHERE d.uid LIKE 'DL%' AND d.legislature = ${legislature}
      AND length(d.titre) > 5
      AND ${dossierVotable('d')}
      AND d.procedure_code IS DISTINCT FROM ${PROCEDURE_ENGAGEMENT_RESPONSABILITE}
  `;

  const choisis = dossiersDuJourDeVote(
    scrutins,
    dossiers.map((d) => ({ id: d.id, titre: d.titre, procedureCode: d.procedure_code, jours: new Set(d.jours) })),
  );
  const rattaches = choisis.size === 0 ? 0 : await prisma.$executeRaw`
    UPDATE scrutins s SET dossier_id = v.dossier_id
    FROM unnest(${[...choisis.keys()]}::text[], ${[...choisis.values()]}::text[]) AS v(scrutin_id, dossier_id)
    WHERE s.id = v.scrutin_id AND s.dossier_id IS NULL
  `;
  logger.info({ legislature, orphelins: scrutins.length, rattaches }, 'Scrutins rattachés au dossier examiné le jour du vote');
  return { orphelins: scrutins.length, rattaches };
}

// =============================================================================
// LINK AMENDEMENTS TO DOSSIERS (via scrutin → dossier)
// =============================================================================

/**
 * Un amendement de l'Assemblée porte sa législature dans sa colonne
 * `legislature`. Les propagations ci-dessous n'ont le droit d'écrire que vers
 * un dossier qui vaut pour elle : celui de son identifiant, ou un dossier
 * poursuivi qui cite des textes de cette législature (`legislatures-dossier.ts`).
 * Suppose le CTE `legislatures_dossier`.
 */
const DOSSIER_DE_MEME_LEGISLATURE = dossierValantPour('d', "a.legislature");

/**
 * Efface les rattachements d'amendements au dossier d'une autre législature.
 *
 * Les passes qui suivent ne comblent que les `dossier_id` vides : un lien faux
 * n'était donc jamais revu. Avant le garde-fou de législature sur scrutin →
 * dossier, le scrutin n° 4830 de la 17e avait hérité de « Bioéthique » (15e)
 * par son seul numéro ; ce dossier est descendu sur ses amendements, puis sur
 * tout leur texte par la propagation entre voisins. Le scrutin a été corrigé,
 * les 518 amendements jamais. Effacer d'abord laisse les passes suivantes
 * reposer le bon dossier quand il existe.
 */
export async function effacerDossiersDAutreLegislature(): Promise<{ effaces: number }> {
  const effaces = await prisma.$executeRaw`
    WITH ${CTE_LEGISLATURES_DOSSIER}
    UPDATE amendements a
    SET dossier_id = NULL
    FROM dossiers_legislatifs d
    WHERE d.id = a.dossier_id
      AND a.chambre = 'assemblee'
      AND NOT ${DOSSIER_DE_MEME_LEGISLATURE}
  `;
  if (effaces > 0) {
    logger.warn({ effaces }, "Amendements rattachés au dossier d'une autre législature : liens effacés");
  }
  return { effaces };
}

/**
 * Efface les liens scrutin → amendement déposé après le jour du vote, dans les
 * deux chambres.
 *
 * Un tel lien est impossible : c'est l'homonyme d'une lecture suivante, ou d'un
 * autre texte, posé par un repli qui ne regardait que le numéro. À l'Assemblée,
 * 835 liens au 10 octobre 2026, presque tous des scrutins de la première
 * lecture du PLF 2026 (octobre-novembre 2025) vers les amendements de sa
 * nouvelle lecture (janvier 2026). Au Sénat, 284 liens sur 1 082 au 21
 * novembre 2026 : les scrutins de novembre 2013 sur le PLF 2014 (texte n° 155)
 * reliés aux amendements du PLF 2027, texte n° 155 lui aussi, déposés en 2026.
 * Les rattacheurs, qui ne comblent que les scrutins sans lien, les reposent
 * ensuite.
 */
export async function effacerLiensAmendementApresLeVote(): Promise<{ effaces: number }> {
  const effaces = await prisma.$executeRaw`
    DELETE FROM "_AmendementToScrutin" ats
    USING scrutins s, amendements a
    WHERE ats."B" = s.id
      AND ats."A" = a.id
      AND a.date_depot IS NOT NULL
      AND a.date_depot::date > s.date::date
  `;
  if (effaces > 0) {
    logger.warn({ effaces }, 'Liens scrutin → amendement déposé après le vote : effacés');
  }
  return { effaces };
}

/**
 * Aligne le dossier d'un scrutin AN sur celui de ses amendements.
 *
 * Le dossier d'un scrutin d'amendement se devinait par son titre ; celui de ses
 * amendements vient de la source (le dossier où l'archive range leur texte,
 * `linkAmendementsToDossiersByTexteRef`). Quand ils divergent, le titre s'est
 * trompé : 197 scrutins sur la proposition de loi du Sénat « programmation
 * énergie » (texte n° 1522, dossier `DLR5L16N49849`) étaient rangés sous
 * l'homonyme « Programmation énergie-climat » de la 17e, un autre texte.
 *
 * POURQUOI C'EST SÛR MAINTENANT. Longtemps interdit, parce qu'un lien scrutin →
 * amendement posé de travers aurait emporté le scrutin avec lui. Le lien vient
 * désormais de la page du scrutin, qui nomme le texte, ou d'un repli qui exige
 * le dossier du scrutin et une date de dépôt antérieure au vote ; les liens
 * impossibles sont effacés avant (`effacerLiensAmendementApresLeVote`).
 *
 * Seulement quand TOUS les amendements du scrutin ont le même dossier, jamais
 * contre les `voteRefs` (qui font foi), et vers un dossier qui vaut pour la
 * législature du scrutin et peut porter des votes.
 *
 * LA PAGE DU SCRUTIN SE TROMPE PARFOIS. Le scrutin n° 7317 (17e, « suppression
 * de l'article 5 » d'un texte sur les pensions) affiche « Voir l'amendement
 * n°4 » vers le texte 2838, sur la vaisselle en plastique. Suivre ses amendements
 * aurait rangé des scrutins sur la prévention cardio-neuro-vasculaire sous
 * « millefeuille territorial ». On ne suit donc les amendements que :
 *  - vers un dossier poursuivi d'une législature précédente, que le titre ne
 *    pouvait pas proposer (`AN_LEGISLATURE_MATCHES` l'excluait) ;
 *  - ou quand le libellé du scrutin nomme le dossier des amendements et pas
 *    celui qu'il a.
 * Audité sur la prod le 10 octobre 2026 : 365 alignements retenus, tous vers un
 * dossier poursuivi ; 49 écartés entre dossiers de la 17e.
 */
/**
 * Le libellé du scrutin `s` nomme-t-il le dossier `alias` ? Son titre, sans
 * « proposition de loi » ni « projet de loi » en tête, figure dans le libellé.
 */
function titreNommeDans(alias: string): Prisma.Sql {
  const d = Prisma.raw(alias);
  return Prisma.sql`(
    lower(s.titre) LIKE '%' || lower(regexp_replace(${d}.titre,
      '^(proposition|projet) de (loi|résolution)( organique)? ', '', 'i')) || '%'
  )`;
}

export async function alignerDossierDesScrutinsSurLeursAmendements(): Promise<{ alignes: number }> {
  const alignes = await prisma.$executeRaw`
    WITH ${CTE_LEGISLATURES_DOSSIER},
    refs AS (${VOTE_REFS_AN}),
    dossier_des_amendements AS (
      SELECT ats."B" AS scrutin_id, min(a.dossier_id) AS dossier_id
      FROM "_AmendementToScrutin" ats
      JOIN amendements a ON a.id = ats."A"
      GROUP BY ats."B"
      HAVING count(DISTINCT a.dossier_id) = 1 AND count(*) = count(a.dossier_id)
    )
    UPDATE scrutins s
    SET dossier_id = x.dossier_id
    FROM dossier_des_amendements x
    JOIN dossiers_legislatifs d ON d.id = x.dossier_id
    WHERE s.id = x.scrutin_id
      AND s.chambre = 'assemblee'
      AND s.dossier_id IS DISTINCT FROM x.dossier_id
      AND NOT EXISTS (SELECT 1 FROM refs WHERE refs.uid = ${UID_SCRUTIN_AN})
      AND ${dossierValantPour('d', "(CASE WHEN s.session ~ '^[0-9]+$' THEN s.session::int END)")}
      AND ${procedureCompatible('d')}
      AND (
        substring(d.uid from 'DLR5L([0-9]+)N')::int IS DISTINCT FROM s.legislature
        -- Avant la 15e, aucun rattacheur approché ne range le scrutin : le
        -- dossier de ses amendements, celui de leur texte, est le seul qu'il
        -- puisse avoir (cf. DERNIERE_LEGISLATURE_SCRUTINS_SANS_TEXTE).
        OR (s.dossier_id IS NULL AND s.legislature <= ${DERNIERE_LEGISLATURE_SCRUTINS_SANS_TEXTE})
        OR (
          ${titreNommeDans('d')}
          AND NOT EXISTS (
            SELECT 1 FROM dossiers_legislatifs actuel
            WHERE actuel.id = s.dossier_id AND ${titreNommeDans('actuel')}
          )
        )
      )
  `;
  if (alignes > 0) {
    logger.warn({ alignes }, 'Scrutins AN alignés sur le dossier de leurs amendements');
  }
  return { alignes };
}

/**
 * Propage dossier_id des scrutins vers les amendements.
 * Si un amendement est lié (M:N) à un scrutin qui a un dossier_id,
 * on set l'amendement.dossier_id à la même valeur.
 * Sûr seulement si le M:N amendement-scrutin est correct — et jamais vers un
 * dossier d'une autre législature que l'amendement.
 *
 * Au Sénat, jamais sur un amendement dont la source donne le dossier
 * (`textes_senat`), ni depuis un scrutin antérieur à son dépôt ou un dossier
 * d'une session postérieure : c'est par ce chemin que les amendements du PLF
 * 2027 avaient reçu « Budget 2014 ».
 */
export async function linkAmendementsToDossiers(): Promise<{ linked: number }> {
  logger.info('Propagating dossier_id from scrutins to amendements...');

  const linked = await prisma.$executeRaw`
    WITH ${CTE_LEGISLATURES_DOSSIER}, ${CTE_DOSSIER_DU_TEXTE_SENAT}
    UPDATE amendements a
    SET dossier_id = s.dossier_id
    FROM "_AmendementToScrutin" ats
    JOIN scrutins s ON ats."B" = s.id
    JOIN dossiers_legislatifs d ON d.id = s.dossier_id
    WHERE ats."A" = a.id
      AND a.dossier_id IS NULL
      AND ${DOSSIER_DE_MEME_LEGISLATURE}
      AND (a.date_depot IS NULL OR a.date_depot::date <= s.date::date)
      AND (a.chambre <> 'senat' OR NOT ${texteSenatCouvert('a')})
      AND ${dossierSenatPossiblePour('d', 'a')}
  `;

  logger.info({ linked }, 'Amendements-dossiers linking completed');
  return { linked };
}

/**
 * Lie les amendements aux dossiers via texte_ref : le dossier où la source
 * range leur texte (`CTE_TEXTE_DU_DOSSIER`).
 *
 * À L'ASSEMBLÉE, LA SOURCE FAIT FOI. La passe ne comblait que les dossiers
 * vides : un lien posé de travers par une propagation n'était jamais revu.
 * 2 750 amendements de « simplification de la vie économique » restaient ainsi
 * sous un dossier sur l'énergie, alors que l'archive de la 17e range leurs
 * textes (n° 481 et 1191) dans `DLR5L16N49868`. On réécrit donc tout
 * amendement de l'Assemblée dont le dossier diffère de celui de son texte.
 * Un texte que deux dossiers revendiquent n'est pas tranché ici.
 *
 * AU SÉNAT AUSSI : AMELI donne le dossier de chaque texte
 * (rattacherAmendementsSenatAuDossierDuTexte). La branche qui lisait
 * `source_data` ne faisait rien au Sénat, dont les dossiers n'en ont pas.
 */
export async function linkAmendementsToDossiersByTexteRef(): Promise<{ linked: number; corriges: number }> {
  logger.info('Linking amendements to dossiers by texte_ref...');

  const [{ corriges }] = await prisma.$queryRaw<[{ corriges: bigint }]>`
    WITH ${CTE_TEXTE_DU_DOSSIER}
    SELECT count(*) AS corriges
    FROM amendements a
    JOIN texte_du_dossier t ON t.texte_ref = a.texte_ref
    WHERE a.chambre = 'assemblee'
      AND a.dossier_id IS NOT NULL
      AND a.dossier_id <> t.dossier_id
  `;
  const convergesAN = await prisma.$executeRaw`
    WITH ${CTE_TEXTE_DU_DOSSIER}
    UPDATE amendements a
    SET dossier_id = t.dossier_id
    FROM texte_du_dossier t
    WHERE t.texte_ref = a.texte_ref
      AND a.chambre = 'assemblee'
      AND a.dossier_id IS DISTINCT FROM t.dossier_id
  `;
  if (Number(corriges) > 0) {
    logger.warn({ corriges: Number(corriges) }, 'Amendements AN rattachés à un autre dossier que celui de leur texte : corrigés');
  }

  const senat = await rattacherAmendementsSenatAuDossierDuTexte();

  const linked = convergesAN + senat.poses + senat.corriges + senat.retires;
  const corrigesTotal = Number(corriges) + senat.corriges + senat.retires;
  logger.info({ linked, corriges: corrigesTotal }, 'Amendements-dossiers texteRef linking completed');
  return { linked, corriges: corrigesTotal };
}

/**
 * Propage dossier_id entre amendements sur le même texte_ref.
 * SAFETY: ne propage que si TOUS les amendements avec dossier_id sur ce texte_ref
 * sont unanimes (même dossier). Si conflit → skip. Au Sénat, jamais sur un
 * texte dont la source donne le dossier, ni vers un dossier d'une session
 * postérieure au dépôt.
 */
export async function propagateDossierIdBySiblingTexteRef(): Promise<{ linked: number }> {
  logger.info('Propagating dossier_id between sibling amendments on same texte_ref (safe mode)...');

  const linked = await prisma.$executeRaw`
    WITH ${CTE_LEGISLATURES_DOSSIER}, ${CTE_DOSSIER_DU_TEXTE_SENAT}
    UPDATE amendements a
    SET dossier_id = sibling.dossier_id
    FROM (
      SELECT texte_ref, MIN(dossier_id) as dossier_id
      FROM amendements
      WHERE dossier_id IS NOT NULL AND texte_ref IS NOT NULL
      GROUP BY texte_ref
      HAVING COUNT(DISTINCT dossier_id) = 1
    ) sibling
    JOIN dossiers_legislatifs d ON d.id = sibling.dossier_id
    WHERE a.texte_ref = sibling.texte_ref
      AND a.dossier_id IS NULL
      AND ${DOSSIER_DE_MEME_LEGISLATURE}
      AND (a.chambre <> 'senat' OR NOT ${texteSenatCouvert('a')})
      AND ${dossierSenatPossiblePour('d', 'a')}
  `;

  logger.info({ linked }, 'Sibling texte_ref dossier propagation completed (safe mode)');
  return { linked };
}

// =============================================================================
// LINK SCRUTINS TO AMENDEMENTS
// =============================================================================

/**
 * Lie les scrutins aux amendements en utilisant le numéro ET le texte législatif.
 *
 * IMPORTANT: Le numéro d'amendement seul n'est PAS unique !
 * Il existe des dizaines d'amendements "n°2" sur différents textes.
 * On doit donc matcher sur le couple (numéro amendement, numéro texte).
 *
 * Pour l'AN: on extrait le numéro de texte depuis sourceData.objet ou le titre
 * et on le compare avec texte_ref de l'amendement (ex: PIONANR5L17B2364 contient "2364")
 *
 * Pour le Sénat: traité séparément car le format texteRef est différent (SENAT-TXT-XXXXXX)
 */
export async function linkScrutinsToAmendements(
  options: { chambre?: 'assemblee' | 'senat'; dryRun?: boolean; reset?: boolean } = {}
): Promise<{ linked: number; notFound: number }> {
  const chambre = options.chambre;
  const dryRun = options.dryRun ?? false;
  const reset = options.reset ?? false;

  logger.info({ chambre: chambre || 'all', dryRun, reset }, 'Starting scrutins-amendements linking (M:N join table)...');

  // Si reset est demandé, réinitialiser les liens existants via la table de jonction
  if (reset && !dryRun) {
    const resetCount = chambre
      ? await prisma.$executeRaw`
          DELETE FROM "_AmendementToScrutin" ats
          USING scrutins s
          WHERE ats."B" = s.id AND s.chambre = ${chambre}
        `
      : await prisma.$executeRaw`DELETE FROM "_AmendementToScrutin"`;
    logger.info({ resetCount }, 'Reset existing amendement links');
  }

  let totalLinked = 0;
  let totalNotFound = 0;

  // Helper: condition "scrutin not yet linked" = no row in join table
  // Used in CTEs below as: NOT EXISTS (SELECT 1 FROM "_AmendementToScrutin" WHERE "B" = s.id)

  // === ASSEMBLÉE NATIONALE ===
  // ANTISLASHS DOUBLÉS. Prisma reçoit le gabarit « cuit » : `\s` y devient `s`,
  // `\d` devient `d`. Écrites avec un seul antislash jusqu'au 10 octobre 2026,
  // les regex d'article ne trouvaient jamais rien : la contrainte d'article du
  // repli n'a jamais joué, et un amendement « II-593 » sur l'article 79 se
  // rattachait à un scrutin sur l'article 27. Écrire `\\s`, `\\d`, `\\.`.
  if (!chambre || chambre === 'assemblee') {
    if (dryRun) {
      const countResult = await prisma.$queryRaw<{ linked: bigint; not_found: bigint }[]>`
        WITH scrutins_with_info AS (
          SELECT
            s.id,
            s.dossier_id,
            s.legislature,
            SUBSTRING(s.titre FROM '[°º[:space:]]([A-Z]*-?[0-9]+)[[:space:],]') as amendement_numero,
            (s.titre ILIKE '%rectifi%' OR s.titre ILIKE '%(rect.)%') as is_rectifie,
            -- Apostrophe droite ou typographique : « après l’article 15 ».
            LOWER(SUBSTRING(s.titre FROM '(?:après l[''’]article|à l[''’]article|article)\\s+(premier|liminaire|\\d+)')) as article_numero,
            s.titre ~* 'après l[''’]article' as is_apres,
            s.date::date as date_vote,
            -- Le numéro du texte, seulement s'il est annoncé comme tel (« n° 1234 »).
            -- Sans le « n° » obligatoire, « projet de loi de finances pour 2026 »
            -- donnait le texte n° 2026. Aucun avant la 15e : le libellé n'y cite
            -- que des lois, des ordonnances (« loi n° 2011-814 ») ou des textes
            -- du Sénat (cf. DERNIERE_LEGISLATURE_SCRUTINS_SANS_TEXTE).
            CASE WHEN s.legislature > ${DERNIERE_LEGISLATURE_SCRUTINS_SANS_TEXTE} THEN COALESCE(
              SUBSTRING(s.source_data->'objet'->>'referenceLegislative' FROM 'B(?:TC)?([0-9]{3,5})'),
              SUBSTRING(s.titre FROM '(?:projet|proposition|texte)[^0-9]*n[°º]\\s*([0-9]{3,5})')
            ) END as texte_numero
          FROM scrutins s
          WHERE s.titre ILIKE '%amendement%'
            AND NOT EXISTS (SELECT 1 FROM "_AmendementToScrutin" WHERE "B" = s.id)
            AND s.chambre = 'assemblee'
        ),
        amendements_with_texte AS (
          SELECT
            a.id,
            a.dossier_id,
            a.legislature,
            a.numero,
            SPLIT_PART(a.numero, ' ', 1) as numero_clean,
            -- Les lois de finances numérotent leurs amendements de séance par
            -- partie en première lecture (« I-989 », « II-989 ») ; le libellé
            -- du scrutin dit « n° 989 ». Ceux des commissions (« I-CF989 »)
            -- ne passent pas en scrutin public et gardent leurs lettres.
            regexp_replace(SPLIT_PART(a.numero, ' ', 1), '^(I|II|III)-([0-9]+)$', '\\2') as numero_seance,
            a.numero LIKE '% (Rect%' as is_rect,
            -- « ART. 1ER BIS » est l'article « premier » du libellé.
            regexp_replace(LOWER(SUBSTRING(a.article_vise FROM 'ART\\.\\s+(PREMIER|1ER|LIMINAIRE|\\d+)')), '^1er$', 'premier') as article_num,
            a.article_vise ILIKE 'APRÈS%' as amdt_is_apres,
            a.date_depot::date as date_depot,
            SUBSTRING(a.texte_ref FROM 'B(?:TC)?([0-9]+)') as amendement_texte_numero,
            a.date_sort::date as date_sort
          FROM amendements a
          WHERE a.chambre = 'assemblee'
        ),
        matched AS (
          SELECT swn.id, awt.id as amendement_id
          FROM scrutins_with_info swn
          LEFT JOIN amendements_with_texte awt ON
            awt.numero_seance = swn.amendement_numero
            -- Garde-fou législature : les textes sont renumérotés à chaque
            -- législature, le n°3 existe en 15e, 16e ET 17e. texte_numero est
            -- extrait sans le préfixe de législature, il ne discrimine donc
            -- rien à lui seul (cf. enrichScrutinsANAmendements, même piège).
            AND awt.legislature = swn.legislature
            -- REQUIRE at least texte_numero OR dossier_id to avoid cross-dossier false positives
            AND (
              (swn.texte_numero IS NOT NULL AND awt.amendement_texte_numero = swn.texte_numero)
              OR (swn.dossier_id IS NOT NULL AND awt.dossier_id = swn.dossier_id)
              -- Ni l'un ni l'autre avant la 15e : le jour du sort, candidat unique
              -- (cf. DERNIERE_LEGISLATURE_SCRUTINS_SANS_TEXTE).
              OR (swn.legislature <= ${DERNIERE_LEGISLATURE_SCRUTINS_SANS_TEXTE}
                AND awt.date_sort BETWEEN swn.date_vote AND swn.date_vote + 1)
            )
            AND (swn.article_numero IS NULL OR awt.article_num = swn.article_numero)
            AND (swn.article_numero IS NULL OR awt.amdt_is_apres = swn.is_apres)
            -- Un amendement déposé après le jour du vote est l'homonyme d'une
            -- lecture suivante, pas celui qu'on a voté (utils/amendement-scrutin).
            AND (awt.date_depot IS NULL OR awt.date_depot <= swn.date_vote)
          WHERE swn.amendement_numero IS NOT NULL
        )
        SELECT
          COUNT(CASE WHEN amendement_id IS NOT NULL THEN 1 END)::bigint as linked,
          COUNT(CASE WHEN amendement_id IS NULL THEN 1 END)::bigint as not_found
        FROM matched
      `;
      totalLinked += Number(countResult[0]?.linked || 0);
      totalNotFound += Number(countResult[0]?.not_found || 0);
    } else {
      // INSERT into join table for AN
      // numero_clean strips suffixes like " (Rect)" from amendement numbers.
      // is_rectifie detects "rectifié" or "(rect.)" in scrutin title.
      // article_numero extracts the article number from the scrutin title to disambiguate
      //   same-numbered amendements on different articles of the same dossier.
      // ORDER BY prefers matching rectified↔rectified and plain↔plain.
      // dossier_id constraint avoids cross-dossier false positives when texte_numero is NULL.
      const resultAN = await prisma.$executeRaw`
        WITH scrutins_with_info AS (
          SELECT
            s.id,
            s.dossier_id,
            s.legislature,
            SUBSTRING(s.titre FROM '[°º[:space:]]([A-Z]*-?[0-9]+)[[:space:],]') as amendement_numero,
            (s.titre ILIKE '%rectifi%' OR s.titre ILIKE '%(rect.)%') as is_rectifie,
            -- Apostrophe droite ou typographique : « après l’article 15 ».
            LOWER(SUBSTRING(s.titre FROM '(?:après l[''’]article|à l[''’]article|article)\\s+(premier|liminaire|\\d+)')) as article_numero,
            s.titre ~* 'après l[''’]article' as is_apres,
            s.date::date as date_vote,
            -- Le numéro du texte, seulement s'il est annoncé comme tel (« n° 1234 »).
            -- Sans le « n° » obligatoire, « projet de loi de finances pour 2026 »
            -- donnait le texte n° 2026. Aucun avant la 15e : le libellé n'y cite
            -- que des lois, des ordonnances (« loi n° 2011-814 ») ou des textes
            -- du Sénat (cf. DERNIERE_LEGISLATURE_SCRUTINS_SANS_TEXTE).
            CASE WHEN s.legislature > ${DERNIERE_LEGISLATURE_SCRUTINS_SANS_TEXTE} THEN COALESCE(
              SUBSTRING(s.source_data->'objet'->>'referenceLegislative' FROM 'B(?:TC)?([0-9]{3,5})'),
              SUBSTRING(s.titre FROM '(?:projet|proposition|texte)[^0-9]*n[°º]\\s*([0-9]{3,5})')
            ) END as texte_numero
          FROM scrutins s
          WHERE s.titre ILIKE '%amendement%'
            AND NOT EXISTS (SELECT 1 FROM "_AmendementToScrutin" WHERE "B" = s.id)
            AND s.chambre = 'assemblee'
        ),
        amendements_with_texte AS (
          SELECT
            a.id,
            a.dossier_id,
            a.legislature,
            a.numero,
            SPLIT_PART(a.numero, ' ', 1) as numero_clean,
            -- Les lois de finances numérotent leurs amendements de séance par
            -- partie en première lecture (« I-989 », « II-989 ») ; le libellé
            -- du scrutin dit « n° 989 ». Ceux des commissions (« I-CF989 »)
            -- ne passent pas en scrutin public et gardent leurs lettres.
            regexp_replace(SPLIT_PART(a.numero, ' ', 1), '^(I|II|III)-([0-9]+)$', '\\2') as numero_seance,
            a.numero LIKE '% (Rect%' as is_rect,
            -- « ART. 1ER BIS » est l'article « premier » du libellé.
            regexp_replace(LOWER(SUBSTRING(a.article_vise FROM 'ART\\.\\s+(PREMIER|1ER|LIMINAIRE|\\d+)')), '^1er$', 'premier') as article_num,
            a.article_vise ILIKE 'APRÈS%' as amdt_is_apres,
            a.date_depot::date as date_depot,
            SUBSTRING(a.texte_ref FROM 'B(?:TC)?([0-9]+)') as amendement_texte_numero,
            a.date_sort::date as date_sort
          FROM amendements a
          WHERE a.chambre = 'assemblee'
        ),
        candidats AS (
          SELECT swn.id as scrutin_id, awt.id as amendement_id,
            swn.article_numero, awt.article_num, swn.texte_numero,
            awt.amendement_texte_numero, swn.is_rectifie, awt.is_rect, awt.date_depot,
            -- Sans article dans le libellé, rien ne départage des homonymes
            -- (« I-3 » et « II-3 » d'une loi de finances) : un seul candidat,
            -- ou pas de lien.
            count(*) OVER (PARTITION BY swn.id) as nb_candidats,
            -- Trouvé par le seul jour du sort : rien d'autre ne départage.
            NOT coalesce(
              (swn.texte_numero IS NOT NULL AND awt.amendement_texte_numero = swn.texte_numero)
              OR (swn.dossier_id IS NOT NULL AND awt.dossier_id = swn.dossier_id),
              false
            ) as par_jour
          FROM scrutins_with_info swn
          INNER JOIN amendements_with_texte awt ON
            awt.numero_seance = swn.amendement_numero
            -- Garde-fou législature : les textes sont renumérotés à chaque
            -- législature, le n°3 existe en 15e, 16e ET 17e. texte_numero est
            -- extrait sans le préfixe de législature, il ne discrimine donc
            -- rien à lui seul (cf. enrichScrutinsANAmendements, même piège).
            AND awt.legislature = swn.legislature
            -- REQUIRE at least texte_numero OR dossier_id to avoid cross-dossier false positives
            AND (
              (swn.texte_numero IS NOT NULL AND awt.amendement_texte_numero = swn.texte_numero)
              OR (swn.dossier_id IS NOT NULL AND awt.dossier_id = swn.dossier_id)
              -- Ni l'un ni l'autre avant la 15e : le jour du sort, candidat unique
              -- (cf. DERNIERE_LEGISLATURE_SCRUTINS_SANS_TEXTE).
              OR (swn.legislature <= ${DERNIERE_LEGISLATURE_SCRUTINS_SANS_TEXTE}
                AND awt.date_sort BETWEEN swn.date_vote AND swn.date_vote + 1)
            )
            AND (swn.article_numero IS NULL OR awt.article_num = swn.article_numero)
            AND (swn.article_numero IS NULL OR awt.amdt_is_apres = swn.is_apres)
            -- Un amendement déposé après le jour du vote est l'homonyme d'une
            -- lecture suivante, pas celui qu'on a voté (utils/amendement-scrutin).
            AND (awt.date_depot IS NULL OR awt.date_depot <= swn.date_vote)
          WHERE swn.amendement_numero IS NOT NULL
        ),
        best_match AS (
          SELECT DISTINCT ON (scrutin_id) scrutin_id, amendement_id
          FROM candidats
          WHERE (article_numero IS NOT NULL OR nb_candidats = 1)
            AND (NOT par_jour OR nb_candidats = 1)
          ORDER BY scrutin_id,
            CASE WHEN article_numero IS NOT NULL AND article_num = article_numero THEN 0 ELSE 1 END,
            CASE WHEN texte_numero IS NOT NULL AND amendement_texte_numero = texte_numero THEN 0 ELSE 1 END,
            CASE WHEN is_rectifie = is_rect THEN 0 ELSE 1 END,
            -- Entre deux lectures d'un même dossier, la plus récente avant le vote.
            date_depot DESC NULLS LAST,
            amendement_id
        )
        INSERT INTO "_AmendementToScrutin" ("A", "B")
        SELECT amendement_id, scrutin_id FROM best_match
        ON CONFLICT DO NOTHING
      `;
      totalLinked += resultAN;

      // Compter les non trouvés pour AN
      const notFoundAN = await prisma.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*) as count
        FROM scrutins s
        WHERE s.titre ILIKE '%amendement%'
          AND NOT EXISTS (SELECT 1 FROM "_AmendementToScrutin" WHERE "B" = s.id)
          AND s.chambre = 'assemblee'
          AND SUBSTRING(s.titre FROM '[°º[:space:]]([A-Z]*-?[0-9]+)[[:space:],]') IS NOT NULL
      `;
      totalNotFound += Number(notFoundAN[0]?.count || 0);
    }
    logger.info({ chambre: 'assemblee', linked: totalLinked, notFound: totalNotFound }, 'AN linking done');
  }

  // === SÉNAT ===
  if (!chambre || chambre === 'senat') {
    const linkedBeforeSenat = totalLinked;

    // Propagate dossier_id to Sénat amendments via texte_ref:
    // Many Sénat amendments lack dossier_id but share texte_ref with ones that have it.
    // Only propagate when one texte_ref maps to exactly one dossier (safety check).
    // Jamais sur un texte dont AMELI donne le dossier (il le reçoit de la source,
    // rattacherAmendementsSenatAuDossierDuTexte), ni vers un dossier d'une session
    // postérieure au dépôt de l'amendement.
    if (!dryRun) {
      const propagated = await prisma.$executeRaw`
        WITH ${CTE_DOSSIER_DU_TEXTE_SENAT}
        UPDATE amendements a
        SET dossier_id = sub.dossier_id
        FROM (
          SELECT DISTINCT a2.texte_ref, a2.dossier_id
          FROM amendements a2
          WHERE a2.chambre = 'senat'
            AND a2.dossier_id IS NOT NULL
            AND a2.texte_ref IS NOT NULL
        ) sub
        JOIN dossiers_legislatifs d ON d.id = sub.dossier_id
        WHERE a.texte_ref = sub.texte_ref
          AND a.chambre = 'senat'
          AND a.dossier_id IS NULL
          AND NOT ${texteSenatCouvert('a')}
          AND ${dossierSenatPossiblePour('d', 'a')}
          AND NOT EXISTS (
            SELECT 1 FROM amendements a3
            WHERE a3.texte_ref = sub.texte_ref
              AND a3.dossier_id IS NOT NULL
              AND a3.dossier_id != sub.dossier_id
          )
      `;
      if (propagated > 0) {
        logger.info({ propagated }, 'Propagated dossierId to Sénat amendments via texte_ref');
      }
    }

    if (dryRun) {
      // Sénat dry-run: extract ALL amendment numbers from title using regexp_matches
      // Titles like "amendements identiques n°4, n°9 et n°12" yield 3 rows per scrutin
      const countSenat = await prisma.$queryRaw<{ linked: bigint; not_found: bigint }[]>`
        WITH scrutins_senat AS (
          SELECT
            s.id,
            s.dossier_id,
            s.date::date as date_vote,
            m[1] as amendement_numero,
            (s.titre ILIKE '%rectifi%' OR s.titre ILIKE '%(rect.)%') as is_rectifie
          FROM scrutins s,
            LATERAL regexp_matches(s.titre, 'n[°º]\\s*([A-Z]*-?\\d+)', 'g') AS m
          WHERE s.titre ILIKE '%amendement%'
            AND NOT EXISTS (SELECT 1 FROM "_AmendementToScrutin" WHERE "B" = s.id)
            AND s.chambre = 'senat'
            AND s.dossier_id IS NOT NULL
        ),
        ranked AS (
          SELECT ss.id, ss.amendement_numero, a.id as amendement_id,
            ROW_NUMBER() OVER (
              PARTITION BY ss.id, ss.amendement_numero
              ORDER BY CASE WHEN ss.is_rectifie = (a.numero LIKE '% (Rect%') THEN 0 ELSE 1 END, a.id
            ) as rn
          FROM scrutins_senat ss
          LEFT JOIN amendements a ON
            SPLIT_PART(a.numero, ' ', 1) = ss.amendement_numero
            AND a.chambre = 'senat'
            AND a.dossier_id = ss.dossier_id
            -- Un amendement déposé après le vote est l'homonyme d'une autre lecture.
            AND (a.date_depot IS NULL OR a.date_depot::date <= ss.date_vote)
          WHERE ss.amendement_numero IS NOT NULL
        )
        SELECT
          COUNT(CASE WHEN amendement_id IS NOT NULL THEN 1 END)::bigint as linked,
          COUNT(CASE WHEN amendement_id IS NULL THEN 1 END)::bigint as not_found
        FROM ranked WHERE rn = 1
      `;
      totalLinked += Number(countSenat[0]?.linked || 0);
      totalNotFound += Number(countSenat[0]?.not_found || 0);
    } else {
      // INSERT into join table for Sénat
      // Sénat amendment numbering is per-text, so we can ONLY safely link when the
      // scrutin has a dossier_id (gives us context to identify the right text).
      // Without dossier_id, matching just by numero produces massive false positives
      // (e.g. "amendement n° 3" appears in 20+ different scrutins on different texts).
      //
      // Uses regexp_matches with 'g' flag to extract ALL amendment numbers from titles
      // like "amendements identiques n°4, n°9 et n°12" → creates M:N links.
      // ROW_NUMBER instead of DISTINCT ON: keeps best match per (scrutin, numero) pair.
      const resultSenat = await prisma.$executeRaw`
        WITH scrutins_senat AS (
          SELECT
            s.id,
            s.dossier_id,
            s.date::date as date_vote,
            m[1] as amendement_numero,
            (s.titre ILIKE '%rectifi%' OR s.titre ILIKE '%(rect.)%') as is_rectifie
          FROM scrutins s,
            LATERAL regexp_matches(s.titre, 'n[°º]\\s*([A-Z]*-?\\d+)', 'g') AS m
          WHERE s.titre ILIKE '%amendement%'
            AND NOT EXISTS (SELECT 1 FROM "_AmendementToScrutin" WHERE "B" = s.id)
            AND s.chambre = 'senat'
            AND s.dossier_id IS NOT NULL
        ),
        best_match AS (
          SELECT scrutin_id, amendement_id FROM (
            SELECT ss.id as scrutin_id, a.id as amendement_id,
              ROW_NUMBER() OVER (
                PARTITION BY ss.id, ss.amendement_numero
                ORDER BY CASE WHEN ss.is_rectifie = (a.numero LIKE '% (Rect%') THEN 0 ELSE 1 END, a.id
              ) as rn
            FROM scrutins_senat ss
            INNER JOIN amendements a ON
              SPLIT_PART(a.numero, ' ', 1) = ss.amendement_numero
              AND a.chambre = 'senat'
              AND a.dossier_id = ss.dossier_id
              -- Un amendement déposé après le vote est l'homonyme d'une autre lecture.
              AND (a.date_depot IS NULL OR a.date_depot::date <= ss.date_vote)
            WHERE ss.amendement_numero IS NOT NULL
          ) ranked WHERE rn = 1
        )
        INSERT INTO "_AmendementToScrutin" ("A", "B")
        SELECT amendement_id, scrutin_id FROM best_match
        ON CONFLICT DO NOTHING
      `;
      totalLinked += resultSenat;

      const notFoundSenat = await prisma.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(DISTINCT s.id) as count
        FROM scrutins s
        WHERE s.titre ILIKE '%amendement%'
          AND NOT EXISTS (SELECT 1 FROM "_AmendementToScrutin" WHERE "B" = s.id)
          AND s.chambre = 'senat'
          AND s.dossier_id IS NOT NULL
      `;
      totalNotFound += Number(notFoundSenat[0]?.count || 0);
    }
    logger.info({ chambre: 'senat', linked: totalLinked - linkedBeforeSenat }, 'Sénat linking done');
  }

  // === PROPAGATION: dossierId from amendement → scrutin (Sénat only) ===
  // When a scrutin votes on an amendement that belongs to a dossier,
  // the scrutin should also be linked to that dossier.
  // NOTE: côté AN, le dossier d'un scrutin vient du titre, puis de ses amendements
  // une fois leurs liens fiabilisés (alignerDossierDesScrutinsSurLeursAmendements,
  // après le nettoyage des liens impossibles). Pas de propagation ici.
  // SAFETY: For Sénat scrutins with sourceData.dossierRef, only propagate if
  // the amendment's dossier matches the expected ref (prevents cross-dossier contamination).
  if (!dryRun) {
    // Sénat scrutins: validate dossierRef matches before propagating
    const propagatedSenat = await prisma.$executeRaw`
      UPDATE scrutins s
      SET dossier_id = a.dossier_id
      FROM "_AmendementToScrutin" ats
      JOIN amendements a ON a.id = ats."A"
      JOIN dossiers_legislatifs d ON d.id = a.dossier_id
      WHERE s.id = ats."B"
        AND s.chambre = 'senat'
        AND s.dossier_id IS NULL
        AND a.dossier_id IS NOT NULL
        AND (
          s.source_data->>'dossierRef' IS NULL
          OR d.uid = 'SENAT-' || LOWER(s.source_data->>'dossierRef')
        )
    `;
    if (propagatedSenat > 0) {
      logger.info({ propagatedSenat }, 'Propagated dossierId from amendements to Sénat scrutins');
    }
  }

  logger.info({ linked: totalLinked, notFound: totalNotFound, dryRun }, 'Scrutins-amendements linking completed');
  return { linked: totalLinked, notFound: totalNotFound };
}

// =============================================================================
// ENRICH SCRUTINS AN - Scrape HTML to get amendment links
// =============================================================================

/**
 * Enrichit les scrutins AN en scrappant la page HTML pour extraire le lien vers l'amendement.
 * Les données Open Data AN ne contiennent pas la référence à l'amendement, donc on doit
 * aller chercher cette info sur la page web du scrutin.
 *
 * Le lien a le format: /dyn/17/amendements/{texteNumero}/{commission}/{amendementNumero}
 * Exemple: /dyn/17/amendements/2364/AN/2
 *
 * On utilise ce lien pour construire la clé de matching : législature + texteNumero
 * + amendementNumero. La législature n'est pas décorative : les textes sont
 * renumérotés à chaque législature, si bien que le texte n°3 existe en 15e, en
 * 16e et en 17e. Sans elle, un scrutin de 2017 se rattachait à l'amendement
 * homonyme d'un texte de 2024 — et son résumé décrivait ce dernier.
 */
export async function enrichScrutinsANAmendements(
  options: {
    limit?: number;
    dryRun?: boolean;
    concurrency?: number;
    reset?: boolean;
    /**
     * Restreindre à des ID de scrutin précis.
     *
     * Sans lui, rattraper une poignée de scrutins impose de rescraper les
     * ~6 800 candidats sans lien. L'écrasante majorité n'en ont pas parce que
     * l'AN ne publie pas le lien : les repasser ne change rien et martèle son
     * site pour rien.
     */
    only?: string[];
    /**
     * Ne reprendre que les scrutins des N derniers jours.
     *
     * Le batch de 5 h le fixe : sans borne, il rescrapait chaque nuit les
     * 6 734 scrutins sans lien — 0 enrichi les nuits du 22 et du 23/09/2026,
     * 20 minutes et jusqu'à 2 486 réponses 503 d'un site qu'on martelait pour
     * rien. Un scrutin est scrapé chaque nuit pendant la fenêtre, ce qui laisse
     * à l'AN et à nos amendements le temps de se rejoindre. Sans cette option
     * (commande `sync --enrich-amendements-an`), tout le stock est repris,
     * pour un rattrapage.
     */
    depuisJours?: number;
    /**
     * Avec `only` : remplacer les liens d'un scrutin par ceux que sa page publie,
     * et seulement si elle en publie. C'est la vérification d'un lien existant :
     * `reset` effaçait d'abord, et un scrutin dont la page ne publie pas de lien
     * perdait le sien, juste ou non.
     */
    remplacer?: boolean;
  } = {}
): Promise<{ enriched: number; notFound: number; errors: number; resetCount?: number }> {
  const dryRun = options.dryRun ?? false;
  const remplacer = (options.remplacer ?? false) && !!options.only?.length;
  const concurrency = options.concurrency ?? 3; // Limiter les requêtes parallèles pour éviter le rate limiting
  const limitCount = options.limit;
  const reset = options.reset ?? false;
  const only = options.only && options.only.length > 0 ? options.only : undefined;
  const depuis = options.depuisJours !== undefined && !only
    ? new Date(Date.now() - options.depuisJours * 24 * 60 * 60 * 1000)
    : undefined;

  logger.info(
    { dryRun, concurrency, limit: limitCount, reset, only: only?.length, depuis },
    'Starting AN scrutins enrichment (scraping HTML)...',
  );

  // Si reset demandé, réinitialiser les liens existants via la table de jonction.
  // Borné à `only` quand il est fourni : sans ça, `--reset --only <id>` effacerait
  // les liens de TOUS les scrutins AN "amendement", pas seulement celui ciblé.
  let resetCount = 0;
  if (reset) {
    const onlyFilter = only ? Prisma.sql`AND s.id IN (${Prisma.join(only)})` : Prisma.empty;
    const countToReset = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(DISTINCT ats."B") as count
      FROM "_AmendementToScrutin" ats
      JOIN scrutins s ON ats."B" = s.id
      WHERE s.chambre = 'assemblee'
        AND s.titre ILIKE '%amendement%'
        ${onlyFilter}
    `;
    const countVal = Number(countToReset[0]?.count || 0);

    if (countVal === 0) {
      logger.info('No AN amendement links to reset - skipping');
    } else if (!dryRun) {
      const result = await prisma.$executeRaw`
        DELETE FROM "_AmendementToScrutin" ats
        USING scrutins s
        WHERE ats."B" = s.id
          AND s.chambre = 'assemblee'
          AND s.titre ILIKE '%amendement%'
          ${onlyFilter}
      `;
      resetCount = Number(result);
      logger.info({ resetCount }, 'Reset existing AN amendement links');
    } else {
      resetCount = countVal;
      logger.info({ wouldReset: resetCount }, 'Would reset AN amendement links (dry-run)');
    }
  }

  // Charger les scrutins AN qui mentionnent "amendement" mais n'ont pas d'amendement lié.
  // Avec `only`, on saute le filtre `amendements: { none: {} }` : cibler explicitement un
  // scrutin qui a déjà un lien (même faux) doit pouvoir le re-rattacher ; sinon `--only <id>`
  // ne matche jamais rien sur ce cas, ce qui prive l'option de son usage de rattrapage.
  const scrutinsToEnrich = await prisma.scrutin.findMany({
    where: {
      chambre: 'assemblee',
      titre: { contains: 'amendement', mode: 'insensitive' },
      ...(only ? { id: { in: only } } : { amendements: { none: {} } }),
      ...(depuis ? { date: { gte: depuis } } : {}),
    },
    select: {
      id: true,
      numero: true,
      titre: true,
      sourceUrl: true,
      session: true,
      legislature: true,
      dossierId: true,
      date: true,
    },
    take: limitCount,
    orderBy: { numero: 'desc' }, // Plus récents d'abord
  });

  logger.info({ count: scrutinsToEnrich.length }, 'Scrutins to enrich');

  if (scrutinsToEnrich.length === 0) {
    return { enriched: 0, notFound: 0, errors: 0 };
  }

  // Charger tous les amendements AN pour le matching rapide
  // Clé: "{legislature}-{texteNumero}-{amendementNumero}" -> candidats
  //
  // La valeur est une LISTE, et non un amendement : la clé n'est pas unique.
  // `B3018` et `BTC3018` sont deux textes différents que la regex réduit au même
  // numéro, et une seconde délibération renumérote ses amendements à partir de 1
  // sur le même texte. 396 clés portent ainsi plusieurs amendements. Un `set()`
  // écrasant laissait l'ordre de la requête choisir — cf. choisirAmendement().
  const amendementsAN = await prisma.amendement.findMany({
    where: { chambre: 'assemblee' },
    select: {
      id: true, uid: true, numero: true, texteRef: true, legislature: true,
      dossierId: true, articleVise: true, dateDepot: true,
    },
  });
  const dateDeDepot = new Map(amendementsAN.map((a) => [a.id, a.dateDepot]));

  const amendementMap = new Map<string, CandidatAmendement[]>();
  const ajouter = (key: string, candidat: CandidatAmendement): void => {
    const liste = amendementMap.get(key);
    if (liste) liste.push(candidat);
    else amendementMap.set(key, [candidat]);
  };
  for (const a of amendementsAN) {
    if (a.texteRef && a.numero) {
      // Extraire le numéro de texte depuis texte_ref (format: PIONANR5L17B2364 ou PRJLANR5L17BTC2364)
      const texteMatch = a.texteRef.match(/B(?:TC)?(\d+)/);
      if (texteMatch) {
        const texteNumero = texteMatch[1];
        const prefixe = `${a.legislature}-${texteNumero}`;
        const candidat: CandidatAmendement = {
          id: a.id, uid: a.uid, dossierId: a.dossierId, articleVise: a.articleVise,
        };
        ajouter(`${prefixe}-${a.numero}`.toUpperCase(), candidat);
        // Also map base number without "(Rect)" suffix for rectified amendments
        // HTML links use bare number "4" but DB stores "4 (Rect)"
        const baseNumero = a.numero.replace(/\s*\(Rect[^)]*\)/i, '').trim();
        if (baseNumero !== a.numero) {
          ajouter(`${prefixe}-${baseNumero}`.toUpperCase(), candidat);
        }
      }
    }
  }

  logger.info(
    {
      amendementMapSize: amendementMap.size,
      clesAmbigues: [...amendementMap.values()].filter((l) => l.length > 1).length,
    },
    'Amendment map built'
  );

  let enriched = 0;
  let notFound = 0;
  let errors = 0;

  // Import axios pour les requêtes HTTP
  const axios = (await import('axios')).default;

  // Regex pour extraire TOUS les liens vers amendements
  // Format: href="...amendements/{texteNumero}/{commission}/{amendementNumero}"
  const amendementLinkRegex = /href="[^"]*\/amendements\/(\d+)\/([A-Z]+)\/(\d+)"/gi;

  // Traiter les scrutins avec un rate limit
  const enrichLimit = pLimit(concurrency);

  const results = await Promise.all(
    scrutinsToEnrich.map((scrutin) =>
      enrichLimit(async () => {
        try {
          // Construire l'URL de la page du scrutin
          // Note: l'URL correcte utilise le numéro simple, pas l'UID complet
          const legislature = scrutin.session || String(LEGISLATURE_AN_COURANTE);
          const url = `https://www.assemblee-nationale.fr/dyn/${legislature}/scrutins/${scrutin.numero}`;

          // Fetch la page HTML
          const response = await axios.get(url, {
            timeout: 10000,
            headers: {
              'User-Agent': 'CLAIR-Bot/1.0 (https://github.com/clair)',
            },
          });

          const html = response.data as string;

          // Extraire TOUS les liens vers amendements
          const allMatches = [...html.matchAll(amendementLinkRegex)];
          if (allMatches.length === 0) {
            logger.debug({ scrutinNumero: scrutin.numero }, 'No amendment link found in HTML');
            return { status: 'notFound' as const };
          }

          // Collecter tous les amendements trouvés (avec validation dossier)
          const foundAmendementIds: string[] = [];
          let ambigus = 0;
          for (const match of allMatches) {
            const [, texteNumero, , amendementNumero] = match;
            const key = `${scrutin.legislature}-${texteNumero}-${amendementNumero}`.toUpperCase();
            // Un amendement déposé après le jour du vote n'a pas pu être voté :
            // c'est l'homonyme d'une lecture suivante (la nouvelle lecture du PLF
            // 2026 renumérote ses amendements à partir de 1).
            const candidats = (amendementMap.get(key) ?? []).filter(
              (c) => !deposeApresLeVote(dateDeDepot.get(c.id) ?? null, scrutin.date),
            );
            if (candidats.length === 0) continue;
            // La page du scrutin désigne le texte par son numéro : c'est elle qui
            // fait foi, pas le dossier du scrutin, qu'un rattachement par titre a
            // pu poser sur un homonyme (« Programmation énergie-climat » au lieu
            // du dossier poursuivi qui porte le texte n° 1522). Pas de filtre de
            // dossier ici : choisirAmendement() départage les homonymes du même
            // texte sur l'article que nomme le libellé, et rend null plutôt que de
            // deviner.
            const amendement = choisirAmendement(candidats, scrutin.titre, null);
            if (!amendement) {
              ambigus++;
              continue;
            }
            if (!foundAmendementIds.includes(amendement.id)) {
              foundAmendementIds.push(amendement.id);
            }
          }

          if (foundAmendementIds.length === 0) {
            logger.debug({ scrutinNumero: scrutin.numero, matchCount: allMatches.length }, 'Amendments not found in database');
            return { status: 'notFound' as const };
          }

          // Connecter tous les amendements trouvés (M:N). En vérification, la
          // page remplace les liens existants, en n'écrivant que ceux qui
          // changent (`set` daterait le scrutin même à liens inchangés).
          if (!dryRun) {
            const liens = remplacer
              ? alignerLiens(
                  (await prisma.scrutin.findUniqueOrThrow({
                    where: { id: scrutin.id },
                    select: { amendements: { select: { id: true } } },
                  })).amendements.map((a) => a.id),
                  foundAmendementIds,
                )
              : { connect: foundAmendementIds.map(id => ({ id })) };
            if (liens) {
              await prisma.scrutin.update({ where: { id: scrutin.id }, data: { amendements: liens } });
            }
          }

          if (ambigus > 0) {
            logger.debug({ scrutinNumero: scrutin.numero, ambigus }, 'Skipped ambiguous amendment matches');
          }
          logger.debug({ scrutinNumero: scrutin.numero, amendementCount: foundAmendementIds.length, dryRun }, 'Amendments linked');
          return { status: 'enriched' as const };
        } catch (error) {
          logger.warn({ scrutinNumero: scrutin.numero, error: errorMessage(error) }, 'Error enriching scrutin');
          return { status: 'error' as const };
        }
      })
    )
  );

  // Compter les résultats
  for (const result of results) {
    if (result.status === 'enriched') enriched++;
    else if (result.status === 'notFound') notFound++;
    else errors++;
  }

  logger.info({ enriched, notFound, errors, resetCount, dryRun }, 'AN scrutins enrichment completed');
  return { enriched, notFound, errors, resetCount };
}

// =============================================================================
// ENRICH SCRUTINS SENAT - Scrape HTML to get amendment links
// =============================================================================

/**
 * Enrichit les scrutins Sénat en scrappant la page HTML pour extraire le lien vers l'amendement.
 * Les données DOSLEG ne contiennent que le numéro d'amendement, pas la référence au texte,
 * ce qui cause des erreurs de matching quand plusieurs amendements ont le même numéro.
 *
 * Le lien a le format: /amendements/{session}/{texteNumero}/Amdt_{amendementNumero}.html
 * Exemple: /amendements/2025-2026/265/Amdt_72.html
 *
 * La session de l'adresse est celle du DÉPÔT du texte, et elle fait partie de
 * son identité : le n° 155 est le PLF 2014 en 2013-2014 et le PLF 2027 en
 * 2026-2027. Le texte se retrouve donc par (session de dépôt, numéro) dans
 * `textes_senat`, puis l'amendement par son numéro, déposé au plus tard le jour
 * du vote (utils/amendement-scrutin-senat.ts). Jusqu'au 21/11/2026 la session
 * était ignorée et l'amendement le plus récent de tous les textes n° 155
 * l'emportait : 284 liens impossibles, et le PLF 2027 rangé sous « Budget 2014 ».
 */
export async function enrichScrutinsSenatAmendements(
  options: { limit?: number; dryRun?: boolean; concurrency?: number; reset?: boolean } = {}
): Promise<{ enriched: number; notFound: number; errors: number; resetCount?: number }> {
  const dryRun = options.dryRun ?? false;
  const concurrency = options.concurrency ?? 3;
  const limitCount = options.limit;
  const reset = options.reset ?? false;

  logger.info({ dryRun, concurrency, limit: limitCount, reset }, 'Starting Sénat scrutins enrichment (scraping HTML)...');

  // Si reset demandé, réinitialiser les liens existants via la table de jonction
  let resetCount = 0;
  if (reset) {
    const countToReset = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(DISTINCT ats."B") as count
      FROM "_AmendementToScrutin" ats
      JOIN scrutins s ON ats."B" = s.id
      WHERE s.chambre = 'senat'
        AND (s.titre ILIKE '%amendement%' OR s.titre ILIKE '%motion%')
    `;
    const countVal = Number(countToReset[0]?.count || 0);

    if (countVal === 0) {
      logger.info('No Sénat amendement links to reset - skipping');
    } else if (!dryRun) {
      const result = await prisma.$executeRaw`
        DELETE FROM "_AmendementToScrutin" ats
        USING scrutins s
        WHERE ats."B" = s.id
          AND s.chambre = 'senat'
          AND (s.titre ILIKE '%amendement%' OR s.titre ILIKE '%motion%')
      `;
      resetCount = Number(result);
      logger.info({ resetCount }, 'Reset existing Sénat amendement links');
    } else {
      resetCount = countVal;
      logger.info({ wouldReset: resetCount }, 'Would reset Sénat amendement links (dry-run)');
    }
  }

  // Charger les scrutins Sénat qui mentionnent "amendement" OU "motion" mais n'ont pas d'amendement lié
  const scrutinsToEnrich = await prisma.scrutin.findMany({
    where: {
      chambre: 'senat',
      OR: [
        { titre: { contains: 'amendement', mode: 'insensitive' } },
        { titre: { contains: 'motion', mode: 'insensitive' } },
      ],
      amendements: { none: {} },
    },
    select: {
      id: true,
      numero: true,
      titre: true,
      sourceUrl: true,
      session: true,
      date: true,
      dossierId: true,
    },
    take: limitCount,
    orderBy: { numero: 'desc' },
  });

  logger.info({ count: scrutinsToEnrich.length }, 'Sénat scrutins to enrich');

  if (scrutinsToEnrich.length === 0) {
    return { enriched: 0, notFound: 0, errors: 0 };
  }

  // (session de dépôt, numéro) → textes AMELI. Plusieurs textes partagent une
  // clé : les parties d'un PLF, ou un texte et sa rectification.
  const textesParCle = new Map<string, string[]>();
  for (const t of await prisma.texteSenat.findMany({ select: { texteRef: true, sessionDepot: true, numero: true } })) {
    const cle = cleTexteSenat(t.sessionDepot, t.numero);
    const liste = textesParCle.get(cle);
    if (liste) liste.push(t.texteRef);
    else textesParCle.set(cle, [t.texteRef]);
  }
  if (textesParCle.size === 0) {
    // Sans les textes, on ne saurait pas de quel texte parle l'adresse : aucun
    // lien plutôt qu'un lien deviné. La table se remplit avec les amendements
    // (syncAmendementsSenatCsv) ou par `rattacher-amendements-senat`.
    logger.warn('textes_senat est vide : scrutins Sénat non enrichis');
    return { enriched: 0, notFound: scrutinsToEnrich.length, errors: 0, resetCount };
  }

  let enriched = 0;
  let notFound = 0;
  let errors = 0;

  const axios = (await import('axios')).default;
  const enrichLimit = pLimit(concurrency);

  const results = await Promise.all(
    scrutinsToEnrich.map((scrutin) =>
      enrichLimit(async () => {
        try {
          const url = scrutin.sourceUrl;
          if (!url) {
            logger.debug({ scrutinNumero: scrutin.numero }, 'No sourceUrl for scrutin');
            return { status: 'notFound' as const };
          }

          const htmlResponse = await axios.get(url, {
            timeout: 10000,
            headers: { 'User-Agent': 'CLAIR-Bot/1.0 (https://github.com/clair)' },
          });
          const liens = extraireLiensAmendementsSenat(htmlResponse.data as string);
          if (liens.length === 0) {
            logger.debug({ scrutinNumero: scrutin.numero, url }, 'No amendment links found in HTML');
            return { status: 'notFound' as const };
          }

          // Tous les amendements cités (relation M:N : « amendements identiques »).
          const foundAmendementIds: string[] = [];
          for (const lien of liens) {
            const annee = anneeDeSessionSenat(lien.session);
            const texteRefs = annee === null ? undefined : textesParCle.get(cleTexteSenat(annee, lien.texteNumero));
            if (!texteRefs) {
              logger.debug({ scrutinNumero: scrutin.numero, lien }, 'Texte de la page absent de textes_senat : pas de lien');
              continue;
            }

            const candidats = (await prisma.amendement.findMany({
              where: {
                chambre: 'senat',
                texteRef: { in: texteRefs },
                OR: [{ numero: lien.numero }, { numero: { startsWith: `${lien.numero} ` } }],
              },
              select: { id: true, numero: true, dateDepot: true, dossierId: true },
            })).filter((a) => memeNumeroAmendement(a.numero, lien.numero));

            const choisi = choisirAmendementSenat(candidats, { date: scrutin.date, dossierId: scrutin.dossierId });
            if (choisi && !foundAmendementIds.includes(choisi.id)) {
              foundAmendementIds.push(choisi.id);
            }
          }

          if (foundAmendementIds.length === 0) {
            logger.debug({
              scrutinNumero: scrutin.numero,
              liens: liens.length,
              scrutinDate: scrutin.date.toISOString(),
            }, 'No matching amendments found');
            return { status: 'notFound' as const };
          }

          if (!dryRun) {
            await prisma.scrutin.update({
              where: { id: scrutin.id },
              data: {
                amendements: {
                  connect: foundAmendementIds.map(id => ({ id })),
                },
              },
            });
          }

          logger.debug({
            scrutinNumero: scrutin.numero,
            amendementCount: foundAmendementIds.length,
            dryRun,
          }, 'Amendments linked');
          return { status: 'enriched' as const };

        } catch (error) {
          // Le message seul ne disait rien (« Error », scrutins 439 et 444 le
          // 12/11/2026, pages servies normalement depuis) : code réseau et
          // statut HTTP avec.
          logger.warn({
            scrutinNumero: scrutin.numero,
            session: scrutin.session,
            url: scrutin.sourceUrl,
            error: errorMessage(error),
            code: errorProp(error, 'code'),
            status: httpStatus(error),
          }, 'Error enriching Sénat scrutin');
          return { status: 'error' as const };
        }
      })
    )
  );

  for (const result of results) {
    if (result.status === 'enriched') enriched++;
    else if (result.status === 'notFound') notFound++;
    else errors++;
  }

  logger.info({ enriched, notFound, errors, resetCount, dryRun }, 'Sénat scrutins enrichment completed');
  return { enriched, notFound, errors, resetCount };
}

// =============================================================================
// SYNC LOBBYISTES (HATVP)
// =============================================================================

// Map short action-domain labels to their canonical lobbyiste-secteur equivalents
// The HATVP data uses two vocabularies: lobbyiste "secteurs d'activité" (broader)
// and action "domaines d'intervention" (sometimes shorter/truncated variants).
const SECTEUR_NORMALIZATION: Record<string, string> = {
  'Agriculture': 'Agriculture, agroalimentaire',
  'Banques, assurances, secteur financier': 'Banques, assurances, secteur financier et extra financier',
  'Construction': 'Construction, logement, aménagement du territoire',
  'Education': 'Education, enseignement, formation',
  'Enseignement supérieur': 'Enseignement supérieur, recherche, innovation',
  'Sports': 'Sports, loisirs, tourisme',
};

/**
 * Sépare les lignes du fichier qui écrivent un lobbyiste de celles qui en
 * doublent une autre (même identifiant national). À identifiant égal, la ligne
 * retenue est celle au plus grand identifiant HATVP, comparé comme un nombre.
 */
export function lignesLobbyistesRetenues<T extends { id: string; identifiantNational?: string | null }>(
  lignes: readonly T[],
): { retenues: T[]; doublons: Set<T> } {
  const parCle = new Map<string, T>();
  const rang = (l: T) => (/^\d+$/.test(l.id) ? Number(l.id) : -1);
  for (const l of lignes) {
    const cle = l.identifiantNational?.trim();
    if (!cle) continue;
    const deja = parCle.get(cle);
    if (!deja || rang(l) > rang(deja) || (rang(l) === rang(deja) && l.id > deja.id)) parCle.set(cle, l);
  }
  const doublons = new Set<T>();
  const retenues: T[] = [];
  for (const l of lignes) {
    const cle = l.identifiantNational?.trim();
    if (cle && parCle.get(cle) !== l) doublons.add(l);
    else retenues.push(l);
  }
  return { retenues, doublons };
}

/** Date UTC d'un « AAAA-MM-JJ » de la source, pour une colonne `date`. */
function jourOuNull(jour: string | null | undefined): Date | null {
  return jour ? new Date(`${jour}T00:00:00Z`) : null;
}

const jourIso = (date: Date | null): string | null => date?.toISOString().slice(0, 10) ?? null;

function normalizeSecteurLabel(label: string): string {
  const trimmed = label.trim();
  return SECTEUR_NORMALIZATION[trimmed] || trimmed;
}

function slugifySecteur(label: string): string {
  return label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove diacritics
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export async function syncLobbyistes(
  options: { limit?: number; includeActions?: boolean } = {}
): Promise<{ lobbyistes: { created: number; updated: number }; actions: number }> {
  const { HATVPClient } = await import('../sources/hatvp/client.js');

  const includeActions = options.includeActions ?? true;
  logger.info({ limit: options.limit, includeActions }, 'Starting lobbyistes sync (HATVP)...');

  const hatvpClient = new HATVPClient();
  const { lobbyistes: csvLobbyistes, activites: csvActivites, exercices, actionDetails } =
    await hatvpClient.getDataFromCSV(options.limit);

  // Organisations absentes du registre du jour. Une lecture partielle (`limit`)
  // n'en dit rien : elle les ferait passer presque toutes pour sorties. Le
  // refus d'un fichier amputé précède toute écriture.
  const mouvements = options.limit
    ? null
    : mouvementsDuRegistre(
        await prisma.lobbyiste.findMany({ select: { id: true, identifiantNational: true, sortiDuRegistreLe: true } }),
        new Set(csvLobbyistes.map((l) => l.identifiantNational.trim()).filter(Boolean)),
      );
  if (mouvements) {
    const refus = refusDuRegistre({
      inscrites: mouvements.inscrites,
      sorties: mouvements.sorties.length,
      activitesEnBase: await prisma.actionLobby.count({ where: { lobbyiste: { sortiDuRegistreLe: null } } }),
      activitesDuFichier: csvActivites.length,
      activitesSansDate: csvActivites.filter((a) => !a.datePublication).length,
    });
    if (refus) throw new Error(`Registre HATVP refusé, rien n'est écrit : ${refus}`);
  }

  // Pre-upsert all unique secteurs from lobbyistes + actions (normalized)
  const allSecteurLabels = new Set<string>();
  for (const l of csvLobbyistes) {
    for (const s of l.secteurs) {
      if (s.trim()) allSecteurLabels.add(normalizeSecteurLabel(s));
    }
  }
  for (const a of csvActivites) {
    for (const d of a.domaines) {
      if (d.trim()) allSecteurLabels.add(normalizeSecteurLabel(d));
    }
  }

  // Un libellé par identifiant : deux graphies d'un même secteur (avec et sans
  // accent) réécrivaient tour à tour la même ligne (cf. libelleRetenu).
  const libellesParSlug = new Map<string, Set<string>>();
  for (const label of allSecteurLabels) {
    const slug = slugifySecteur(label);
    if (!slug) continue;
    const libelles = libellesParSlug.get(slug) ?? new Set<string>();
    libelles.add(label);
    libellesParSlug.set(slug, libelles);
  }

  logger.info({ count: libellesParSlug.size }, 'Upserting secteurs...');
  for (const [slug, libelles] of libellesParSlug) {
    const label = libelleRetenu(libelles);
    await prisma.secteur.upsert({
      where: { id: slug },
      create: { id: slug, label },
      update: { label },
    });
  }
  logger.info({ count: allSecteurLabels.size }, 'Secteurs upserted');

  let lobbyistesCreated = 0;
  let lobbyistesUpdated = 0;
  let actionsCreated = 0;
  let actionsUpdated = 0;

  const lobbyisteIdMap = new Map<string, string>();
  const secteursParLobbyiste = new Map<string, Array<{ id: string; secteurId: string }>>();
  const secteursVoulusParLobbyiste = new Map<string, Set<string>>();
  for (const p of await prisma.lobbyisteSecteur.findMany({ select: { id: true, lobbyisteId: true, secteurId: true } })) {
    const liste = secteursParLobbyiste.get(p.lobbyisteId);
    if (liste) liste.push(p);
    else secteursParLobbyiste.set(p.lobbyisteId, [p]);
  }
  const exercicesParLobbyiste = new Map<string, ExerciceHatvp[]>();
  for (const ex of exercices) {
    const liste = exercicesParLobbyiste.get(ex.lobbyisteId);
    if (liste) liste.push(ex);
    else exercicesParLobbyiste.set(ex.lobbyisteId, [ex]);
  }
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const categoriesInconnues = new Set<string>();

  // Deux lignes du fichier peuvent porter le même identifiant national (la HATVP
  // recycle des identifiants) et désigner la même ligne en base. Chacune la
  // réécrivait avec ses valeurs, et elle changeait deux fois par passage. Une
  // seule l'écrit désormais : celle au plus grand identifiant HATVP, quel que
  // soit l'ordre du fichier. Les autres s'y rattachent (actions, secteurs), et
  // passent après elle pour la trouver en base.
  const { retenues, doublons } = lignesLobbyistesRetenues(csvLobbyistes);

  for (const csvLobbyiste of [...retenues, ...doublons]) {
    try {
      const siren = csvLobbyiste.typeIdentifiant === 'SIREN' ? csvLobbyiste.identifiantNational : null;
      const identifiantNational = csvLobbyiste.identifiantNational?.trim() || null;
      const type = csvLobbyiste.categorie ? typeDeCategorie(csvLobbyiste.categorie) : null;
      if (!type) categoriesInconnues.add(csvLobbyiste.categorie ?? '(vide)');

      // Match par identifiantNational (SIREN/RNA) — clé stable HATVP.
      // Fallback sur le SIREN pour les edge cases (identifiant vide).
      const existing = identifiantNational
        ? await prisma.lobbyiste.findUnique({ where: { identifiantNational } })
        : siren
          ? await prisma.lobbyiste.findFirst({ where: { siren } })
          : null;

      const secteur = csvLobbyiste.secteurs.length > 0
        ? csvLobbyiste.secteurs.slice(0, 3).join(', ').substring(0, 500)
        : null;

      const sesExercices = exercicesParLobbyiste.get(csvLobbyiste.id) ?? [];
      const exercice = dernierExerciceDeclare(sesExercices);

      const data = {
        identifiantNational,
        siren,
        nom: csvLobbyiste.denomination,
        type: type ?? 'autre',
        categorieLibelle: csvLobbyiste.categorie,
        secteur,
        adresse: csvLobbyiste.adresse,
        codePostal: csvLobbyiste.codePostal,
        ville: csvLobbyiste.ville,
        budgetAnnuel: exercice?.montantDepense ?? null,
        budgetLibelle: exercice?.montantLibelle ?? null,
        exerciceDebut: jourOuNull(exercice?.dateDebut),
        exerciceFin: jourOuNull(exercice?.dateFin),
        effectifDeclare: exercice?.nombreSalaries ?? null,
        defautDeclaration: defautSurDernierExerciceClos(sesExercices, aujourdhui),
        nbLobbyistes: csvLobbyiste.nbCollaborateurs || null,
        siteWeb: csvLobbyiste.siteWeb,
        dateCessation: csvLobbyiste.dateCessation,
      };

      let lobbyisteId: string;

      if (existing && doublons.has(csvLobbyiste)) {
        lobbyisteId = existing.id;
      } else if (existing) {
        await prisma.lobbyiste.update({ where: { id: existing.id }, data });
        lobbyisteId = existing.id;
        lobbyistesUpdated++;
      } else {
        const created = await prisma.lobbyiste.create({ data });
        lobbyisteId = created.id;
        lobbyistesCreated++;
      }

      lobbyisteIdMap.set(csvLobbyiste.id, lobbyisteId);

      // Sync secteur pivots (all secteurs, no limit)
      if (csvLobbyiste.secteurs.length > 0) {
        const secteurSlugs = csvLobbyiste.secteurs
          .map((s: string) => slugifySecteur(normalizeSecteurLabel(s)))
          .filter((s: string) => s);
        if (secteurSlugs.length > 0) {
          const voulus = secteursVoulusParLobbyiste.get(lobbyisteId) ?? new Set<string>();
          for (const slug of secteurSlugs) voulus.add(slug);
          secteursVoulusParLobbyiste.set(lobbyisteId, voulus);
        }
      }
    } catch (error) {
      logger.warn({ lobbyiste: csvLobbyiste.denomination, error: errorMessage(error) }, 'Error syncing lobbyiste');
    }
  }

  if (categoriesInconnues.size > 0) {
    logger.error({ categories: [...categoriesInconnues] }, 'Catégories HATVP inconnues, rangées en « autre » : compléter sources/hatvp/categories.ts');
  }

  if (mouvements) {
    await prisma.lobbyiste.updateMany({
      where: { id: { in: mouvements.sorties } },
      data: { sortiDuRegistreLe: new Date(aujourdhui) },
    });
    await prisma.lobbyiste.updateMany({
      where: { id: { in: mouvements.retours } },
      data: { sortiDuRegistreLe: null },
    });
    logger.info({ sorties: mouvements.sorties.length, retours: mouvements.retours.length }, 'Organisations absentes du registre masquées');
  }

  // Secteurs des lobbyistes, par différence : effacer puis recréer donnait
  // chaque nuit un nouvel identifiant aux 18 900 lignes, identiques à la veille.
  // Écrits après la boucle : deux lignes du fichier peuvent désigner le même
  // lobbyiste (identifiant HATVP recyclé), et ses secteurs réunissent alors
  // ceux des deux, quel que soit leur ordre, au lieu de basculer de l'une à
  // l'autre à chaque passage.
  let secteursCrees = 0;
  let secteursSupprimes = 0;
  for (const [lobbyisteId, voulus] of secteursVoulusParLobbyiste) {
    const d = differencier(
      secteursParLobbyiste.get(lobbyisteId) ?? [],
      [...voulus].map((secteurId) => ({ lobbyisteId, secteurId })),
      { existant: (p) => p.secteurId, voulu: (p) => p.secteurId },
      [],
    );
    if (d.aSupprimer.length > 0) {
      await prisma.lobbyisteSecteur.deleteMany({ where: { id: { in: d.aSupprimer.map((p) => p.id) } } });
    }
    if (d.aCreer.length > 0) {
      await prisma.lobbyisteSecteur.createMany({ data: d.aCreer, skipDuplicates: true });
    }
    secteursCrees += d.aCreer.length;
    secteursSupprimes += d.aSupprimer.length;
  }

  logger.info({ created: lobbyistesCreated, updated: lobbyistesUpdated, secteursCrees, secteursSupprimes }, 'Lobbyistes synced');

  const actionDetailsByActivite = new Map<string, typeof actionDetails[0]>();
  for (const detail of actionDetails) {
    actionDetailsByActivite.set(detail.activiteId, detail);
  }

  const determineCibleType = (responsable: string): string | null => {
    const r = responsable.toLowerCase();
    if (r.includes('député') || r.includes('sénateur') || r.includes('parlementaire') || r.includes('assemblée') || r.includes('sénat')) {
      return 'parlementaire';
    }
    if (r.includes('ministre') || r.includes('cabinet ministériel') || r.includes('secrétaire d\'état')) {
      return 'ministre';
    }
    if (r.includes('président de la république') || r.includes('élysée')) {
      return 'presidence';
    }
    if (r.includes('autorité administrative') || r.includes('aai') || r.includes('api')) {
      return 'autorite';
    }
    if (r.includes('collectivité') || r.includes('territorial') || r.includes('maire') || r.includes('région')) {
      return 'collectivite';
    }
    return 'administration';
  };

  if (includeActions && csvActivites.length > 0) {
    logger.info({ total: csvActivites.length }, 'Syncing activites...');

    // Pre-compute all unique descriptions and cibleNom values for batch upsert
    const uniqueDescriptions = new Set<string>();
    const uniqueCibleNoms = new Set<string>();

    for (const act of csvActivites) {
      if (!act.objet) continue;

      let description = act.objet;
      if (act.domaines.length > 0) {
        description = `[${act.domaines.slice(0, 2).join(', ')}] ${description}`;
      }
      uniqueDescriptions.add(description.substring(0, 2000));

      const details = actionDetailsByActivite.get(act.activiteId);
      if (details && details.cibles && details.cibles.length > 0) {
        const firstCible = details.cibles[0];
        if (firstCible) {
          const nom = firstCible.nom || firstCible.type?.substring(0, 200) || null;
          if (nom) uniqueCibleNoms.add(nom);
        }
      }
    }

    // Batch upsert cible types
    logger.info({ count: uniqueCibleNoms.size }, 'Upserting cible types...');
    if (uniqueCibleNoms.size > 0) {
      await prisma.cibleType.createMany({
        data: [...uniqueCibleNoms].map((label) => ({ label })),
        skipDuplicates: true,
      });
    }
    const allCibleTypes = await prisma.cibleType.findMany();
    const cibleTypeMap = new Map(allCibleTypes.map((ct) => [ct.label, ct.id]));
    logger.info({ count: allCibleTypes.length }, 'Cible types ready');

    // Batch upsert descriptions
    logger.info({ count: uniqueDescriptions.size }, 'Upserting action descriptions...');
    if (uniqueDescriptions.size > 0) {
      // Batch in chunks of 1000 to avoid query size limits
      const descArray = [...uniqueDescriptions];
      for (let i = 0; i < descArray.length; i += 1000) {
        const chunk = descArray.slice(i, i + 1000);
        await prisma.actionDescription.createMany({
          data: chunk.map((texte) => ({ texte })),
          skipDuplicates: true,
        });
      }
    }
    const allDescriptions = await prisma.actionDescription.findMany();
    const descriptionMap = new Map(allDescriptions.map((d) => [d.texte, d.id]));
    logger.info({ count: allDescriptions.length }, 'Action descriptions ready');

    // -----------------------------------------------------------------------
    // BATCH UPSERT: pre-load existing → in-memory diff → batch SQL
    // Replaces ~380K sequential queries with ~50 batched operations
    // -----------------------------------------------------------------------

    // 1. Pre-load existing actions for O(1) in-memory lookup (~45MB for 95K)
    logger.info('Pre-loading existing actions for batch upsert...');
    const existingActions = await prisma.actionLobby.findMany({
      select: {
        id: true, lobbyisteId: true, descriptionId: true, cible: true, cibleTypeId: true, texteVise: true, texteViseNom: true,
        dateDebut: true, exerciceDebut: true, exerciceFin: true,
      },
    });
    const existingActionMap = new Map<string, (typeof existingActions)[number]>();
    for (const ea of existingActions) {
      if (ea.descriptionId) {
        existingActionMap.set(`${ea.lobbyisteId}::${ea.descriptionId}`, ea);
      }
    }
    existingActions.length = 0; // Free raw array
    logger.info({ count: existingActionMap.size }, 'Existing actions loaded');

    type ActionVoulue = ActionCandidate & { lobbyisteId: string; descriptionId: number; datePublication: Date };
    const exerciceParId = new Map(exercices.map((e) => [e.exerciceId, e]));
    let activitesSansDate = 0;

    // 2. Single pass: one retained activity per (lobbyiste, description) key
    // (cf. actionRetenue), then the batch operations (zero DB queries)
    const toCreate: Prisma.ActionLobbyCreateManyInput[] = [];
    const toUpdate: Array<{ id: string } & ActionVoulue> = [];
    const pivotActionIds: string[] = [];
    const pivotPairs: Array<{ actionId: string; secteurId: string }> = [];
    const validActionKeys = new Set<string>();
    const actionsVoulues = new Map<string, ActionVoulue>();
    // Les secteurs d'une clé réunissent ceux de toutes ses activités, comme avant.
    const secteursVoulus = new Map<string, Set<string>>();

    for (const act of csvActivites) {
      if (!act.objet) continue;
      const lobbyisteId = lobbyisteIdMap.get(act.lobbyisteId);
      if (!lobbyisteId) continue;

      // Sans date de publication, rien à afficher : dater du jour serait l'inventer.
      const datePublication = jourOuNull(act.datePublication);
      if (!datePublication || isNaN(datePublication.getTime())) {
        activitesSansDate++;
        continue;
      }
      const exercice = exerciceParId.get(act.exerciceId);

      const details = actionDetailsByActivite.get(act.activiteId);

      let cible: string | null = null;
      let cibleNom: string | null = null;
      if (details?.cibles?.[0]) {
        cible = determineCibleType(details.cibles[0].type);
        cibleNom = details.cibles[0].nom || details.cibles[0].type?.substring(0, 200) || null;
      }

      let description = act.objet;
      if (act.domaines.length > 0) {
        description = `[${act.domaines.slice(0, 2).join(', ')}] ${description}`;
      }
      description = description.substring(0, 2000);

      const descriptionId = descriptionMap.get(description);
      if (!descriptionId) continue;

      validActionKeys.add(`${lobbyisteId}::${descriptionId}`);

      const cibleTypeId = cibleNom ? cibleTypeMap.get(cibleNom) ?? null : null;

      let texteVise: string | null = null;
      let texteViseNom: string | null = null;
      if (details?.decisions?.[0]) {
        texteViseNom = details.decisions.slice(0, 2).join(', ').substring(0, 200);
        texteVise = details.decisions[0].substring(0, 500);
      }

      const key = `${lobbyisteId}::${descriptionId}`;
      const candidate: ActionVoulue = {
        lobbyisteId, descriptionId, datePublication, cible, cibleTypeId, texteVise, texteViseNom,
        exerciceDebut: exercice?.dateDebut ?? null,
        exerciceFin: exercice?.dateFin ?? null,
      };
      const dejaVue = actionsVoulues.get(key);
      actionsVoulues.set(key, dejaVue ? actionRetenue(dejaVue, candidate) : candidate);

      // Collect pivot pairs
      if (act.domaines.length > 0) {
        const domaineSlugs = act.domaines
          .map((d: string) => slugifySecteur(normalizeSecteurLabel(d)))
          .filter((s: string) => s);
        if (domaineSlugs.length > 0) {
          const secteurs = secteursVoulus.get(key) ?? new Set<string>();
          for (const slug of domaineSlugs) secteurs.add(slug);
          secteursVoulus.set(key, secteurs);
        }
      }
    }

    for (const [key, voulue] of actionsVoulues) {
      const { lobbyisteId, descriptionId, datePublication, exerciceDebut, exerciceFin, cible, cibleTypeId, texteVise, texteViseNom } = voulue;
      const existing = existingActionMap.get(key);

      let actionId: string;
      if (existing) {
        actionId = existing.id;
        // Only batch-update if data actually changed
        if (existing.cible !== cible || existing.cibleTypeId !== cibleTypeId ||
            existing.texteVise !== texteVise || existing.texteViseNom !== texteViseNom ||
            existing.dateDebut.getTime() !== datePublication.getTime() ||
            jourIso(existing.exerciceDebut) !== exerciceDebut || jourIso(existing.exerciceFin) !== exerciceFin) {
          toUpdate.push({ id: existing.id, ...voulue });
        }
        actionsUpdated++;
      } else {
        actionId = randomUUID();
        toCreate.push({
          id: actionId, lobbyisteId, descriptionId, dateDebut: datePublication, cible, cibleTypeId, texteVise, texteViseNom,
          exerciceDebut: jourOuNull(exerciceDebut), exerciceFin: jourOuNull(exerciceFin),
        });
        actionsCreated++;
      }

      const secteurs = secteursVoulus.get(key);
      if (secteurs) {
        pivotActionIds.push(actionId);
        for (const secteurId of secteurs) pivotPairs.push({ actionId, secteurId });
      }
    }
    actionsVoulues.clear();
    secteursVoulus.clear();
    if (activitesSansDate > 0) logger.warn({ activitesSansDate }, 'Activités HATVP sans date de publication, ignorées');

    logger.info({ toCreate: toCreate.length, toUpdate: toUpdate.length, pivotPairs: pivotPairs.length }, 'Batch operations prepared');

    // 3. Batch creates (createMany, chunks of 1000)
    if (toCreate.length > 0) {
      logger.info({ count: toCreate.length }, 'Batch creating new actions...');
      for (let i = 0; i < toCreate.length; i += 1000) {
        await prisma.actionLobby.createMany({ data: toCreate.slice(i, i + 1000) });
      }
    }

    // 4. Batch updates via raw SQL UNNEST (single query per chunk of 500)
    if (toUpdate.length > 0) {
      logger.info({ count: toUpdate.length }, 'Batch updating changed actions...');
      for (let i = 0; i < toUpdate.length; i += 500) {
        const chunk = toUpdate.slice(i, i + 500);
        await prisma.$executeRawUnsafe(
          `UPDATE actions_lobby SET
            description_id = t.description_id,
            cible = t.cible,
            cible_type_id = t.cible_type_id,
            texte_vise = t.texte_vise,
            texte_vise_nom = t.texte_vise_nom,
            date_debut = t.date_debut::timestamp,
            exercice_debut = t.exercice_debut::date,
            exercice_fin = t.exercice_fin::date
          FROM UNNEST($1::text[], $2::integer[], $3::text[], $4::integer[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[])
            AS t(id, description_id, cible, cible_type_id, texte_vise, texte_vise_nom, date_debut, exercice_debut, exercice_fin)
          WHERE actions_lobby.id = t.id`,
          chunk.map(u => u.id),
          chunk.map(u => u.descriptionId),
          chunk.map(u => u.cible),
          chunk.map(u => u.cibleTypeId),
          chunk.map(u => u.texteVise),
          chunk.map(u => u.texteViseNom),
          chunk.map(u => jourIso(u.datePublication)),
          chunk.map(u => u.exerciceDebut),
          chunk.map(u => u.exerciceFin),
        );
      }
    }

    // 5. Batch pivots, par différence : effacer puis recréer les pivots de
    // toutes les actions donnait chaque nuit un nouvel identifiant aux 184 000
    // lignes, identiques à la veille.
    if (pivotActionIds.length > 0) {
      logger.info({ actions: pivotActionIds.length, pairs: pivotPairs.length }, 'Batch syncing action-secteur pivots...');
      const existants = [];
      for (const ids of tranches(pivotActionIds, 5000)) {
        existants.push(...await prisma.actionSecteur.findMany({
          where: { actionId: { in: ids } },
          select: { id: true, actionId: true, secteurId: true },
        }));
      }
      const d = differencier(
        existants,
        pivotPairs,
        { existant: (p) => `${p.actionId}:${p.secteurId}`, voulu: (p) => `${p.actionId}:${p.secteurId}` },
        [],
      );
      for (const chunk of tranches(d.aSupprimer, 5000)) {
        await prisma.actionSecteur.deleteMany({ where: { id: { in: chunk.map((p) => p.id) } } });
      }
      for (const chunk of tranches(d.aCreer, 5000)) {
        await prisma.actionSecteur.createMany({ data: chunk, skipDuplicates: true });
      }
      logger.info({ crees: d.aCreer.length, supprimes: d.aSupprimer.length, inchanges: d.inchanges }, 'Action-secteur pivots synced');
    }

    // Free batch arrays
    toCreate.length = 0;
    toUpdate.length = 0;
    pivotActionIds.length = 0;
    pivotPairs.length = 0;
    existingActionMap.clear();

    // ── Stale action cleanup ──
    // Delete actions for processed lobbyistes that are no longer present
    // in the current CSV source. This prevents chimera-lobbyist records
    // caused by HATVP representants_id recycling between exports.
    const validDescByLobbyist = new Map<string, number[]>();
    for (const key of validActionKeys) {
      const sepIndex = key.indexOf('::');
      const dbId = key.slice(0, sepIndex);
      const descId = Number(key.slice(sepIndex + 2));
      const list = validDescByLobbyist.get(dbId) || [];
      list.push(descId);
      validDescByLobbyist.set(dbId, list);
    }

    let staleDeleted = 0;
    for (const dbLobbyisteId of lobbyisteIdMap.values()) {
      const validDescIds = validDescByLobbyist.get(dbLobbyisteId);
      if (validDescIds && validDescIds.length > 0) {
        const result = await prisma.actionLobby.deleteMany({
          where: {
            lobbyisteId: dbLobbyisteId,
            descriptionId: { notIn: validDescIds },
          },
        });
        staleDeleted += result.count;
      } else {
        const result = await prisma.actionLobby.deleteMany({
          where: { lobbyisteId: dbLobbyisteId },
        });
        staleDeleted += result.count;
      }
    }

    if (staleDeleted > 0) {
      logger.info({ staleDeleted }, 'Stale actions cleaned up');
    }
  }

  logger.info({
    lobbyistes: { created: lobbyistesCreated, updated: lobbyistesUpdated },
    actions: { created: actionsCreated, updated: actionsUpdated },
    total: csvLobbyistes.length,
  }, 'Lobbyistes sync completed');

  return {
    lobbyistes: { created: lobbyistesCreated, updated: lobbyistesUpdated },
    actions: actionsCreated + actionsUpdated,
  };
}

// =============================================================================
// LINK ORPHAN SCRUTINS BY TEXTE_NUMERO
// =============================================================================

/**
 * Lie les scrutins orphelins aux dossiers via le numéro de texte partagé.
 *
 * Si un scrutin orphelin a le même texte_numero qu'un ou plusieurs scrutins
 * déjà liés à un dossier UNIQUE, on peut le lier au même dossier en confiance.
 *
 * Cas typique: "aide à mourir" scrutins partageant texte_numero avec des scrutins
 * "Fin de vie" déjà liés — même texte législatif, titres différents.
 */
export async function linkOrphanScrutinsByTexteNumero(): Promise<{ linked: number }> {
  logger.info('Linking orphan scrutins to dossiers by shared texte_numero...');

  let totalLinked = 0;

  for (const chambre of ['assemblee', 'senat'] as const) {
    // Les numéros de texte repartent de 1 à chaque législature : sans partitionner
    // la carte texte_numero → dossier, un scrutin de la 16e hériterait du dossier
    // d'un scrutin de la 17e portant le même numéro. Constante côté Sénat, où
    // `session` est une année et non une législature (comportement inchangé).
    // Le cast est nécessaire : Postgres refuse une constante nue en GROUP BY.
    const partitionKey = chambre === 'assemblee' ? Prisma.sql`s.session` : Prisma.sql`''::text`;

    const result = await prisma.$executeRaw`
      WITH texte_dossier_map AS (
        SELECT s.texte_numero, ${partitionKey} AS partition_key, MIN(s.dossier_id) as dossier_id
        FROM scrutins s
        WHERE s.chambre = ${chambre}
          AND s.dossier_id IS NOT NULL
          AND s.texte_numero IS NOT NULL
        GROUP BY s.texte_numero, ${partitionKey}
        HAVING COUNT(DISTINCT s.dossier_id) = 1
      )
      UPDATE scrutins s
      SET dossier_id = tdm.dossier_id
      FROM texte_dossier_map tdm
      WHERE s.chambre = ${chambre}
        AND s.dossier_id IS NULL
        AND ${RATTACHABLE_PAR_APPROCHE('s')}
        AND s.texte_numero IS NOT NULL
        AND s.texte_numero = tdm.texte_numero
        AND ${partitionKey} = tdm.partition_key
    `;

    if (result > 0) {
      logger.info({ chambre, linked: result }, 'Orphan scrutins linked by texte_numero');
    }
    totalLinked += result;
  }

  logger.info({ linked: totalLinked }, 'Texte_numero orphan linking completed');
  return { linked: totalLinked };
}

// =============================================================================
// LINK ORPHANS BY LOI_TITRE + PEER MATCHING
// =============================================================================

/**
 * Lie les scrutins orphelins aux dossiers en deux passes:
 *
 * Pass 1 — loi_titre: si le dossier a un titre de loi promulguée (loi_titre)
 * et que ce titre est une sous-chaîne du titre du scrutin, on lie.
 *
 * Pass 2 — peer matching: extrait la phrase "proposition/projet de loi ..."
 * depuis le titre du scrutin orphelin, et cherche des scrutins déjà liés
 * avec la même phrase. Si tous pointent vers un seul dossier, on lie.
 * Résout les cas où le titre du dossier diffère du titre de la loi
 * (ex: dossier "Fin de vie" ↔ scrutins "aide à mourir").
 *
 * Dernière étape du pipeline de matching — filet de sécurité final.
 */
export async function linkOrphansByLoiTitre(): Promise<{ linked: number }> {
  logger.info('Linking orphan scrutins to dossiers by loi_titre + peer matching...');

  let totalLinked = 0;

  for (const chambre of ['assemblee', 'senat'] as const) {
    const dossierFilter = chambre === 'senat'
      ? Prisma.sql`d.uid LIKE 'SENAT%'`
      : Prisma.sql`d.uid NOT LIKE 'SENAT%'`;
    // Garde-fou législature : no-op côté Sénat (legislature = 0, session = année).
    const legislatureFilter = chambre === 'assemblee'
      ? AN_LEGISLATURE_MATCHES
      : Prisma.sql`TRUE`;
    // Même garde-fou pour la sous-requête d'ambiguïté, qui utilise l'alias d2.
    const legislatureFilterD2 = chambre === 'assemblee'
      ? Prisma.sql`(s.session ~ '^[0-9]+$'
          AND ${dossierValantPour('d2', "(CASE WHEN s.session ~ '^[0-9]+$' THEN s.session::int END)")})`
      : Prisma.sql`TRUE`;

    // Pass 1: loi_titre substring match
    const loiTitreResult = await prisma.$executeRaw`
      WITH ${CTE_LEGISLATURES_DOSSIER}
      UPDATE scrutins s
      SET dossier_id = d.id
      FROM dossiers_legislatifs d
      WHERE s.chambre = ${chambre}
        AND s.dossier_id IS NULL
        AND ${RATTACHABLE_PAR_APPROCHE('s')}
        AND d.loi_titre IS NOT NULL AND LENGTH(d.loi_titre) > 15
        AND ${dossierFilter}
        AND ${legislatureFilter}
        AND ${procedureCompatible('d')}
        AND LOWER(s.titre) LIKE '%' || LOWER(d.loi_titre) || '%'
        -- Only use unambiguous matches (exactly 1 dossier matches)
        AND (
          SELECT COUNT(DISTINCT d2.id)
          FROM dossiers_legislatifs d2
          WHERE d2.loi_titre IS NOT NULL AND LENGTH(d2.loi_titre) > 15
            AND d2.uid ${chambre === 'senat' ? Prisma.sql`LIKE 'SENAT%'` : Prisma.sql`NOT LIKE 'SENAT%'`}
            AND ${legislatureFilterD2}
            AND ${procedureCompatible('d2')}
            AND LOWER(s.titre) LIKE '%' || LOWER(d2.loi_titre) || '%'
        ) = 1
    `;

    if (loiTitreResult > 0) {
      logger.info({ chambre, linked: loiTitreResult }, 'Orphan scrutins linked by loi_titre');
    }
    totalLinked += loiTitreResult;

    // Pass 2: peer matching — extract "proposition/projet de loi ..." phrase
    // from orphan titles and match against already-linked scrutins with same phrase.
    // Covers cases like "aide à mourir (deuxième lecture)" where dossier title is "Fin de vie"
    // but existing scrutins on the same law are already linked.
    // Un même intitulé de loi peut réapparaître d'une législature à l'autre
    // (texte redéposé) : on partitionne la carte des pairs par session côté AN.
    const peerPartition = chambre === 'assemblee' ? Prisma.sql`session` : Prisma.sql`''::text`;

    const peerResult = await prisma.$executeRaw`
      WITH orphan_phrases AS (
        SELECT s.id, ${peerPartition} AS partition_key,
          LOWER(SUBSTRING(s.titre FROM '((?:proposition|projet) de (?:loi|résolution)[^(.]+)')) as loi_phrase
        FROM scrutins s
        WHERE s.chambre = ${chambre}
          AND s.dossier_id IS NULL
          AND ${RATTACHABLE_PAR_APPROCHE('s')}
          AND s.titre ~* '(proposition|projet) de (loi|résolution)'
      ),
      peer_dossier_map AS (
        SELECT
          LOWER(SUBSTRING(s2.titre FROM '((?:proposition|projet) de (?:loi|résolution)[^(.]+)')) as loi_phrase,
          ${peerPartition} AS partition_key,
          MIN(s2.dossier_id) as dossier_id
        FROM scrutins s2
        WHERE s2.chambre = ${chambre}
          AND s2.dossier_id IS NOT NULL
          AND s2.titre ~* '(proposition|projet) de (loi|résolution)'
        GROUP BY 1, 2
        HAVING COUNT(DISTINCT s2.dossier_id) = 1
      )
      UPDATE scrutins s
      SET dossier_id = pdm.dossier_id
      FROM orphan_phrases op
      JOIN peer_dossier_map pdm
        ON op.loi_phrase = pdm.loi_phrase
       AND op.partition_key = pdm.partition_key
      WHERE s.id = op.id
        AND op.loi_phrase IS NOT NULL
        AND LENGTH(op.loi_phrase) > 20
    `;

    if (peerResult > 0) {
      logger.info({ chambre, linked: peerResult }, 'Orphan scrutins linked by peer loi phrase');
    }
    totalLinked += peerResult;
  }

  logger.info({ linked: totalLinked }, 'Loi_titre + peer matching orphan linking completed');
  return { linked: totalLinked };
}

// Export des helpers pour réutilisation
export { extractTags, extractKeywords };
