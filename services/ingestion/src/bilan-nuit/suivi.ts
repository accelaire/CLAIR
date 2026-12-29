// =============================================================================
// Bilan de nuit : suivi de la synchronisation et envoi sur Discord
// =============================================================================
//
// Une ligne `clair` / `bilan_nuit` de sync_logs suit chaque synchronisation
// nocturne : ouverte au départ, close une fois le bilan envoyé. Restée ouverte,
// elle dit au passage de journée (`surveillerLaNuit`) que la nuit a été coupée.
//
// Rien ici ne fait échouer une synchronisation : chaque fonction appelée par la
// CLI journalise ses propres erreurs. Seule la production écrit dans le salon.

import type { Prisma, PrismaClient } from '@prisma/client';
import { printReport, runDataQualityChecks, type QualityReport } from '../checks/data-quality.js';
import { printIAQualityReport, runIAQualityChecks, type IAQualityReport } from '../checks/ia-quality.js';
import { envoyerDiscord } from '../utils/discord';
import { erreursJournalisees, type ErreurJournalisee } from '../utils/erreurs-journalisees';
import { errorMessage } from '../utils/errors';
import { logger } from '../utils/logger';
import type { BilanCitations } from '../workers/citations-amendements';
import type { BilanGardeFou } from '../workers/garde-fou-citations';
import { A_RELIRE, A_VERIFIER } from '../workers/preuves-lobbying';
import { messageDAnomalie, messageDEchec, messageDuBilan, type Anomalie, type BilanLobbying, type BilanQualite, type BilanResumes, type ControleRate, type DonneesBilan, type SourceEnEchec } from './message';

const LIGNE = { source: 'clair', dataType: 'bilan_nuit' } as const;

const HEURE_MS = 3_600_000;
/** Une synchronisation relancée par Railway repart dans l'heure ; celle de la veille a 24 h. */
const RELANCE_MS = 12 * HEURE_MS;
/** La plus longue nuit relevée a duré 4 h 52 (18 décembre 2026). */
const NUIT_TROP_LONGUE_MS = 5 * HEURE_MS;
/** Le cron part à 4 h UTC, le premier passage de journée à 6 h UTC. */
const DEBUT_DE_NUIT_UTC = 3;
const DEPART_CERTAIN_UTC = 6;
const HISTORIQUE_JOURS = 30;
const QUALITE_MAX_MS = 45 * 60_000;
const RESUMES_MAX_MS = 20 * 60_000;

export interface Nuit {
  id: string | null;
  debut: Date;
  interrompu: Date | null;
}

const enProduction = (env: NodeJS.ProcessEnv): boolean => env.NODE_ENV === 'production';

/** L'adresse du salon, ou `null` hors production ou sans variable : un essai local n'écrit pas dans le salon. */
export function webhookDuBilan(env: NodeJS.ProcessEnv = process.env): string | null {
  if (!enProduction(env)) return null;
  return env.CLAIR_NUIT_DISCORD_WEBHOOK_URL?.trim() || null;
}

export async function ouvrirLaNuit(prisma: PrismaClient, maintenant = new Date()): Promise<Nuit> {
  const nuit: Nuit = { id: null, debut: maintenant, interrompu: null };
  try {
    const ouvertes = await prisma.syncLog.findMany({
      where: { ...LIGNE, statut: 'started', startedAt: { gte: new Date(maintenant.getTime() - RELANCE_MS) } },
      orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
      select: { id: true, startedAt: true },
    });
    if (ouvertes.length > 0) {
      nuit.interrompu = ouvertes[0]!.startedAt;
      await prisma.syncLog.updateMany({
        where: { id: { in: ouvertes.map((o) => o.id) } },
        data: { statut: 'failed', completedAt: maintenant, error: 'Passage interrompu, relancé' },
      });
    }
    nuit.id = (await prisma.syncLog.create({ data: { ...LIGNE, type: 'full', statut: 'started', startedAt: maintenant }, select: { id: true } })).id;
  } catch (error) {
    logger.warn({ error: errorMessage(error) }, 'Bilan de nuit : départ non enregistré');
  }
  return nuit;
}

/** Nuits d'échec d'affilée jusqu'à la dernière ; plusieurs passages d'une même nuit n'en font qu'une. */
export function nuitsDEchec(passages: ReadonlyArray<{ statut: string; startedAt: Date }>): number {
  const jours = new Set<string>();
  for (const p of [...passages].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())) {
    if (p.statut === 'completed' || p.statut === 'skipped') break;
    if (p.statut === 'failed') jours.add(p.startedAt.toISOString().slice(0, 10));
  }
  return jours.size;
}

/** Le recalcul et la vérification de la nuit (sync_logs), puis ce qui attend en base. */
async function lireLobbying(prisma: PrismaClient, citations: Prisma.JsonValue | undefined, gardeFou: Prisma.JsonValue | undefined): Promise<BilanLobbying | null> {
  const recalcul = (citations as { sources?: Partial<BilanCitations['sources']> } | null | undefined)?.sources;
  if (recalcul?.crees === undefined || recalcul.retires === undefined) return null;
  const compter = (motifRetrait: string) => prisma.amendementSource.count({ where: { motifRetrait, retireLe: { not: null } } });
  const [publiees, aVerifier, aRelire, plusAncienne] = await Promise.all([
    prisma.amendementSource.count({ where: { retireLe: null } }),
    compter(A_VERIFIER),
    compter(A_RELIRE),
    prisma.amendementSource.findFirst({ where: { motifRetrait: A_RELIRE, retireLe: { not: null } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { createdAt: true } }),
  ]);
  return {
    ajoutees: recalcul.crees - (recalcul.misesEnAttente ?? 0),
    retirees: recalcul.retires,
    publiees,
    aVerifier,
    aRelire,
    aRelireDepuis: plusAncienne?.createdAt ?? null,
    gardeFou: (gardeFou as unknown as BilanGardeFou | null | undefined) ?? null,
  };
}

/** Ce que sync_logs dit d'un passage, complété des erreurs et du contrôle qualité. */
export async function composerBilan(
  prisma: PrismaClient,
  passage: { debut: Date; fin: Date; interrompu: Date | null; erreurs: ErreurJournalisee[]; qualite: BilanQualite; resumes: BilanResumes; aLaUne: string[] | null },
): Promise<DonneesBilan> {
  const journal = (
    await prisma.syncLog.findMany({
      where: { startedAt: { gte: passage.debut, lte: passage.fin } },
      orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
      select: { source: true, dataType: true, statut: true, startedAt: true, completedAt: true, error: true, metadata: true },
    })
  ).filter((l) => !(l.source === LIGNE.source && l.dataType === LIGNE.dataType));

  const enEchec: SourceEnEchec[] = [];
  for (const l of journal.filter((x) => x.statut === 'failed')) {
    const passages = await prisma.syncLog.findMany({
      where: { source: l.source, dataType: l.dataType, startedAt: { gte: new Date(passage.debut.getTime() - HISTORIQUE_JOURS * 24 * HEURE_MS), lte: passage.fin } },
      orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
      select: { statut: true, startedAt: true },
    });
    enEchec.push({ source: `${l.source}:${l.dataType}`, erreur: l.error?.trim() || 'erreur non précisée', nuits: nuitsDEchec(passages) });
  }

  const reussie = (dataType: string) => journal.find((l) => l.source === 'clair' && l.dataType === dataType && l.statut === 'completed');
  const finies = journal.filter((l) => l.completedAt !== null);
  const derniere = finies.length > 0 ? Math.max(...finies.map((l) => l.completedAt!.getTime())) : null;
  return {
    debut: passage.debut,
    fin: passage.fin,
    sources: {
      synchronisees: journal.filter((l) => l.statut === 'completed').length,
      inchangees: journal.filter((l) => l.statut === 'skipped').length,
      enEchec,
    },
    etapes: finies.map((l) => ({ nom: `${l.source}:${l.dataType}`, ms: l.completedAt!.getTime() - l.startedAt.getTime() })),
    apresSourcesMs: derniere === null ? null : Math.max(0, passage.fin.getTime() - derniere),
    erreurs: passage.erreurs,
    lobbying: await lireLobbying(prisma, reussie('citations')?.metadata, reussie('garde_fou_citations')?.metadata),
    qualite: passage.qualite,
    resumes: passage.resumes,
    aLaUne: passage.aLaUne,
    interrompu: passage.interrompu,
  };
}

/** Un contrôle qui ne rend pas la main ne doit retenir ni le conteneur ni le message. */
async function borner<T>(controle: () => Promise<T>, maxMs: number): Promise<T | { erreur: string }> {
  let minuteur: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      controle(),
      new Promise<never>((_, refuser) => {
        minuteur = setTimeout(() => refuser(new Error(`pas de réponse après ${Math.round(maxMs / 60_000)} minutes`)), maxMs);
      }),
    ]);
  } catch (error) {
    return { erreur: errorMessage(error) };
  } finally {
    clearTimeout(minuteur);
  }
}

/** Les cas d'un contrôle raté, quand le rapport les donne. */
function precisions(cle: string, r: QualityReport): Pick<ControleRate, 'exemples' | 'correction'> {
  if (cle === 'photos_adresses_mortes') return { exemples: r.photos?.mortes.map((m) => `${m.statut} ${m.url}`) };
  if (cle !== 'interventions_orateur_contredit') return {};
  return {
    exemples: r.orateursContredits.map((p) => `${`${p.orateurPrenom ?? ''} ${p.orateurNom ?? ''}`.trim()} → fiche de ${p.fichePrenom} ${p.ficheNom} (${p.interventions})`),
    correction: 'corriger-orateurs-an',
  };
}

/** Ce que `check-quality` relève sans en faire un échec. */
function indicatifQualite({ multiAmendment: m, sujetLiens }: QualityReport): string[] {
  const morts = sujetLiens.deadLinks;
  return [
    ...(m.incorrect > 0 ? [`Scrutins sur plusieurs amendements incomplets : ${m.incorrect} sur ${m.total}`] : []),
    ...(morts && morts.dead > 0 ? [`Liens de sujets morts : ${morts.dead} sur ${morts.checked} tirés au sort`] : []),
  ];
}

function indicatifResumes({ parcours, predictionsMesure, referencesNonConfirmees, referencesLues }: IAQualityReport): string[] {
  return [
    ...(parcours.refuses.length > 0 ? [`Parcours d'élus, faits à relever de nouveau : ${parcours.refuses.length} sur ${parcours.faits}`] : []),
    ...(predictionsMesure.length > 0 ? [`Phrases qui prédisent le sort d'une mesure : ${predictionsMesure.length}`] : []),
    ...(referencesNonConfirmees.length > 0 ? [`Références au droit absentes de la source : ${referencesNonConfirmees.length} sur ${referencesLues}`] : []),
  ];
}

/** `check-quality`. Le rapport entier va dans les logs, le bilan n'en garde que l'essentiel. */
export async function controlerLaQualite(prisma: PrismaClient, maxMs = QUALITE_MAX_MS): Promise<BilanQualite> {
  const depart = Date.now();
  return borner(async () => {
    const rapport = await runDataQualityChecks(prisma, { checkSujetLinksHttp: true, checkPhotosHttp: true });
    printReport(rapport);
    return {
      total: rapport.results.length,
      rates: rapport.results.filter((r) => !r.passed).map(({ key, label, actual, expected }) => ({ label, actual, expected, ...precisions(key, rapport) })),
      dureeMs: Date.now() - depart,
      indicatif: indicatifQualite(rapport),
    };
  }, maxMs);
}

/** `check-ia-quality` */
export async function controlerLesResumes(prisma: PrismaClient, maxMs = RESUMES_MAX_MS): Promise<BilanResumes> {
  return borner(async () => {
    const rapport = await runIAQualityChecks(prisma);
    printIAQualityReport(rapport);
    return { regles: rapport.seuils, indicatif: indicatifResumes(rapport) };
  }, maxMs);
}

/**
 * Fin normale : contrôle la qualité, envoie le bilan, clôt la ligne. Sans adresse de
 * salon, les contrôles tournent quand même et leurs rapports restent dans les logs.
 * `fin` : la fin de la synchronisation elle-même.
 */
export async function conclureLaNuit(prisma: PrismaClient, nuit: Nuit, { fin, aLaUne }: { fin: Date; aLaUne: string[] | null }): Promise<void> {
  try {
    const webhook = webhookDuBilan();
    let metadata: Prisma.InputJsonObject = { envoye: false };
    if (enProduction(process.env)) {
      // L'un après l'autre : tous deux lisent la base entière.
      const qualite = await controlerLaQualite(prisma);
      const resumes = await controlerLesResumes(prisma);
      const bilan = await composerBilan(prisma, { ...nuit, fin, qualite, resumes, aLaUne, erreurs: erreursJournalisees() });
      const envoye = webhook ? await envoyerDiscord(webhook, messageDuBilan(bilan)) : false;
      metadata = { envoye, qualite: qualite as unknown as Prisma.InputJsonObject, resumes: resumes as unknown as Prisma.InputJsonObject };
    }
    if (nuit.id) await prisma.syncLog.update({ where: { id: nuit.id }, data: { statut: 'completed', completedAt: new Date(), metadata } });
  } catch (error) {
    logger.warn({ error: errorMessage(error) }, 'Bilan de nuit non envoyé');
  }
}

/** La synchronisation a levé une exception : le dire tout de suite, base joignable ou non. */
export async function signalerLEchec(prisma: PrismaClient, nuit: Nuit, erreur: string): Promise<void> {
  const webhook = webhookDuBilan();
  const envoye = webhook ? await envoyerDiscord(webhook, messageDEchec(nuit.debut, erreur)) : false;
  if (!nuit.id) return;
  try {
    await prisma.syncLog.update({ where: { id: nuit.id }, data: { statut: 'failed', completedAt: new Date(), error: erreur, metadata: { envoye } } });
  } catch (error) {
    logger.warn({ error: errorMessage(error) }, 'Bilan de nuit : échec non enregistré');
  }
}

/** Ce qui cloche dans la nuit écoulée, ou `null`. `ligne` : la ligne à marquer pour n'alerter qu'une fois. */
export async function chercherUneAnomalie(prisma: PrismaClient, maintenant: Date): Promise<{ anomalie: Anomalie; ligne: string | null } | null> {
  const debutDeNuit = new Date(maintenant);
  debutDeNuit.setUTCHours(DEBUT_DE_NUIT_UTC, 0, 0, 0);

  const nuit = await prisma.syncLog.findFirst({
    where: { ...LIGNE, startedAt: { gte: debutDeNuit } },
    orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
    select: { id: true, statut: true, startedAt: true, metadata: true },
  });
  if (nuit) {
    const dejaDit = (nuit.metadata as { alerte?: boolean } | null)?.alerte === true;
    const tropLongue = maintenant.getTime() - nuit.startedAt.getTime() >= NUIT_TROP_LONGUE_MS;
    return nuit.statut === 'started' && tropLongue && !dejaDit ? { anomalie: { type: 'pas_finie', debut: nuit.startedAt }, ligne: nuit.id } : null;
  }
  if (maintenant.getUTCHours() < DEPART_CERTAIN_UTC) return null;
  // Le passage de journée n'écrit pas dans sync_logs : une ligne du jour suffit à dire que la nuit est partie.
  const partie = await prisma.syncLog.findFirst({ where: { startedAt: { gte: debutDeNuit } }, select: { id: true } });
  return partie ? null : { anomalie: { type: 'pas_partie' }, ligne: null };
}

/** Passage de journée : prévient, une seule fois, si la nuit n'est pas partie ou n'a pas rendu son bilan. */
export async function surveillerLaNuit(prisma: PrismaClient, maintenant = new Date()): Promise<void> {
  const webhook = webhookDuBilan();
  if (!webhook) return;
  try {
    const trouvee = await chercherUneAnomalie(prisma, maintenant);
    if (!trouvee) return;
    const { anomalie, ligne } = trouvee;
    logger.error({ anomalie: anomalie.type }, 'Synchronisation de nuit absente ou inachevée');
    // Sans message reçu, on ne marque rien : le passage suivant réessaie.
    if (!(await envoyerDiscord(webhook, messageDAnomalie(anomalie, maintenant)))) return;
    if (ligne) await prisma.syncLog.update({ where: { id: ligne }, data: { metadata: { alerte: true } } });
    else await prisma.syncLog.create({ data: { ...LIGNE, type: 'full', statut: 'failed', startedAt: maintenant, completedAt: maintenant, error: 'Synchronisation de nuit non partie', metadata: { alerte: true } } });
  } catch (error) {
    const erreur = errorMessage(error);
    logger.error({ error: erreur }, 'Surveillance de la nuit en échec');
    await envoyerDiscord(webhook, messageDAnomalie({ type: 'base_injoignable', erreur }, maintenant));
  }
}

/** Bornes du dernier passage enregistré, pour le relire à la main. */
export async function dernierPassage(prisma: PrismaClient): Promise<{ debut: Date; fin: Date } | null> {
  const derniere = await prisma.syncLog.findFirst({
    where: { NOT: LIGNE },
    orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
    select: { startedAt: true, completedAt: true },
  });
  if (!derniere) return null;
  const premiere = await prisma.syncLog.findFirst({
    where: { NOT: LIGNE, startedAt: { gte: new Date(derniere.startedAt.getTime() - RELANCE_MS) } },
    orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
    select: { startedAt: true },
  });
  return { debut: premiere!.startedAt, fin: derniere.completedAt ?? derniere.startedAt };
}
