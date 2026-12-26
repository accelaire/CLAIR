// =============================================================================
// Worker : relecture des citations que Mistral n'a pas confirmées, par lots
// =============================================================================
//
// Une citation à risque sur laquelle Mistral a une objection attend dans
// `amendements_sources` (motif `a_relire`), invisible. Un relecteur la publie ou
// l'écarte. L'objection ne lui est pas montrée : il jugerait Mistral, pas le texte.
//
// Un leurre est une phrase de `ecarts.json` : la règle y lisait une citation, une
// relecture a établi qu'elle est fausse.
// =============================================================================

import { randomInt } from 'crypto';
import { PrismaClient } from '@prisma/client';
import ecarts from '../sources/lobbying-preuves/ecarts.json';
import { logger } from '../utils/logger';
import { ecrireLot, exigerLeurresRefuses, lireLotRelu, melanger, nombreDeLeurres, verdictsParNumero } from '../utils/lot-relecture';
import { lireOrganisations } from './citations-amendements';
import { Lecteur } from './citations-regle';
import type { OrganisationCitee } from './garde-fou-regle';
import { A_RELIRE } from './preuves-lobbying';

let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

/** Écartée à la relecture : ne revient pas d'elle-même. */
export const RELUE_FAUSSE = 'relue_fausse';

export const CONSIGNE = `# Relecture : cette organisation est-elle à l'origine de l'amendement ?

Chaque élément de \`lot.json\` affirme : « l'auteur de l'amendement nomme cette organisation, avec cette relation ». Juge si c'est vrai, d'après la phrase et l'exposé entier. Certains éléments sont volontairement faux.

- \`relation\` : \`source\` (l'amendement vient d'elle, a été travaillé avec elle, proposé, inspiré ou suggéré par elle), \`soutenu\` (elle le soutient), \`demande\` (il répond à sa demande ou à son alerte).
- \`organisation\`, \`registre\`, \`secteurs\` : l'organisation à laquelle le nom est relié. Un nom de registre est souvent abrégé.
- \`antenne\` : le nom de l'antenne locale, si c'en est une ; nul pour l'organisation nationale.

Choisis un \`verdict\` :
- \`juste\` : l'organisation est bien celle que la phrase nomme, et la phrase parle bien de CET amendement. Une relation voisine reste juste.
- \`faux\` : c'est une autre organisation (homonyme, sigle partagé, nom commun), ou la phrase parle d'autre chose (un autre amendement, un rapport, une mesure existante), ou l'organisation n'est qu'un argument ou une cible, ou la phrase nomme une antenne locale alors que \`antenne\` est nul.

En cas de doute, \`faux\`. Le nom sera publié à côté de celui de l'auteur. Cherche ce qu'un sigle peut désigner d'autre.

Rends \`verdicts.json\`, un élément par numéro, sans en sauter :
[{"id": 1, "verdict": "juste", "motif": "ce qui décide"}, {"id": 2, "verdict": "faux", "motif": "…"}]
`;

interface Element {
  id: number;
  organisation: string;
  registre: string | null;
  secteurs: string | null;
  antenne: string | null;
  relation: string;
  phrase: string;
  expose: string;
}

/** Citations qu'un même verdict tranche, ou leurre. */
type EntreeDeCle = { citations: string[] } | { leurre: string };

export interface Cle {
  genere: string;
  elements: Record<string, EntreeDeCle>;
}

export interface Verdict {
  id: number;
  verdict: 'juste' | 'faux';
  motif: string;
}

type AMontrer = Omit<Element, 'id'> & { cle: EntreeDeCle };

const presenter = (o: OrganisationCitee) => ({ organisation: o.nom, registre: o.inscrite?.nomUsage ?? o.inscrite?.nom ?? null, secteurs: o.inscrite?.secteurs.join(', ') || null });

export function composerLot(aRelire: readonly AMontrer[], leurres: readonly AMontrer[], hasard: (n: number) => number = (n) => randomInt(n)): { lot: Element[]; elements: Cle['elements'] } {
  if (leurres.length * 10 < aRelire.length + leurres.length) throw new Error(`Pas assez de leurres (${leurres.length} pour ${aRelire.length} citations)`);
  const elements: Cle['elements'] = {};
  const lot = melanger([...aRelire, ...leurres], hasard).map(({ cle, ...visible }, i) => {
    elements[i + 1] = cle;
    return { id: i + 1, ...visible };
  });
  return { lot, elements };
}

/** Contrôle les verdicts d'un lot. Lève une erreur s'il est incomplet ou si trop de leurres sont acceptés. */
export function depouiller(cle: Cle, verdicts: readonly Verdict[]): { justes: string[]; fausses: string[]; leurres: number; leurresAcceptes: number } {
  const attendus = Object.keys(cle.elements);
  const parId = verdictsParNumero(attendus, verdicts);
  for (const v of verdicts) if (v.verdict !== 'juste' && v.verdict !== 'faux') throw new Error(`Lot refusé : verdict inconnu « ${String(v.verdict)} » (n° ${v.id})`);
  const leurres = attendus.filter((id) => 'leurre' in cle.elements[id]!);
  const acceptes = leurres.filter((id) => parId.get(id)!.verdict === 'juste');
  exigerLeurresRefuses(leurres, acceptes, attendus.length);
  const jugees = (verdict: Verdict['verdict']) =>
    attendus.flatMap((id) => {
      const e = cle.elements[id]!;
      return 'citations' in e && parId.get(id)!.verdict === verdict ? e.citations : [];
    });
  return { justes: jugees('juste'), fausses: jugees('faux'), leurres: leurres.length, leurresAcceptes: acceptes.length };
}

/** Les phrases fausses connues, chacune avec l'exposé d'un amendement où elle figure. */
async function tirerLeurres(organisations: ReadonlyArray<OrganisationCitee & { id: string }>, combien: number): Promise<AMontrer[]> {
  const parId = new Map(organisations.map((o) => [o.id, o]));
  const lecteur = new Lecteur(organisations, []);
  const leurres: AMontrer[] = [];
  for (const { phrase, acteur } of melanger([...ecarts], (n) => randomInt(n))) {
    if (leurres.length >= combien) break;
    const lue = lecteur.lire(phrase).citations.find((c) => acteur === null || c.acteurId === acteur);
    const a = lue && (await db().amendement.findFirst({ where: { exposeSommaire: { contains: phrase.slice(0, 80) } }, select: { exposeSommaire: true }, orderBy: { id: 'asc' } }));
    if (!lue || !a?.exposeSommaire) continue;
    leurres.push({ ...presenter(parId.get(lue.acteurId)!), antenne: lue.antenne, relation: lue.relation, phrase, expose: a.exposeSommaire, cle: { leurre: phrase } });
  }
  return leurres;
}

const EN_ATTENTE = { motifRetrait: A_RELIRE, retireLe: { not: null } } as const;

/** Écrit un lot à relire dans `dossier`. `max` : nombre de textes différents, les plus anciens d'abord. */
export async function preparerRelecture(dossier: string, max: number): Promise<{ citations: number; elements: number; restantes: number }> {
  const lignes = await db().amendementSource.findMany({
    where: EN_ATTENTE,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, acteurId: true, relation: true, phrase: true, nomTelQuel: true, amendement: { select: { exposeSommaire: true } } },
  });
  if (lignes.length === 0) return { citations: 0, elements: 0, restantes: 0 };
  const organisations = await lireOrganisations(db());
  const parId = new Map(organisations.map((o) => [o.id, o]));

  const parTexte = new Map<string, AMontrer & { cle: { citations: string[] } }>();
  for (const l of lignes) {
    const expose = l.amendement.exposeSommaire ?? '';
    const cle = [l.acteurId, l.relation, l.nomTelQuel, l.phrase, expose].join('|');
    const deja = parTexte.get(cle);
    if (deja) deja.cle.citations.push(l.id);
    else if (parTexte.size < max) parTexte.set(cle, { ...presenter(parId.get(l.acteurId)!), antenne: l.nomTelQuel, relation: l.relation, phrase: l.phrase, expose, cle: { citations: [l.id] } });
  }
  const aRelire = [...parTexte.values()];
  const { lot, elements } = composerLot(aRelire, await tirerLeurres(organisations, nombreDeLeurres(aRelire.length)));
  await ecrireLot(dossier, { lot, cle: { genere: new Date().toISOString(), elements } satisfies Cle, consigne: CONSIGNE });
  const citations = aRelire.reduce((n, e) => n + e.cle.citations.length, 0);
  return { citations, elements: lot.length, restantes: lignes.length - citations };
}

export interface BilanRelecture {
  leurres: number;
  leurresAcceptes: number;
  publiees: number;
  ecartees: number;
  /** Déjà tranchées, ou dont la phrase a changé depuis : laissées telles quelles. */
  dejaTraitees: number;
}

/** Pose les verdicts d'un lot sur les citations encore en attente. */
export async function importerRelecture(dossier: string, options: { dryRun?: boolean } = {}): Promise<BilanRelecture> {
  const { cle, verdicts } = await lireLotRelu<Cle, Verdict>(dossier);
  const { justes, fausses, leurres, leurresAcceptes } = depouiller(cle, verdicts);
  const enAttente = new Set((await db().amendementSource.findMany({ where: { ...EN_ATTENTE, id: { in: [...justes, ...fausses] } }, select: { id: true } })).map((s) => s.id));
  const [publier, ecarter] = [justes, fausses].map((ids) => ids.filter((id) => enAttente.has(id))) as [string[], string[]];
  if (!options.dryRun) {
    await db().$transaction([
      db().amendementSource.updateMany({ where: { ...EN_ATTENTE, id: { in: publier } }, data: { retireLe: null, motifRetrait: null } }),
      db().amendementSource.updateMany({ where: { ...EN_ATTENTE, id: { in: ecarter } }, data: { motifRetrait: RELUE_FAUSSE } }),
    ]);
  }
  const bilan = { leurres, leurresAcceptes, publiees: publier.length, ecartees: ecarter.length, dejaTraitees: justes.length + fausses.length - enAttente.size };
  logger.info({ ...bilan, dryRun: options.dryRun ?? false }, 'Citations : relecture');
  return bilan;
}
