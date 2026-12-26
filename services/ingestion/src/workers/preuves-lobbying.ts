// =============================================================================
// Worker : d'où vient le texte d'un amendement
// =============================================================================
//
// Trois faits, jamais une déduction : l'auteur cite une organisation dans son
// exposé (`amendements_sources`) ; un amendement de même texte en cite une
// (`amendements_jumeaux`) ; une déclaration HATVP et l'amendement partagent un
// passage (`concordances`, relues une à une).
//
// Un lien ne s'efface pas, il se retire : à la main sur demande de
// rectification, ou parce que la phrase ou le passage n'est plus dans le texte.
// Ce second cas est réversible, le premier ne l'est qu'à la main.
// =============================================================================

import { Prisma, PrismaClient } from '@prisma/client';
import corrections from '../sources/lobbying-preuves/corrections.json';
import { corriger, morceauPrincipal, type Livraison } from '../sources/lobbying-preuves/livraison';
import { logger } from '../utils/logger';
import { contientPassage } from '../utils/passage';
import { differencier, tranches } from '../utils/synchro-differentielle';

let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

export const METHODES = { sources: 'citations-v1', jumeaux: 'jumeaux-v1', concordances: 'mots8-hatvp-v1' } as const;

/** Retrait automatique : la phrase ou le passage n'est plus dans le texte. */
export const TEXTE_CHANGE = 'texte_change';
/** Retrait automatique : le recalcul de nuit ne donne plus ce lien (`citations-amendements.ts`). */
export const PLUS_RECONNU = 'plus_reconnu';
/** Toute autre raison est donnée à la main et ne se lève qu'à la main. */
export const RETRAITS_AUTOMATIQUES: readonly string[] = [TEXTE_CHANGE, PLUS_RECONNU];
/** Jamais publiée encore : citation à risque, qui attend l'avis de Mistral (`garde-fou-citations.ts`). */
export const A_VERIFIER = 'a_verifier';
/** Jamais publiée encore : Mistral a une objection, la relecture tranche (`relecture-citations.ts`). */
export const A_RELIRE = 'a_relire';
export const ATTENTES: readonly string[] = [A_VERIFIER, A_RELIRE];

const TAILLE_LOT = 1000;
/** Au-delà, ce n'est plus la même base : rien n'est écrit. */
const PART_INTROUVABLE_MAX = 0.05;

export interface Compte {
  attendus: number;
  crees: number;
  modifies: number;
  inchanges: number;
  /** En base, mais plus dans la livraison : signalés, jamais touchés. */
  absents: number;
}

export interface BilanImport {
  acteurs: Compte;
  ecritures: Compte;
  sources: Compte;
  jumeaux: Compte;
  concordances: Compte;
  /** Ce qui n'a pas été écrit, et pourquoi. Vide quand tout est entré. */
  ecarts: Record<'organisationsInconnues' | 'amendementsInconnus' | 'fichesInconnues' | 'antennesSansNom' | 'fichesDUneAutreOrganisation', string[]>;
}

/** Importe une livraison par différence. `dryRun` : compte sans écrire. */
export async function importerPreuves(livraison: Livraison, options: { dryRun?: boolean } = {}): Promise<BilanImport> {
  const { jumeaux, concordances } = livraison;
  const { acteurs, sources, antennesSansNom } = corriger(livraison, corrections);
  const ecarts: BilanImport['ecarts'] = {
    organisationsInconnues: [],
    amendementsInconnus: [],
    fichesInconnues: [],
    antennesSansNom,
    fichesDUneAutreOrganisation: [],
  };

  const uids = [...new Set([...sources, ...concordances].map((l) => l.uid).concat(jumeaux.flatMap((j) => [j.uid, j.uidSource])))];
  const amendements = new Map<string, string>();
  for (const lot of tranches(uids, 5000)) {
    for (const a of await db().amendement.findMany({ where: { uid: { in: lot } }, select: { id: true, uid: true } })) amendements.set(a.uid, a.id);
  }
  ecarts.amendementsInconnus = uids.filter((u) => !amendements.has(u));

  const identifiants = acteurs.flatMap((a) => a.identifiantNational ?? []);
  const organisations = new Map(
    (await db().lobbyiste.findMany({ where: { identifiantNational: { in: identifiants } }, select: { id: true, identifiantNational: true } })).map((l) => [l.identifiantNational, l.id]),
  );
  ecarts.organisationsInconnues = identifiants.filter((i) => !organisations.has(i));

  const idsDeFiche = [...new Set(concordances.map((c) => c.fiche))];
  const fiches = new Map(
    (
      await db().activiteLobby.findMany({
        where: { id: { in: idsDeFiche } },
        select: { id: true, objet: true, observation: true, lobbyiste: { select: { identifiantNational: true } } },
      })
    ).map((f) => [f.id, f]),
  );
  ecarts.fichesInconnues = idsDeFiche.filter((f) => !fiches.has(f));
  ecarts.fichesDUneAutreOrganisation = [
    ...new Set(concordances.filter((c) => fiches.has(c.fiche) && fiches.get(c.fiche)!.lobbyiste.identifiantNational !== c.identifiantNational).map((c) => c.fiche)),
  ];

  for (const [quoi, manquants, total] of [
    ['amendements', ecarts.amendementsInconnus.length, uids.length],
    ['organisations', ecarts.organisationsInconnues.length, identifiants.length],
    ['fiches', ecarts.fichesInconnues.length, idsDeFiche.length],
  ] as const) {
    if (manquants > total * PART_INTROUVABLE_MAX) throw new Error(`Import refusé : ${manquants} ${quoi} introuvables sur ${total}`);
  }

  const acteursVoulus = acteurs.map((a) => ({
    id: a.slug,
    nom: a.nom,
    identifiantNational: a.identifiantNational,
    lobbyisteId: organisations.get(a.identifiantNational) ?? null,
  }));
  const ecrituresVoulues = acteurs.flatMap((a) => a.ecritures.map((texte) => ({ texte, acteurId: a.slug })));
  const nomDe = new Map(acteurs.map((a) => [a.slug, a.nom]));
  const orphelines = sources.filter((s) => !nomDe.has(s.acteur));
  if (orphelines[0]) throw new Error(`Import refusé : acteurs absents d'acteurs.json (${orphelines[0].acteur}…)`);

  const sourcesVoulues = sources.flatMap((s) => {
    const amendementId = amendements.get(s.uid);
    return amendementId ? [{ amendementId, acteurId: s.acteur, relation: s.relation as string, phrase: s.phrase, nomTelQuel: s.nomTelQuel, methode: METHODES.sources as string }] : [];
  });
  const jumeauxVoulus = jumeaux.flatMap((j) => {
    const [amendementId, citantId] = [amendements.get(j.uid), amendements.get(j.uidSource)];
    return amendementId && citantId ? [{ amendementId, citantId, niveau: j.niveau as string, recouvrement: j.recouvrement, methode: METHODES.jumeaux as string }] : [];
  });
  const concordancesVoulues = concordances.flatMap((c) => {
    const [amendementId, fiche] = [amendements.get(c.uid), fiches.get(c.fiche)];
    if (!amendementId || !fiche) return [];
    const passageHatvp = morceauPrincipal(c.passageHatvp);
    // Le champ est relu dans la fiche : il change quand on ne garde qu'un morceau.
    const autre = c.champHatvp === 'objet' ? 'observation' : 'objet';
    const champHatvp = !contientPassage(fiche[c.champHatvp], passageHatvp) && contientPassage(fiche[autre], passageHatvp) ? autre : c.champHatvp;
    return [
      {
        activiteId: c.fiche,
        amendementId,
        champHatvp: champHatvp as string,
        passageHatvp,
        champAmendement: c.champAmendement as string,
        passageAmendement: morceauPrincipal(c.passageAmendement),
        motsPropres: c.motsPropres,
        nbOrganisations: c.nbOrganisations,
        sens: c.sens as string | null,
        relecture: c.relecture as string | null,
        methode: METHODES.concordances as string,
      },
    ];
  });

  // Seules les lignes nouvelles ou modifiées sont écrites. Un retrait
  // (`retireLe`) n'est ni comparé ni levé : un import ne republie rien.
  const dActeurs = differencier(await db().acteurCite.findMany(), acteursVoulus, { existant: (e) => e.id, voulu: (v) => v.id }, ['nom', 'identifiantNational', 'lobbyisteId']);
  const dEcritures = differencier(await db().ecritureActeur.findMany(), ecrituresVoulues, { existant: (e) => e.texte, voulu: (v) => v.texte }, ['acteurId']);
  const dSources = differencier(
    await db().amendementSource.findMany(),
    sourcesVoulues,
    { existant: (e) => `${e.amendementId}|${e.acteurId}`, voulu: (v) => `${v.amendementId}|${v.acteurId}` },
    ['relation', 'phrase', 'nomTelQuel', 'methode'],
  );
  const dJumeaux = differencier(
    await db().amendementJumeau.findMany(),
    jumeauxVoulus,
    { existant: (e) => `${e.amendementId}|${e.citantId}`, voulu: (v) => `${v.amendementId}|${v.citantId}` },
    ['niveau', 'recouvrement', 'methode'],
  );
  // Un couple relu depuis par `importer-relecture-concordances` garde son nouveau verdict.
  const enBase = await db().concordance.findMany();
  const reprises = new Set(enBase.filter((c) => c.methode !== METHODES.concordances).map((c) => `${c.activiteId}|${c.amendementId}`));
  const dConcordances = differencier(
    enBase.filter((c) => c.methode === METHODES.concordances),
    concordancesVoulues.filter((c) => !reprises.has(`${c.activiteId}|${c.amendementId}`)),
    { existant: (e) => `${e.activiteId}|${e.amendementId}`, voulu: (v) => `${v.activiteId}|${v.amendementId}` },
    ['champHatvp', 'passageHatvp', 'champAmendement', 'passageAmendement', 'motsPropres', 'nbOrganisations', 'sens', 'relecture', 'methode'],
  );

  if (!options.dryRun) {
    await db().$transaction(
      async (tx) => {
        for (const lot of tranches(dActeurs.aCreer, TAILLE_LOT)) await tx.acteurCite.createMany({ data: lot });
        for (const { existant, voulu } of dActeurs.aModifier) await tx.acteurCite.update({ where: { id: existant.id }, data: voulu });
        for (const lot of tranches(dEcritures.aCreer, TAILLE_LOT)) await tx.ecritureActeur.createMany({ data: lot });
        for (const { voulu } of dEcritures.aModifier) await tx.ecritureActeur.update({ where: { texte: voulu.texte }, data: voulu });
        for (const lot of tranches(dSources.aCreer, TAILLE_LOT)) await tx.amendementSource.createMany({ data: lot });
        for (const { existant, voulu } of dSources.aModifier) await tx.amendementSource.update({ where: { id: existant.id }, data: voulu });
        for (const lot of tranches(dJumeaux.aCreer, TAILLE_LOT)) await tx.amendementJumeau.createMany({ data: lot });
        for (const { existant, voulu } of dJumeaux.aModifier) await tx.amendementJumeau.update({ where: { id: existant.id }, data: voulu });
        for (const lot of tranches(dConcordances.aCreer, TAILLE_LOT)) await tx.concordance.createMany({ data: lot });
        for (const { existant, voulu } of dConcordances.aModifier) await tx.concordance.update({ where: { id: existant.id }, data: voulu });
      },
      { timeout: 300_000, maxWait: 10_000 },
    );
  }

  const compte = (attendus: number, d: { aCreer: unknown[]; aModifier: unknown[]; aSupprimer: unknown[]; inchanges: number }): Compte => ({
    attendus,
    crees: d.aCreer.length,
    modifies: d.aModifier.length,
    inchanges: d.inchanges,
    absents: d.aSupprimer.length,
  });
  const bilan: BilanImport = {
    acteurs: compte(acteurs.length, dActeurs),
    ecritures: compte(ecrituresVoulues.length, dEcritures),
    sources: compte(sources.length, dSources),
    jumeaux: compte(jumeaux.length, dJumeaux),
    concordances: compte(concordances.length, dConcordances),
    ecarts,
  };
  logger.info({ ...bilan, dryRun: options.dryRun ?? false }, 'Preuves lobbying : import');
  return bilan;
}

export interface BilanVerification {
  sources: { verifiees: number; retirees: number; retablies: number };
  concordances: { verifiees: number; retirees: number; retablies: number };
}

/**
 * Chaque phrase citée est-elle toujours dans l'exposé, chaque passage commun
 * toujours des deux côtés ? Sinon le lien se retire, et revient si le texte
 * revient. Une fiche que la HATVP retire du répertoire garde son texte dans
 * CLAIR : sa concordance reste, avec la mention du retrait.
 */
export async function verifierPreuves(): Promise<BilanVerification> {
  // Un retrait à la main n'est pas relu : il ne se lève pas seul.
  const aVerifier = { OR: [{ motifRetrait: null }, { motifRetrait: TEXTE_CHANGE }] };
  const bilan: BilanVerification = { sources: { verifiees: 0, retirees: 0, retablies: 0 }, concordances: { verifiees: 0, retirees: 0, retablies: 0 } };

  const trier = (lignes: { id: string; retireLe: Date | null; tient: boolean }[], b: BilanVerification['sources']) => {
    const aRetirer = lignes.filter((l) => !l.tient && !l.retireLe).map((l) => l.id);
    const aRetablir = lignes.filter((l) => l.tient && l.retireLe).map((l) => l.id);
    b.verifiees += lignes.length;
    b.retirees += aRetirer.length;
    b.retablies += aRetablir.length;
    return { aRetirer, aRetablir };
  };
  const retrait = { retireLe: new Date(), motifRetrait: TEXTE_CHANGE };
  const retour = { retireLe: null, motifRetrait: null };

  const sources = await db().amendementSource.findMany({ where: aVerifier, select: { id: true }, orderBy: { id: 'asc' } });
  for (const lot of tranches(sources, 2000)) {
    const lignes = await db().amendementSource.findMany({
      where: { id: { in: lot.map((s) => s.id) } },
      select: { id: true, phrase: true, retireLe: true, amendement: { select: { exposeSommaire: true } } },
    });
    const { aRetirer, aRetablir } = trier(lignes.map((s) => ({ ...s, tient: contientPassage(s.amendement.exposeSommaire, s.phrase) })), bilan.sources);
    if (aRetirer.length > 0) await db().amendementSource.updateMany({ where: { id: { in: aRetirer } }, data: retrait });
    if (aRetablir.length > 0) await db().amendementSource.updateMany({ where: { id: { in: aRetablir } }, data: retour });
  }

  const concordances = await db().concordance.findMany({
    where: { ...aVerifier, sens: 'meme' },
    select: {
      id: true,
      retireLe: true,
      champHatvp: true,
      passageHatvp: true,
      champAmendement: true,
      passageAmendement: true,
      activite: { select: { objet: true, observation: true } },
      amendement: { select: { exposeSommaire: true, dispositif: true } },
    },
  });
  const { aRetirer, aRetablir } = trier(
    concordances.map((c) => ({
      id: c.id,
      retireLe: c.retireLe,
      tient:
        contientPassage(c.champHatvp === 'objet' ? c.activite.objet : c.activite.observation, c.passageHatvp) &&
        contientPassage(c.champAmendement === 'expose' ? c.amendement.exposeSommaire : c.amendement.dispositif, c.passageAmendement),
    })),
    bilan.concordances,
  );
  if (aRetirer.length > 0) await db().concordance.updateMany({ where: { id: { in: aRetirer } }, data: retrait });
  if (aRetablir.length > 0) await db().concordance.updateMany({ where: { id: { in: aRetablir } }, data: retour });

  logger.info(bilan, 'Preuves lobbying : vérification');
  return bilan;
}

export interface CibleDuRetrait {
  type: 'acteur' | 'source' | 'jumeau' | 'concordance';
  /** Uid de l'amendement : le lien, ou tous ceux du type demandé. */
  amendement?: string;
  /** Slug de l'acteur cité. Seul, avec le type « acteur » : toutes ses mentions. */
  acteur?: string;
  /** Fiche d'activité HATVP (concordances). */
  fiche?: string;
}

/**
 * Retire un lien, ou toutes les mentions d'un acteur, sans déploiement (droit de
 * rectification). L'API lit ces tables à chaque requête, hors du cache Redis.
 */
export async function depublierPreuve(cible: CibleDuRetrait, motif: string | null): Promise<number> {
  if (motif !== null && [...RETRAITS_AUTOMATIQUES, ...ATTENTES].includes(motif)) throw new Error(`« ${motif} » est réservé au retrait automatique, qui se lève seul`);
  const data = motif === null ? { retireLe: null, motifRetrait: null } : { retireLe: new Date(), motifRetrait: motif };
  const amendement: Prisma.AmendementWhereInput | undefined = cible.amendement ? { uid: cible.amendement } : undefined;
  let count: number;
  switch (cible.type) {
    case 'acteur':
      if (!cible.acteur || amendement || cible.fiche) throw new Error('Un acteur se désigne par son seul identifiant');
      ({ count } = await db().acteurCite.updateMany({ where: { id: cible.acteur }, data }));
      break;
    case 'source':
      if (!amendement || cible.fiche) throw new Error("Une source se désigne par l'amendement qui la cite");
      ({ count } = await db().amendementSource.updateMany({ where: { amendement, acteurId: cible.acteur }, data }));
      break;
    case 'jumeau':
      if (!amendement || cible.acteur || cible.fiche) throw new Error("Un jumeau se désigne par l'amendement qui l'affiche");
      ({ count } = await db().amendementJumeau.updateMany({ where: { amendement }, data }));
      break;
    case 'concordance':
      if ((!amendement && !cible.fiche) || cible.acteur) throw new Error("Une concordance se désigne par l'amendement, la fiche HATVP, ou les deux");
      ({ count } = await db().concordance.updateMany({ where: { amendement, activiteId: cible.fiche }, data }));
      break;
  }
  if (count === 0) throw new Error('Rien ne correspond : aucun lien modifié');
  logger.info({ ...cible, motif, count }, motif === null ? 'Preuve lobbying republiée' : 'Preuve lobbying dépubliée');
  return count;
}
