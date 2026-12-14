// =============================================================================
// Construit les fichiers JSON des 49.3 et motions de censure (1959-2017)
// =============================================================================
//
// Lancé à la main, en local, une fois (puis à chaque correction) ; jamais en
// prod, jamais la nuit. Lit les deux pages de l'Assemblée nationale
// enregistrées en HTML (`liste-an.ts`), garde les lignes d'avant le
// 20/06/2017, les recoupe avec le « Bilan par Premier ministre » de chaque
// page, puis écrit les fichiers de ce dossier. Aucun accès base ni réseau.
//
//   pnpm --filter @clair/ingestion exec tsx \
//     src/sources/censure-historique/construire.ts \
//     --engagements <engagements-49-3.html> --motions <motions-49-2.html>
//
// Les empreintes sha256 des deux pages sont affichées pour le README, sans
// être vérifiées : les pages changent chaque semaine. Rien n'est écrit tant
// qu'une ligne gardée est irrégulière, qu'un compte s'écarte du bilan ou que
// `validerCensureHistorique` trouve un défaut.
//
// Clés stables : `AN-49-3-<date>-<n>` (n : rang parmi les engagements gardés
// du même jour, dans l'ordre de la page), `<clé de l'engagement>-M<i>` pour
// ses motions, `AN-49-2-<date de dépôt>-<n>` pour une motion spontanée.
// =============================================================================

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  lireBilanEngagements,
  lireBilanMotionsSpontanees,
  lireEngagements,
  lireMotionsSpontanees,
  type BilanEngagements,
  type BilanMotionsSpontanees,
  type EngagementLu,
  type MotionSpontaneeLue,
} from './liste-an';
import {
  FIN_CENSURE_HISTORIQUE,
  validerCensureHistorique,
  type CensureHistorique,
  type EngagementHistorique,
  type MotionEngagementHistorique,
  type MotionSpontaneeHistorique,
} from './historique';
import { corrigerEngagements } from './corrections';

const DOSSIER = __dirname;
const USAGE = 'Usage : construire.ts --engagements <engagements-49-3.html> --motions <motions-49-2.html>';

function argument(nom: string): string | undefined {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** Refus : le motif et ses détails sont affichés, aucun fichier n'est écrit. */
function refuser(motif: string, details: readonly string[] = []): never {
  console.error(`Refus, aucun fichier écrit : ${motif}`);
  for (const d of details) console.error(`  ${d}`);
  process.exit(1);
}

/** Contenu d'une page enregistrée ; son sha256 est affiché pour le README. */
function lireHtml(chemin: string): string {
  const brut = readFileSync(chemin);
  console.log(`${chemin} : sha256 ${createHash('sha256').update(brut).digest('hex')}`);
  return brut.toString('utf8');
}

/** Un objet par ligne : les différences restent lisibles d'une construction à l'autre. */
function jsonParLigne(objets: readonly object[]): string {
  return `[\n${objets.map((o) => JSON.stringify(o)).join(',\n')}\n]\n`;
}

const comparerCles = (a: string, b: string): number => a.localeCompare(b, 'fr', { numeric: true });

/** Noms des champs absents (null), pour le message de refus. */
function champsAbsents(champs: Record<string, unknown>): string[] {
  return Object.entries(champs).filter(([, valeur]) => valeur === null).map(([nom]) => nom);
}

// -----------------------------------------------------------------------------
// Clés et construction des lignes
// -----------------------------------------------------------------------------

/** `<prefixe>-<date>-<n>` : n est le rang 1-based parmi les lignes du même jour, par `rang` croissant. */
function avecCles<T extends { rang: number }>(
  lignes: readonly T[],
  date: (ligne: T) => string,
  prefixe: string,
): { ligne: T; cle: string }[] {
  const parDate = new Map<string, number>();
  return [...lignes].sort((a, b) => a.rang - b.rang).map((ligne) => {
    const n = (parDate.get(date(ligne)) ?? 0) + 1;
    parDate.set(date(ligne), n);
    return { ligne, cle: `${prefixe}-${date(ligne)}-${n}` };
  });
}

function construireEngagement(e: EngagementLu, cle: string, defauts: string[]): EngagementHistorique | null {
  const avant = defauts.length;
  const quoi = `${cle} (${e.premierMinistre || 'Premier ministre absent'})`;
  for (const a of e.anomalies) defauts.push(`${quoi} : ${a}`);
  if (e.legislature === null) defauts.push(`${quoi} : législature inconnue`);

  const motions: MotionEngagementHistorique[] = [];
  e.motions.forEach((m, i) => {
    const cleMotion = `${cle}-M${i + 1}`;
    if (m.dateVote === null || m.requis === null || m.obtenus === null) {
      const absents = champsAbsents({ 'date du vote': m.dateVote, 'suffrages requis': m.requis, 'suffrages obtenus': m.obtenus });
      defauts.push(`${cleMotion} : ${absents.join(', ')} absent(s)`);
      return;
    }
    motions.push({
      cle: cleMotion,
      dateDepot: m.dateDepot,
      dateVote: m.dateVote,
      majoriteRequise: m.requis,
      pour: m.obtenus,
      adoptee: m.obtenus >= m.requis,
    });
  });

  if (e.legislature === null || defauts.length > avant) return null;
  return {
    cle,
    legislature: e.legislature,
    premierMinistre: e.premierMinistre,
    date: e.date,
    seance: e.seance,
    texteTitre: e.texteTitre,
    motions,
  };
}

function construireMotionSpontanee(m: MotionSpontaneeLue, cle: string, defauts: string[]): MotionSpontaneeHistorique | null {
  const avant = defauts.length;
  for (const a of m.anomalies) defauts.push(`${cle} : ${a}`);
  if (m.legislature === null || m.dateVote === null || m.majoriteRequise === null || m.pour === null || m.premierMinistre === null) {
    const absents = champsAbsents({
      législature: m.legislature,
      'date du vote': m.dateVote,
      'majorité requise': m.majoriteRequise,
      'voix pour': m.pour,
      'Premier ministre': m.premierMinistre,
    });
    defauts.push(`${cle} : ${absents.join(', ')} absent(s)`);
    return null;
  }

  const adoptee = m.pour >= m.majoriteRequise;
  if (adoptee !== m.marqueeAdoptee) {
    defauts.push(
      `${cle} : ${m.marqueeAdoptee ? 'marquée adoptée' : 'non marquée adoptée'} avec ${m.pour} voix pour `
      + `une majorité requise de ${m.majoriteRequise}`,
    );
  }

  if (defauts.length > avant) return null;
  return {
    cle,
    legislature: m.legislature,
    dateDepot: m.dateDepot,
    dateVote: m.dateVote,
    auteurs: m.auteursBruts,
    premierSignataire: m.premierSignataire,
    nombreSignataires: m.nombreSignataires,
    objet: m.objet,
    premierMinistre: m.premierMinistre,
    majoriteRequise: m.majoriteRequise,
    pour: m.pour,
    adoptee,
  };
}

// -----------------------------------------------------------------------------
// Comptes par Premier ministre et recoupement avec le bilan
// -----------------------------------------------------------------------------

interface Comptes {
  /** Forme la plus longue rencontrée (« Édouard Philippe » plutôt que « Philippe »). */
  nom: string;
  engagements: number;
  motionsEngagement: number;
  motionsSpontanees: number;
}

const CHAMPS = [
  ['engagements', 'engagements'],
  ['motionsEngagement', 'motions 49.3'],
  ['motionsSpontanees', 'motions spontanées'],
] as const;

/**
 * Dernier mot du nom, minuscules, sans accents ni ponctuation : « Raymond
 * Barre » et « Barre », « Pierre Bérégovoy » et « Perre Bérégovoy »,
 * « Édith Cresson » et « Edith Cresson » se rapprochent.
 */
function cleNom(nom: string): string {
  const mots = nom
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}-]+/u)
    .filter((mot) => /\p{L}/u.test(mot));
  return mots[mots.length - 1] ?? '';
}

function compte(comptes: Map<string, Comptes>, nom: string): Comptes {
  const cle = cleNom(nom);
  const c = comptes.get(cle) ?? { nom, engagements: 0, motionsEngagement: 0, motionsSpontanees: 0 };
  if (nom.length > c.nom.length) c.nom = nom;
  comptes.set(cle, c);
  return c;
}

/** Comptes des lignes de la page, par Premier ministre. */
function compter(engagements: readonly EngagementLu[], spontanees: readonly MotionSpontaneeLue[]): Map<string, Comptes> {
  const comptes = new Map<string, Comptes>();
  for (const e of engagements) {
    const c = compte(comptes, e.premierMinistre);
    c.engagements += 1;
    c.motionsEngagement += e.motions.length;
  }
  for (const m of spontanees) compte(comptes, m.premierMinistre ?? '').motionsSpontanees += 1;
  return comptes;
}

/** Comptes des bilans ; les deux « Jacques Chirac » partagent une clé et s'additionnent. */
function comptesBilan(
  engagements: readonly BilanEngagements[],
  motions: readonly BilanMotionsSpontanees[],
): Map<string, Comptes> {
  const comptes = new Map<string, Comptes>();
  for (const b of engagements) {
    const c = compte(comptes, b.premierMinistre);
    c.engagements += b.engagements;
    c.motionsEngagement += b.motions;
  }
  for (const b of motions) compte(comptes, b.premierMinistre).motionsSpontanees += b.motions;
  return comptes;
}

/** Écarts entre les lignes et le bilan, pour les Premiers ministres dont aucune ligne n'est d'après le 19/06/2017. */
function recouper(
  lignes: ReadonlyMap<string, Comptes>,
  bilan: ReadonlyMap<string, Comptes>,
  apres: ReadonlySet<string>,
): { compares: string[]; ecarts: string[] } {
  const compares: string[] = [];
  const ecarts: string[] = [];
  for (const cle of new Set([...lignes.keys(), ...bilan.keys()])) {
    if (cle === '' || apres.has(cle)) continue;
    const l = lignes.get(cle);
    const b = bilan.get(cle);
    const nom = b?.nom ?? l?.nom ?? cle;
    compares.push(nom);
    for (const [champ, libelle] of CHAMPS) {
      const n = l?.[champ] ?? 0;
      const attendu = b?.[champ] ?? 0;
      if (n !== attendu) ecarts.push(`${nom} : ${n} ${libelle} dans la liste, ${attendu} au bilan`);
    }
  }
  return { compares, ecarts };
}

// -----------------------------------------------------------------------------
// Rapport
// -----------------------------------------------------------------------------

const libelleLegislature = (n: number): string => `${n}${n === 1 ? 're' : 'e'} législature`;

function resume(engagements: readonly EngagementHistorique[], spontanees: readonly MotionSpontaneeHistorique[]): string {
  const motions = engagements.flatMap((e) => e.motions);
  const adoptees = [...motions, ...spontanees].filter((m) => m.adoptee).map((m) => m.cle);
  return `${engagements.length} engagements (${engagements.filter((e) => e.motions.length > 0).length} avec motion), `
    + `${motions.length} motions 49.3, ${spontanees.length} motions spontanées, `
    + `${adoptees.length} adoptées${adoptees.length > 0 ? ` (${adoptees.join(', ')})` : ''}`;
}

function rapportParLegislature(
  engagements: readonly EngagementHistorique[],
  spontanees: readonly MotionSpontaneeHistorique[],
): string[] {
  const legislatures = [...new Set([...engagements.map((e) => e.legislature), ...spontanees.map((m) => m.legislature)])]
    .sort((a, b) => a - b);
  return [
    ...legislatures.map((l) => `  ${libelleLegislature(l)} : ${resume(
      engagements.filter((e) => e.legislature === l),
      spontanees.filter((m) => m.legislature === l),
    )}`),
    `  Total : ${resume(engagements, spontanees)}`,
  ];
}

function rapportApres(engagements: readonly EngagementLu[], spontanees: readonly MotionSpontaneeLue[]): string[] {
  const parPremierMinistre = [...compter(engagements, spontanees).values()].map(
    (c) => `  ${c.nom || 'Premier ministre absent'} : ${c.engagements} engagements, `
      + `${c.motionsEngagement} motions 49.3, ${c.motionsSpontanees} motions spontanées`,
  );
  const anomalies = [
    ...engagements
      .filter((e) => e.anomalies.length > 0)
      .map((e) => `  49.3 du ${e.date || '?'} (${e.premierMinistre || 'Premier ministre absent'}) : ${e.anomalies.join(' ; ')}`),
    ...spontanees
      .filter((m) => m.anomalies.length > 0)
      .map((m) => `  motion spontanée du ${m.dateDepot || '?'} (${m.premierMinistre ?? 'Premier ministre absent'}) : ${m.anomalies.join(' ; ')}`),
  ];
  return [
    'Après le 19/06/2017, pour information (recoupement manuel avec la base) :',
    ...parPremierMinistre,
    `Lignes d'après le 19/06/2017 avec anomalies : ${anomalies.length}`,
    ...anomalies,
  ];
}

// -----------------------------------------------------------------------------
// Programme
// -----------------------------------------------------------------------------

function main(): void {
  const fichierEngagements = argument('engagements');
  const fichierMotions = argument('motions');
  if (!fichierEngagements || !fichierMotions) {
    console.error(USAGE);
    process.exit(1);
  }

  const htmlEngagements = lireHtml(fichierEngagements);
  const htmlMotions = lireHtml(fichierMotions);
  const { lignes: engagementsLus, nonAppliquees } = corrigerEngagements(lireEngagements(htmlEngagements));
  if (nonAppliquees.length > 0) {
    refuser('correction qui ne reconnaît plus sa ligne (la page a changé : revoir corrections.ts)', nonAppliquees.map((c) => JSON.stringify(c.publie)));
  }
  const spontaneesLues = lireMotionsSpontanees(htmlMotions);
  const bilan = comptesBilan(lireBilanEngagements(htmlEngagements), lireBilanMotionsSpontanees(htmlMotions));

  const engagementsAvant = engagementsLus.filter((e) => e.date <= FIN_CENSURE_HISTORIQUE);
  const spontaneesAvant = spontaneesLues.filter((m) => m.dateDepot <= FIN_CENSURE_HISTORIQUE);
  const engagementsApres = engagementsLus.filter((e) => e.date > FIN_CENSURE_HISTORIQUE);
  const spontaneesApres = spontaneesLues.filter((m) => m.dateDepot > FIN_CENSURE_HISTORIQUE);

  // --- Lignes gardées ----------------------------------------------------------
  const defauts: string[] = [];
  const engagements = avecCles(engagementsAvant, (e) => e.date, 'AN-49-3')
    .flatMap(({ ligne, cle }) => construireEngagement(ligne, cle, defauts) ?? []);
  const motionsSpontanees = avecCles(spontaneesAvant, (m) => m.dateDepot, 'AN-49-2')
    .flatMap(({ ligne, cle }) => construireMotionSpontanee(ligne, cle, defauts) ?? []);
  if (defauts.length > 0) refuser(`${defauts.length} irrégularités dans les lignes d'avant le 20/06/2017`, defauts);

  engagements.sort((a, b) => a.date.localeCompare(b.date) || comparerCles(a.cle, b.cle));
  motionsSpontanees.sort((a, b) => a.dateDepot.localeCompare(b.dateDepot) || comparerCles(a.cle, b.cle));

  // --- Recoupement avec le bilan par Premier ministre ----------------------------
  const apres = new Set([
    ...engagementsApres.map((e) => cleNom(e.premierMinistre)),
    ...spontaneesApres.map((m) => cleNom(m.premierMinistre ?? '')),
  ]);
  const recoupement = recouper(compter(engagementsLus, spontaneesLues), bilan, apres);
  if (recoupement.ecarts.length > 0) refuser('écarts avec le bilan par Premier ministre', recoupement.ecarts);

  // --- Validation et écriture ------------------------------------------------------
  const censure: CensureHistorique = { engagements, motionsSpontanees };
  const defautsFichier = validerCensureHistorique(censure);
  if (defautsFichier.length > 0) refuser('validerCensureHistorique', defautsFichier);

  writeFileSync(join(DOSSIER, 'engagements.json'), jsonParLigne(engagements));
  writeFileSync(join(DOSSIER, 'motions-spontanees.json'), jsonParLigne(motionsSpontanees));

  console.log(
    [
      `Écrits : ${join(DOSSIER, 'engagements.json')}, ${join(DOSSIER, 'motions-spontanees.json')}`,
      `Recoupement avec le bilan : ${recoupement.compares.length} Premiers ministres (${recoupement.compares.join(', ')})`,
      'Avant le 20/06/2017, par législature :',
      ...rapportParLegislature(engagements, motionsSpontanees),
      ...rapportApres(engagementsApres, spontaneesApres),
    ].join('\n'),
  );
}

try {
  main();
} catch (e) {
  console.error(e);
  process.exit(1);
}
