// =============================================================================
// Auditions de membres du Gouvernement par les organes parlementaires
//
// Ni l'Assemblée ni le Sénat ne disent quel ministre une commission entend :
// l'information n'existe que dans le texte de l'ordre du jour (« Audition de
// M. Laurent Nuñez, ministre de l'Intérieur », « PLF 2027 - Audition de Maud
// Bregeon »). On la retrouve en cherchant, dans l'ordre du jour d'une réunion,
// le prénom et le nom d'un membre du Gouvernement qui occupait un poste ce
// jour-là.
//
// LA RÈGLE, et pourquoi elle suffit (mesuré en prod le 13/12/2026, réunions du
// 1er septembre au 19 décembre) :
// - prénom ET nom, en mots entiers : le nom seul attraperait les homonymes et
//   « M. le ministre » ne nomme personne ;
// - en fonction à la date de la réunion (jour à Paris, bornes du poste
//   comprises) : « Audition de M. Jean-Michel Blanquer, ancien ministre » n'est
//   pas l'audition d'un membre du Gouvernement ;
// - sans tenir compte des accents, de la casse ni de la ponctuation : la base
//   écrit « Laurent Nunez » quand l'ordre du jour écrit « Nuñez », et l'ordre
//   du jour « Edouard Geffray » quand la base écrit « Édouard » ;
// - hors séance publique : son ordre du jour ne nomme jamais de ministre ;
//   une réunion annulée garde le sien (la carte reste barrée).
// Sur les 129 rapprochements de la période, les 8 dont l'ordre du jour ne
// porte aucun titre ministériel ont été relus un par un : 8 vraies auditions.
//
// LES NOMS CITÉS SANS ÊTRE ENTENDUS. Relus sur toutes les réunions depuis mai
// 2024, l'ordre du jour nomme aussi un ministre en fonction qu'on n'entend
// pas : son cabinet est auditionné (« conseillère au cabinet de M. Jean-Noël
// Barrot », « Cabinet de la ministre … (Mme Agnès Pannier Runacher) »), il est
// remplacé à la commission (« en remplacement de M. Jean-Noël Barrot,
// démissionnaire »), il était rapporteur avant d'entrer au Gouvernement
// (« (Mme Charlotte Parmentier-Lecocq et M. Sébastien Delogu, rapporteurs) »).
// On lit donc chaque point de l'ordre du jour à part, et une occurrence du nom
// ne compte pas quand :
// - le point annonce un remplacement avant elle ;
// - elle suit immédiatement « cabinet », « conseiller » ou « collaborateur »,
//   à quelques mots de liaison près (« conseiller de la ministre ») ;
// - elle est entre parenthèses : une référence, pas la personne entendue ;
// - elle désigne l'auteur d'un texte (« la proposition de loi de Mme Aurore
//   Bergé », déposée quand elle était députée) ;
// - elle est suivie de « ancien », « député », « rapporteur »,
//   « démissionnaire », « nommé » ou « devenu », sauf quand l'apposition
//   suivante redonne un titre en cours (« M. Manuel Valls, ancien Premier
//   ministre, ministre d'État, ministre des outre-mer »).
//
// CE QUE LA RÈGLE NE VOIT PAS. Un ministre désigné par son seul titre ou son
// seul nom (« audition du ministre de l'Intérieur », « M. Barrot »). On
// préfère manquer une audition qu'en inventer une.
//
// Écriture par différence : chaque passage recalcule toutes les réunions
// (10 000 en base, 5 Mo d'ordres du jour, quelques secondes) et ne touche que
// ce qui a changé. Un ordre du jour corrigé retire donc un rapprochement
// devenu faux : jamais de passe qui comble sans corriger.
// =============================================================================

import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';
import { differencier, tranches } from '../utils/synchro-differentielle';

let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

const TAILLE_LOT = 1000;

/**
 * Part des rapprochements qui peuvent disparaître d'un passage à l'autre.
 * Au-delà, c'est la source qui a perdu ses ordres du jour (un import
 * tronqué) : on n'écrit rien et l'étape échoue, visible au récapitulatif.
 */
export const DISPARITIONS_MAX = 0.2;

const ENTITES: Record<string, string> = {
  amp: '&', nbsp: ' ', apos: "'", quot: '"', lt: '<', gt: '>', rsquo: '’', lsquo: '‘',
};

/**
 * Un texte réduit à ses lettres et chiffres, sans accents, en minuscules,
 * entouré d'espaces : « Audition de M. Laurent Nuñez, ministre » devient
 * « audition de m laurent nunez ministre ». Les entités HTML que certains
 * ordres du jour gardent (`&#263;`, `&amp;`) sont décodées d'abord.
 */
export function normaliser(texte: string): string {
  const decode = texte
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITES[n.toLowerCase()] ?? m);
  const simple = decode
    .replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/æ/g, 'ae').replace(/Æ/g, 'AE')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    // Les parenthèses et les virgules restent, en mots à part : les unes
    // disent qu'un nom est cité en référence, les autres bornent les qualités
    // qui le suivent (voir `occurrenceRetenue`).
    .replace(/[(),]/g, ' $& ')
    .replace(/[^a-z0-9(),]+/g, ' ')
    .trim();
  return simple ? ` ${simple} ` : ' ';
}

/**
 * Les points d'un ordre du jour, normalisés : retours à la ligne de l'AN,
 * « | » du Sénat, tiret entre l'intitulé d'un texte et l'audition qui le
 * concerne. Pas le point-virgule, qui sépare les participants d'une même
 * table ronde.
 */
export function pointsDeLOdj(odj: string): string[] {
  return odj
    .split(/\r\n|\r|\n|\s\|\s|\s[-–—]\s/)
    .map(normaliser)
    .filter((p) => p !== ' ');
}

const REMPLACEMENT = / (remplacement|remplacer|remplace|succession|succede) /;
const ENTOURAGE = / (cabinet|conseiller|conseillere|conseillers|collaborateur|collaboratrice|collaborateurs)((?: (?:de|du|des|d|la|le|l|au|aux|aupres|ministre|ministres|deleguee?|m|mme|mmes|mm|special|speciale|parlementaire))*) $/;
// « la proposition de loi de Mme Aurore Bergé » : l'auteur d'un texte déposé
// quand il était parlementaire, pas une personne entendue.
const AUTEUR = / (loi|resolution|rapport|amendement|amendements|texte|question|initiative) (de|du) (?:(?:m|mme|mm|mmes) )?$/;
const QUALITE_EXCLUE = /^ (?:, )?(ancien|ancienne|anciens|depute|deputee|senateur|senatrice|rapporteur|rapporteure|rapporteurs|rapporteures|demissionnaire|nomme|nommee|devenu|devenue) /;
// « M. Manuel Valls, ancien premier ministre, ministre d'État, ministre des
// outre-mer » : la qualité suivante est celle du poste en cours.
const ANCIEN_PUIS_EN_FONCTION = /^ , (ancien|ancienne) [^,]* , (ministre|premier ministre|premiere ministre|secretaire d etat|garde des sceaux|haut commissaire|haute commissaire) /;

/** Le nom figure-t-il dans le point comme celui d'une personne entendue ? */
export function occurrenceRetenue(point: string, nom: string): boolean {
  const cible = ` ${nom} `;
  for (let i = point.indexOf(cible); i >= 0; i = point.indexOf(cible, i + 1)) {
    const avant = point.slice(0, i + 1);
    const apres = point.slice(i + cible.length - 1);
    if (REMPLACEMENT.test(avant)) continue;
    if (ENTOURAGE.test(avant)) continue;
    if (AUTEUR.test(avant)) continue;
    if (avant.lastIndexOf(' ( ') > avant.lastIndexOf(' ) ')) continue;
    if (QUALITE_EXCLUE.test(apres) && !ANCIEN_PUIS_EN_FONCTION.test(apres)) continue;
    return true;
  }
  return false;
}

const JOUR_A_PARIS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
});

/** 'YYYY-MM-DD' du jour à Paris : une réunion à 0 h 30 tombe la veille en UTC. */
export function jourAParis(date: Date): string {
  return JOUR_A_PARIS.format(date);
}

/** Jour d'une colonne `@db.Date` (minuit UTC). */
function jourDeDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export interface PosteCandidat {
  posteId: string;
  membreId: string;
  rangProtocolaire: number;
  debut: string; // 'YYYY-MM-DD'
  fin: string | null; // null = en cours
  /** Prénom et nom normalisés, sans les espaces de bord. */
  nom: string;
}

export interface Audition {
  membreId: string;
  posteId: string;
}

/**
 * Les membres du Gouvernement entendus d'après les points d'un ordre du jour
 * (`pointsDeLOdj`), un par membre. Un membre qui occupait deux postes ce
 * jour-là est rattaché au mieux placé dans l'ordre protocolaire (rang le plus
 * petit), puis au plus ancien.
 */
export function membresEntendus(points: readonly string[], jour: string, postes: readonly PosteCandidat[]): Audition[] {
  const retenus = new Map<string, PosteCandidat>();
  for (const p of postes) {
    if (p.debut > jour || (p.fin !== null && p.fin < jour)) continue;
    if (!p.nom || !points.some((point) => occurrenceRetenue(point, p.nom))) continue;
    const deja = retenus.get(p.membreId);
    if (
      !deja
      || p.rangProtocolaire < deja.rangProtocolaire
      || (p.rangProtocolaire === deja.rangProtocolaire && (p.debut < deja.debut || (p.debut === deja.debut && p.posteId < deja.posteId)))
    ) {
      retenus.set(p.membreId, p);
    }
  }
  return [...retenus.values()]
    .map((p) => ({ membreId: p.membreId, posteId: p.posteId }))
    // Ordre des points de code, pas `localeCompare` : il ne dépend pas de la
    // langue du processus.
    .sort((a, b) => (a.membreId < b.membreId ? -1 : a.membreId > b.membreId ? 1 : 0));
}

export interface RapportAuditions {
  reunions: number;
  reunionsAvecAudition: number;
  auditions: number;
  crees: number;
  modifiees: number;
  supprimees: number;
  inchangees: number;
}

export async function lierAuditionsGouvernement(options: { dryRun?: boolean } = {}): Promise<RapportAuditions> {
  const [postes, reunions, existants] = await Promise.all([
    db().posteMinisteriel.findMany({
      select: {
        id: true, membreId: true, rangProtocolaire: true, dateDebut: true, dateFin: true,
        membre: { select: { prenom: true, nom: true } },
      },
    }),
    db().reunion.findMany({
      where: { type: { not: 'seance' } },
      select: { id: true, dateDebut: true, odjResume: true, odjComplet: true },
    }),
    db().auditionGouvernement.findMany({ select: { id: true, reunionId: true, membreId: true, posteId: true } }),
  ]);

  const candidats: PosteCandidat[] = postes.map((p) => ({
    posteId: p.id,
    membreId: p.membreId,
    rangProtocolaire: p.rangProtocolaire,
    debut: jourDeDate(p.dateDebut),
    fin: p.dateFin ? jourDeDate(p.dateFin) : null,
    nom: normaliser(`${p.membre.prenom} ${p.membre.nom}`).trim(),
  }));

  const voulus: Array<Audition & { reunionId: string }> = [];
  const reunionsAvecAudition = new Set<string>();
  for (const r of reunions) {
    const points = [...pointsDeLOdj(r.odjResume ?? ''), ...pointsDeLOdj(r.odjComplet ?? '')];
    if (points.length === 0) continue;
    for (const a of membresEntendus(points, jourAParis(r.dateDebut), candidats)) {
      voulus.push({ reunionId: r.id, ...a });
      reunionsAvecAudition.add(r.id);
    }
  }

  const cle = (x: { reunionId: string; membreId: string }) => `${x.reunionId}|${x.membreId}`;
  const diff = differencier(existants, voulus, { existant: cle, voulu: cle }, ['posteId']);
  const rapport: RapportAuditions = {
    reunions: reunions.length,
    reunionsAvecAudition: reunionsAvecAudition.size,
    auditions: voulus.length,
    crees: diff.aCreer.length,
    modifiees: diff.aModifier.length,
    supprimees: diff.aSupprimer.length,
    inchangees: diff.inchanges,
  };

  if (existants.length > 0 && diff.aSupprimer.length > existants.length * DISPARITIONS_MAX) {
    throw new Error(
      `Auditions du Gouvernement : ${diff.aSupprimer.length} rapprochements sur ${existants.length} disparaîtraient `
      + `(plus de ${DISPARITIONS_MAX * 100} %), rien n'est écrit`,
    );
  }

  if (!options.dryRun) {
    await db().$transaction(async (tx) => {
      for (const lot of tranches(diff.aSupprimer.map((e) => e.id), TAILLE_LOT)) {
        await tx.auditionGouvernement.deleteMany({ where: { id: { in: lot } } });
      }
      for (const { existant, voulu } of diff.aModifier) {
        await tx.auditionGouvernement.update({ where: { id: existant.id }, data: { posteId: voulu.posteId } });
      }
      for (const lot of tranches(diff.aCreer, TAILLE_LOT)) {
        await tx.auditionGouvernement.createMany({ data: lot });
      }
    }, { timeout: 120_000 });
  }

  logger.info(rapport, 'Auditions du Gouvernement : rapprochement recalculé');
  return rapport;
}
