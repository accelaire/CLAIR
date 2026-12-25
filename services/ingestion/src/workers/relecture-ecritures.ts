// =============================================================================
// Worker : relecture des noms inconnus, par lots
// =============================================================================
//
// Un nom cité comme source et absent du dictionnaire attend dans
// `ecritures_en_attente` (`citations-amendements.ts`). Un relecteur dit quelle
// organisation il désigne, ou le refuse. Accepté, il entre au dictionnaire et le
// recalcul de la nuit suivante publie les citations qui l'emploient.
//
// Un leurre est un nom déjà connu, présenté avec des fiches voisines mais sans la
// sienne : le relier à l'une d'elles, c'est relier par ressemblance.
// =============================================================================

import { randomInt } from 'crypto';
import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';
import { ecrireLot, exigerLeurresRefuses, lireLotRelu, melanger, nombreDeLeurres, verdictsParNumero } from '../utils/lot-relecture';
import { cosineSimilarity, TfidfVectorizer } from '../utils/tfidf';
import { suiteDeMots } from '../utils/passage';
import { Lecteur } from './citations-regle';

let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

const CANDIDATS = 5;
const RESSEMBLANCE_MIN = 0.25;

export const CONSIGNE = `# Relecture : quelle organisation ce nom désigne-t-il ?

Chaque élément de \`lot.json\` est un nom que l'auteur d'un amendement cite comme source :
- \`mention\` : le nom, coupé automatiquement, parfois mal ;
- \`exemple\` : une phrase où il apparaît, \`occurrences\` : le nombre d'amendements ;
- \`candidats\` : des organisations au nom voisin. \`identifiantNational\` : son numéro au répertoire de la HATVP, nul si elle n'y est pas inscrite ; \`acteur\` : son identifiant dans CLAIR, si elle y est déjà citée.

Choisis une \`decision\` :
- \`organisation\` : le nom désigne une organisation précise, extérieure au Parlement et à l'État, que la phrase présente comme la source de l'amendement.
  - Elle est dans \`candidats\` : recopie son \`acteur\`, ou à défaut son \`identifiantNational\`.
  - Sinon : \`identifiantNational\` si tu l'as vérifié au répertoire, nul sinon, et \`nom\`, son nom complet.
  - \`ecritures\` : les façons d'écrire son nom à reconnaître désormais, si ce n'est pas la mention telle quelle. Chacune ne doit pouvoir désigner qu'elle : jamais un mot courant, ni un sigle partagé.
- \`refusee\` : une institution, un élu, un groupe ou un parti politique, un rapport, un expert cité en son nom, un nom coupé trop court, un débris de phrase.

Règles :
- Une ressemblance ne suffit pas. Certains éléments n'ont pas la bonne organisation parmi leurs candidats : c'est voulu.
- Une antenne locale (« CRESS de Mayotte ») n'est jamais l'organisation nationale : c'est une organisation à part, avec sa propre fiche ou sans.
- En cas de doute, \`refusee\`. Le nom sera publié à côté de celui de l'auteur.

Rends \`verdicts.json\`, un élément par numéro, sans en sauter :
[{"id": 1, "decision": "organisation", "acteur": "fnsea", "motif": "ce qui décide"},
 {"id": 2, "decision": "organisation", "identifiantNational": null, "nom": "Collectif Vacataires", "ecritures": ["collectif Vacataires"], "motif": "…"},
 {"id": 3, "decision": "refusee", "motif": "…"}]
`;

export interface Candidat {
  acteur: string | null;
  identifiantNational: string | null;
  nom: string;
  sigle: string | null;
}

interface Element {
  id: number;
  mention: string;
  occurrences: number;
  exemple: string;
  candidats: Candidat[];
}

/** Nom à relire : sa clé dans la file. Leurre : l'organisation qu'il désigne vraiment. */
type EntreeDeCle = { attente: string } | { leurre: Pick<Candidat, 'acteur' | 'identifiantNational'> };

export interface Cle {
  genere: string;
  elements: Record<string, EntreeDeCle>;
}

export interface Verdict {
  id: number;
  decision: 'organisation' | 'refusee';
  acteur?: string | null;
  identifiantNational?: string | null;
  nom?: string;
  ecritures?: string[];
  motif: string;
}

/** Les organisations dont le nom, le nom d'usage ou le sigle ressemble le plus à une mention. */
export function chercheurDeCandidats(organisations: ReadonlyArray<Candidat & { noms: readonly string[] }>): (mention: string, sauf?: string | null) => Candidat[] {
  const noms = organisations.flatMap((o, i) => o.noms.map((n) => ({ i, texte: suiteDeMots(n).trim() }))).filter((n) => n.texte !== '');
  const vectoriseur = new TfidfVectorizer();
  const matrice = vectoriseur.fitTransform(noms.map((n) => n.texte));
  return (mention, sauf) => {
    const [vecteur] = vectoriseur.transform([suiteDeMots(mention).trim()]);
    const scores = new Map<number, number>();
    matrice.forEach((ligne, k) => {
      const score = cosineSimilarity(vecteur!, ligne);
      const { i } = noms[k]!;
      if (score >= RESSEMBLANCE_MIN && score > (scores.get(i) ?? 0)) scores.set(i, score);
    });
    return [...scores]
      .filter(([i]) => !sauf || (organisations[i]!.acteur !== sauf && organisations[i]!.identifiantNational !== sauf))
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .slice(0, CANDIDATS)
      .map(([i]) => {
        const { acteur, identifiantNational, nom, sigle } = organisations[i]!;
        return { acteur, identifiantNational, nom, sigle };
      });
  };
}

type AMontrer = Omit<Element, 'id'> & { cle: EntreeDeCle };

/** Mélange noms à relire et leurres. `leurres` : tirés au hasard par l'appelant, chacun avec au moins un candidat trompeur. */
export function composerLot(aRelire: readonly AMontrer[], leurres: readonly AMontrer[], hasard: (n: number) => number = (n) => randomInt(n)): { lot: Element[]; elements: Cle['elements'] } {
  if (leurres.length * 10 < aRelire.length + leurres.length) throw new Error(`Pas assez de leurres (${leurres.length} pour ${aRelire.length} noms)`);
  const elements: Cle['elements'] = {};
  const lot = melanger([...aRelire, ...leurres], hasard).map(({ cle, ...visible }, i) => {
    elements[i + 1] = cle;
    return { id: i + 1, ...visible };
  });
  return { lot, elements };
}

export interface Depouillement {
  juges: Array<{ attente: string; verdict: Verdict }>;
  leurres: number;
  leurresAcceptes: number;
}

/** Contrôle les verdicts d'un lot. Lève une erreur si un seul manque ou est incomplet, ou si trop de leurres sont reliés à la mauvaise organisation. */
export function depouiller(cle: Cle, verdicts: readonly Verdict[]): Depouillement {
  const attendus = Object.keys(cle.elements);
  const parId = verdictsParNumero(attendus, verdicts);
  for (const v of verdicts) {
    if (v.decision !== 'organisation' && v.decision !== 'refusee') throw new Error(`Lot refusé : décision inconnue « ${String(v.decision)} » (n° ${v.id})`);
    if (v.decision === 'organisation' && !v.acteur && !v.identifiantNational && !v.nom?.trim()) throw new Error(`Lot refusé : organisation non désignée (n° ${v.id})`);
    if (v.ecritures?.some((e) => suiteDeMots(e).trim().length < 3)) throw new Error(`Lot refusé : écriture trop courte (n° ${v.id})`);
  }
  const leurres = attendus.filter((id) => 'leurre' in cle.elements[id]!);
  const acceptes = leurres.filter((id) => {
    const { leurre } = cle.elements[id] as { leurre: Pick<Candidat, 'acteur' | 'identifiantNational'> };
    const v = parId.get(id)!;
    return v.decision === 'organisation' && ((v.acteur && v.acteur !== leurre.acteur) || (v.identifiantNational && v.identifiantNational !== leurre.identifiantNational));
  });
  exigerLeurresRefuses(leurres, acceptes, attendus.length);
  return {
    juges: attendus.flatMap((id) => {
      const e = cle.elements[id]!;
      return 'attente' in e ? [{ attente: e.attente, verdict: parId.get(id)! }] : [];
    }),
    leurres: leurres.length,
    leurresAcceptes: acceptes.length,
  };
}

const EN_ATTENTE = { statut: 'a_relire' } as const;

/** Écrit un lot à relire dans `dossier`. `max` : nombre de noms, les plus cités d'abord. */
export async function preparerRelecture(dossier: string, max: number): Promise<{ noms: number; elements: number; restants: number }> {
  const enAttente = await db().ecritureEnAttente.count({ where: EN_ATTENTE });
  if (enAttente === 0) return { noms: 0, elements: 0, restants: 0 };
  const lignes = await db().ecritureEnAttente.findMany({ where: EN_ATTENTE, orderBy: [{ occurrences: 'desc' }, { cle: 'asc' }], take: max });

  const inscrites = await db().lobbyiste.findMany({
    where: { identifiantNational: { not: null } },
    select: { nom: true, nomUsage: true, sigle: true, identifiantNational: true, acteurCite: { select: { id: true } } },
  });
  const acteurs = await db().acteurCite.findMany({ include: { ecritures: { select: { texte: true } }, sources: { select: { phrase: true }, take: 1, where: { retireLe: null } } } });
  const candidats = chercheurDeCandidats([
    ...inscrites.map((l) => ({
      acteur: l.acteurCite?.id ?? null,
      identifiantNational: l.identifiantNational,
      nom: l.nomUsage ?? l.nom,
      sigle: l.sigle,
      noms: [l.nom, l.nomUsage, l.sigle].filter((n): n is string => !!n),
    })),
    ...acteurs.filter((a) => !a.lobbyisteId).map((a) => ({ acteur: a.id, identifiantNational: a.identifiantNational, nom: a.nom, sigle: null, noms: a.ecritures.map((e) => e.texte) })),
  ]);

  const aRelire = lignes.map((l) => ({ mention: l.mention, occurrences: l.occurrences, exemple: l.exemple, candidats: candidats(l.mention), cle: { attente: l.cle } }));
  const leurres: AMontrer[] = [];
  for (const a of melanger([...acteurs], (n) => randomInt(n))) {
    if (leurres.length >= nombreDeLeurres(aRelire.length)) break;
    const phrase = a.sources[0]?.phrase;
    const ecriture = phrase && a.ecritures.map((e) => e.texte).filter((t) => phrase.includes(t)).sort((x, y) => y.length - x.length)[0];
    if (!phrase || !ecriture) continue;
    const trompeurs = candidats(ecriture, a.id);
    if (trompeurs.length === 0) continue;
    // Un nombre tiré parmi les vrais : hors de leur fourchette, il trahirait le leurre.
    leurres.push({ mention: ecriture, occurrences: aRelire[randomInt(aRelire.length)]!.occurrences, exemple: phrase, candidats: trompeurs, cle: { leurre: { acteur: a.id, identifiantNational: a.identifiantNational } } });
  }
  const { lot, elements } = composerLot(aRelire, leurres);
  await ecrireLot(dossier, { lot, cle: { genere: new Date().toISOString(), elements } satisfies Cle, consigne: CONSIGNE });
  return { noms: aRelire.length, elements: lot.length, restants: enAttente - aRelire.length };
}

/** Identifiant d'un acteur dans son adresse : « Fédération des acteurs de la solidarité » → `federation-des-acteurs-de-la-solidarite`. */
export const slugDActeur = (nom: string): string => suiteDeMots(nom.toLowerCase().replaceAll('œ', 'oe')).trim().replaceAll(' ', '-');

export interface BilanRelecture {
  leurres: number;
  leurresAcceptes: number;
  refusees: number;
  ajoutees: number;
  acteursCrees: number;
  /** Déjà relus, ou plus cités : laissés tels quels. */
  dejaTraites: number;
}

/** Pose les verdicts d'un lot sur les noms encore en attente. Les citations se publient au recalcul suivant. */
export async function importerRelecture(dossier: string, options: { dryRun?: boolean } = {}): Promise<BilanRelecture> {
  const { cle, verdicts } = await lireLotRelu<Cle, Verdict>(dossier);
  const { juges, leurres, leurresAcceptes } = depouiller(cle, verdicts);

  const file = new Map((await db().ecritureEnAttente.findMany({ where: { ...EN_ATTENTE, cle: { in: juges.map((j) => j.attente) } } })).map((e) => [e.cle, e]));
  const connus = await db().acteurCite.findMany({ select: { id: true, nom: true, identifiantNational: true } });
  const slugs = new Set(connus.map((a) => a.id));
  const parIdentifiant = new Map(connus.flatMap((a) => (a.identifiantNational ? [[a.identifiantNational, a.id] as const] : [])));
  const dictionnaire = new Map((await db().ecritureActeur.findMany({ select: { texte: true, acteurId: true } })).map((e) => [e.texte, e.acteurId]));

  const acteurs: Array<{ id: string; nom: string; identifiantNational: string | null; lobbyisteId: string | null }> = [];
  const ecritures: Array<{ texte: string; acteurId: string }> = [];
  const statuts: Record<'ajoutee' | 'refusee', string[]> = { ajoutee: [], refusee: [] };
  for (const { attente, verdict: v } of juges) {
    const enAttente = file.get(attente);
    if (!enAttente) continue;
    if (v.decision === 'refusee') {
      statuts.refusee.push(attente);
      continue;
    }
    let acteurId = v.acteur ?? (v.identifiantNational ? parIdentifiant.get(v.identifiantNational) : undefined);
    if (acteurId && !slugs.has(acteurId)) throw new Error(`Lot refusé : acteur inconnu « ${acteurId} » (n° ${v.id})`);
    if (!acteurId) {
      const identifiantNational = v.identifiantNational ?? null;
      const fiche = identifiantNational ? await db().lobbyiste.findUnique({ where: { identifiantNational }, select: { id: true, nom: true, nomUsage: true } }) : null;
      if (identifiantNational && !fiche) throw new Error(`Lot refusé : ${identifiantNational} n'est pas au répertoire (n° ${v.id})`);
      const nom = v.nom?.trim() || (fiche!.nomUsage ?? fiche!.nom);
      acteurId = slugDActeur(nom);
      // Deux noms du même lot peuvent désigner la même organisation nouvelle, jamais une autre déjà connue.
      const cree = acteurs.find((a) => a.id === acteurId);
      if (cree ? cree.identifiantNational !== identifiantNational : slugs.has(acteurId)) throw new Error(`Lot refusé : « ${acteurId} » existe déjà, le désigner par \`acteur\` (n° ${v.id})`);
      if (!cree) {
        acteurs.push({ id: acteurId, nom, identifiantNational, lobbyisteId: fiche?.id ?? null });
        slugs.add(acteurId);
        if (identifiantNational) parIdentifiant.set(identifiantNational, acteurId);
      }
    }
    statuts.ajoutee.push(attente);
    for (const texte of v.ecritures ?? [enAttente.mention]) {
      if (dictionnaire.get(texte) === acteurId) continue;
      if (dictionnaire.has(texte)) throw new Error(`Lot refusé : « ${texte} » désigne déjà ${dictionnaire.get(texte)} (n° ${v.id})`);
      dictionnaire.set(texte, acteurId);
      ecritures.push({ texte, acteurId });
    }
  }
  // Une écriture ambiguë à la casse ou aux accents près arrêterait le recalcul de la nuit : le vérifier ici.
  new Lecteur(
    [...connus, ...acteurs].map((a) => ({ id: a.id, nom: a.nom, ecritures: [...dictionnaire].flatMap(([texte, id]) => (id === a.id ? [texte] : [])) })),
    [],
  );

  if (!options.dryRun) {
    await db().$transaction([
      db().acteurCite.createMany({ data: acteurs }),
      db().ecritureActeur.createMany({ data: ecritures }),
      ...(['ajoutee', 'refusee'] as const).map((statut) => db().ecritureEnAttente.updateMany({ where: { ...EN_ATTENTE, cle: { in: statuts[statut] } }, data: { statut } })),
    ]);
  }
  const bilan: BilanRelecture = {
    leurres,
    leurresAcceptes,
    refusees: statuts.refusee.length,
    ajoutees: statuts.ajoutee.length,
    acteursCrees: acteurs.length,
    dejaTraites: juges.length - file.size,
  };
  logger.info({ ...bilan, dryRun: options.dryRun ?? false }, 'Noms inconnus : relecture');
  return bilan;
}
