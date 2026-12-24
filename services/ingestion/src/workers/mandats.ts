// =============================================================================
// Mandats parlementaires — dérivation + upsert idempotent (Phase 1)
// Voir SPEC-MULTI-LEGISLATURES.md (ticket #13).
//
// Source unique de vérité pour :
//   - les bornes temporelles d'une législature (AN) / mandature (Sénat) ;
//   - la dérivation du contexte de mandat (legislature/mandature/série/dates) ;
//   - l'upsert idempotent d'un `MandatParlementaire` sur la clé
//     [personne, chambre, legislature, mandature].
//
// Utilisé à la fois par le backfill Phase 0 (`backfill-mandats.ts`) et par
// l'ingestion Phase 1 (`sync.ts`) afin d'éviter toute dérive entre les deux.
// =============================================================================

import type { PrismaClient, Prisma } from '@prisma/client';
import { logger } from '../utils/logger';

/** Début de législature (1re séance). Sert de `dateDebut` aux mandats AN. */
export const LEGISLATURE_DEBUT: Record<number, Date> = {
  // 14e : chargée une fois, comme la 15e et la 16e (ticket #188). Dates des
  // mandats de l'AMO30 : 668 périodes sur 700 ouvrent le 20/06/2012, 561
  // ferment le 20/06/2017, veille de l'ouverture de la 15e.
  14: new Date('2012-06-20'),
  15: new Date('2017-06-21'),
  16: new Date('2022-06-22'),
  17: new Date('2024-07-18'),
};

/** Fin de législature (dissolution / fin de mandat). `null` = en cours.
 *  16e dissoute le 9 juin 2024 ; 15e close le 21 juin 2022. */
export const LEGISLATURE_FIN: Record<number, Date | null> = {
  14: new Date('2017-06-20'),
  15: new Date('2022-06-21'),
  16: new Date('2024-06-09'),
  17: null,
};

/**
 * Législature AN courante : DÉRIVÉE du calendrier ci-dessus, jamais figée — même
 * principe que la mandature Sénat plus bas. C'est celle qui a commencé et n'est
 * pas close.
 *
 * Conséquence : à la prochaine législature, la SEULE chose à faire est d'ajouter
 * son début dans `LEGISLATURE_DEBUT` et de dater la fin de la précédente dans
 * `LEGISLATURE_FIN` — ce qu'il faut faire de toute façon pour borner les mandats.
 * Il n'y a plus de numéro à mettre à jour séparément (ni ici, ni en variable
 * d'environnement), donc plus de dérive possible entre les deux.
 *
 * Entre une dissolution et la 1re séance suivante, aucune législature n'est
 * ouverte : on retient alors la dernière ayant siégé.
 */
export function deriveLegislatureCourante(now: Date = new Date()): number {
  const numeros = Object.keys(LEGISLATURE_DEBUT).map(Number);
  const commencees = numeros.filter((n) => LEGISLATURE_DEBUT[n]! <= now);
  if (commencees.length === 0) return Math.min(...numeros);

  const ouvertes = commencees.filter((n) => {
    const fin = LEGISLATURE_FIN[n];
    return fin === null || fin === undefined || fin >= now;
  });
  return Math.max(...(ouvertes.length > 0 ? ouvertes : commencees));
}

/** Législature AN « courante » : celle dont l'ingestion alimente la table
 *  `parlementaires` (groupe/circo/actif affichés). Les autres sont historiques. */
export const LEGISLATURE_AN_COURANTE = deriveLegislatureCourante();

// =============================================================================
// Sénat — calendrier des renouvellements (cohorte « mandature »)
//
// La source `senateurs.json` n'expose AUCUNE date de mandat : seulement la série
// électorale. La mandature (= année du renouvellement qui a ouvert le mandat) est
// donc DÉRIVÉE du calendrier, jamais lue de la source.
//
// Depuis 2011, renouvellement par moitiés tous les 3 ans, en alternance ; chaque
// mandat dure 6 ans. Le scrutin a lieu fin septembre, la prise de fonction le 1er
// octobre :
//   - série 1 : 2011, 2017, 2023, 2029…
//   - série 2 : 2014, 2020, 2026, 2032…  (renouvellement du 27 sept. 2026)
// La série "3" est un héritage des tiers pré-2011 : pas de calendrier → mandature null.
//
// ⚠️ Ne JAMAIS figer la mandature dans une map statique : au renouvellement de
// sept. 2026, un sénateur série 2 réélu doit obtenir une NOUVELLE mandature (2026)
// pour que son mandat 2020 soit clos et conservé, au lieu d'être écrasé.
// =============================================================================

export const SENAT_MANDAT_DUREE_ANS = 6;

/** Ancre du calendrier : dernier renouvellement connu de chaque série. */
const SENAT_ANCRE_RENOUVELLEMENT: Record<string, number> = { '1': 2023, '2': 2020 };

export const SENAT_DEBUT_FALLBACK = new Date('2020-10-01'); // plancher si série inconnue

/**
 * Première session couverte par l'historique Sénat. Plancher commun aux scrutins
 * (le dump DOSLEG démarre à la session 2006-2007) et à l'annuaire ODSEN, qui
 * couvre la chambre entière bien avant. Source unique : ne pas redéclarer ailleurs.
 */
export const SENAT_SESSION_MIN = 2006;

/** Année de la session sénatoriale en cours (1er oct. → 30 sept.). */
export function sessionSenatCourante(now: Date = new Date()): number {
  const annee = now.getUTCFullYear();
  return now.getUTCMonth() >= 9 ? annee : annee - 1; // mois 9 = octobre
}

/**
 * Plancher du sync QUOTIDIEN : session en cours + la précédente (corrections
 * tardives de la source).
 *
 * À ne pas confondre avec `SENAT_SESSION_MIN`, qui est le plancher de l'HISTORIQUE :
 * rattraper 2006 → aujourd'hui est un one-shot (`sync-senateurs-histo --depuis`,
 * `sync -s --senat --sessions`). Si le batch de 5h partait de 2006, il réingérerait
 * ~4 700 scrutins et ~1,6 M de votes chaque nuit, pour un historique qui ne bouge
 * plus — au risque de l'OOM.
 */
export function senatSessionQuotidienDepuis(now: Date = new Date()): number {
  return sessionSenatCourante(now) - 1;
}

/**
 * Renouvellements sénatoriaux ANTÉRIEURS au passage par moitiés (2011).
 *
 * Avant 2011 le Sénat se renouvelait par TIERS, et le calendrier n'est PAS régulier :
 * la réforme de 2003 (mandat ramené de 9 à 6 ans) a décalé le renouvellement attendu
 * en 2007 vers 2008. Un simple modulo 3 fabriquerait donc des mandatures 2002/2005
 * qui n'ont jamais existé — d'où cette table explicite.
 *
 * Vérifié contre ODSEN_ELUSEN : les cohortes de début de mandat tombent bien sur
 * 1998 (91 mandats), 2001 (99), 2004 (123), 2008 (117), puis 2011 (173) ; les autres
 * années ne portent que des remplacements en cours de mandat.
 */
const SENAT_RENOUVELLEMENTS_PRE_2011: number[] = [
  ...Array.from({ length: 16 }, (_, i) => 1959 + i * 3), // 1959 → 2004, tous les 3 ans
  2008, // réforme de 2003 : renouvellement de 2007 décalé à 2008
];

/** Année de renouvellement sénatorial ? (tiers avant 2011, moitiés ensuite) */
function estAnneeRenouvellementSenat(annee: number): boolean {
  return annee >= 2011
    ? (annee - 2011) % 3 === 0
    : SENAT_RENOUVELLEMENTS_PRE_2011.includes(annee);
}

/** Renouvellement situé `crans` rangs après `annee` dans le calendrier complet
 *  (tiers puis moitiés). Permet de naviguer sans supposer un pas régulier. */
function renouvellementApres(annee: number, crans: number): number {
  let courant = annee;
  for (let i = 0; i < crans; i++) {
    if (courant >= 2011) {
      courant += 3;
      continue;
    }
    const suivant = SENAT_RENOUVELLEMENTS_PRE_2011.find((a) => a > courant);
    courant = suivant ?? 2011; // dernier tiers (2008) → première moitié (2011)
  }
  return courant;
}

/** Prise de fonction d'une mandature : 1er octobre de l'année du renouvellement. */
export function senatMandatureDebut(mandature: number): Date {
  return new Date(Date.UTC(mandature, 9, 1)); // mois 9 = octobre
}

/**
 * Fin de droit d'un mandat : veille du renouvellement suivant de la MÊME série.
 *
 * Ère des moitiés (2011+) : une série revient tous les 2 renouvellements, soit 6 ans.
 * Ère des tiers : elle revient tous les 3 renouvellements — ce qui, via le calendrier
 * réel, redonne exactement les faits (2001→2011, 2004→2014, 2008→2017), là où un
 * « +9 ans » mécanique se tromperait à cause du décalage de 2008.
 */
export function senatMandatFinTheorique(mandature: number): Date {
  const suivant =
    mandature >= 2011
      ? mandature + SENAT_MANDAT_DUREE_ANS
      : renouvellementApres(mandature, 3);
  return new Date(senatMandatureDebut(suivant).getTime() - 24 * 60 * 60 * 1000);
}

/**
 * Mandature d'un sénateur d'une série donnée, observée à la date `at`.
 * = dernier renouvellement de cette série antérieur ou égal à `at`.
 *
 * Ex. série 2 observée le 2026-09-01 → 2020 ; observée le 2026-10-02 → 2026.
 */
export function deriveMandatureSenat(serie: string | null, at: Date = new Date()): number | null {
  if (!serie) return null;
  const ancre = SENAT_ANCRE_RENOUVELLEMENT[serie];
  if (ancre === undefined) return null; // série "3" (pré-2011) ou valeur inconnue

  let mandature = ancre;
  // Avance vers les renouvellements déjà survenus à `at`…
  while (senatMandatureDebut(mandature + SENAT_MANDAT_DUREE_ANS) <= at) {
    mandature += SENAT_MANDAT_DUREE_ANS;
  }
  // …ou recule si `at` est antérieure à l'ancre.
  while (senatMandatureDebut(mandature) > at) {
    mandature -= SENAT_MANDAT_DUREE_ANS;
  }
  return mandature;
}

/** Contexte temporel d'un mandat, dérivé de la chambre + législature/série. */
export interface MandatContext {
  legislature: number | null; // AN : 15/16/17 — null pour le Sénat
  mandature: number | null; // Sénat : année de renouvellement — null pour l'AN
  serie: string | null;
  dateDebut: Date;
  dateFin: Date | null;
}

/** Dérive le contexte de mandat pour une législature AN donnée. */
export function deriveMandatContextAN(legislature: number): MandatContext {
  return {
    legislature,
    mandature: null,
    serie: null,
    dateDebut: LEGISLATURE_DEBUT[legislature] ?? LEGISLATURE_DEBUT[LEGISLATURE_AN_COURANTE]!,
    dateFin: LEGISLATURE_FIN[legislature] ?? null,
  };
}

/** Borne basse plausible d'un mandat AN : début de la Ve République. */
const AN_MANDAT_DATE_MIN = new Date('1958-01-01');

/** Écarte une date de mandat source aberrante (avant 1958 ou plus d'un an dans le futur) :
 *  on préfère alors le fallback (bornes de législature) à une date corrompue. */
function clampMandatDateAN(date: Date | null, at: Date): Date | null {
  if (!date) return null;
  const maxPlausible = new Date(at);
  maxPlausible.setFullYear(maxPlausible.getFullYear() + 1);
  if (date < AN_MANDAT_DATE_MIN || date > maxPlausible) return null;
  return date;
}

/**
 * Surcharge un contexte de mandat AN (bornes de législature) par les VRAIES dates du
 * mandat source quand elles sont présentes et plausibles. Sans dateFin source, on
 * retombe sur `ctx.dateFin` (fin de législature en historique, null en courant) : un
 * député parti en cours de législature ne doit pas être daté sur toute la période.
 */
export function mandatContextANDepuisSource(
  ctx: MandatContext,
  mandatDateDebut: Date | null,
  mandatDateFin: Date | null,
  at: Date = new Date(),
): MandatContext {
  return {
    ...ctx,
    dateDebut: clampMandatDateAN(mandatDateDebut, at) ?? ctx.dateDebut,
    dateFin: clampMandatDateAN(mandatDateFin, at) ?? ctx.dateFin,
  };
}

/**
 * Dérive le contexte de mandat d'un sénateur depuis sa série électorale, à la date
 * d'observation `at` (par défaut : maintenant). Le mandat en cours est ouvert
 * (`dateFin: null`) ; c'est l'upsert qui clôt le mandat précédent au renouvellement.
 */
export function deriveMandatContextSenat(serie: string | null, at: Date = new Date()): MandatContext {
  const mandature = deriveMandatureSenat(serie, at);
  return {
    legislature: null,
    mandature,
    serie,
    dateDebut: mandature !== null ? senatMandatureDebut(mandature) : SENAT_DEBUT_FALLBACK,
    dateFin: null,
  };
}

/**
 * Date à laquelle dériver la mandature des sénateurs de l'annuaire.
 *
 * Le calendrier bascule le 1er octobre à minuit, l'annuaire du Sénat quelques
 * jours plus tard. Dans l'intervalle, il liste encore toute la série sortante :
 * dériver à la date du jour ouvrirait un mandat de la nouvelle mandature à
 * chacun, battus et partants compris, et ce mandat fantôme resterait dans leur
 * historique une fois l'annuaire à jour.
 *
 * Tant que l'annuaire n'est pas renouvelé, on dérive donc à la veille du
 * renouvellement. Il l'est dès qu'il contient un entrant (une personne qui
 * n'est pas sénateur en exercice chez nous), ou qu'un run précédent a déjà
 * ouvert un mandat de la nouvelle mandature.
 */
export function dateDerivationAnnuaireSenat(maintenant: Date, annuaireRenouvele: boolean): Date {
  const annee = maintenant.getUTCFullYear();
  if (annuaireRenouvele || !estAnneeRenouvellementSenat(annee)) return maintenant;
  const renouvellement = senatMandatureDebut(annee);
  if (maintenant < renouvellement) return maintenant;
  return new Date(renouvellement.getTime() - 24 * 60 * 60 * 1000);
}

/**
 * Série électorale inférée d'une date de début de mandat qui tombe pile sur un
 * renouvellement (1er octobre d'une année de renouvellement). `null` si la date
 * n'est pas un renouvellement « propre » (remplacement en cours de mandat, etc.).
 *
 * Sert pour les anciens sénateurs (source ODSEN), dont la source n'expose pas la
 * série : un mandat plein 2017-10-01 ⇒ série 1, 2020-10-01 ⇒ série 2, etc.
 */
export function inferSerieSenatDepuisDate(dateDebut: Date): string | null {
  const y = dateDebut.getUTCFullYear();
  if ((y - 2011) % 3 !== 0) return null; // pas une année de renouvellement (cycle de 3 ans)
  // Prise de fonction : tout début du 1er au 3 octobre du renouvellement (la source
  // enregistre tantôt le 1er, tantôt le 2 octobre selon la 1re séance).
  if (dateDebut.getUTCMonth() !== 9 || dateDebut.getUTCDate() > 3) return null;
  return ((y - 2011) / 3) % 2 === 0 ? '1' : '2';
}

/** Année du dernier renouvellement sénatorial (cycle de 3 ans ancré sur 2011, prise
 *  de fonction 1er oct.) à une date donnée, SÉRIE-INDÉPENDANTE. Sert de mandature
 *  stable pour les mandats sans série connue (anciens purs) : ne dépend d'aucune
 *  inférence, donc la clé naturelle ne dérive pas d'un run à l'autre. */
export function renouvellementSenatAvant(date: Date): number {
  const y = date.getUTCFullYear();
  let m = y - ((((y - 2011) % 3) + 3) % 3); // année ≡ 2011 (mod 3), ≤ y
  if (senatMandatureDebut(m) > date) m -= 3; // avant le 1er oct. → cycle précédent
  if (m >= 2011) return m;

  // Avant 2011 le pas de 3 ans ne tient plus (tiers + décalage de 2008) : on lit
  // le calendrier réel au lieu de l'extrapoler.
  const anterieurs = SENAT_RENOUVELLEMENTS_PRE_2011.filter((a) => senatMandatureDebut(a) <= date);
  return anterieurs.length > 0 ? anterieurs[anterieurs.length - 1]! : SENAT_RENOUVELLEMENTS_PRE_2011[0]!;
}

/** Ramène une fin de mandat tombant pile sur un renouvellement (1er oct.) à la veille
 *  (30 sept.), pour lever le chevauchement d'un jour sortant/entrant. Sinon inchangée. */
export function normaliseFinRenouvellementSenat(dateFin: Date): Date {
  const y = dateFin.getUTCFullYear();
  if (estAnneeRenouvellementSenat(y) && dateFin.getTime() === senatMandatureDebut(y).getTime()) {
    return new Date(dateFin.getTime() - 24 * 60 * 60 * 1000);
  }
  return dateFin;
}

/** Entrée d'un mandat sénatorial issu de l'open data ODSEN (fichier ELUSEN). */
export interface OdsenMandatInput {
  dateDebut: Date; // eludatdeb (réelle)
  dateFin: Date | null; // eludatfin — `null` si vide dans l'export
  serie: string | null; // série connue (sénateur déjà en base) ou inférée
}

/**
 * Contexte d'un mandat sénatorial dérivé des VRAIES dates ODSEN, en corrigeant la
 * fraîcheur de l'export ELUSEN (voir mémoire « source anciens sénateurs ») : l'export
 * est figé avant le renouvellement de sept. 2023, si bien qu'un mandat de série 1
 * élu en 2017 y apparaît encore « ouvert » alors qu'il s'est terminé le 30 sept. 2023.
 *
 * Règle : un mandat sans date de fin dont la mandature est ANTÉRIEURE à la mandature
 * courante de sa série est en réalité clos → on le ferme à sa fin de droit. Seul le
 * mandat de la mandature courante reste ouvert (`dateFin: null`).
 *
 * Mandature = renouvellement SÉRIE-INDÉPENDANT à la date de début (`renouvellementSenatAvant`).
 * Ce worker n'importe que des mandats CLOS historiques ; le sync `senateurs.json` garde
 * les mandats courants ouverts, de mandature toujours différente ⇒ pas de collision.
 * La série ne pilote donc PAS la clé (elle dépendrait de l'inférence / de la présence en
 * base et dériverait entre deux runs) : elle ne sert qu'à décider la clôture ci-dessous.
 */
export function deriveMandatContextSenatOdsen(
  input: OdsenMandatInput,
  at: Date = new Date(),
): MandatContext {
  const mandature = renouvellementSenatAvant(input.dateDebut);

  // Convention Sénat : la fin d'un mandat = la prise de fonction du successeur (1er
  // octobre du renouvellement). Sans normalisation, sortant et entrant se chevauchent
  // d'un jour et toute la cohorte est comptée deux fois à la session du renouvellement.
  // On ramène donc une fin tombant pile sur un renouvellement à la veille (30 sept.),
  // ce qui aligne aussi sur `senatMandatFinTheorique`.
  let dateFin = input.dateFin ? normaliseFinRenouvellementSenat(input.dateFin) : null;
  if (dateFin === null) {
    const mandatureCourante = input.serie ? deriveMandatureSenat(input.serie, at) : null;
    // Série inconnue OU mandat d'une mandature révolue ⇒ clos à sa fin de droit.
    if (mandatureCourante === null || mandature < mandatureCourante) {
      dateFin = senatMandatFinTheorique(mandature);
    }
  }

  // Une fin encore à venir n'est pas une fin. À l'approche du renouvellement,
  // ELUSEN publie par avance la fin des mandats de la série sortante (constaté le
  // 28/09/2026 pour la série 2) : lus comme clos, ils quittaient le sync courant.
  if (dateFin !== null && dateFin.getTime() > at.getTime()) {
    dateFin = null;
  }

  return {
    legislature: null,
    mandature,
    serie: input.serie,
    dateDebut: input.dateDebut,
    dateFin,
  };
}

/** Une législature AN est-elle la législature courante (affichée) ? */
export function isLegislatureCourante(legislature: number): boolean {
  return legislature === LEGISLATURE_AN_COURANTE;
}

type PrismaLike = PrismaClient | Prisma.TransactionClient;

export interface UpsertMandatInput {
  personneId: string;
  chambre: string;
  ctx: MandatContext;
  groupeId: string | null;
  circonscriptionId: string | null;
  commissionPermanente: string | null;
  /** Assemblée : uid du mandat dans la source (PM…), clé de la période (cf. `choisirMandatAN`). */
  mandatUid?: string | null;
  /** Sénat (ODSEN) : débuts de tous les mandats de la personne dans la source (cf. `ligneParDefaut`). */
  debutsSource?: readonly Date[];
}

/**
 * Upsert idempotent d'un `MandatParlementaire`.
 *
 * N'écrit QUE les champs d'identité/contexte (groupe/circo/dates). Les
 * statistiques sont volontairement laissées intactes : elles sont calculées
 * séparément (stats-calculator) et ne doivent jamais être remises à null par
 * un simple run d'ingestion.
 *
 * La contrainte DB [personne, chambre, legislature, mandature] tolère plusieurs
 * lignes par mandature au Sénat (`legislature` NULL ⇒ NULLS DISTINCT). C'est
 * VOULU : une même cohorte peut porter plusieurs périodes de service (retour de
 * ministre). Le vrai dédoublonnage est donc applicatif, ci-dessous, et repose sur
 * la SÉPARATION DES RESPONSABILITÉS entre les deux sources Sénat :
 *   - le sync `senateurs.json` possède le mandat COURANT (ouvert, `dateFin` null) ;
 *   - le worker ODSEN possède les mandats CLOS historiques (`dateFin` non null).
 * Aucun des deux ne touche jamais une ligne qui appartient à l'autre.
 */
export async function upsertMandatParlementaire(
  prisma: PrismaLike,
  input: UpsertMandatInput,
): Promise<{ created: boolean }> {
  if (input.chambre === 'assemblee') {
    return upsertMandatAN(prisma, input);
  }
  // Le contexte discrimine le propriétaire : `dateFin` null ⇒ mandat courant (sync),
  // sinon ⇒ mandat clos historique (ODSEN).
  return input.ctx.dateFin === null
    ? upsertMandatSenatCourant(prisma, input)
    : upsertMandatSenatClos(prisma, input);
}

/** Une ligne `mandats_parlementaires` de l'Assemblée, telle que lue pour la choisir. */
export interface MandatANExistant {
  id: string;
  mandatUid: string | null;
  dateDebut: Date;
  dateFin: Date | null;
}

/**
 * La ligne à réécrire pour une période de député, parmi les mandats de la même
 * personne dans la même législature ; null pour en créer une.
 *
 * Une législature peut compter plusieurs périodes (député parti au Gouvernement
 * puis revenu) : chacune a sa ligne, clé par l'uid du mandat source. Avant
 * cette clé, une seule ligne par législature recevait les dates de la dernière
 * période lue, et les autres disparaissaient.
 *
 * 1. La ligne qui porte déjà cet uid.
 * 2. Sinon, une ligne sans uid (écrite avant la clé) qui recouvre la période :
 *    celle qui la recouvre le plus, à égalité la plus proche par son début. Elle
 *    reçoit l'uid : c'est la même période, ses statistiques sont gardées.
 * 3. Sinon, aucune : une ligne sans uid qui ne recouvre pas la période en décrit
 *    une autre (Adrien Morenas : la ligne 2021-2022 ne peut pas devenir 2017-2020).
 *
 * Une ligne portant un autre uid n'est jamais prise : c'est une autre période.
 */
export function choisirMandatAN(
  existants: readonly MandatANExistant[],
  periode: { mandatUid: string; dateDebut: Date; dateFin: Date | null },
): MandatANExistant | null {
  const parUid = existants.find((m) => m.mandatUid === periode.mandatUid);
  if (parUid) return parUid;

  const fin = (d: Date | null) => (d === null ? Number.POSITIVE_INFINITY : d.getTime());
  const recouvrement = (m: MandatANExistant) =>
    Math.min(fin(m.dateFin), fin(periode.dateFin)) - Math.max(m.dateDebut.getTime(), periode.dateDebut.getTime());

  const candidats = existants
    .filter((m) => m.mandatUid === null)
    // Bornes incluses : une période d'un jour recouvre une ligne qui commence ce jour-là.
    .filter((m) => recouvrement(m) >= 0)
    .sort(
      (a, b) =>
        recouvrement(b) - recouvrement(a) ||
        Math.abs(a.dateDebut.getTime() - periode.dateDebut.getTime()) -
          Math.abs(b.dateDebut.getTime() - periode.dateDebut.getTime()) ||
        a.id.localeCompare(b.id),
    );
  return candidats[0] ?? null;
}

/**
 * AN : une ligne par période de député (cf. `choisirMandatAN`), dates réécrites
 * depuis la source (idempotent). Sans uid de mandat (appelant ancien), repli sur
 * la ligne unique de la législature.
 */
async function upsertMandatAN(
  prisma: PrismaLike,
  sourceInput: UpsertMandatInput,
): Promise<{ created: boolean }> {
  const dateFin = await finBorneeParLeSenat(prisma, sourceInput.personneId, sourceInput.ctx);
  const input = { ...sourceInput, ctx: { ...sourceInput.ctx, dateFin } };
  const { personneId, chambre, ctx } = input;
  const mandatUid = input.mandatUid ?? null;

  let existing: { id: string } | null;
  if (mandatUid) {
    const existants = await prisma.mandatParlementaire.findMany({
      where: { personneId, chambre, legislature: ctx.legislature },
      select: { id: true, mandatUid: true, dateDebut: true, dateFin: true },
    });
    existing = choisirMandatAN(existants, { mandatUid, dateDebut: ctx.dateDebut, dateFin: ctx.dateFin });
    if (!existing) {
      // L'uid est unique : une ligne d'une AUTRE personne qui le porte vient d'une
      // fusion de fiches ; on ne la déplace pas en silence.
      const ailleurs = await prisma.mandatParlementaire.findUnique({ where: { mandatUid }, select: { id: true, personneId: true } });
      if (ailleurs) {
        logger.warn({ mandatUid, personneId, porteur: ailleurs.personneId }, 'Mandat AN déjà porté par une autre fiche : ignoré');
        return { created: false };
      }
    }
  } else {
    existing = await prisma.mandatParlementaire.findFirst({
      where: { personneId, chambre, legislature: ctx.legislature },
      select: { id: true },
    });
  }

  if (existing) {
    await prisma.mandatParlementaire.update({
      where: { id: existing.id },
      data: {
        serie: ctx.serie,
        dateDebut: ctx.dateDebut,
        dateFin: ctx.dateFin,
        groupeId: input.groupeId,
        circonscriptionId: input.circonscriptionId,
        commissionPermanente: input.commissionPermanente,
        ...(mandatUid ? { mandatUid } : {}),
      },
    });
    return { created: false };
  }

  await prisma.mandatParlementaire.create({
    data: { ...mandatCreateData(input, ctx.dateDebut), ...(mandatUid ? { mandatUid } : {}) },
  });
  return { created: true };
}

/**
 * Sénat, chemin SYNC (`senateurs.json`) : le mandat reçu est COURANT (`dateFin` null).
 * On ne raisonne PAS sur la mandature dérivée pour matcher (le retour de ministre
 * partage la cohorte de sa ligne close), mais sur le mandat OUVERT de la personne.
 */
async function upsertMandatSenatCourant(
  prisma: PrismaLike,
  input: UpsertMandatInput,
): Promise<{ created: boolean }> {
  const { personneId, ctx } = input;

  const ouvert = await prisma.mandatParlementaire.findFirst({
    where: { personneId, chambre: 'senat', dateFin: null },
    select: { id: true, mandature: true },
  });

  let created: boolean;

  if (ouvert) {
    const memeMandatureOuPosterieure =
      ouvert.mandature === null || ctx.mandature === null || ouvert.mandature >= ctx.mandature;

    if (memeMandatureOuPosterieure) {
      // Même période de service : on rafraîchit le contexte d'époque SANS toucher aux
      // dates. `dateDebut` a pu être raffinée par ODSEN avec la vraie date d'entrée
      // (remplaçant, retour de ministre) ; l'écraser au début de cohorte la perdrait.
      await prisma.mandatParlementaire.update({
        where: { id: ouvert.id },
        data: {
          serie: ctx.serie,
          mandature: ctx.mandature,
          groupeId: input.groupeId,
          circonscriptionId: input.circonscriptionId,
          commissionPermanente: input.commissionPermanente,
        },
      });
      created = false;
    } else {
      // Renouvellement (sénateur réélu sur une NOUVELLE mandature, ex. sept. 2026) :
      // on clôt l'ancienne période à sa fin de droit et on en ouvre une nouvelle,
      // pour conserver l'historique de groupe/circo d'époque au lieu de l'écraser.
      await prisma.mandatParlementaire.update({
        where: { id: ouvert.id },
        data: { dateFin: senatMandatFinTheorique(ouvert.mandature!) },
      });
      await prisma.mandatParlementaire.create({
        data: mandatCreateData(input, ctx.dateDebut),
      });
      created = true;
    }
  } else {
    // Aucune période ouverte : création. La date de début fallback évite de chevaucher
    // une période close récente (retour de ministre qui reprend son siège après une
    // parenthèse : sa ligne close finit après le début de cohorte).
    const dateDebut = await dateDebutCreationSenat(prisma, personneId, ctx.dateDebut);
    await prisma.mandatParlementaire.create({
      data: mandatCreateData(input, dateDebut),
    });
    created = true;
  }

  // Filet : des périodes ouvertes de mandature strictement antérieure resteraient
  // ouvertes si un run précédent avait raté le renouvellement → on les clôt.
  if (ctx.mandature !== null) {
    await cloturerMandatsSenatAnterieurs(prisma, personneId, ctx.mandature);
  }

  return { created };
}

/**
 * Sénat, chemin ODSEN : le mandat reçu est CLOS (`dateFin` non null). On matche une
 * période close par sa date de début réelle ; on ne touche JAMAIS une ligne ouverte
 * (le roster courant appartient au sync).
 */
async function upsertMandatSenatClos(
  prisma: PrismaLike,
  input: UpsertMandatInput,
): Promise<{ created: boolean }> {
  const { personneId, ctx } = input;

  const existing = await prisma.mandatParlementaire.findFirst({
    where: { personneId, chambre: 'senat', dateDebut: ctx.dateDebut, dateFin: { not: null } },
    select: { id: true },
  });

  if (existing) {
    await prisma.mandatParlementaire.update({
      where: { id: existing.id },
      data: {
        mandature: ctx.mandature,
        serie: ctx.serie,
        dateDebut: ctx.dateDebut,
        dateFin: ctx.dateFin,
        // Une source qui ne sait pas n'efface pas ce qu'une autre a écrit.
        // Quand le mandat courant se clôt, ODSEN en devient le propriétaire et
        // le réécrit chaque nuit : sans ce garde, sa circonscription non
        // résolue (« Français établis hors de France », le 04/10/2026) et sa
        // commission, qu'il ne connaît pas, vidaient ce que le sync avait posé.
        groupeId: input.groupeId ?? undefined,
        circonscriptionId: input.circonscriptionId ?? undefined,
        commissionPermanente: input.commissionPermanente ?? undefined,
      },
    });
    return { created: false };
  }

  // La même période encore ouverte en base appartient au sync courant, qui la
  // clôt lui-même (sortant absent du roster, renouvellement). ODSEN peut annoncer
  // la fin avant que le roster ne bouge : créer ici une ligne close doublerait la
  // période. Le 28/09/2026, 161 sortants de la série 2 ont ainsi reçu un second
  // mandat, et les sièges à pourvoir ont été comptés deux fois. Une fois la ligne
  // close par le sync, le run suivant la retrouve par sa date de début.
  const ouverte = await prisma.mandatParlementaire.findFirst({
    where: { personneId, chambre: 'senat', dateDebut: ctx.dateDebut, dateFin: null },
    select: { id: true },
  });
  if (ouverte) return { created: false };

  const parDefaut = await ligneParDefaut(prisma, input);
  if (parDefaut) {
    await prisma.mandatParlementaire.update({
      where: { id: parDefaut.id },
      data: { mandature: ctx.mandature, serie: ctx.serie, dateDebut: ctx.dateDebut, dateFin: ctx.dateFin },
    });
    return { created: false };
  }

  await prisma.mandatParlementaire.create({
    data: mandatCreateData(input, ctx.dateDebut),
  });
  return { created: true };
}

/**
 * Ligne close que le sync a datée du renouvellement, faute de connaître la vraie
 * entrée (remplaçant), et qui décrit la période reçue : elle la recouvre, et la
 * source n'a aucun mandat commencé ce jour-là.
 *
 * Sans elle, ODSEN créait une seconde ligne à la vraie date. Le 24/12/2026, 16
 * sénateurs avaient ainsi deux mandats superposés, et la présence de carrière de
 * Marc Séné, entré en octobre 2025, tombait à 33 % au lieu de 99 %.
 */
async function ligneParDefaut(
  prisma: PrismaLike,
  input: UpsertMandatInput,
): Promise<{ id: string } | null> {
  if (!input.debutsSource) return null;
  const connus = new Set(input.debutsSource.map((d) => d.getTime()));
  const { dateDebut, dateFin } = input.ctx;
  const closes = await prisma.mandatParlementaire.findMany({
    where: { personneId: input.personneId, chambre: 'senat', dateFin: { not: null } },
    select: { id: true, dateDebut: true, dateFin: true },
    orderBy: [{ dateDebut: 'desc' }, { id: 'asc' }],
  });
  return closes.find((m) =>
    m.dateDebut.getTime() === senatMandatureDebut(m.dateDebut.getUTCFullYear()).getTime()
    && !connus.has(m.dateDebut.getTime())
    && m.dateDebut < dateFin!
    && m.dateFin! > dateDebut) ?? null;
}

const JOUR_MS = 24 * 60 * 60 * 1000;

/**
 * Fin d'un mandat de député, bornée par l'entrée au Sénat.
 *
 * L'Assemblée met quelques jours à retirer un député élu sénateur de la liste
 * des députés en exercice. Le 2 octobre 2026, elle listait encore les 8 députés
 * élus le 1er : l'upsert a réécrit leur mandat avec la fin publiée, c'est-à-dire
 * aucune, et rouvert ce que le rattachement au Sénat venait de clore la veille
 * (`changement-chambre.ts`). Leurs pages affichaient deux mandats en cours.
 *
 * Un mandat de sénateur commencé APRÈS le début du mandat de député le clôt donc
 * au plus tard la veille. Un mandat de sénateur antérieur (sénateur devenu
 * député) ne borne rien.
 *
 * Seule une fin ABSENTE de la source se borne : sans fin publiée (mandat encore
 * listé) ou avec la fin de législature posée par défaut. Une fin publiée fait
 * foi. Jean-Louis Masson, député du Var jusqu'au 2 août 2020, voyait son mandat
 * coupé au 1er octobre 2017 par les mandats du sénateur de Moselle, son homonyme,
 * fusionnés sur sa fiche.
 */
async function finBorneeParLeSenat(
  prisma: PrismaLike,
  personneId: string,
  ctx: MandatContext,
): Promise<Date | null> {
  const finParDefaut = ctx.legislature !== null ? LEGISLATURE_FIN[ctx.legislature] ?? null : null;
  const finPubliee = ctx.dateFin !== null && (finParDefaut === null || ctx.dateFin.getTime() !== finParDefaut.getTime());
  if (finPubliee) return ctx.dateFin;
  const senat = await prisma.mandatParlementaire.findFirst({
    where: { personneId, chambre: 'senat', dateDebut: { gt: ctx.dateDebut } },
    orderBy: { dateDebut: 'asc' },
    select: { dateDebut: true },
  });
  if (!senat) return ctx.dateFin;
  const veille = new Date(senat.dateDebut.getTime() - JOUR_MS);
  return ctx.dateFin === null || ctx.dateFin > veille ? veille : ctx.dateFin;
}

/** Payload de création d'un mandat : le contexte, avec la `dateDebut` déjà résolue
 *  (fallback anti-chevauchement pour le chemin sync). */
function mandatCreateData(
  input: UpsertMandatInput,
  dateDebut: Date,
): Prisma.MandatParlementaireUncheckedCreateInput {
  const { personneId, chambre, ctx } = input;
  return {
    personneId,
    chambre,
    legislature: ctx.legislature,
    mandature: ctx.mandature,
    serie: ctx.serie,
    dateDebut,
    dateFin: ctx.dateFin,
    groupeId: input.groupeId,
    circonscriptionId: input.circonscriptionId,
    commissionPermanente: input.commissionPermanente,
  };
}

/** Date de début d'un mandat courant créé de zéro. Si la personne a une période close
 *  récente qui déborde le début de cohorte (retour de ministre), on démarre le
 *  lendemain de cette fin pour ne pas chevaucher ; sinon on prend le début de cohorte. */
async function dateDebutCreationSenat(
  prisma: PrismaLike,
  personneId: string,
  fallback: Date,
): Promise<Date> {
  const clos = await prisma.mandatParlementaire.findMany({
    where: { personneId, chambre: 'senat', dateFin: { not: null } },
    select: { dateFin: true },
  });

  let plusRecente: Date | null = null;
  for (const m of clos) {
    if (m.dateFin && (plusRecente === null || m.dateFin > plusRecente)) plusRecente = m.dateFin;
  }

  if (plusRecente && plusRecente >= fallback) {
    return new Date(plusRecente.getTime() + 24 * 60 * 60 * 1000);
  }
  return fallback;
}

/** Clôt les mandats sénatoriaux d'une personne antérieurs à `mandatureCourante`
 *  et restés ouverts, à leur fin de droit (veille du renouvellement suivant). */
async function cloturerMandatsSenatAnterieurs(
  prisma: PrismaLike,
  personneId: string,
  mandatureCourante: number,
): Promise<void> {
  const anterieurs = await prisma.mandatParlementaire.findMany({
    where: {
      personneId,
      chambre: 'senat',
      dateFin: null,
      mandature: { lt: mandatureCourante },
    },
    select: { id: true, mandature: true },
  });

  for (const m of anterieurs) {
    await prisma.mandatParlementaire.update({
      where: { id: m.id },
      data: { dateFin: senatMandatFinTheorique(m.mandature!) },
    });
  }
}
