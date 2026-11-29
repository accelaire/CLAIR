// =============================================================================
// Ingestion des débats AN depuis les comptes rendus syceron
// =============================================================================

import { createHash } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';
import { errorMessage } from '../utils/errors';
import { TYPE_INTERRUPTION, typeSelonOrateur } from '../utils/interventions';
import { SyceronClient } from '../sources/assemblee-nationale/syceron-client';
import type { PriseDeParoleSyceron, SeanceSyceron } from '../sources/assemblee-nationale/syceron-parser';
import { ajouterIdentifiantsConserves } from './changement-chambre';
import {
  concordanceOrateur,
  ficheDansLaSeance,
  ficheRetenue,
  type NomPersonne,
  type PriseAttribuee,
} from '../utils/concordance-orateur';
import { differencier } from '../utils/synchro-differentielle';

const prisma = new PrismaClient();

const CHAMBRE = 'assemblee';

/** Longueur en deçà de laquelle une prise de parole n'apporte rien à lire. */
const LONGUEUR_MINIMALE = 15;

/** Marge laissée au remplacement d'une séance, connexion distante comprise. */
const DELAI_TRANSACTION = 120_000;

/** Attente maximale d'une connexion libre dans le pool avant d'abandonner. */
const DELAI_ATTENTE = 30_000;

/**
 * Âge, en jours, en deçà duquel une séance déjà en base est relue chaque nuit.
 *
 * Le compte rendu d'une séance paraît d'abord en version `provisoire`, souvent
 * tronquée, puis en version `complet` quelques jours plus tard. Une séance
 * n'était lue qu'une fois : celle qu'on avait prise provisoire le restait. Le
 * 9 octobre 2026, les 7 séances d'octobre ingérées ainsi manquaient de 797
 * prises de parole (43 sur 332 le 5 octobre, 319 sur 711 le 7). Au-delà de
 * cette fenêtre, le compte rendu est définitif et la séance n'est plus relue.
 */
export const RELECTURE_JOURS = 15;

const JOUR_MS = 24 * 60 * 60 * 1000;

export interface OptionsSyceron {
  legislature: number;
  maxSeances?: number;
  /** Archive déjà décompressée, pour les essais en local. */
  repertoireLocal?: string;
  /**
   * Relire les séances déjà en base et remplacer ce qu'elles y ont écrit.
   *
   * Nécessaire après un changement de lecture du compte rendu : les lignes
   * existantes portent l'ancienne interprétation, et `skipDuplicates` les
   * laisserait telles quelles. Le remplacement se fait séance par séance, dans
   * une transaction : à aucun moment la base ne se retrouve sans ses débats,
   * et une interruption ne coûte que la séance en cours.
   */
  reingerer?: boolean;
  /**
   * Ne relire que les séances dont `ordre_absolu_seance` ne suit pas le
   * document (`ordreDuDocument`), avec `reingerer` : la correction de leur
   * ordre, sans toucher aux autres (29/11/2026).
   */
  desordonnees?: boolean;
  /** Date de référence de la fenêtre de relecture ; maintenant par défaut. */
  maintenant?: Date;
}

export interface ResultatSyceron {
  /** Séances écrites : nouvelles, ou relues et remplacées. */
  seances: number;
  interventions: number;
  /** Séances déjà en base et hors de la fenêtre de relecture. */
  seancesIgnorees: number;
  /** Séances récentes relues pour voir si leur compte rendu a changé. */
  relues: number;
  /** Parmi les relues, celles dont le compte rendu avait changé. */
  remplacees: number;
  /** Comptes rendus encore provisoires dans l'archive : ils seront relus. */
  provisoires: number;
  sansParlementaire: number;
  /**
   * Prises dont l'identifiant d'acteur désigne une fiche que le nom de
   * l'orateur contredit (`concordanceOrateur`) : écrites avec la fiche que le
   * même orateur porte ailleurs dans la séance, sans fiche à défaut.
   */
  fichesEcartees: number;
  /**
   * Les séances écrites (nouvelles, ou relues avec un compte rendu changé) :
   * le rattachement des débats aux scrutins les recalcule
   * (`linkDebatsScrutins({ aRealigner })`).
   */
  seancesEcrites: string[];
}

/**
 * Sépare les séances déjà en base entre celles à ignorer et celles à relire,
 * selon la date de la séance.
 */
export function repartirSeances(
  enBase: Map<string, Date>,
  maintenant: Date,
  jours: number = RELECTURE_JOURS,
): { ignorer: Set<string>; aRelire: Set<string> } {
  const seuil = maintenant.getTime() - jours * JOUR_MS;
  const ignorer = new Set<string>();
  const aRelire = new Set<string>();
  for (const [uid, date] of enBase) {
    (date.getTime() >= seuil ? aRelire : ignorer).add(uid);
  }
  return { ignorer, aRelire };
}

/**
 * Empreinte du contenu d'une séance : ses prises de parole, identifiées par
 * leur `source_uid`. Calculée à l'identique en SQL par `empreinteEnBase`
 * (tri binaire, mêmes séparateurs) pour comparer la séance relue à celle en
 * base sans rapatrier ses lignes.
 */
export function empreinteDesLignes(lignes: { sourceUid: string; contenu: string }[]): string {
  const triees = lignes
    .map((l) => `${l.sourceUid}\t${l.contenu}`)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return createHash('md5').update(triees.join('\n'), 'utf8').digest('hex');
}

/**
 * Une intervention prête à écrire : une ou plusieurs prises de parole
 * consécutives du même orateur, fondues en un seul tour de parole.
 */
interface InterventionAEcrire {
  sourceUid: string;
  seanceUid: string;
  ordreAbsolu: number;
  codeGrammaire: string;
  articleVise: string | null;
  texteNumero: string | null;
  amendementsVises: string[];
  estPresidence: boolean;
  orateurRef: string | null;
  orateurNom: string;
  orateurPrenom: string | null;
  orateurQualite: string | null;
  contenu: string;
  type: string;
}

/**
 * Fond les prises de parole consécutives d'un même orateur.
 *
 * Le compte rendu découpe un tour de parole en autant de paragraphes que
 * l'orateur a fait de pauses ; les afficher séparément hacherait le propos.
 * Les paragraphes de présidence restent isolés : chacun est une charnière du
 * déroulé (« Je mets aux voix… »), et les fondre effacerait la segmentation.
 */
export function regrouperPrises(prises: PriseDeParoleSyceron[]): InterventionAEcrire[] {
  const groupes: InterventionAEcrire[] = [];
  // Le tour de parole en cours : le dernier propos de fond, qu'une interruption
  // ne clôt pas. -1 quand aucun tour n'est ouvert.
  let tourEnCours = -1;

  for (const prise of prises) {
    const type = typeDIntervention(prise);
    const estInterruption = type === TYPE_INTERRUPTION;
    const precedent = tourEnCours >= 0 ? groupes[tourEnCours] : undefined;
    // Le type doit concorder : un orateur peut interrompre juste avant ou
    // juste après avoir eu la parole, et fondre les deux ferait passer son
    // chahut pour du propos de fond — ou l'inverse, sortirait une vraie
    // intervention des compteurs sous le type de l'interruption.
    const memeTour =
      !estInterruption &&
      precedent !== undefined &&
      !prise.estPresidence &&
      !precedent.estPresidence &&
      precedent.type === type &&
      memeOrateur(precedent, prise) &&
      precedent.articleVise === prise.articleVise;

    if (memeTour && precedent) {
      precedent.contenu = `${precedent.contenu}\n\n${prise.contenu}`.trim();
      continue;
    }

    groupes.push({
      sourceUid: prise.sourceUid,
      seanceUid: '',
      ordreAbsolu: prise.ordreAbsolu,
      codeGrammaire: prise.codeGrammaire,
      articleVise: prise.articleVise,
      texteNumero: prise.texteNumero,
      amendementsVises: prise.amendementsVises,
      estPresidence: prise.estPresidence,
      orateurRef: prise.orateurRef,
      orateurNom: prise.orateurNom,
      orateurPrenom: prise.orateurPrenom,
      orateurQualite: prise.orateurQualite,
      contenu: prise.contenu,
      type,
    });

    // Ce qui clôt un tour de parole, et ce qui ne le clôt pas.
    //
    // Une interruption traverse le propos sans l'interrompre vraiment : le
    // compte rendu coupe le discours en autant de paragraphes qu'on a crié
    // dessus, si bien qu'un député chahuté comptait quarante-cinq
    // « interventions » là où il en avait prononcé une. Son activité mesurée
    // dépendait du comportement des autres — et les plus chahutés sont ceux
    // des groupes qui polarisent.
    //
    // La présidence, elle, clôt : elle ne reprend la parole que pour donner la
    // suite, rappeler au règlement ou mettre aux voix.
    if (prise.estPresidence) tourEnCours = -1;
    else if (!estInterruption) tourEnCours = groupes.length - 1;
  }

  return groupes.filter((g) => g.estPresidence || g.contenu.length >= LONGUEUR_MINIMALE);
}

/**
 * Deux prises consécutives sont-elles du même orateur ?
 *
 * Les députés se reconnaissent à leur `orateurRef`. Les membres du
 * gouvernement n'en ont pas — ils ne sont pas députés — et sans eux le
 * Premier ministre voyait son discours haché en autant de blocs que de
 * paragraphes : 90 pour une seule séance.
 *
 * Pour eux on se rabat sur le nom, mais seulement s'il porte une qualité :
 * le compte rendu attribue aussi des paroles collectives (« députés du groupe
 * SOC »), qui n'ont pas de qualité et recouvrent plusieurs personnes. Les
 * fondre reviendrait à prêter à quelqu'un les mots d'un autre.
 */
function memeOrateur(
  precedent: InterventionAEcrire,
  prise: PriseDeParoleSyceron,
): boolean {
  if (precedent.orateurRef !== null || prise.orateurRef !== null) {
    return precedent.orateurRef !== null && precedent.orateurRef === prise.orateurRef;
  }
  return (
    !!precedent.orateurQualite &&
    precedent.orateurNom === prise.orateurNom &&
    precedent.orateurQualite === prise.orateurQualite
  );
}

/**
 * Le type se lit dans le code de grammaire, pas dans le texte.
 *
 * L'ancien parseur DILA classait en « question » toute intervention contenant
 * le mot « question », et en « explication_vote » toute mention d'explication
 * de vote — y compris quand l'orateur ne faisait qu'y faire allusion.
 *
 * Les interruptions sont typées à part : le compte rendu les publie comme des
 * paragraphes nominatifs (« Quel scandale ! »), soit 20 % du corpus. Ce sont
 * de vraies prises de parole, qu'on garde, mais les mêler aux interventions de
 * fond gonflerait l'activité d'un député de plusieurs milliers de lignes de
 * chahut. Elles se lisent à part — voir INTERVENTIONS_DE_FOND côté API.
 */
/**
 * Les trois formats de questions du compte rendu : au Gouvernement, orales
 * sans débat, au Premier ministre. Le corpus de la 17e législature n'en
 * connaît pas d'autres.
 */
const PREFIXES_QUESTION = ['QG_', 'QOSD_', 'QPM_'];

function estUneQuestion(code: string | null): boolean {
  return code !== null && PREFIXES_QUESTION.some((prefixe) => code.startsWith(prefixe));
}

function typeDIntervention(prise: PriseDeParoleSyceron): string {
  const code = prise.codeGrammaire;
  if (code.startsWith('INTERRUPTION')) return TYPE_INTERRUPTION;
  if (code.startsWith('EXPL_VOTE') || code.startsWith('EXPLICATION')) return 'explication_vote';
  // L'Assemblée ne code pas ses explications de vote : elles ne se
  // reconnaissent qu'à l'annonce faite au perchoir, que le parseur suit d'un
  // orateur à l'autre jusqu'au scrutin.
  if (prise.dansExplicationDeVote) return 'explication_vote';
  // Une question se reconnaît soit sur le paragraphe, soit — le plus souvent —
  // sur la rubrique qui l'englobe : les paragraphes d'une séance de questions
  // portent un code générique, et sans la rubrique elle ressemblerait à
  // n'importe quel débat.
  if (code.startsWith('QUESTION') || estUneQuestion(code) || estUneQuestion(prise.codeRubrique)) {
    return typeSelonOrateur('question', prise.orateurQualite);
  }
  return 'intervention';
}

/**
 * Moissonne les comptes rendus d'une législature.
 *
 * Par défaut on ne relit que les séances absentes de la base : l'archive est
 * republiée en entier chaque nuit, mais son passé ne bouge pas.
 */
export async function syncInterventionsSyceron(options: OptionsSyceron): Promise<ResultatSyceron> {
  const { legislature } = options;
  logger.info({ legislature, maxSeances: options.maxSeances }, 'Ingestion des débats AN (syceron)...');

  const fiches = await chargerParlementaires();

  const enBase = options.reingerer ? new Map<string, Date>() : await seancesDejaEnBase(legislature);
  const { ignorer, aRelire } = repartirSeances(enBase, options.maintenant ?? new Date());
  logger.info({ dejaEnBase: enBase.size, aRelire: aRelire.size }, 'Séances déjà ingérées');

  const client = new SyceronClient(legislature);
  const resultat: ResultatSyceron = {
    seances: 0,
    interventions: 0,
    seancesIgnorees: ignorer.size,
    relues: 0,
    remplacees: 0,
    provisoires: 0,
    sansParlementaire: 0,
    fichesEcartees: 0,
    seancesEcrites: [],
  };

  for await (const seance of client.seances({
    ignorer,
    maxSeances: options.maxSeances,
    repertoireLocal: options.repertoireLocal,
  })) {
    try {
      if (options.desordonnees && !seance.ordreDuDocument) {
        resultat.seancesIgnorees++;
        continue;
      }
      if (seance.etat === 'provisoire') resultat.provisoires++;
      const relue = aRelire.has(seance.uid);
      const mode: ModeEcriture = options.reingerer ? 'remplacer' : relue ? 'siChangee' : 'ajouter';
      const ecrites = await ecrireSeance(seance, fiches, mode);
      if (relue) {
        resultat.relues++;
        if (!ecrites.ecrite) continue;
        resultat.remplacees++;
        logger.info(
          { seance: seance.uid, etat: seance.etat, interventions: ecrites.ecrites },
          'Séance relue : compte rendu changé, remplacée',
        );
      }
      resultat.seances++;
      if (ecrites.ecrite) resultat.seancesEcrites.push(seance.uid);
      resultat.interventions += ecrites.ecrites;
      resultat.sansParlementaire += ecrites.sansParlementaire;
      resultat.fichesEcartees += ecrites.fichesEcartees;
    } catch (error) {
      logger.warn({ seance: seance.uid, error: errorMessage(error) }, 'Séance non écrite');
    }
  }

  logger.info({ ...resultat, seancesEcrites: resultat.seancesEcrites.length }, 'Ingestion des débats AN terminée');
  return resultat;
}

/** Fiches que désignent les identifiants d'acteur, et leurs noms pour contrôle. */
interface FichesParRef {
  parRef: Map<string, string>;
  nomParId: Map<string, NomPersonne>;
}

async function chargerParlementaires(): Promise<FichesParRef> {
  const parlementaires = await prisma.parlementaire.findMany({
    where: { chambre: CHAMBRE },
    select: { id: true, sourceId: true },
  });
  const parRef = new Map<string, string>();
  for (const p of parlementaires) {
    if (p.sourceId) parRef.set(p.sourceId, p.id);
  }
  await ajouterIdentifiantsConserves(prisma, CHAMBRE, parRef);
  // Les identifiants conservés mènent aussi à des fiches de l'autre chambre.
  const noms = await prisma.parlementaire.findMany({
    where: { id: { in: [...new Set(parRef.values())] } },
    select: { id: true, nom: true, prenom: true },
  });
  const nomParId = new Map(noms.map((p) => [p.id, { nom: p.nom, prenom: p.prenom }]));
  logger.info({ parlementaires: parRef.size }, 'Parlementaires AN chargés');
  return { parRef, nomParId };
}

/**
 * Fiche d'une prise de parole : celle de son identifiant d'acteur, sauf si le
 * nom de l'orateur la contredit (identifiant faux dans la source, voir
 * `utils/concordance-orateur.ts`). `ecartee` : une fiche était proposée et n'a
 * pas été retenue.
 */
export function ficheDeLaPrise(
  prise: Pick<PriseDeParoleSyceron, 'orateurRef' | 'orateurNom' | 'orateurPrenom'>,
  fiches: FichesParRef,
): { parlementaireId: string | null; ecartee: boolean } {
  const id = prise.orateurRef ? fiches.parRef.get(prise.orateurRef) ?? null : null;
  const fiche = id ? fiches.nomParId.get(id) : undefined;
  if (!id || !fiche) return { parlementaireId: id, ecartee: false };
  const c = concordanceOrateur({ prenom: prise.orateurPrenom, nom: prise.orateurNom }, fiche);
  return ficheRetenue(c) ? { parlementaireId: id, ecartee: false } : { parlementaireId: null, ecartee: true };
}

/**
 * Fiches des prises d'une séance. Une prise dont l'identifiant est écarté
 * reprend la fiche que le même orateur porte ailleurs dans la séance, quand
 * elle est unique et concorde (`ficheDansLaSeance`) : l'identifiant faux d'un
 * paragraphe ne prive pas l'orateur de sa parole.
 */
export function fichesDeLaSeance(
  prises: ReadonlyArray<Pick<PriseDeParoleSyceron, 'orateurRef' | 'orateurNom' | 'orateurPrenom' | 'estPresidence'>>,
  fiches: FichesParRef,
): Array<{ parlementaireId: string | null; ecartee: boolean; rendue: boolean }> {
  const resolues = prises.map((p) => ficheDeLaPrise(p, fiches));
  const attribuees: PriseAttribuee[] = [];
  prises.forEach((p, i) => {
    const id = resolues[i]!.parlementaireId;
    const fiche = id ? fiches.nomParId.get(id) : undefined;
    if (id && fiche && !p.estPresidence) {
      attribuees.push({ orateur: { nom: p.orateurNom, prenom: p.orateurPrenom }, parlementaireId: id, fiche });
    }
  });
  return prises.map((p, i) => {
    const r = resolues[i]!;
    if (!r.ecartee) return { ...r, rendue: false };
    const id = ficheDansLaSeance({ nom: p.orateurNom, prenom: p.orateurPrenom }, attribuees);
    return { parlementaireId: id, ecartee: true, rendue: id !== null };
  });
}

/** Séances déjà en base, avec leur date. */
async function seancesDejaEnBase(legislature: number): Promise<Map<string, Date>> {
  const rows = await prisma.$queryRaw<{ seance_uid: string; date: Date }[]>`
    SELECT seance_uid, max(date) AS date
    FROM interventions
    WHERE seance_uid IS NOT NULL
      AND seance_uid LIKE ${`CRSANR5L${legislature}%`}
    GROUP BY seance_uid
  `;
  return new Map(rows.map((r) => [r.seance_uid, r.date]));
}

/** Même calcul que `empreinteDesLignes`, sur les lignes en base. */
async function empreinteEnBase(seanceUid: string): Promise<string | null> {
  const [ligne] = await prisma.$queryRaw<{ empreinte: string | null }[]>`
    SELECT md5(string_agg(source_uid || E'\\t' || contenu, E'\\n' ORDER BY source_uid COLLATE "C")) AS empreinte
    FROM interventions
    WHERE seance_uid = ${seanceUid}
  `;
  return ligne?.empreinte ?? null;
}

/**
 * `ajouter` : séance nouvelle. `remplacer` : réingestion forcée.
 * `siChangee` : séance récente relue, remplacée seulement si son compte rendu
 * a changé depuis l'écriture.
 */
type ModeEcriture = 'ajouter' | 'remplacer' | 'siChangee';

async function ecrireSeance(
  seance: SeanceSyceron,
  fiches: FichesParRef,
  mode: ModeEcriture,
): Promise<{ ecrites: number; sansParlementaire: number; fichesEcartees: number; ecrite: boolean }> {
  const groupes = regrouperPrises(seance.prises);
  if (groupes.length === 0) return { ecrites: 0, sansParlementaire: 0, fichesEcartees: 0, ecrite: false };

  let sansParlementaire = 0;
  let fichesEcartees = 0;
  const fichesGroupes = fichesDeLaSeance(groupes, fiches);

  const lignes = groupes.map((g, i) => {
    const { parlementaireId, ecartee } = fichesGroupes[i]!;
    if (ecartee) fichesEcartees++;
    // Ministres et invités n'ont pas de fiche de parlementaire : c'est attendu,
    // leurs nom et qualité suffisent à les afficher.
    if (!parlementaireId && !g.orateurQualite && !g.estPresidence) sansParlementaire++;
    return {
      parlementaireId,
      orateurNom: g.orateurNom,
      orateurPrenom: g.orateurPrenom,
      orateurQualite: g.orateurQualite,
      chambre: CHAMBRE,
      // La référence de séance quand l'archive la déclare, l'identifiant du
      // compte rendu sinon.
      //
      // POURQUOI CE REPLI. Les comptes rendus de la 15e législature ne portent
      // pas de <seanceRef> : leur schéma ne connaît pas l'élément. Laisser la
      // colonne vide a coûté cher — c'est par elle que la page d'une séance
      // rassemble son débat et que la fiche d'un parlementaire groupe ses
      // prises de parole. 455 243 prises, 1 233 comptes rendus, n'apparaissaient
      // donc nulle part.
      //
      // L'uid du compte rendu est le seul identifiant que la source donne à ces
      // séances. Le prendre ne conflate rien : aucun code ne suppose la forme de
      // cette colonne, qui vaut déjà une journée au Sénat (`d20260721`) et une
      // référence de réunion à l'Assemblée récente.
      seanceId: seance.seanceRef ?? seance.uid,
      seanceUid: seance.uid,
      date: seance.date,
      ordre: g.ordreAbsolu,
      ordreAbsolu: g.ordreAbsolu,
      codeGrammaire: g.codeGrammaire,
      articleVise: g.articleVise,
      texteNumero: g.texteNumero,
      amendementsVises: g.amendementsVises,
      estPresidence: g.estPresidence,
      type: g.type,
      contenu: g.contenu,
      sourceUid: g.sourceUid,
      sourceUrl: urlDeSeance(seance),
    };
  });

  // `skipDuplicates` sur `source_uid` : une séance déjà ingérée ne produit rien,
  // ce qui rend la commande rejouable sans précaution particulière.
  if (mode === 'ajouter') {
    const { count } = await prisma.intervention.createMany({ data: lignes, skipDuplicates: true });
    return { ecrites: count, sansParlementaire, fichesEcartees, ecrite: true };
  }

  // Séance relue à l'identique : rien à faire, et surtout rien à défaire.
  if (mode === 'siChangee' && empreinteDesLignes(lignes) === (await empreinteEnBase(seance.uid))) {
    return { ecrites: 0, sansParlementaire, fichesEcartees, ecrite: false };
  }

  // Réingestion : la séance est alignée sur la nouvelle lecture d'un seul
  // tenant. La transaction garantit qu'on ne laisse jamais la séance à moitié
  // écrite.
  //
  // PAR DIFFÉRENCE SUR `source_uid`. Effacer puis réécrire la séance donnait un
  // identifiant neuf à chacune de ses interventions, y compris celles que la
  // nouvelle lecture laissait intactes : ~2 000 chaque nuit (mesuré le
  // 18/10/2026). Or l'`id_syceron` qui fait le `source_uid` survit au passage
  // du compte rendu provisoire au complet : 1 952 des 1 956 interventions
  // effacées cette nuit-là sont revenues sous le même. Une intervention garde
  // donc son identifiant ; seules les colonnes que la lecture écrit sont
  // comparées, et celles que posent les étapes suivantes (dossier) restent.
  //
  // Les liens vers les scrutins ne sont pas touchés ici : ceux d'une
  // intervention supprimée partent avec elle (cascade), et le rattachement des
  // débats réaligne ensuite la séance par différence (`seancesEcrites`). Les
  // effacer pour que le rattachement les repose recréait chaque nuit ~1 000
  // liens identiques (mesuré le 19/10/2026).
  const count = await prisma.$transaction(
    async (tx) => {
      const existantes = await tx.intervention.findMany({
        where: { seanceUid: seance.uid },
        select: { id: true, sourceUid: true, ...selectionChampsSeance() },
      });
      const d = differencier(
        existantes,
        lignes,
        { existant: (i) => i.sourceUid ?? `id:${i.id}`, voulu: (l) => l.sourceUid },
        CHAMPS_SEANCE,
      );
      if (d.aSupprimer.length > 0) {
        await tx.intervention.deleteMany({ where: { id: { in: d.aSupprimer.map((i) => i.id) } } });
      }
      for (const { existant, voulu } of d.aModifier) {
        const { sourceUid: _cle, ...valeurs } = voulu;
        await tx.intervention.update({ where: { id: existant.id }, data: valeurs });
      }
      if (d.aCreer.length > 0) {
        await tx.intervention.createMany({ data: d.aCreer });
      }
      return d.aCreer.length + d.aModifier.length;
    },
    // Prisma ferme une transaction interactive au bout de 5 secondes par
    // défaut, ce qui suffit à la plupart des séances mais pas aux plus
    // chargées : une séance de plus de deux mille paragraphes, à remplacer sur
    // une base distante, dépasse la seconde de marge. La transaction faisait
    // alors un rollback propre — la séance gardait son ancienne lecture, sans
    // rien perdre, mais sans être corrigée non plus.
    { timeout: DELAI_TRANSACTION, maxWait: DELAI_ATTENTE },
  );
  return { ecrites: count, sansParlementaire, fichesEcartees, ecrite: true };
}

/** Les colonnes qu'écrit la lecture d'une séance, donc celles qu'elle compare. */
const CHAMPS_SEANCE = [
  'parlementaireId', 'orateurNom', 'orateurPrenom', 'orateurQualite', 'chambre', 'seanceId', 'seanceUid',
  'date', 'ordre', 'ordreAbsolu', 'codeGrammaire', 'articleVise', 'texteNumero', 'amendementsVises',
  'estPresidence', 'type', 'contenu', 'sourceUrl',
] as const;

function selectionChampsSeance(): Record<(typeof CHAMPS_SEANCE)[number], true> {
  return Object.fromEntries(CHAMPS_SEANCE.map((c) => [c, true])) as Record<(typeof CHAMPS_SEANCE)[number], true>;
}

/** Page publique du compte rendu, pour renvoyer le lecteur à la source. */
function urlDeSeance(seance: SeanceSyceron): string {
  return `https://www.assemblee-nationale.fr/dyn/${seance.legislature}/comptes-rendus/seance/${seance.uid}`;
}
