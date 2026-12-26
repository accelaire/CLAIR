// =============================================================================
// Worker : de qui vient un amendement, chaque nuit
// =============================================================================
//
// Relit les exposés (`citations-regle.ts`), cherche les amendements de même texte
// (`jumeaux-regle.ts`) et met à jour `amendements_sources`, `amendements_jumeaux`
// et la file des noms inconnus (`ecritures_en_attente`), jamais publiés.
//
// Recalcul complet, écrit par différence : une écriture ajoutée au dictionnaire
// vaut pour tous les amendements, et le compte des noms inconnus reste juste.
//
// Un lien qui ne sort plus se retire et revient s'il ressort. Un retrait fait à
// la main (`depublier-preuve-lobbying`) ne se lève qu'à la main.
//
// Une citation nouvelle et à risque (`garde-fou-regle.ts`) n'est pas publiée : elle
// attend dans la même table, retirée avec le motif `a_verifier`, l'avis de Mistral.
// =============================================================================

import { Prisma, PrismaClient } from '@prisma/client';
import corrections from '../sources/lobbying-preuves/corrections.json';
import ecarts from '../sources/lobbying-preuves/ecarts.json';
import { nomDeLAntenne } from '../sources/lobbying-preuves/livraison';
import { lireParCurseur } from '../utils/lecture-curseur';
import { logger } from '../utils/logger';
import { contientPassage, suiteDeMots } from '../utils/passage';
import { tranches } from '../utils/synchro-differentielle';
import { Lecteur, METHODE_CITATIONS, phrasesDOrigine, RELATIONS_PAR_FORCE, type Citation } from './citations-regle';
import { couplesAComparer, ficheJumeau, METHODE_JUMEAUX, niveauDe, recouvrement, suitesDe, type FicheJumeau } from './jumeaux-regle';
import { estARisque, risquesDe, type OrganisationCitee } from './garde-fou-regle';
import { A_VERIFIER, ATTENTES, PLUS_RECONNU, RETRAITS_AUTOMATIQUES, TEXTE_CHANGE } from './preuves-lobbying';

let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

const TAILLE_LOT = 1000;
/** Au-delà, c'est la règle, le dictionnaire ou une source qui a cassé : rien n'est écrit. */
const PART_RETIREE_MAX = 0.05;

/** Les mêmes amendements que la relecture de décembre 2026 : l'Assemblée depuis la 17e législature, et le Sénat. */
const PERIMETRE = Prisma.sql`(a.chambre = 'senat' OR a.legislature >= 17)`;

interface AmendementLu {
  id: string;
  chambre: string;
  texteRef: string | null;
  dossierId: string | null;
  idDiscussionIdentique: string | null;
  dispositif: string | null;
  expose: string | null;
}

const AMENDEMENTS = Prisma.sql`
  SELECT a.id, a.chambre, a.texte_ref AS "texteRef", a.dossier_id AS "dossierId", a.id_discussion_identique AS "idDiscussionIdentique",
         a.dispositif, a.expose_sommaire AS expose
  FROM amendements a WHERE ${PERIMETRE}`;

/** Les organisations citées par un exposé, chacune une fois : la phrase au lien le plus direct, la première à égalité. */
export function citationsDe(expose: string | null, lecteur: Lecteur): { citations: Array<Citation & { phrase: string }>; inconnus: Array<{ nom: string; phrase: string }> } {
  const citations = new Map<string, Citation & { phrase: string }>();
  const inconnus = new Map<string, { nom: string; phrase: string }>();
  for (const phrase of phrasesDOrigine(expose ?? '')) {
    const lecture = lecteur.lire(phrase);
    for (const c of lecteur.selonLExpose(lecture.citations, expose ?? '')) {
      const deja = citations.get(c.acteurId);
      if (!deja || RELATIONS_PAR_FORCE.indexOf(c.relation) < RELATIONS_PAR_FORCE.indexOf(deja.relation)) citations.set(c.acteurId, { ...c, phrase });
    }
    for (const nom of lecture.inconnus) {
      const cle = suiteDeMots(nom);
      if (!inconnus.has(cle)) inconnus.set(cle, { nom, phrase });
    }
  }
  return { citations: [...citations.values()], inconnus: [...inconnus.values()] };
}

interface LienEnBase {
  id: string;
  retireLe: Date | null;
  motifRetrait: string | null;
}

export interface EcartDeLiens<E, V> {
  aCreer: V[];
  /** Changés, ou retirés automatiquement et revenus. */
  aModifier: Array<{ existant: E; voulu: V }>;
  aRetirer: E[];
  inchanges: number;
  /** Retirés à la main : ni comparés, ni rétablis. */
  retiresALaMain: number;
  /** Jamais publiés, dont la phrase a changé : à vérifier de nouveau. */
  aReverifier: Array<{ existant: E; voulu: V }>;
  /** Jamais publiés, et plus reconnus : à oublier. */
  aOublier: E[];
}

/** Compare les liens calculés à ceux en base. */
export function comparerLiens<E extends LienEnBase, V extends object>(
  enBase: readonly E[],
  voulus: ReadonlyMap<string, V>,
  cle: (e: E) => string,
  champs: readonly (keyof V & keyof E & string)[],
): EcartDeLiens<E, V> {
  const ecart: EcartDeLiens<E, V> = { aCreer: [], aModifier: [], aRetirer: [], inchanges: 0, retiresALaMain: 0, aReverifier: [], aOublier: [] };
  const connus = new Set<string>();
  for (const e of enBase) {
    const k = cle(e);
    connus.add(k);
    const v = voulus.get(k);
    if (e.retireLe && ATTENTES.includes(e.motifRetrait ?? '')) {
      if (!v) ecart.aOublier.push(e);
      else if (champs.some((c) => (e[c] as unknown) !== v[c])) ecart.aReverifier.push({ existant: e, voulu: v });
      else ecart.inchanges++;
    } else if (e.retireLe && !RETRAITS_AUTOMATIQUES.includes(e.motifRetrait ?? '')) ecart.retiresALaMain++;
    else if (!v) {
      if (!e.retireLe) ecart.aRetirer.push(e);
    } else if (e.retireLe || champs.some((c) => (e[c] as unknown) !== v[c])) ecart.aModifier.push({ existant: e, voulu: v });
    else ecart.inchanges++;
  }
  for (const [k, v] of voulus) if (!connus.has(k)) ecart.aCreer.push(v);
  return ecart;
}

interface SourceVoulue {
  amendementId: string;
  acteurId: string;
  relation: string;
  phrase: string;
  nomTelQuel: string | null;
  methode: string;
}

interface JumeauVoulu {
  amendementId: string;
  citantId: string;
  niveau: string;
  recouvrement: number;
  methode: string;
}

interface EnAttente {
  cle: string;
  mention: string;
  occurrences: number;
  exemple: string;
}

const cleSource = (s: { amendementId: string; acteurId: string }): string => `${s.amendementId}|${s.acteurId}`;
const cleJumeau = (j: { amendementId: string; citantId: string }): string => `${j.amendementId}|${j.citantId}`;

/**
 * Un nom inconnu et ses façons d'être écrit. Les amendements arrivent dans un ordre
 * quelconque : à égalité, le plus petit `id` tranche, sinon la file changerait chaque nuit.
 */
class NomInconnu {
  private readonly ecrits = new Map<string, { fois: number; premier: string; phrase: string }>();

  ajouter(amendementId: string, nom: string, phrase: string): void {
    const e = this.ecrits.get(nom);
    if (!e) this.ecrits.set(nom, { fois: 1, premier: amendementId, phrase });
    else {
      e.fois++;
      if (amendementId < e.premier) Object.assign(e, { premier: amendementId, phrase });
    }
  }

  /** L'écriture la plus fréquente, et la phrase du premier amendement où le nom figure. */
  bilan(): Omit<EnAttente, 'cle'> {
    const parAnciennete = [...this.ecrits].sort(([, a], [, b]) => (a.premier < b.premier ? -1 : 1));
    return {
      mention: parAnciennete.reduce((le, e) => (e[1].fois > le[1].fois ? e : le))[0],
      occurrences: parAnciennete.reduce((n, [, e]) => n + e.fois, 0),
      exemple: parAnciennete[0]![1].phrase,
    };
  }
}

/** Lit tout le corpus, sans rien écrire. */
async function calculer(lecteur: Lecteur): Promise<{ amendementsLus: number; sources: Map<string, SourceVoulue>; jumeaux: Map<string, JumeauVoulu>; enAttente: EnAttente[] }> {
  const sources = new Map<string, SourceVoulue>();
  const fiches: FicheJumeau[] = [];
  /** Vrai si l'amendement cite une organisation, faux s'il ne cite que des antennes locales. */
  const citants = new Map<string, boolean>();
  const inconnus = new Map<string, NomInconnu>();
  let amendementsLus = 0;

  await lireParCurseur(db(), AMENDEMENTS, async (lots: AsyncIterable<AmendementLu[]>) => {
    for await (const lot of lots) {
      amendementsLus += lot.length;
      for (const a of lot) {
        const { citations, inconnus: noms } = citationsDe(a.expose, lecteur);
        for (const c of citations) {
          // Une antenne relue garde le nom que la relecture lui a donné, plus complet.
          const nomTelQuel = c.antenne && (nomDeLAntenne(c.phrase, (corrections.antennes as Record<string, string[]>)[c.acteurId] ?? []) ?? c.antenne);
          const s = { amendementId: a.id, acteurId: c.acteurId, relation: c.relation, phrase: c.phrase, nomTelQuel, methode: METHODE_CITATIONS };
          sources.set(cleSource(s), s);
          citants.set(a.id, (citants.get(a.id) ?? false) || nomTelQuel === null);
        }
        for (const { nom, phrase } of noms) {
          const cle = suiteDeMots(nom).trim();
          let vu = inconnus.get(cle);
          if (!vu) inconnus.set(cle, (vu = new NomInconnu()));
          vu.ajouter(a.id, nom, phrase);
        }
        fiches.push(ficheJumeau(a));
      }
    }
  });

  const couples = couplesAComparer(fiches, (id) => !citants.has(id), (id) => citants.get(id) === true);
  const suites = new Map<string, Set<string>>();
  for (const lot of tranches([...new Set(couples.flatMap(([a, b]) => [a.id, b.id]))], 2000)) {
    const lignes = await db().amendement.findMany({ where: { id: { in: lot } }, select: { id: true, exposeSommaire: true } });
    for (const l of lignes) suites.set(l.id, suitesDe(l.exposeSommaire));
  }
  const jumeaux = new Map<string, JumeauVoulu>();
  for (const [a, b] of couples) {
    const r = recouvrement(suites.get(a.id)!, suites.get(b.id)!);
    const niveau = niveauDe(a, b, r);
    if (!niveau) continue;
    const j = { amendementId: a.id, citantId: b.id, niveau, recouvrement: Math.round(r * 100) / 100, methode: METHODE_JUMEAUX };
    jumeaux.set(cleJumeau(j), j);
  }

  const enAttente = [...inconnus].map(([cle, vu]) => ({ cle, ...vu.bilan() }));
  return { amendementsLus, sources, jumeaux, enAttente };
}

interface BilanDeLiens {
  calcules: number;
  crees: number;
  modifies: number;
  retires: number;
  retiresALaMain: number;
}

export interface BilanSources extends BilanDeLiens {
  /** Parmi `crees` : à risque, donc pas publiées avant l'avis de Mistral. */
  misesEnAttente: number;
}

export interface BilanCitations {
  amendementsLus: number;
  sources: BilanSources;
  jumeaux: BilanDeLiens;
  enAttente: { aRelire: number; nouvelles: number };
}

/** Les organisations citées, avec ce que le registre en dit : pour lire les phrases, puis pour vérifier les citations. */
export async function lireOrganisations(prisma: PrismaClient): Promise<Array<OrganisationCitee & { id: string }>> {
  const acteurs = await prisma.acteurCite.findMany({
    select: {
      id: true,
      nom: true,
      ecritures: { select: { texte: true } },
      lobbyiste: { select: { nom: true, nomUsage: true, secteurs: { select: { secteur: { select: { label: true } } } } } },
    },
  });
  return acteurs.map(({ id, nom, ecritures, lobbyiste: l }) => ({
    id,
    nom,
    ecritures: ecritures.map((e) => e.texte),
    inscrite: l ? { nom: l.nom, nomUsage: l.nomUsage, secteurs: l.secteurs.map((s) => s.secteur.label) } : null,
  }));
}

/** Recalcule citations, jumeaux et noms inconnus. `dryRun` : compte sans écrire. */
export async function recalculerCitations(options: { dryRun?: boolean } = {}): Promise<BilanCitations> {
  const acteurs = await lireOrganisations(db());
  if (acteurs.length === 0) throw new Error("Dictionnaire des organisations vide : lancer d'abord importer-preuves-lobbying");
  const { amendementsLus, sources, jumeaux, enAttente } = await calculer(new Lecteur(acteurs, ecarts));

  // `methode` n'est pas comparée : un lien garde la version de la règle qui l'a établi.
  const dSources = comparerLiens(await db().amendementSource.findMany(), sources, cleSource, ['relation', 'phrase', 'nomTelQuel']);
  const dJumeaux = comparerLiens(await db().amendementJumeau.findMany(), jumeaux, cleJumeau, ['niveau', 'recouvrement']);
  for (const [quoi, d] of [
    ['citations', dSources],
    ['jumeaux', dJumeaux],
  ] as const) {
    const total = d.inchanges + d.aModifier.length + d.aRetirer.length;
    if (d.aRetirer.length > total * PART_RETIREE_MAX) throw new Error(`Recalcul refusé : ${d.aRetirer.length} ${quoi} à retirer sur ${total}`);
  }

  // Une phrase disparue : le texte a changé. Encore là : c'est la règle ou le dictionnaire.
  const exposes = new Map(
    (await db().amendement.findMany({ where: { id: { in: dSources.aRetirer.map((s) => s.amendementId) } }, select: { id: true, exposeSommaire: true } })).map((a) => [a.id, a.exposeSommaire]),
  );
  const disparues = dSources.aRetirer.filter((s) => !contientPassage(exposes.get(s.amendementId), s.phrase)).map((s) => s.id);
  const nonReconnues = dSources.aRetirer.map((s) => s.id).filter((id) => !disparues.includes(id));

  const organisations = new Map(acteurs.map((a) => [a.id, a]));
  const exposesNouveaux = new Map<string, string | null>();
  for (const lot of tranches([...new Set(dSources.aCreer.map((s) => s.amendementId))], 2000)) {
    for (const a of await db().amendement.findMany({ where: { id: { in: lot } }, select: { id: true, exposeSommaire: true } })) exposesNouveaux.set(a.id, a.exposeSommaire);
  }
  const attente = { retireLe: new Date(), motifRetrait: A_VERIFIER };
  const aCreer = dSources.aCreer.map((s) =>
    estARisque(risquesDe({ phrase: s.phrase, expose: exposesNouveaux.get(s.amendementId) ?? '', organisation: organisations.get(s.acteurId)! })) ? { ...s, ...attente } : s,
  );

  const file = new Map((await db().ecritureEnAttente.findMany()).map((e) => [e.cle, e]));
  const nouvelles = enAttente.filter((e) => !file.has(e.cle));
  const changees = enAttente.filter((e) => {
    const f = file.get(e.cle);
    return f?.statut === 'a_relire' && (f.occurrences !== e.occurrences || f.mention !== e.mention || f.exemple !== e.exemple);
  });
  const vues = new Set(enAttente.map((e) => e.cle));
  const abandonnees = [...file.values()].filter((e) => e.statut === 'a_relire' && !vues.has(e.cle)).map((e) => e.cle);

  if (!options.dryRun) {
    const retrait = (motifRetrait: string) => ({ retireLe: new Date(), motifRetrait });
    const publie = { retireLe: null, motifRetrait: null };
    await db().$transaction(
      async (tx) => {
        for (const lot of tranches(aCreer, TAILLE_LOT)) await tx.amendementSource.createMany({ data: lot });
        for (const { existant, voulu } of dSources.aModifier) await tx.amendementSource.update({ where: { id: existant.id }, data: { ...voulu, ...publie } });
        for (const { existant, voulu } of dSources.aReverifier) await tx.amendementSource.update({ where: { id: existant.id }, data: { ...voulu, ...attente } });
        if (dSources.aOublier.length > 0) await tx.amendementSource.deleteMany({ where: { id: { in: dSources.aOublier.map((s) => s.id) }, motifRetrait: { in: [...ATTENTES] } } });
        if (disparues.length > 0) await tx.amendementSource.updateMany({ where: { id: { in: disparues } }, data: retrait(TEXTE_CHANGE) });
        if (nonReconnues.length > 0) await tx.amendementSource.updateMany({ where: { id: { in: nonReconnues } }, data: retrait(PLUS_RECONNU) });
        for (const lot of tranches(dJumeaux.aCreer, TAILLE_LOT)) await tx.amendementJumeau.createMany({ data: lot });
        for (const { existant, voulu } of dJumeaux.aModifier) await tx.amendementJumeau.update({ where: { id: existant.id }, data: { ...voulu, ...publie } });
        for (const lot of tranches(dJumeaux.aRetirer, TAILLE_LOT)) await tx.amendementJumeau.updateMany({ where: { id: { in: lot.map((j) => j.id) } }, data: retrait(PLUS_RECONNU) });
        for (const lot of tranches(nouvelles, TAILLE_LOT)) await tx.ecritureEnAttente.createMany({ data: lot });
        for (const { cle, ...data } of changees) await tx.ecritureEnAttente.update({ where: { cle }, data });
        for (const lot of tranches(abandonnees, TAILLE_LOT)) await tx.ecritureEnAttente.deleteMany({ where: { cle: { in: lot }, statut: 'a_relire' } });
      },
      { timeout: 300_000, maxWait: 10_000 },
    );
  }

  const compte = (calcules: number, d: { aCreer: unknown[]; aModifier: unknown[]; aRetirer: unknown[]; retiresALaMain: number }): BilanDeLiens => ({
    calcules,
    crees: d.aCreer.length,
    modifies: d.aModifier.length,
    retires: d.aRetirer.length,
    retiresALaMain: d.retiresALaMain,
  });
  const relues = enAttente.filter((e) => (file.get(e.cle)?.statut ?? 'a_relire') !== 'a_relire').length;
  const bilan: BilanCitations = {
    amendementsLus,
    sources: { ...compte(sources.size, dSources), misesEnAttente: aCreer.filter((s) => 'motifRetrait' in s).length },
    jumeaux: compte(jumeaux.size, dJumeaux),
    enAttente: { aRelire: enAttente.length - relues, nouvelles: nouvelles.length },
  };
  logger.info({ ...bilan, dryRun: options.dryRun ?? false }, 'Citations des amendements : recalcul');
  return bilan;
}
