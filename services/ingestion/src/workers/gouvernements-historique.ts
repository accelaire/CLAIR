// =============================================================================
// Worker — Historique des gouvernements (1959-2007), chargé une fois
// =============================================================================
//
// Charge le fichier du dépôt (`sources/gouvernements-historiques/`) dans les
// tables des gouvernements, lancé à la main (`sync-gouvernements-historique`) :
// une fois au déploiement, puis seulement après une correction du fichier.
// Jamais la nuit : l'historique est figé (SPEC-HISTORIQUE-GOUVERNEMENTS.md, D2).
//
// Périmètre exclusif : les lignes `HIST-…` (frontiere.ts). La synchro de nuit
// ne les touche pas ; ce worker ne touche à rien d'autre. Les 36 personnes
// d'avant 2007 déjà membres par l'AMO30 (Alain Juppé) gardent leur ligne, écrite
// par la nuit : leurs postes historiques s'y rattachent, la ligne n'est jamais
// modifiée ici.
//
// Garde-fous, avant toute écriture :
// - le fichier est validé en entier (`validerHistorique`) : un fichier vide ou
//   tronqué est refusé ;
// - chaque personne de l'AMO30 citée doit exister : sinon la nuit n'est pas
//   encore passée, rien n'est écrit ;
// - au-delà de SUPPRESSIONS_MAX lignes historiques à supprimer, refus, sauf
//   `autoriserSuppressions` : une correction ordinaire en supprime peu ;
// - une seule transaction, tout ou rien ; `dryRun` la calcule puis l'annule.
//
// Rattachement aux fiches (D9) : règle 3 de la synchro de nuit (même nom, même
// prénom, même date de naissance, un seul candidat de chaque côté), étendue à
// tous les membres d'avant 2007, sénateurs ou non. Calculé à chaque chargement,
// figé entre deux. Une fiche déjà tenue par un membre de l'AMO30 n'est pas
// donnée une seconde fois.
// =============================================================================

import { Prisma, PrismaClient } from '@prisma/client';
import { normaliserNom } from '../sources/assemblee-nationale/gouvernements-client';
import { domaineDuPortefeuille } from '../sources/assemblee-nationale/domaines-ministeriels';
import { estHistorique, PREFIXE_HISTORIQUE } from '../sources/gouvernements-historiques/frontiere';
import {
  historiqueEmbarque,
  PREUVES_SURES,
  validerHistorique,
  type DonneesHistoriques,
  type PersonneHistorique,
} from '../sources/gouvernements-historiques/historique';
import { differencier } from '../utils/synchro-differentielle';
import { logger } from '../utils/logger';
import {
  CHAMPS_GOUVERNEMENT,
  CHAMPS_MEMBRE,
  CHAMPS_POSTE,
  CHAMPS_PRESIDENCE,
  chargerFiches,
  DELAI_TRANSACTION,
  jour,
  numerosGouvernements,
  selection,
  slugGouvernement,
  slugLibre,
  type Compteurs,
  type FicheCandidate,
} from './gouvernements';

/** Au-delà, une suppression de lignes historiques est refusée sans `autoriserSuppressions`. */
export const SUPPRESSIONS_MAX = 20;

const CHAMPS_PRESIDENCE_HISTORIQUE = [...CHAMPS_PRESIDENCE, 'interim'] as const;

export interface OptionsHistorique {
  dryRun?: boolean;
  autoriserSuppressions?: boolean;
}

export interface RapportHistorique {
  gouvernements: Compteurs;
  membres: Compteurs;
  postes: Compteurs;
  presidences: Compteurs;
  /** Membres d'avant 2007 rattachés à une fiche (règle 3) */
  rattaches: number;
  ambiguites: string[];
  dryRun: boolean;
}

class Annulation extends Error {
  constructor(readonly rapport: RapportHistorique) {
    super('dry-run');
  }
}

function slugifier(s: string): string {
  return normaliserNom(s).replace(/ /g, '-');
}

/**
 * Règle 3 du rattachement, pour les personnes de l'historique : même nom, même
 * prénom, même date de naissance, une seule fiche et une seule personne à cet
 * état civil, fiche libre. Sans date de naissance, pas de rattachement.
 */
export function lierFichesHistoriques(
  personnes: ReadonlyArray<Pick<PersonneHistorique, 'id' | 'prenom' | 'nom' | 'dateNaissance'>>,
  fiches: readonly FicheCandidate[],
  tenues: ReadonlySet<string>,
): { liens: Map<string, string>; ambiguites: string[] } {
  const cle = (nom: string, prenom: string, naissance: string | null) =>
    naissance ? `${normaliserNom(nom)}|${normaliserNom(prenom)}|${naissance}` : null;
  const fichesParCle = new Map<string, string[]>();
  for (const f of fiches) {
    const k = cle(f.nom, f.prenom, f.dateNaissance);
    if (k) fichesParCle.set(k, [...(fichesParCle.get(k) ?? []), f.id]);
  }
  const personnesParCle = new Map<string, number>();
  for (const p of personnes) {
    const k = cle(p.nom, p.prenom, p.dateNaissance);
    if (k) personnesParCle.set(k, (personnesParCle.get(k) ?? 0) + 1);
  }
  const liens = new Map<string, string>();
  const ambiguites: string[] = [];
  for (const p of personnes) {
    const k = cle(p.nom, p.prenom, p.dateNaissance);
    if (!k) continue;
    const candidates = fichesParCle.get(k) ?? [];
    if (candidates.length === 0) continue;
    if (candidates.length > 1 || personnesParCle.get(k) !== 1) {
      ambiguites.push(`${p.id} (${p.prenom} ${p.nom}) : ${candidates.length} fiches, ${personnesParCle.get(k)} personnes au même état civil`);
      continue;
    }
    if (tenues.has(candidates[0]!)) {
      ambiguites.push(`${p.id} (${p.prenom} ${p.nom}) : fiche ${candidates[0]} déjà tenue par un membre de l'AMO30`);
      continue;
    }
    liens.set(p.id, candidates[0]!);
  }
  return { liens, ambiguites };
}

const zero = (): Compteurs => ({ crees: 0, modifies: 0, supprimes: 0 });

export async function syncGouvernementsHistorique(
  prisma: PrismaClient,
  options: OptionsHistorique = {},
  donnees: DonneesHistoriques = historiqueEmbarque(),
): Promise<RapportHistorique> {
  const erreurs = validerHistorique(donnees, domaineDuPortefeuille);
  if (erreurs.length > 0) {
    throw new Error(`Historique des gouvernements refusé (${erreurs.length} défauts) : ${erreurs.slice(0, 10).join(' ; ')}`);
  }

  // Les personnes de l'AMO30 citées doivent exister : leur ligne vient de la nuit.
  const amo30 = donnees.personnes.filter((p) => p.amo30).map((p) => p.id);
  const presents = await prisma.membreGouvernement.findMany({ where: { acteurUid: { in: amo30 } }, select: { acteurUid: true } });
  const manquants = amo30.filter((id) => !presents.some((m) => m.acteurUid === id));
  if (manquants.length > 0) {
    throw new Error(`Historique refusé : ${manquants.length} membres de l'AMO30 absents (${manquants.slice(0, 5).join(', ')}) ; lancer d'abord sync-gouvernements`);
  }

  // Fiches : celles que tiennent déjà les membres de l'AMO30 ne sont pas données.
  const { fiches } = await chargerFiches();
  const tenues = new Set(
    (
      await prisma.membreGouvernement.findMany({
        where: { acteurUid: { not: { startsWith: PREFIXE_HISTORIQUE } }, parlementaireId: { not: null } },
        select: { parlementaireId: true },
      })
    ).map((m) => m.parlementaireId!),
  );
  const historiques = donnees.personnes.filter((p) => !p.amo30);
  // Les présidents qui n'ont pas été membres (de Gaulle, Poher, Mitterrand) sont rattachés par la même règle.
  const presidentsSeuls = donnees.presidences
    .filter((p) => !p.personne)
    .map((p) => ({ id: p.uid, prenom: p.prenom, nom: p.nom, dateNaissance: p.dateNaissance }));
  const presidentsUniques = [...new Map(presidentsSeuls.map((p) => [`${normaliserNom(p.prenom)}|${normaliserNom(p.nom)}`, p])).values()];
  const { liens, ambiguites } = lierFichesHistoriques([...historiques, ...presidentsUniques], fiches, tenues);
  const lienPresident = (p: (typeof donnees.presidences)[number]): string | null => {
    if (p.personne) return null; // rattaché par son poste de membre
    const unique = presidentsUniques.find((u) => normaliserNom(u.prenom) === normaliserNom(p.prenom) && normaliserNom(u.nom) === normaliserNom(p.nom));
    return unique ? (liens.get(unique.id) ?? null) : null;
  };

  try {
    return await prisma.$transaction(
      async (tx) => {
        const rapport = await ecrire(tx, donnees, liens, lienPresident, options);
        rapport.rattaches = historiques.filter((p) => liens.has(p.id)).length;
        rapport.ambiguites = ambiguites;
        if (options.dryRun) throw new Annulation(rapport);
        return rapport;
      },
      { timeout: DELAI_TRANSACTION, maxWait: 10_000 },
    );
  } catch (e) {
    if (e instanceof Annulation) return e.rapport;
    throw e;
  }
}

async function ecrire(
  tx: Prisma.TransactionClient,
  d: DonneesHistoriques,
  liens: ReadonlyMap<string, string>,
  lienPresident: (p: DonneesHistoriques['presidences'][number]) => string | null,
  options: OptionsHistorique,
): Promise<RapportHistorique> {
  const rapport: RapportHistorique = {
    gouvernements: zero(), membres: zero(), postes: zero(), presidences: zero(),
    rattaches: 0, ambiguites: [], dryRun: !!options.dryRun,
  };
  const historique = { startsWith: PREFIXE_HISTORIQUE };

  // --- Lignes voulues -------------------------------------------------------
  const numeros = numerosGouvernements(
    d.gouvernements.map((g) => ({ uid: g.uid, libelleSource: g.libelleSource, dateDebut: g.dateDebut, dateFin: g.dateFin })),
    d.postes.map((p) => ({
      uid: p.uid, gouvernementUid: p.gouvernement, acteurUid: p.personne, organeUid: p.organe, qualite: p.qualite,
      qualiteAccordee: p.qualiteAccordee, rangProtocolaire: p.rangProtocolaire, intitule: p.intitule,
      intituleCourt: p.intituleCourt, intituleComplement: p.intituleComplement, dateDebut: p.dateDebut,
      dateFin: p.dateFin, datePublication: null,
    })),
  );
  const gouvernementsVoulus = d.gouvernements.map((g) => ({
    uid: g.uid,
    libelleSource: g.libelleSource,
    numero: numeros.get(g.uid)!,
    dateDebut: jour(g.dateDebut),
    dateFin: jour(g.dateFin),
  }));
  const personnesHistoriques = d.personnes.filter((p) => !p.amo30);
  const membresVoulus = personnesHistoriques.map((p) => ({
    acteurUid: p.id,
    civilite: p.civilite,
    prenom: p.prenom,
    nom: p.nom,
    dateNaissance: p.dateNaissance ? jour(p.dateNaissance) : null,
    parlementaireId: liens.get(p.id) ?? null,
    liaison: liens.has(p.id) ? 'etat_civil' : null,
  }));
  // Seule une personne retenue sur une preuve sûre est reprise par la recherche de photo.
  const wikidata = new Map(personnesHistoriques.map((p) => [p.id, p.preuveWikidata && PREUVES_SURES.has(p.preuveWikidata) ? p.wikidata : null]));

  // --- Différences, calculées avant toute écriture ---------------------------
  const postesExistants = await tx.posteMinisteriel.findMany({ where: { uid: historique }, select: { id: true, uid: true, ...selection(CHAMPS_POSTE) } });
  const membresExistants = await tx.membreGouvernement.findMany({
    where: { acteurUid: historique },
    select: { id: true, acteurUid: true, slug: true, ...selection(CHAMPS_MEMBRE) },
  });
  const gouvernementsExistants = await tx.gouvernement.findMany({
    where: { uid: historique },
    select: { id: true, uid: true, slug: true, ...selection(CHAMPS_GOUVERNEMENT) },
  });
  const presidencesExistantes = await tx.presidence.findMany({
    where: { uid: historique },
    select: { id: true, uid: true, ...selection(CHAMPS_PRESIDENCE_HISTORIQUE) },
  });
  const dm = differencier(membresExistants, membresVoulus, { existant: (e) => e.acteurUid, voulu: (v) => v.acteurUid }, CHAMPS_MEMBRE);
  const dg = differencier(gouvernementsExistants, gouvernementsVoulus, { existant: (e) => e.uid, voulu: (v) => v.uid }, CHAMPS_GOUVERNEMENT);
  const postesVoulusUids = new Set(d.postes.map((p) => p.uid));
  const postesAbsents = postesExistants.filter((p) => !postesVoulusUids.has(p.uid));
  const presidencesVoulues = d.presidences.map((p) => {
    const parlementaireId = lienPresident(p);
    return {
      uid: p.uid,
      civilite: p.civilite,
      prenom: p.prenom,
      nom: p.nom,
      dateDebut: jour(p.dateDebut),
      dateFin: jour(p.dateFin),
      acteurUid: p.personne,
      // Un président membre est rattaché comme membre ; sinon par la règle 3.
      parlementaireId: p.personne ? (liens.get(p.personne) ?? null) : parlementaireId,
      liaison: (p.personne ? liens.get(p.personne) : parlementaireId) ? 'etat_civil' : null,
      interim: p.interim,
    };
  });
  const dpr = differencier(presidencesExistantes, presidencesVoulues, { existant: (e) => e.uid, voulu: (v) => v.uid }, CHAMPS_PRESIDENCE_HISTORIQUE);

  const suppressions = postesAbsents.length + dm.aSupprimer.length + dg.aSupprimer.length + dpr.aSupprimer.length;
  if (suppressions > SUPPRESSIONS_MAX && !options.autoriserSuppressions) {
    throw new Error(
      `Historique : ${suppressions} lignes à supprimer (au plus ${SUPPRESSIONS_MAX} sans --autoriser-suppressions) ; ` +
        `${dg.aSupprimer.length} gouvernements, ${dm.aSupprimer.length} membres, ${postesAbsents.length} postes, ${dpr.aSupprimer.length} présidences`,
    );
  }

  // --- Postes absents, puis membres -------------------------------------------
  if (postesAbsents.length > 0) {
    await tx.posteMinisteriel.deleteMany({ where: { id: { in: postesAbsents.map((p) => p.id) } } });
    rapport.postes.supprimes = postesAbsents.length;
  }
  // `parlementaire_id` est unique : libérer d'abord les fiches qui changent de main.
  const liberes = [
    ...dm.aSupprimer.filter((e) => e.parlementaireId),
    ...dm.aModifier.filter(({ existant, voulu }) => existant.parlementaireId && existant.parlementaireId !== voulu.parlementaireId).map(({ existant }) => existant),
  ];
  if (liberes.length > 0) {
    await tx.membreGouvernement.updateMany({ where: { id: { in: liberes.map((e) => e.id) } }, data: { parlementaireId: null, liaison: null } });
  }
  if (dm.aSupprimer.length > 0) {
    await tx.membreGouvernement.deleteMany({ where: { id: { in: dm.aSupprimer.map((e) => e.id) } } });
    rapport.membres.supprimes = dm.aSupprimer.length;
  }
  for (const { existant, voulu } of dm.aModifier) {
    const { acteurUid: _cle, ...valeurs } = voulu;
    await tx.membreGouvernement.update({ where: { id: existant.id }, data: valeurs });
  }
  if (dm.aCreer.length > 0) {
    // Les slugs de l'AMO30 sont pris : un slug est unique dans toute la table.
    const slugs = new Set((await tx.membreGouvernement.findMany({ select: { slug: true } })).map((m) => m.slug));
    await tx.membreGouvernement.createMany({
      data: dm.aCreer.map((m) => ({
        ...m,
        // Personne retenue par la construction (rapprochement prouvé) : la recherche de photo ne la refait pas.
        wikidataId: wikidata.get(m.acteurUid) ?? null,
        slug: slugLibre(
          slugifier(`${m.prenom} ${m.nom}`),
          [...(m.dateNaissance ? [String(m.dateNaissance.getUTCFullYear())] : []), m.acteurUid.toLowerCase()],
          slugs,
        ),
      })),
    });
  }
  rapport.membres.crees = dm.aCreer.length;
  rapport.membres.modifies = dm.aModifier.length;

  // --- Gouvernements --------------------------------------------------------
  for (const { existant, voulu } of dg.aModifier) {
    const { uid: _cle, ...valeurs } = voulu;
    await tx.gouvernement.update({ where: { id: existant.id }, data: valeurs });
  }
  if (dg.aCreer.length > 0) {
    const slugs = new Set((await tx.gouvernement.findMany({ select: { slug: true } })).map((g) => g.slug));
    await tx.gouvernement.createMany({
      data: dg.aCreer.map((g) => ({ ...g, slug: slugLibre(slugGouvernement(g.libelleSource), [g.uid.toLowerCase()], slugs) })),
    });
  }
  rapport.gouvernements.crees = dg.aCreer.length;
  rapport.gouvernements.modifies = dg.aModifier.length;

  // --- Postes ---------------------------------------------------------------
  const idGouvernement = new Map((await tx.gouvernement.findMany({ where: { uid: historique }, select: { id: true, uid: true } })).map((g) => [g.uid, g.id]));
  const idMembre = new Map(
    (await tx.membreGouvernement.findMany({ where: { acteurUid: { in: [...new Set(d.postes.map((p) => p.personne))] } }, select: { id: true, acteurUid: true } })).map(
      (m) => [m.acteurUid, m.id],
    ),
  );
  const postesVoulus = d.postes.map((p) => ({
    uid: p.uid,
    gouvernementId: idGouvernement.get(p.gouvernement)!,
    membreId: idMembre.get(p.personne)!,
    organeUid: p.organe,
    qualite: p.qualite,
    qualiteAccordee: p.qualiteAccordee,
    rangProtocolaire: p.rangProtocolaire,
    intitule: p.intitule,
    intituleCourt: p.intituleCourt,
    intituleComplement: p.intituleComplement,
    domaine: domaineDuPortefeuille(p.intituleCourt, p.intitule),
    dateDebut: jour(p.dateDebut),
    dateFin: jour(p.dateFin),
    datePublication: null,
  }));
  const sansLigne = postesVoulus.filter((p) => !p.gouvernementId || !p.membreId);
  if (sansLigne.length > 0) throw new Error(`Historique : ${sansLigne.length} postes sans gouvernement ou sans membre (${sansLigne[0]!.uid})`);
  const postesRestants = postesExistants.filter((p) => postesVoulusUids.has(p.uid));
  const dp = differencier(postesRestants, postesVoulus, { existant: (e) => e.uid, voulu: (v) => v.uid }, CHAMPS_POSTE);
  for (const { existant, voulu } of dp.aModifier) {
    const { uid: _cle, ...valeurs } = voulu;
    await tx.posteMinisteriel.update({ where: { id: existant.id }, data: valeurs });
  }
  if (dp.aCreer.length > 0) await tx.posteMinisteriel.createMany({ data: dp.aCreer });
  rapport.postes.crees = dp.aCreer.length;
  rapport.postes.modifies = dp.aModifier.length;

  if (dg.aSupprimer.length > 0) {
    await tx.gouvernement.deleteMany({ where: { id: { in: dg.aSupprimer.map((g) => g.id) } } });
    rapport.gouvernements.supprimes = dg.aSupprimer.length;
  }

  // --- Présidences ----------------------------------------------------------
  if (dpr.aSupprimer.length > 0) await tx.presidence.deleteMany({ where: { id: { in: dpr.aSupprimer.map((p) => p.id) } } });
  for (const { existant, voulu } of dpr.aModifier) {
    const { uid: _cle, ...valeurs } = voulu;
    await tx.presidence.update({ where: { id: existant.id }, data: valeurs });
  }
  if (dpr.aCreer.length > 0) await tx.presidence.createMany({ data: dpr.aCreer });
  rapport.presidences = { crees: dpr.aCreer.length, modifies: dpr.aModifier.length, supprimes: dpr.aSupprimer.length };

  // Garde-fou final : rien n'a été écrit hors du périmètre.
  for (const uid of [...dg.aCreer.map((g) => g.uid), ...dp.aCreer.map((p) => p.uid), ...dpr.aCreer.map((p) => p.uid), ...dm.aCreer.map((m) => m.acteurUid)]) {
    if (!estHistorique(uid)) throw new Error(`Historique : ${uid} hors du périmètre ${PREFIXE_HISTORIQUE}`);
  }
  logger.info(rapport, options.dryRun ? 'Historique des gouvernements : différence calculée (dry-run, rien écrit)' : 'Historique des gouvernements chargé');
  return rapport;
}
