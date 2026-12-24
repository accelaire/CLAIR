// =============================================================================
// D'où vient le texte d'un amendement
// =============================================================================
//
// Trois faits, calculés et relus par l'ingestion (`workers/preuves-lobbying`) :
// une organisation que l'auteur cite dans son exposé, un amendement de même
// texte qui en cite une, un passage commun avec une déclaration au répertoire
// de la HATVP. Aucun ne dit qui a écrit le texte.
//
// Lus à chaque requête, jamais mis en cache Redis : une rectification
// (`depublier-preuve-lobbying`) prend effet tout de suite.
// =============================================================================

import type { Prisma, PrismaClient } from '@prisma/client';

/** Fermé par défaut : ni champ, ni route, ni mention dans la documentation. */
export const preuvesOuvertes = (): boolean => process.env.LOBBYING_PREUVES === '1';

export const SOURCE_PUBLIEE = { retireLe: null, acteur: { retireLe: null } } satisfies Prisma.AmendementSourceWhereInput;

/** Une fiche masquée (doublon, rectification) n'est montrée nulle part, par aucun chemin. */
export const CONCORDANCE_PUBLIEE = { sens: 'meme', retireLe: null, activite: { masquee: null } } satisfies Prisma.ConcordanceWhereInput;

/** Le fait porte sur le jumeau : sans source publiée chez lui, il n'y a rien à montrer. */
export const JUMEAU_PUBLIE = { retireLe: null, citant: { sourcesCitees: { some: SOURCE_PUBLIEE } } } satisfies Prisma.AmendementJumeauWhereInput;

export const SOURCE_SELECT = {
  relation: true,
  phrase: true,
  nomTelQuel: true,
  acteur: { select: { id: true, nom: true, lobbyisteId: true } },
} satisfies Prisma.AmendementSourceSelect;

export interface SourceCitee {
  /** `source` : l'auteur la cite comme source ; `soutenu` : il indique son soutien ; `demande` : il dit répondre à sa demande. */
  relation: string;
  phrase: string;
  acteur: {
    /** Nul pour une antenne locale, jamais reliée à l'organisation nationale. */
    slug: string | null;
    nom: string;
    /** Sa fiche, si elle est inscrite au répertoire. */
    lobbyisteId: string | null;
    antenneLocale: boolean;
  };
}

export function versSource(s: Prisma.AmendementSourceGetPayload<{ select: typeof SOURCE_SELECT }>): SourceCitee {
  return {
    relation: s.relation,
    phrase: s.phrase,
    acteur: s.nomTelQuel
      ? { slug: null, nom: s.nomTelQuel, lobbyisteId: null, antenneLocale: true }
      : { slug: s.acteur.id, nom: s.acteur.nom, lobbyisteId: s.acteur.lobbyisteId, antenneLocale: false },
  };
}

/** À trier ensuite par `parRelation`, stable : la relation la plus directe d'abord, puis le nom. */
export const ORDRE_DES_SOURCES: Prisma.AmendementSourceOrderByWithRelationInput[] = [{ acteur: { nom: 'asc' } }, { id: 'asc' }];
const RANG = ['source', 'demande', 'soutenu'];
export const parRelation = (a: { relation: string }, b: { relation: string }): number => RANG.indexOf(a.relation) - RANG.indexOf(b.relation);

export interface OrigineEnListe {
  sources?: SourceCitee[];
  jumeauxCitantsCount?: number;
  concordancesCount?: number;
}

/**
 * Ajoute à chaque amendement les sources que son auteur cite, et le nombre de
 * jumeaux qui en citent et de passages communs : leur détail se lit par
 * `/lobbying/amendements/{uid}`. À appeler hors du cache.
 */
export async function avecOrigine<T extends { id: string }>(prisma: PrismaClient, amendements: T[]): Promise<Array<T & OrigineEnListe>> {
  if (!preuvesOuvertes() || amendements.length === 0) return amendements;
  const desAmendements = { amendementId: { in: amendements.map((a) => a.id) } };
  const [sources, jumeaux, concordances] = await Promise.all([
    prisma.amendementSource.findMany({ where: { ...desAmendements, ...SOURCE_PUBLIEE }, select: { ...SOURCE_SELECT, amendementId: true }, orderBy: ORDRE_DES_SOURCES }),
    prisma.amendementJumeau.groupBy({ by: ['amendementId'], where: { ...desAmendements, ...JUMEAU_PUBLIE }, _count: { _all: true } }),
    prisma.concordance.groupBy({ by: ['amendementId'], where: { ...desAmendements, ...CONCORDANCE_PUBLIEE }, _count: { _all: true } }),
  ]);
  const parAmendement = new Map<string, SourceCitee[]>();
  for (const s of sources) {
    const liste = parAmendement.get(s.amendementId) ?? [];
    liste.push(versSource(s));
    parAmendement.set(s.amendementId, liste);
  }
  const nbJumeaux = new Map(jumeaux.map((j) => [j.amendementId, j._count._all]));
  const nbConcordances = new Map(concordances.map((c) => [c.amendementId, c._count._all]));
  return amendements.map((a) => ({
    ...a,
    sources: (parAmendement.get(a.id) ?? []).sort(parRelation),
    jumeauxCitantsCount: nbJumeaux.get(a.id) ?? 0,
    concordancesCount: nbConcordances.get(a.id) ?? 0,
  }));
}

// -----------------------------------------------------------------------------
// Passages
// -----------------------------------------------------------------------------

/** Autour du passage, de quoi le situer. */
const CONTEXTE = 180;

export interface PassageEnContexte {
  avant: string;
  passage: string;
  apres: string;
}

const plat = (t: string): string => t.replace(/&amp;/g, '&').replace(/\s+/gu, ' ');

/** Où est le passage dans le texte, aux espaces près. */
export function situer(texte: string | null, passage: string): { debut: number; fin: number } | null {
  const debut = plat(texte ?? '').indexOf(plat(passage).trim());
  return debut < 0 ? null : { debut, fin: debut + plat(passage).trim().length };
}

/** Le passage et les mots qui l'entourent. Introuvable, il est donné seul. */
export function enContexte(texte: string | null, passage: string): PassageEnContexte {
  const ou = situer(texte, passage);
  if (!ou) return { avant: '', passage: plat(passage).trim(), apres: '' };
  const t = plat(texte!);
  let debut = Math.max(0, ou.debut - CONTEXTE);
  let fin = Math.min(t.length, ou.fin + CONTEXTE);
  // Coupé entre deux mots, jamais dedans.
  if (debut > 0) debut = Math.min(ou.debut, t.indexOf(' ', debut) + 1 || ou.debut);
  if (fin < t.length) fin = Math.max(ou.fin, t.lastIndexOf(' ', fin));
  return {
    avant: `${debut > 0 ? '… ' : ''}${t.slice(debut, ou.debut).trimStart()}`,
    passage: t.slice(ou.debut, ou.fin),
    apres: `${t.slice(ou.fin, fin).trimEnd()}${fin < t.length ? ' …' : ''}`,
  };
}

export const CONCORDANCE_SELECT = {
  amendementId: true,
  champHatvp: true,
  passageHatvp: true,
  champAmendement: true,
  passageAmendement: true,
  activite: {
    select: {
      id: true,
      objet: true,
      observation: true,
      datePublication: true,
      enPropre: true,
      tiers: true,
      retireeLe: true,
      dernierePresenceLe: true,
      exercice: { select: { dateDebut: true, dateFin: true } },
      lobbyiste: { select: { id: true, nom: true, nomUsage: true } },
    },
  },
} satisfies Prisma.ConcordanceSelect;

type ConcordanceLue = Prisma.ConcordanceGetPayload<{ select: typeof CONCORDANCE_SELECT }>;

/** Au-delà, les premiers mandants seulement : `tiersCount` est leur nombre. */
const TIERS_MAX = 10;

/** Part du plus court des deux passages qu'il faut en commun pour en faire un seul bloc. */
const RECOUVREMENT_MIN = 0.8;

/**
 * Les passages d'un amendement qu'on lit aussi dans des déclarations HATVP, un
 * bloc par passage : plusieurs organisations, ou plusieurs fiches de la même,
 * déclarent souvent le même. Le plus long mène le bloc, et ses déclarations
 * vont du passage le plus long au plus court.
 */
export function blocsDeConcordance(amendement: { exposeSommaire: string | null; dispositif: string | null }, concordances: readonly ConcordanceLue[]) {
  const blocs: Array<{ champ: string; debut: number; fin: number; passage: string; lignes: ConcordanceLue[] }> = [];
  const parLongueur = [...concordances].sort(
    (a, b) => b.passageAmendement.length - a.passageAmendement.length || b.passageHatvp.length - a.passageHatvp.length || a.activite.id.localeCompare(b.activite.id),
  );
  const texteDe = (champ: string) => (champ === 'dispositif' ? amendement.dispositif : amendement.exposeSommaire);
  for (const c of parLongueur) {
    const ou = situer(texteDe(c.champAmendement), c.passageAmendement);
    // Un passage que l'amendement ne contient plus attend la vérification de la nuit.
    if (!ou) continue;
    const bloc = blocs.find(
      (b) => b.champ === c.champAmendement && Math.min(b.fin, ou.fin) - Math.max(b.debut, ou.debut) >= RECOUVREMENT_MIN * (ou.fin - ou.debut),
    );
    if (bloc) bloc.lignes.push(c);
    else blocs.push({ champ: c.champAmendement, ...ou, passage: c.passageAmendement, lignes: [c] });
  }
  return blocs.map(({ champ, passage, lignes }) => ({
    champAmendement: champ,
    passageAmendement: enContexte(texteDe(champ), passage),
    declarations: lignes.map(({ activite: a, champHatvp, passageHatvp }) => ({
      fiche: a.id,
      organisation: a.lobbyiste,
      champHatvp,
      passageHatvp: enContexte(champHatvp === 'objet' ? a.objet : a.observation, passageHatvp),
      exerciceDebut: a.exercice.dateDebut,
      exerciceFin: a.exercice.dateFin,
      datePublication: a.datePublication,
      enPropre: a.enPropre,
      tiers: a.tiers.slice(0, TIERS_MAX),
      tiersCount: a.tiers.length,
      retireeLe: a.retireeLe,
      dernierePresenceLe: a.dernierePresenceLe,
    })),
  }));
}
