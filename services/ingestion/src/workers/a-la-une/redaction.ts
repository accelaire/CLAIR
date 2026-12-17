// =============================================================================
// À la une : la rédaction du titre et du chapô (lot B de SPEC-A-LA-UNE, §3.3 et §6)
// =============================================================================
//
// Pour chaque sujet à la une, un modèle de langage écrit un titre neutre et un
// chapô de deux ou trois phrases. Il ne reçoit que des FAITS tirés de la base :
// les textes et leur navette, les votes avec la position de chaque groupe du
// jour du vote, le 49.3, les motions de censure, la promulgation, les points de
// séance, les questions au Gouvernement. Les titres de presse ne lui disent que
// de quoi on parle : il n'en reprend rien.
//
// Chaque texte écrit passe un contrôle (`controlerRedaction`) avant d'être
// gardé :
// - chaque nombre écrit doit figurer dans les faits ;
// - aucun vocabulaire qui juge, aucun bloc politique (« la gauche ») ;
// - un groupe n'est nommé que s'il figure dans les faits ;
// - aucune date relative (« hier ») : le texte reste en ligne ;
// - longueur bornée, texte brut.
// Un texte refusé est redemandé une fois, avec les motifs du refus. Refusé
// encore, il n'est pas gardé : le sujet s'affichera sans chapô, avec ses seuls
// chiffres. Le hash des faits (`ia_content_hash`) exclut la presse et tout ce
// que le modèle a écrit : un sujet n'est réécrit que si ses faits changent.
// =============================================================================

import { Prisma, type PrismaClient } from '@prisma/client';
import { CLAIRMistralClient, ReponseVideMistral, type OptionsAppel } from '../../llm/mistral-client';
import { computeContentHash } from '../../llm/content-hash';
import { REGLE_SORT_DU_TEXTE, predictionsSurLaMesure } from '../../llm/sort-du-texte';
import { coutEstime } from '../../llm/tarifs';
import { parcoursDossier } from '../../sources/assemblee-nationale/dossiers-client';
import { errorMessage } from '../../utils/errors';
import { groupeDuVote } from '../../utils/groupe-epoque';
import { logger } from '../../utils/logger';
import type { Journal } from './journal';

export const REDACTION = {
  /**
   * Le modèle du juge (banc d'essai du 13/12/2026, D6) : la rédaction est la
   * tâche où un grand modèle apporte le plus. Comparer un autre modèle :
   * `a-la-une --dry-run --rediger <clé> --modele-redaction <modèle>`.
   */
  modele: 'mistral-large-4-0',
  fonction: 'a-la-une:redaction',
  /** Change quand le prompt ou les faits changent de forme : tout est réécrit */
  version: 3,
  /** Fenêtre des faits du Parlement autour du passage */
  joursFaits: 14,
  joursPresse: 3,
  votesMax: 6,
  seancesMax: 8,
  questionsMax: 5,
  textesMax: 3,
  etapesNavette: 5,
  presseMax: 10,
  /** Plafonds : au-delà, le reste attend le passage suivant (D8) */
  appelsMaxParPassage: 8,
  budget24hUsd: 0.5,
  /** Bornes du texte gardé */
  titreMax: 110,
  chapoMin: 80,
  chapoMax: 480,
  phrasesMax: 3,
} as const;

const REGLAGES: Record<string, OptionsAppel> = {
  'mistral-large-4-0': { reasoningEffort: 'low', maxTokens: 6000 },
};
const MAX_TOKENS = 1500;

const JOUR = 24 * 3_600_000;

// -----------------------------------------------------------------------------
// Les faits
// -----------------------------------------------------------------------------

export interface GroupeAuVote {
  sigle: string;
  nom: string | null;
  pour: number;
  /** null pour une motion de censure : seules les voix pour existent */
  contre: number | null;
  abstention: number | null;
}

export interface FaitVote {
  date: Date;
  chambre: string;
  titre: string;
  sort: string;
  solennel: boolean;
  motion: boolean;
  pour: number;
  contre: number | null;
  abstention: number | null;
  groupes: GroupeAuVote[];
}

export interface FaitTexte {
  titre: string;
  procedure: string | null;
  etat: string | null;
  depot: Date | null;
  adoption: Date | null;
  loi: { numero: string; dateJO: Date | null } | null;
  navette: string[];
}

export interface FaitEvenement {
  date: Date;
  avenir: boolean;
  nature: 'seance' | 'evenement' | 'qag' | 'petition';
  libelle: string;
}

export interface DonneesFaits {
  intitule: string;
  textes: FaitTexte[];
  votes: FaitVote[];
  evenements: FaitEvenement[];
  presse: { titre: string; media: string | null }[];
}

export interface Faits {
  /** Les faits du Parlement tels que le modèle les lit (hors presse) */
  texte: string;
  presse: string[];
  hash: string;
}

const jourFr = (d: Date) =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric' }).format(d).replace(/^1 /, '1er ');
const heureFr = (d: Date) =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(d);

const ETATS: Record<string, string> = {
  en_cours: "en cours d'examen",
  adopte: 'adopté',
  promulgue: 'promulgué',
  rejete: 'rejeté',
  caduc: 'caduc',
  retire: 'retiré',
  fusionne: 'fusionné avec un autre texte',
};
const SORTS: Record<string, string> = { adopte: 'adopté', rejete: 'rejeté' };

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

function ligneGroupe(g: GroupeAuVote): string {
  const nom = g.nom && g.nom !== g.sigle ? `${g.sigle} (${g.nom})` : g.sigle;
  if (g.contre === null) return `${nom} : ${g.pour} pour`;
  return `${nom} : ${g.pour} pour, ${g.contre} contre, ${pluriel(g.abstention ?? 0, 'abstention')}`;
}

/** Une étape de navette, sans tiret cadratin (le modèle le recopierait). */
/**
 * Une étape de la navette, datée comme le reste des faits : `parcoursDossier`
 * écrit « 04/11/2026 — … », le modèle écrit « le 4 novembre », et le contrôle
 * des nombres ne trouverait ni 4 ni 9 dans les faits.
 */
const etapeNavette = (e: string) =>
  e
    .replace(/^(\d{2})\/(\d{2})\/(\d{4})/, (_, j, m, a) => jourFr(new Date(`${a}-${m}-${j}T12:00:00Z`)))
    .replace(/\s+—\s+/g, ', ');

/**
 * Le titre d'un dossier du Sénat (DOSLEG `loitit`) ne porte pas sa nature :
 * « pour 2027 » est le « Projet de loi de finances pour 2027 ».
 */
const titreDuTexte = (t: { titre: string; procedure: string | null }) =>
  /^\p{Ll}/u.test(t.titre) && t.procedure ? `${t.procedure} ${t.titre}` : t.titre;

/** Le 49.3 nommé comme tout le monde le nomme, pour que le contrôle des nombres l'accepte. */
const avec49_3 = (libelle: string) => (/article 49,? alinéa 3/i.test(libelle) && !libelle.includes('49.3') ? `${libelle} (49.3)` : libelle);

/** Les motions qui, adoptées, font tomber le texte sans examen de ses articles. */
const MOTION_DE_REJET = /question préalable|exception d[’']irrecevabilité|motion de rejet préalable/iu;
const MOTION_DE_RENVOI = /renvoi (?:en|à la) commission/iu;

/**
 * L'effet d'une motion de procédure, que son intitulé ne dit pas : le modèle le
 * devinait mal. Le 17/12/2026, il titrait « le Sénat rejette la question
 * préalable et poursuit l'examen » du PLFSS, quand le Sénat l'avait adoptée,
 * c'est-à-dire avait rejeté le texte. null pour tout autre vote, motion de
 * censure comprise.
 */
export function effetDeLaMotion(v: { titre: string; sort: string; chambre: string }): string | null {
  if (!/\bmotion\b/iu.test(v.titre) || /\bcensure\b/iu.test(v.titre)) return null;
  const adoptee = v.sort === 'adopte';
  if (MOTION_DE_REJET.test(v.titre)) {
    if (!adoptee) return "l'examen du texte se poursuit";
    const qui = v.chambre === 'senat' || v.chambre === 'Sénat' ? 'le Sénat' : "l'Assemblée nationale";
    return `${qui} rejette le texte, sans examen de ses articles`;
  }
  if (MOTION_DE_RENVOI.test(v.titre)) {
    return adoptee ? 'le texte retourne en commission, son examen en séance est suspendu' : "l'examen du texte se poursuit";
  }
  return null;
}

/** Une motion adoptée qui rejette le texte : elle dit où en est le texte, comme un vote sur l'ensemble. */
export const rejetteLeTexte = (v: { titre: string; sort: string }) =>
  v.sort === 'adopte' && /\bmotion\b/iu.test(v.titre) && !/\bcensure\b/iu.test(v.titre) && MOTION_DE_REJET.test(v.titre);

/**
 * Met les faits en texte, dans un ordre qui ne dépend que des données : le
 * même état de la base donne le même texte, donc le même hash.
 */
export function composerFaits(d: DonneesFaits): Faits {
  const parDate = <T extends { date: Date }>(liste: T[], cle: (x: T) => string) =>
    [...liste].sort((a, b) => a.date.getTime() - b.date.getTime() || (cle(a) < cle(b) ? -1 : cle(a) > cle(b) ? 1 : 0));
  const votes = parDate(d.votes, (v) => v.titre);
  const evenements = parDate(d.evenements, (e) => e.libelle);
  const lignes: string[] = [`SUJET : ${d.intitule}`];

  if (d.textes.length) {
    lignes.push('', 'TEXTES');
    // Un même texte a souvent deux dossiers (Assemblée et Sénat) : une ligne.
    const vus = new Set<string>();
    for (const t of d.textes.map((x) => ({ ...x, titre: titreDuTexte(x) })).filter((x) => (vus.has(x.titre) ? false : (vus.add(x.titre), true)))) {
      const etapes = [
        t.procedure,
        t.etat ? (ETATS[t.etat] ?? t.etat) : null,
        t.depot ? `déposé le ${jourFr(t.depot)}` : null,
        t.adoption ? `adopté le ${jourFr(t.adoption)}` : null,
        t.loi ? `loi n° ${t.loi.numero}${t.loi.dateJO ? ` publiée au Journal officiel le ${jourFr(t.loi.dateJO)}` : ''}` : null,
      ].filter(Boolean);
      lignes.push(`- ${t.titre}${etapes.length ? ` (${etapes.join(' ; ')})` : ''}`);
      for (const e of t.navette) lignes.push(`  Navette : ${etapeNavette(e)}`);
    }
  }

  if (votes.length) {
    lignes.push('', 'VOTES (position de chaque groupe au jour du vote)');
    for (const v of votes) {
      const resultat = v.motion
        ? `${SORTS[v.sort] ?? v.sort}, ${v.pour} voix pour`
        : `${SORTS[v.sort] ?? v.sort} par ${v.pour} voix pour, ${v.contre ?? 0} contre, ${pluriel(v.abstention ?? 0, 'abstention')}`;
      const effet = v.motion ? null : effetDeLaMotion(v);
      lignes.push(`- ${jourFr(v.date)}, ${v.chambre}${v.solennel ? ', vote solennel' : ''} : ${avec49_3(v.titre)} : ${resultat}${effet ? ` (effet : ${effet})` : ''}`);
      for (const g of v.groupes) lignes.push(`  ${ligneGroupe(g)}`);
    }
  }

  const nature: Record<FaitEvenement['nature'], string> = { seance: 'en séance', evenement: '', qag: 'question au Gouvernement', petition: 'pétition' };
  if (evenements.length) {
    lignes.push('', 'AU PARLEMENT');
    for (const e of evenements) {
      const quoi = e.nature === 'seance' && e.avenir ? 'prévu en séance' : nature[e.nature];
      lignes.push(`- ${jourFr(e.date)}${quoi ? `, ${quoi}` : ''} : ${avec49_3(e.libelle)}`);
    }
  }

  const texte = lignes.join('\n');
  const presse = d.presse.map((p) => `- ${p.titre}${p.media ? ` [${p.media}]` : ''}`);
  return { texte, presse, hash: computeContentHash(`v${REDACTION.version}`, texte) };
}

/**
 * Les votes gardés dans les faits : d'abord ceux qui disent où en est le texte
 * (vote sur l'ensemble ou sur une partie, et `decisifs` : motion de censure,
 * motion adoptée qui rejette le texte), puis les plus
 * récents. Le Sénat date tous les scrutins d'une séance du même jour, avec la
 * même importance : sans cette priorité, le vote sur l'ensemble du texte
 * racisme du 15/12/2026 était départagé par son id et tombait du lot, derrière
 * neuf amendements.
 */
export function choisirVotes<T extends { id: string; date: Date; importance: number; natureVote: string | null }>(
  scrutins: T[],
  decisifs: Set<string>,
  max: number,
): T[] {
  const decisif = (s: T) => s.natureVote === 'ensemble' || decisifs.has(s.id);
  return [...scrutins]
    .sort(
      (a, b) =>
        Number(decisif(b)) - Number(decisif(a)) ||
        b.date.getTime() - a.date.getTime() ||
        b.importance - a.importance ||
        (a.id < b.id ? -1 : 1),
    )
    .slice(0, max);
}

const jourAParis = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(d);

/** Le vote qui clôt l'examen d'un texte par une chambre : l'ensemble du texte, pas d'une de ses parties. */
const VOTE_FINAL = /\bensemble d(?:u|e la) (?:projet|proposition|texte)\b/iu;

/**
 * Les points de séance « Suite… » d'un texte qu'une chambre a déjà voté en
 * entier les jours d'avant : l'agenda, publié des semaines plus tôt, n'est pas
 * toujours remis à jour quand l'examen finit plus tôt que prévu (Sénat, texte
 * racisme voté le 15/12/2026, « Suite » toujours prévue le 16). Une nouvelle
 * étape (lecture suivante, CMP) ne commence pas par « Suite » ; la limite de
 * quatre jours garde la suite d'une lecture ouverte longtemps après un vote.
 */
export function seancesDepassees(
  points: { cle: string; date: Date; libelle: string }[],
  votes: { chambre: string; date: Date; titre: string; natureVote: string | null }[],
): Set<string> {
  const finals = votes.filter((v) => v.natureVote === 'ensemble' && VOTE_FINAL.test(v.titre));
  const depassees = new Set<string>();
  for (const p of points) {
    if (!/^suite\b/iu.test(p.libelle.trim())) continue;
    const chambre = p.cle.startsWith('SENAT') ? 'senat' : 'assemblee';
    const jour = jourAParis(p.date);
    const vote = finals.find(
      (v) => v.chambre === chambre && jourAParis(v.date) < jour && p.date.getTime() - v.date.getTime() <= 4 * JOUR,
    );
    if (vote) depassees.add(p.cle);
  }
  return depassees;
}

/**
 * Lit dans la base les faits d'un sujet tels qu'ils étaient à `maintenant`
 * (signaux vus jusque-là) : la même fonction sert au passage et au contrôle
 * `check-ia-quality`, qui reconstruit les faits à la date de la rédaction.
 */
export async function lireFaits(prisma: PrismaClient, sujet: { id: string; intitule: string }, maintenant: Date): Promise<DonneesFaits> {
  const t = maintenant.getTime();
  const signaux = await prisma.uneSignal.findMany({
    where: {
      uneSujetId: sujet.id,
      premiereVue: { lte: maintenant },
      date: { gte: new Date(t - REDACTION.joursFaits * JOUR), lte: new Date(t + 4 * JOUR) },
    },
    select: { famille: true, cle: true, date: true, libelle: true, media: true },
    orderBy: [{ date: 'asc' }, { cle: 'asc' }],
  });

  // Textes : les dossiers du sujet, le principal d'abord.
  const entites = await prisma.uneEntite.findMany({
    where: { uneSujetId: sujet.id, dossierId: { not: null } },
    select: { role: true, dossier: { select: { uid: true, titre: true, procedureLibelle: true, etat: true, dateDepot: true, dateAdoption: true, loiNumero: true, loiDateJO: true, sourceData: true } } },
  });
  const textes: FaitTexte[] = entites
    .filter((e) => e.dossier)
    .sort((a, b) => Number(a.role !== 'principal') - Number(b.role !== 'principal') || (a.dossier!.uid < b.dossier!.uid ? -1 : 1))
    .slice(0, REDACTION.textesMax)
    .map(({ dossier: x }) => ({
      titre: x!.titre,
      procedure: x!.procedureLibelle,
      etat: x!.etat,
      depot: x!.dateDepot,
      adoption: x!.dateAdoption,
      loi: x!.loiNumero ? { numero: x!.loiNumero, dateJO: x!.loiDateJO } : null,
      navette: parcoursDossier(x!.sourceData).slice(-REDACTION.etapesNavette),
    }));

  // Votes et motions de censure, avec la position des groupes du jour du vote.
  const idsVotes = signaux.filter((s) => s.famille === 'vote').map((s) => s.cle);
  const idsMotions = signaux.filter((s) => s.famille === 'evenement' && s.cle.startsWith('censure:')).map((s) => s.cle.slice('censure:'.length));
  const motions = idsMotions.length
    ? await prisma.motionCensure.findMany({ where: { id: { in: idsMotions } }, select: { scrutinId: true } })
    : [];
  const idsMotionScrutin = new Set(motions.flatMap((m) => (m.scrutinId ? [m.scrutinId] : [])));
  const ids = [...new Set([...idsVotes, ...idsMotionScrutin])];
  const scrutins = ids.length
    ? await prisma.scrutin.findMany({
        where: { id: { in: ids } },
        select: {
          id: true, date: true, chambre: true, titre: true, sort: true, typeVote: true, importance: true, natureVote: true,
          nombrePour: true, nombreContre: true, nombreAbstention: true,
        },
      })
    : [];
  const decisifs = new Set([...idsMotionScrutin, ...scrutins.filter(rejetteLeTexte).map((s) => s.id)]);
  const retenus = choisirVotes(scrutins, decisifs, REDACTION.votesMax);
  type LigneGroupe = { scrutin_id: string; sigle: string; nom: string | null; pour: number; contre: number; abstention: number };
  const groupes = retenus.length
    ? await prisma.$queryRaw<LigneGroupe[]>`
        SELECT v.scrutin_id, coalesce(gp.nom_court, gp.nom) AS sigle, gp.nom_complet AS nom,
               SUM(CASE WHEN v.position = 'pour' THEN 1 ELSE 0 END)::int AS pour,
               SUM(CASE WHEN v.position = 'contre' THEN 1 ELSE 0 END)::int AS contre,
               SUM(CASE WHEN v.position = 'abstention' THEN 1 ELSE 0 END)::int AS abstention
        FROM votes v
        JOIN scrutins sc ON sc.id = v.scrutin_id
        ${groupeDuVote('v', 'sc')}
        WHERE v.scrutin_id IN (${Prisma.join(retenus.map((s) => s.id))})
          AND v.position IN ('pour', 'contre', 'abstention')
        GROUP BY v.scrutin_id, coalesce(gp.nom_court, gp.nom), gp.nom_complet
        ORDER BY v.scrutin_id,
                 SUM(CASE WHEN v.position IN ('pour', 'contre', 'abstention') THEN 1 ELSE 0 END) DESC,
                 coalesce(gp.nom_court, gp.nom), gp.nom_complet`
    : [];
  const votes: FaitVote[] = retenus
    .sort((a, b) => a.date.getTime() - b.date.getTime() || (a.id < b.id ? -1 : 1))
    .map((s) => {
      const motion = idsMotionScrutin.has(s.id);
      return {
        date: s.date,
        chambre: s.chambre === 'senat' ? 'Sénat' : s.chambre === 'congres' ? 'Congrès du Parlement' : 'Assemblée nationale',
        titre: s.titre,
        sort: s.sort,
        solennel: s.typeVote === 'solennel',
        motion,
        pour: s.nombrePour,
        contre: motion ? null : s.nombreContre,
        abstention: motion ? null : s.nombreAbstention,
        groupes: groupes
          .filter((g) => g.scrutin_id === s.id && (motion ? g.pour > 0 : true))
          .map((g) => ({ sigle: g.sigle, nom: g.nom, pour: g.pour, contre: motion ? null : g.contre, abstention: motion ? null : g.abstention })),
      };
    });

  // Le reste : 49.3, promulgation, séance, questions, pétitions (sans doublon de libellé).
  const depassees = seancesDepassees(signaux.filter((s) => s.famille === 'seance'), scrutins);
  const vus = new Set<string>();
  const evenements: FaitEvenement[] = [];
  const garder = (nature: FaitEvenement['nature'], max: number) => {
    const choisis = signaux
      .filter((s) => s.famille === nature && !(nature === 'evenement' && s.cle.startsWith('censure:')) && !depassees.has(s.cle))
      .filter((s) => (vus.has(s.libelle) ? false : (vus.add(s.libelle), true)));
    // Les plus proches du passage : les derniers points passés et les prochains.
    const proches = [...choisis].sort((a, b) => Math.abs(a.date.getTime() - t) - Math.abs(b.date.getTime() - t)).slice(0, max);
    for (const s of proches) evenements.push({ date: s.date, avenir: s.date.getTime() > t, nature, libelle: s.libelle });
  };
  garder('evenement', 10);
  garder('seance', REDACTION.seancesMax);
  garder('qag', REDACTION.questionsMax);
  garder('petition', 3);
  evenements.sort((a, b) => a.date.getTime() - b.date.getTime() || (a.libelle < b.libelle ? -1 : 1));

  const presse = signaux
    .filter((s) => s.famille === 'presse' && s.date.getTime() >= t - REDACTION.joursPresse * JOUR)
    .sort((a, b) => b.date.getTime() - a.date.getTime() || (a.cle < b.cle ? -1 : 1))
    .slice(0, REDACTION.presseMax)
    .map((s) => ({ titre: s.libelle, media: s.media }));

  return { intitule: sujet.intitule, textes, votes, evenements, presse };
}

// -----------------------------------------------------------------------------
// Le contrôle
// -----------------------------------------------------------------------------

/**
 * Les nombres d'un texte, normalisés : « 1 234 » et « 1234 » sont le même,
 * « 49.3 » et « 49-3 » aussi.
 */
export function nombresDe(texte: string): string[] {
  const trouves = texte.match(/\d{1,3}(?:[\u00a0\u202f ]\d{3})+(?![\d])|\d+(?:[.,-]\d+)?/g) ?? [];
  return trouves.map((n) => n.replace(/[\u00a0\u202f ]/g, '').replace(/[,-]/g, '.'));
}

/** Des familles politiques et leurs noms courants : un nom écrit doit avoir un parent dans les faits. */
const FAMILLES_POLITIQUES: string[][] = [
  ['RN', 'Rassemblement national'],
  ['LFI', 'FI', 'LFI-NFP', 'France insoumise', 'insoumis', 'insoumise', 'insoumises'],
  ['SOC', 'PS', 'Parti socialiste', 'socialiste', 'socialistes'],
  ['EcoS', 'ECOS', 'GEST', 'écologiste', 'écologistes'],
  ['GDR', 'CRCE', 'CRCE-K', 'communiste', 'communistes'],
  ['EPR', 'Ensemble pour la République', 'Renaissance', 'RDPI'],
  ['DEM', 'MoDem', 'Les Démocrates'],
  ['HOR', 'Horizons'],
  ['DR', 'Droite républicaine', 'LR', 'Les Républicains'],
  ['LIOT'],
  ['UDR', 'Union des droites pour la République', 'ciottistes'],
  ['UC', 'Union centriste'],
  ['RDSE'],
  ['INDEP', 'Les Indépendants'],
];

/** Les familles du lexique : les noms ci-dessus, plus les groupes de la base (sigle et nom complet). */
export function lexiqueGroupes(groupes: { sigle: string; nom: string | null }[]): string[][] {
  const familles = FAMILLES_POLITIQUES.map((f) => [...f]);
  for (const g of groupes) {
    const termes = [g.sigle, g.nom].filter((x): x is string => !!x && x.length >= 2 && x !== 'NI' && !/^Non inscrit/i.test(x));
    const famille = familles.find((f) => termes.some((x) => f.includes(x)));
    if (famille) famille.push(...termes.filter((x) => !famille.includes(x)));
    else if (termes.length) familles.push(termes);
  }
  return familles;
}

const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Un sigle (majuscules) se cherche à la casse près, un nom sans elle. */
const motif = (terme: string) =>
  new RegExp(`(?<![\\p{L}\\d-])${echapper(terme)}(?![\\p{L}\\d])`, /^[A-Z][A-Za-z-]{0,6}$/.test(terme) ? 'u' : 'iu');

// Les bornes de mot de JavaScript ignorent les lettres accentuées : on borne
// par « pas une lettre » (\p{L}) avant et après, et pas un trait d'union avant
// (« NFP » de « LFI-NFP » est un nom de groupe, pas un bloc).
const mots = (liste: string[], radicaux: string[] = []) =>
  new RegExp(`(?<![\\p{L}\\d-])(?:${[...liste.map((m) => `(?:${m})(?![\\p{L}\\d])`), ...radicaux].join('|')})`, 'iu');

/** Vocabulaire qui juge ou dramatise : interdit quel que soit le contexte. */
const EVALUATIF = mots(
  [
    'polémiques?', 'fiasco', 'coup de force', 'passage en force', 'camouflets?', 'revers', 'humiliations?', 'chaos', 'bras de fer',
    'tollé', 'historiques?', 'chocs?', 'cinglants?', 'cinglantes?', 'désaveux?', 'désaveu', 'triomphes?', 'victoires?', 'défaites?',
    'échec cuisant', 'cacophonie', 'psychodrame', 'marathon', 'saga', 'feuilleton', 'enlisement', 'impasse', 'frondeurs?', 'fronde',
    'déroute', 'claque', 'gifle', 'sauvetage', 'coup de théâtre', 'rebondissements?',
  ],
  ['scandal', 'controvers', 'explosi', 'humilian'],
);

/** Les blocs politiques : un groupe se nomme par son nom, au titre d'un fait. */
const BLOCS = mots([
  '(?:la|de la|à la)\\s+gauche(?!\\s+démocrate)',
  '(?:la|de la|à la)\\s+droite(?!\\s+républicaine)',
  'extrême[- ](?:droite|gauche)',
  "l['’]opposition",
  'les oppositions',
  'socle commun',
  'bloc central',
  'majorité (?:présidentielle|relative|gouvernementale)',
  'macronistes?',
  'NFP',
  'Nouveau Front populaire',
]);

/** Le texte reste en ligne : aucune date relative au jour où il est écrit. */
const RELATIF = mots([
  'hier', 'avant-hier', "aujourd['’]hui", 'demain', 'après-demain', 'ce soir', 'ce matin', 'cette semaine',
  'semaine prochaine', 'semaine dernière', 'récemment', 'bientôt', 'en ce moment', 'il y a', 'pas encore', 'toujours pas',
]);

export interface TexteRedige {
  titre: string;
  chapo: string;
}

/**
 * Les motifs de refus d'un texte rédigé ; vide s'il peut être gardé. Sans
 * faits (`faits` null : faits plus reconstituables), seuls les contrôles qui
 * ne dépendent pas d'eux sont faits.
 */
/** Un amendement, ou un article par son numéro (sauf le 49.3), au titre : illisible pour le lecteur. */
const DETAIL_AU_TITRE = /\bamendements?\b|\barticles? (?!49\b)\d+/iu;
/** Le nom d'une motion de procédure au titre : le lecteur n'en connaît pas l'effet, que les FAITS donnent. */
const PROCEDURE_AU_TITRE = /question préalable|irrecevabilité|motion de rejet|renvoi (?:en|à la) commission/iu;

export function controlerRedaction(texte: TexteRedige, faits: string | null, lexique: string[][]): string[] {
  const motifs: string[] = [];
  const { titre, chapo } = texte;
  const tout = `${titre}\n${chapo}`;

  if (titre.length < 15 || titre.length > REDACTION.titreMax) motifs.push(`titre de ${titre.length} caractères (attendu : 15 à ${REDACTION.titreMax})`);
  if (/[.]$/.test(titre.trim())) motifs.push('point final au titre');
  if (chapo.length < REDACTION.chapoMin || chapo.length > REDACTION.chapoMax) {
    motifs.push(`chapô de ${chapo.length} caractères (attendu : ${REDACTION.chapoMin} à ${REDACTION.chapoMax})`);
  }
  const phrases = chapo.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý«])/u).filter((p) => p.trim()).length;
  if (phrases > REDACTION.phrasesMax) motifs.push(`chapô de ${phrases} phrases (au plus ${REDACTION.phrasesMax})`);
  if (/[—]/.test(tout)) motifs.push('tiret cadratin');
  if (/[*#_`]|\n/.test(titre) || /[*#_`]|\n/.test(chapo)) motifs.push('mise en forme (markdown ou retour à la ligne)');

  const evaluatif = tout.match(EVALUATIF);
  if (evaluatif) motifs.push(`vocabulaire qui juge : « ${evaluatif[0]} »`);
  const bloc = tout.match(BLOCS);
  if (bloc) motifs.push(`bloc politique : « ${bloc[0]} »`);
  const relatif = tout.match(RELATIF);
  if (relatif) motifs.push(`date relative : « ${relatif[0]} »`);
  for (const p of predictionsSurLaMesure(chapo)) motifs.push(`prédiction sur la mesure : « ${p} »`);
  const detail = titre.match(DETAIL_AU_TITRE);
  if (detail) motifs.push(`titre sur un amendement ou un article : « ${detail[0]} »`);
  const procedure = titre.match(PROCEDURE_AU_TITRE);
  if (procedure) motifs.push(`nom de motion au titre : « ${procedure[0]} » (écris son effet)`);

  if (faits !== null) {
    const connus = new Set(nombresDe(faits));
    const inconnus = [...new Set(nombresDe(tout))].filter((n) => !connus.has(n));
    if (inconnus.length) motifs.push(`nombres absents des faits : ${inconnus.join(', ')}`);

    for (const famille of lexique) {
      const ecrit = famille.find((terme) => motif(terme).test(tout));
      if (ecrit && !famille.some((terme) => motif(terme).test(faits))) motifs.push(`groupe absent des faits : « ${ecrit} »`);
    }
  }
  return motifs;
}

// -----------------------------------------------------------------------------
// Prompt et réponse
// -----------------------------------------------------------------------------

export const SYSTEME_REDACTION = `Tu écris l'encart « À la une au Parlement » d'un site d'information parlementaire indépendant et non partisan. À partir des FAITS fournis, tirés des données du Parlement, tu écris un titre et un chapô qui disent ce qui se passe au Parlement sur ce sujet.

Règles :
- N'écris que ce que les FAITS établissent. Les titres de presse ne servent qu'à savoir de quoi l'on parle : n'en reprends ni chiffre, ni affirmation, ni citation, ni intention prêtée à quelqu'un.
- Chaque nombre que tu écris (date, résultat d'un vote, numéro d'article) doit figurer dans les FAITS.
- Écris les dates en entier (« le 11 décembre »). Jamais « hier », « aujourd'hui », « demain » ni « cette semaine » : le texte reste en ligne après ce jour.
- Ton descriptif et neutre : aucun mot qui juge ou dramatise (« polémique », « passage en force », « camouflet », « revers », « historique », « bras de fer »…).
- Ne nomme un groupe politique que pour un fait des FAITS (son vote, sa motion), sous le nom qu'ils lui donnent. Ne parle jamais de « la gauche », de « la droite », de « l'opposition », de « la majorité » ni d'aucun bloc.
- Le titre dit où en est le texte : s'il y a eu un vote sur l'ensemble d'un texte (ou d'une de ses parties), une motion de censure ou une motion qui rejette le texte, le titre porte sur le plus récent ; sinon, sur le fait parlementaire le plus récent ou le plus important. Au plus 90 caractères, sans point final.
- L'effet d'une motion de procédure (question préalable, exception d'irrecevabilité, motion de rejet préalable, renvoi en commission) est donné dans les FAITS, entre parenthèses après son résultat : écris cet effet (« le Sénat rejette le texte »), jamais le nom de la motion au titre, et ne dis jamais que l'examen se poursuit quand la motion est adoptée.
- Ne titre jamais sur un amendement, ni sur un article désigné par son numéro : les FAITS ne disent pas ce qu'il contient, et le lecteur ne le sait pas. Dans le chapô, les amendements viennent après le vote sur l'ensemble, jamais à sa place.
- Le chapô fait 2 ou 3 phrases et au plus 400 caractères : ce qui vient de se passer, puis le contexte ou l'étape suivante si les FAITS la donnent. N'invente aucune étape à venir.
${REGLE_SORT_DU_TEXTE}
- Texte brut, sans markdown ni tiret cadratin (—).

Réponds uniquement par un objet JSON : {"titre":"…","chapo":"…"}`;

export function promptRedaction(faits: Faits, maintenant: Date, refus?: { texte: TexteRedige; motifs: string[] }): string {
  const parties = [`Nous sommes le ${jourFr(maintenant)}, ${heureFr(maintenant)}.`, '', 'FAITS', faits.texte];
  if (faits.presse.length) {
    parties.push('', "TITRES DE PRESSE DES DERNIERS JOURS (pour savoir de quoi l'on parle ; n'en reprends rien)", ...faits.presse);
  }
  if (refus) {
    parties.push(
      '',
      `Ta réponse précédente a été refusée : ${JSON.stringify(refus.texte)}`,
      'Motifs :',
      ...refus.motifs.map((m) => `- ${m}`),
      'Réécris le titre et le chapô en respectant toutes les règles.',
    );
  }
  return parties.join('\n');
}

/** Le titre et le chapô d'une réponse, ou null si elle est illisible. */
export function lireReponseRedaction(brut: string): TexteRedige | null {
  const debut = brut.indexOf('{');
  const fin = brut.lastIndexOf('}');
  if (debut < 0 || fin <= debut) return null;
  try {
    const o = JSON.parse(brut.slice(debut, fin + 1)) as Record<string, unknown>;
    const propre = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
    const titre = propre(o.titre);
    const chapo = propre(o.chapo ?? o['chapô']);
    return titre && chapo ? { titre, chapo } : null;
  } catch {
    return null;
  }
}

// -----------------------------------------------------------------------------
// Appels
// -----------------------------------------------------------------------------

export interface SujetARediger {
  id: string;
  cle: string;
  intitule: string;
  iaContentHash: string | null;
}

export interface TexteDuPassage {
  cle: string;
  titre: string | null;
  chapo: string | null;
  /** Motifs du dernier refus ; vide si le texte est gardé */
  motifs: string[];
}

export interface BilanRedaction {
  modele: string;
  appels: number;
  /** Sujets sans réponse, même après la seconde tentative sur réponse vide */
  echecs: number;
  /** Sujets réécrits et gardés, refusés deux fois, aux faits inchangés, laissés au passage suivant */
  ecrits: number;
  refuses: number;
  inchanges: number;
  reportes: number;
}

export class Redacteur {
  readonly bilan: BilanRedaction;
  readonly textes: TexteDuPassage[] = [];
  private readonly mistral: CLAIRMistralClient;
  private lexique: string[][] | null = null;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly journal: Journal,
    readonly modele: string = REDACTION.modele,
  ) {
    this.mistral = new CLAIRMistralClient({ model: modele, temperature: 0.2 });
    this.bilan = { modele, appels: 0, echecs: 0, ecrits: 0, refuses: 0, inchanges: 0, reportes: 0 };
  }

  private async depense24h(maintenant: Date): Promise<number> {
    const r = await this.prisma.llmAppel.aggregate({
      where: { fonction: REDACTION.fonction, createdAt: { gte: new Date(maintenant.getTime() - JOUR) } },
      _sum: { coutEstime: true },
    });
    return Number(r._sum.coutEstime ?? 0) + this.journal.coutDe(REDACTION.fonction);
  }

  /**
   * Un appel, journalisé ; null en cas d'échec. Une réponse vide (le modèle a
   * raisonné sans répondre) est retentée une fois, avec deux fois plus de
   * jetons si elle a été coupée par `max_tokens`.
   */
  private async appeler(prompt: string): Promise<string | null> {
    const reglages: OptionsAppel = { maxTokens: MAX_TOKENS, ...REGLAGES[this.modele], json: true };
    for (let essai = 0; essai < 2; essai++) {
      this.bilan.appels++;
      const debut = Date.now();
      try {
        const r = await this.mistral.completeDetaille(SYSTEME_REDACTION, prompt, reglages);
        this.journal.ajouter({
          fonction: REDACTION.fonction, fournisseur: 'mistral', modele: this.modele,
          jetonsEntree: r.jetonsEntree, jetonsSortie: r.jetonsSortie, latenceMs: r.latenceMs, succes: true,
          coutEstime: coutEstime(this.modele, r.jetonsEntree, r.jetonsSortie),
        });
        return r.texte;
      } catch (error) {
        const vide = error instanceof ReponseVideMistral ? error : null;
        this.journal.ajouter({
          fonction: REDACTION.fonction, fournisseur: 'mistral', modele: this.modele,
          jetonsEntree: vide?.jetonsEntree ?? 0, jetonsSortie: vide?.jetonsSortie ?? 0,
          latenceMs: Date.now() - debut, succes: false,
          coutEstime: vide ? coutEstime(this.modele, vide.jetonsEntree, vide.jetonsSortie) : null,
        });
        if (vide && essai === 0) {
          logger.warn({ error: errorMessage(error) }, 'À la une : réponse vide, rédaction retentée');
          if (vide.finishReason === 'length') reglages.maxTokens = (reglages.maxTokens ?? MAX_TOKENS) * 2;
          continue;
        }
        this.bilan.echecs++;
        logger.warn({ error: errorMessage(error) }, 'À la une : rédaction en échec, sujet reporté');
        return null;
      }
    }
    return null;
  }

  /** Le lexique des groupes, lu une fois. */
  async lireLexique(): Promise<string[][]> {
    if (!this.lexique) {
      const groupes = await this.prisma.groupePolitique.findMany({ select: { nom: true, nomCourt: true, nomComplet: true } });
      this.lexique = lexiqueGroupes(groupes.map((g) => ({ sigle: g.nomCourt ?? g.nom, nom: g.nomComplet })));
    }
    return this.lexique;
  }

  /**
   * Rédige les sujets dont les faits ont changé (tous ceux de `forcer`, quel
   * que soit leur hash). Écrit le résultat si `ecrire`.
   */
  async rediger(sujets: SujetARediger[], maintenant: Date, options: { ecrire: boolean; forcer?: boolean }): Promise<void> {
    const lexique = await this.lireLexique();
    let depense = await this.depense24h(maintenant);
    for (const sujet of sujets) {
      const faits = composerFaits(await lireFaits(this.prisma, sujet, maintenant));
      if (!options.forcer && sujet.iaContentHash === faits.hash) {
        this.bilan.inchanges++;
        continue;
      }
      if (this.bilan.appels >= REDACTION.appelsMaxParPassage || depense >= REDACTION.budget24hUsd) {
        this.bilan.reportes++;
        continue;
      }

      let refus: { texte: TexteRedige; motifs: string[] } | undefined;
      let garde: TexteRedige | null = null;
      let panne = false;
      for (let essai = 0; essai < 2 && !garde; essai++) {
        const brut = await this.appeler(promptRedaction(faits, maintenant, refus));
        depense = await this.depense24h(maintenant);
        if (brut === null) {
          panne = true;
          break;
        }
        const texte = lireReponseRedaction(brut);
        const motifs = texte ? controlerRedaction(texte, faits.texte, lexique) : ['réponse illisible'];
        if (motifs.length === 0) garde = texte;
        else refus = { texte: texte ?? { titre: '', chapo: brut.slice(0, 300) }, motifs };
      }
      if (panne) {
        this.bilan.reportes++;
        continue;
      }

      this.textes.push({ cle: sujet.cle, titre: garde?.titre ?? null, chapo: garde?.chapo ?? null, motifs: garde ? [] : (refus?.motifs ?? []) });
      if (garde) this.bilan.ecrits++;
      else {
        this.bilan.refuses++;
        logger.warn({ cle: sujet.cle, motifs: refus?.motifs }, 'À la une : texte refusé deux fois, sujet sans chapô');
      }
      if (options.ecrire) {
        // Refusé : rien n'est gardé, et le hash évite de redemander tant que les faits ne changent pas.
        await this.prisma.uneSujet.update({
          where: { id: sujet.id },
          data: { titreIA: garde?.titre ?? null, chapoIA: garde?.chapo ?? null, iaModele: this.modele, iaContentHash: faits.hash, iaGeneratedAt: maintenant },
        });
      }
    }
  }
}
