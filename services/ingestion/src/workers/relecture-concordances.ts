// =============================================================================
// Worker : relecture des passages communs, par lots
// =============================================================================
//
// Un passage commun ne dit pas si l'amendement fait ce que l'organisation
// demande. Un relecteur lit les deux textes en entier et tranche. Au moins un
// élément sur dix est un leurre (deux textes sans passage commun connu) que rien
// ne distingue dans le lot : s'il en accepte trop, tout le lot est refusé.
//
//   lot.json       ce que lit le relecteur. Ni passage surligné ni leurre signalé
//   consigne.md    la question posée
//   verdicts.json  ce que rend le relecteur
//   cle.json       ce que désigne chaque numéro. Ne jamais lui montrer
// =============================================================================

import { randomInt } from 'crypto';
import { mkdir, readFile, writeFile } from 'fs/promises';
import { join } from 'path';
import { PrismaClient } from '@prisma/client';
import { empreinte } from '../utils/empreinte';
import { logger } from '../utils/logger';

let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

export const SENS = ['meme', 'voisin', 'oppose', 'bruit'] as const;
export type Sens = (typeof SENS)[number];

const PART_LEURRES = 0.15;
const LEURRES_MIN = 5;
/** Au-delà, le relecteur accepte n'importe quoi : le lot ne vaut rien. */
export const PART_LEURRES_ACCEPTES_MAX = 0.1;

export const CONSIGNE = `# Relecture : l'amendement fait-il ce que l'organisation déclare demander ?

Chaque élément de \`lot.json\` met face à face :
- une activité de lobbying déclarée à la HATVP (\`objet\`, \`observation\`), par \`organisation\`, parfois pour un client (\`pourLeCompteDe\`) ;
- un amendement (\`dispositif\` : ce qu'il change dans la loi ; \`expose\` : la justification de son auteur).

Lis les deux en entier, puis choisis un \`sens\` :
- \`meme\` : l'amendement fait ce que l'organisation déclare demander, sur la même disposition ;
- \`voisin\` : même sujet, mais mesure différente (autre taux, autre public, simple rapport, partie seulement de la demande) ;
- \`oppose\` : l'amendement fait le contraire de ce qu'elle demande ;
- \`bruit\` : rien de commun, ou seulement un titre, une formule, un nom de programme budgétaire.

Règles :
- En cas de doute entre \`meme\` et \`voisin\`, choisis \`voisin\`. Seul \`meme\` sera publié, avec le nom de l'organisation.
- Une déclaration vague (« échanges sur le projet de loi de finances ») ne demande rien de précis : jamais \`meme\`.
- « Alerter sur un amendement qui… » ou « s'opposer à… » : l'organisation est contre.
- Un sous-amendement ou un amendement de repli qui ne fait qu'une partie de la demande est \`voisin\`.
- Sans \`dispositif\` (la source ne publie pas toujours les tableaux de crédits), l'exposé fait foi s'il dit précisément ce que fait l'amendement.
- Certains éléments n'ont aucun rapport : c'est voulu, réponds \`bruit\`.
- Ne tiens pas compte du groupe politique, ni de ce que tu sais de l'organisation. Seuls comptent les textes donnés.

Rends \`verdicts.json\`, un élément par numéro, sans en sauter :
[{"id": 1, "sens": "meme", "motif": "une phrase qui dit ce qui décide"}]
`;

export interface Element {
  id: number;
  organisation: string;
  pourLeCompteDe: string[];
  exercice: string;
  objet: string;
  observation: string | null;
  dossier: string | null;
  article: string | null;
  dispositif: string | null;
  expose: string | null;
}

interface Couple {
  fiche: string;
  uid: string;
}

interface EntreeDeCle {
  /** Couples de textes identiques, jugés une seule fois. Vide pour un leurre. */
  couples: Couple[];
  /** Condensé des textes lus : un verdict ne s'applique pas à un texte qui a changé depuis. */
  empreinte: string;
}

export interface Cle {
  genere: string;
  elements: Record<string, EntreeDeCle>;
}

export interface Verdict {
  id: number;
  sens: Sens;
  motif: string;
}

/** Un couple à relire, avec ses textes. */
export interface ARelire extends Couple, Omit<Element, 'id'> {
  dossierId: string | null;
}

const textes = (e: Pick<Element, 'objet' | 'observation' | 'dispositif' | 'expose'>): string => empreinte([e.objet, e.observation, e.dispositif, e.expose]);

function melanger<T>(t: T[], hasard: (n: number) => number): T[] {
  for (let i = t.length - 1; i > 0; i--) {
    const j = hasard(i + 1);
    [t[i], t[j]] = [t[j]!, t[i]!];
  }
  return t;
}

/**
 * Compose un lot. Un leurre marie la fiche d'un élément et l'amendement d'un
 * autre, du même dossier si possible : le sujet est proche, donc le piège réel.
 * `lies` : les couples déjà en base, qui ne peuvent pas servir de leurres.
 */
export function composerLot(
  couples: readonly ARelire[],
  lies: ReadonlySet<string>,
  hasard: (n: number) => number = (n) => randomInt(n),
): { lot: Element[]; elements: Cle['elements'] } {
  const groupes = new Map<string, ARelire[]>();
  for (const c of couples) {
    const cle = `${c.organisation}|${textes(c)}`;
    const g = groupes.get(cle);
    if (g) g.push(c);
    else groupes.set(cle, [c]);
  }
  const vrais = [...groupes.values()];

  const nbLeurres = Math.max(LEURRES_MIN, Math.ceil(vrais.length * PART_LEURRES));
  const leurres = new Map<string, ARelire>();
  for (const memeDossier of [true, false]) {
    for (let essai = 0; essai < 50 * nbLeurres && leurres.size < nbLeurres; essai++) {
      const a = vrais[hasard(vrais.length)]![0]!;
      const b = vrais[hasard(vrais.length)]![0]!;
      const cle = `${a.fiche}|${b.uid}`;
      if (a.organisation === b.organisation || a.objet === b.objet || lies.has(cle) || (memeDossier && a.dossierId !== b.dossierId)) continue;
      leurres.set(cle, {
        ...b,
        fiche: a.fiche,
        organisation: a.organisation,
        pourLeCompteDe: a.pourLeCompteDe,
        exercice: a.exercice,
        objet: a.objet,
        observation: a.observation,
      });
    }
  }
  if (leurres.size * 10 < vrais.length + leurres.size) throw new Error(`Pas assez de leurres (${leurres.size} pour ${vrais.length} éléments) : prendre un lot plus varié`);

  const lot: Element[] = [];
  const elements: Cle['elements'] = {};
  const tout = [...vrais.map((g) => ({ e: g[0]!, couples: g })), ...[...leurres.values()].map((e) => ({ e, couples: [] as ARelire[] }))];
  melanger(tout, hasard).forEach(({ e, couples: cs }, i) => {
    const { fiche: _f, uid: _u, dossierId: _d, ...visible } = e;
    lot.push({ id: i + 1, ...visible });
    elements[i + 1] = { couples: cs.map(({ fiche, uid }) => ({ fiche, uid })), empreinte: textes(e) };
  });
  return { lot, elements };
}

export interface Depouillement {
  juges: (Couple & { sens: Sens; empreinte: string })[];
  leurres: number;
  leurresAcceptes: number;
}

/** Contrôle les verdicts d'un lot. Lève une erreur si un seul manque, ou si trop de leurres sont acceptés. */
export function depouiller(cle: Cle, verdicts: readonly Verdict[]): Depouillement {
  const parId = new Map(verdicts.map((v) => [String(v.id), v]));
  const attendus = Object.keys(cle.elements);
  const manquants = attendus.filter((id) => !parId.has(id));
  if (manquants.length > 0 || verdicts.length !== attendus.length) {
    throw new Error(`Lot refusé : ${verdicts.length} verdicts pour ${attendus.length} éléments (manquent : ${manquants.slice(0, 10).join(', ') || 'aucun, numéros en trop ou en double'})`);
  }
  for (const v of verdicts) {
    if (!SENS.includes(v.sens)) throw new Error(`Lot refusé : sens inconnu « ${v.sens} » (n° ${v.id})`);
    if (!v.motif?.trim()) throw new Error(`Lot refusé : verdict sans motif (n° ${v.id})`);
  }
  const leurres = attendus.filter((id) => cle.elements[id]!.couples.length === 0);
  const acceptes = leurres.filter((id) => parId.get(id)!.sens === 'meme');
  if (leurres.length * 10 < attendus.length) throw new Error(`Lot refusé : ${leurres.length} leurres seulement`);
  if (acceptes.length > leurres.length * PART_LEURRES_ACCEPTES_MAX) {
    throw new Error(`Lot refusé : ${acceptes.length} leurres acceptés sur ${leurres.length} (n° ${acceptes.join(', ')})`);
  }
  return {
    juges: attendus.flatMap((id) => cle.elements[id]!.couples.map((c) => ({ ...c, sens: parId.get(id)!.sens, empreinte: cle.elements[id]!.empreinte }))),
    leurres: leurres.length,
    leurresAcceptes: acceptes.length,
  };
}

const EN_ATTENTE = { sens: null, retireLe: null } as const;

const AVEC_TEXTES = {
  id: true,
  activite: {
    select: { id: true, objet: true, observation: true, tiers: true, lobbyiste: { select: { nom: true } }, exercice: { select: { dateDebut: true, dateFin: true } } },
  },
  amendement: { select: { uid: true, articleVise: true, dispositif: true, exposeSommaire: true, dossierId: true, dossier: { select: { titre: true } } } },
} as const;

const jour = (d: Date): string => d.toISOString().slice(0, 10);

/** Écrit un lot à relire dans `dossier`. `max` : nombre de couples, les plus anciens en attente d'abord. */
export async function preparerRelecture(dossier: string, max: number): Promise<{ couples: number; elements: number; restants: number }> {
  const enAttente = await db().concordance.count({ where: EN_ATTENTE });
  if (enAttente === 0) return { couples: 0, elements: 0, restants: 0 };
  const lignes = await db().concordance.findMany({ where: EN_ATTENTE, select: AVEC_TEXTES, orderBy: [{ createdAt: 'asc' }, { activiteId: 'asc' }, { amendementId: 'asc' }], take: max });
  const couples: ARelire[] = lignes.map(({ activite: f, amendement: a }) => ({
    fiche: f.id,
    uid: a.uid,
    dossierId: a.dossierId,
    organisation: f.lobbyiste.nom,
    pourLeCompteDe: f.tiers,
    exercice: `${jour(f.exercice.dateDebut)} / ${jour(f.exercice.dateFin)}`,
    objet: f.objet,
    observation: f.observation,
    dossier: a.dossier?.titre ?? null,
    article: a.articleVise,
    dispositif: a.dispositif,
    expose: a.exposeSommaire,
  }));
  const connus = await db().concordance.findMany({ where: { activiteId: { in: couples.map((c) => c.fiche) } }, select: { activiteId: true, amendement: { select: { uid: true } } } });
  const { lot, elements } = composerLot(couples, new Set(connus.map((c) => `${c.activiteId}|${c.amendement.uid}`)));

  await mkdir(dossier, { recursive: true });
  // `wx` : un lot en cours de relecture ne s'écrase pas.
  const ecrire = (nom: string, contenu: string) => writeFile(join(dossier, nom), contenu, { flag: 'wx' });
  await ecrire('cle.json', JSON.stringify({ genere: new Date().toISOString(), elements } satisfies Cle, null, 1));
  await ecrire('lot.json', JSON.stringify(lot, null, 1));
  await ecrire('consigne.md', CONSIGNE);
  return { couples: couples.length, elements: lot.length, restants: enAttente - couples.length };
}

export interface BilanRelecture {
  leurres: number;
  leurresAcceptes: number;
  poses: Record<Sens, number>;
  /** Déjà relus, retirés ou plus candidats : laissés tels quels. */
  dejaTraites: number;
  /** Un des deux textes a changé depuis la relecture : reste à relire. */
  texteChange: number;
}

/** Pose les verdicts d'un lot sur les couples encore en attente. */
export async function importerRelecture(dossier: string, options: { dryRun?: boolean } = {}): Promise<BilanRelecture> {
  const lire = async <T>(nom: string): Promise<T> => JSON.parse(await readFile(join(dossier, nom), 'utf8')) as T;
  const { juges, leurres, leurresAcceptes } = depouiller(await lire<Cle>('cle.json'), await lire<Verdict[]>('verdicts.json'));

  const lignes = await db().concordance.findMany({ where: { ...EN_ATTENTE, activiteId: { in: juges.map((j) => j.fiche) } }, select: AVEC_TEXTES });
  const enAttente = new Map(lignes.map((l) => [`${l.activite.id}|${l.amendement.uid}`, l]));
  const bilan: BilanRelecture = { leurres, leurresAcceptes, poses: { meme: 0, voisin: 0, oppose: 0, bruit: 0 }, dejaTraites: 0, texteChange: 0 };
  const ids: Record<Sens, string[]> = { meme: [], voisin: [], oppose: [], bruit: [] };
  for (const j of juges) {
    const l = enAttente.get(`${j.fiche}|${j.uid}`);
    if (!l) {
      bilan.dejaTraites++;
    } else if (textes({ objet: l.activite.objet, observation: l.activite.observation, dispositif: l.amendement.dispositif, expose: l.amendement.exposeSommaire }) !== j.empreinte) {
      bilan.texteChange++;
    } else {
      bilan.poses[j.sens]++;
      ids[j.sens].push(l.id);
    }
  }
  if (!options.dryRun) {
    await db().$transaction(SENS.map((sens) => db().concordance.updateMany({ where: { ...EN_ATTENTE, id: { in: ids[sens] } }, data: { sens, relecture: 'aveugle' } })));
  }
  logger.info({ ...bilan, dryRun: options.dryRun ?? false }, 'Concordances : relecture');
  return bilan;
}
