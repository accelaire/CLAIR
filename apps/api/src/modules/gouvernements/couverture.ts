// =============================================================================
// Couverture des indicateurs des gouvernements (G5, #157, décision D1)
//
// La seule table qui dit, pour chaque indicateur, d'où viennent les chiffres et
// sur quelle période. Le comparateur ne porte aucune date de début en dur :
// il juge chaque case d'après cette table. L'historique des gouvernements
// (G6, #171) l'étend période par période, à mesure que les sources arrivent.
//
// Une période est `complete` (tout ce que publient les sources de l'époque) ou
// `partielle` (une partie seulement : un `perimetre` dit laquelle, et la page
// l'affiche). Hors de toute période : `aucune`, « pas de données », jamais 0.
//
// Un gouvernement, un membre ou un poste est jugé sur ses jours d'exercice :
// - tous dans des périodes complètes → `complete` ;
// - aucun dans une période → `aucune` ;
// - sinon `partielle`, avec les périmètres des périodes traversées et, pour
//   des jours hors de toute période, la date à partir de laquelle on sait.
// =============================================================================

import { jourAParis } from '../../utils/jour-paris';

export const INDICATEURS = ['composition', 'textes', 'censure', 'questions', 'reponsesSeance', 'application'] as const;
export type Indicateur = (typeof INDICATEURS)[number];

export interface PeriodeCouverture {
  /** Premier jour couvert, AAAA-MM-JJ */
  debut: string;
  /** Dernier jour couvert, null : jusqu'à aujourd'hui */
  fin: string | null;
  etat: 'complete' | 'partielle';
  /** Ce que couvre une période partielle (« Sénat seul ») ; null pour une période complète */
  perimetre: string | null;
  /** La ou les sources, en clair */
  source: string;
}

/**
 * Le bilan et les questions de l’Assemblée commencent avec Philippe II (20 juin 2017),
 * premier gouvernement de la 15e législature, qui s'ouvre le 21. Rien n'est
 * publié son premier jour : aucune question au JO du Sénat entre le 15 et le
 * 22 juin 2017, aucun projet de loi déposé avant le 22 (mesuré le 12/12/2026).
 */
const DEBUT_15E = '2017-06-20';

/**
 * L'Assemblée de la 14e législature (G6, étape 4), chargée une fois depuis ses
 * archives figées : à partir d'Ayrault II (19 juin 2012). La législature
 * s'ouvre le 20 ; l'Assemblée ne publie rien avant le 22 (premier projet
 * déposé) ni avant le 3 juillet (première question), mesuré le 14/12/2026.
 * Ayrault I reste partiel : les questions et projets de la 13e manquent.
 */
const DEBUT_14E = '2012-06-19';

export const COUVERTURES: Record<Indicateur, readonly PeriodeCouverture[]> = {
  composition: [
    {
      // Debré à Villepin (G6, #171) : chargés une fois, jusqu'à la veille de Fillon I.
      debut: '1959-01-08',
      fin: '2007-05-16',
      etat: 'complete',
      perimetre: null,
      source:
        'décrets relatifs à la composition du Gouvernement, d’après le relevé publié sur data.gouv.fr ' +
        '(« Historique des Gouvernements de la Vème République »), recoupé et corrigé par CLAIR, de Debré à Villepin',
    },
    {
      debut: '2007-05-17',
      fin: null,
      etat: 'complete',
      perimetre: null,
      source: 'Assemblée nationale, fichier « acteurs, mandats et organes » (AMO30), depuis Fillon I',
    },
  ],
  textes: [
    {
      // DOSLEG (G6, étape 3), chargé une fois : le Sénat voit les projets
      // déposés chez lui et ceux de l'Assemblée qui lui sont transmis, pas ceux
      // restés à l'Assemblée. Avant 1997, les textes de dépôt à l'Assemblée ne
      // nomment aucun ministre : les projets comptent pour le gouvernement, pas
      // pour une personne.
      debut: '1977-10-01',
      fin: '1997-06-01',
      etat: 'partielle',
      perimetre: 'projets déposés au Sénat, et projets de l’Assemblée transmis au Sénat ; ministres nommés pour les seuls projets déposés au Sénat',
      source: 'base DOSLEG du Sénat (data.senat.fr)',
    },
    {
      // Jospin (2 juin 1997) : les textes de dépôt nomment désormais les ministres.
      debut: '1997-06-02',
      fin: '2012-06-18',
      etat: 'partielle',
      perimetre: 'projets déposés au Sénat, et projets de l’Assemblée transmis au Sénat',
      source: 'base DOSLEG du Sénat (data.senat.fr)',
    },
    {
      // Les dossiers de la 14e législature de l'Assemblée (étape 4) : les
      // projets restés à l'Assemblée y sont, avec leurs ministres.
      debut: DEBUT_14E,
      fin: '2017-06-19',
      etat: 'complete',
      perimetre: null,
      source: 'dossiers législatifs de l’Assemblée nationale (14e législature) et base DOSLEG du Sénat',
    },
    {
      debut: DEBUT_15E,
      fin: null,
      etat: 'complete',
      perimetre: null,
      source: 'dossiers législatifs de l’Assemblée nationale et base DOSLEG du Sénat',
    },
  ],
  censure: [
    {
      // 49.3 et motions de 1959 à juin 2017 (G6, étape 5) : listes publiées par
      // l'Assemblée, chargées une fois (sources/censure-historique).
      debut: '1959-01-08',
      fin: '2017-06-19',
      etat: 'complete',
      perimetre: null,
      source: 'listes des engagements de responsabilité et des motions de censure de l’Assemblée nationale',
    },
    {
      debut: DEBUT_15E,
      fin: null,
      etat: 'complete',
      perimetre: null,
      source: 'dossiers législatifs et scrutins de l’Assemblée nationale',
    },
  ],
  questions: [
    {
      // Sénat de 1978 à 2017 (G6, étape 2) : chargé une fois, sans texte. Avant
      // le 17/06/2002, le Sénat ne nomme pas le ministre qui répond ; il est
      // déduit du thème de la réponse et de la composition à sa date.
      debut: '1978-02-14',
      fin: '2002-06-16',
      etat: 'partielle',
      perimetre: 'Sénat seul ; ministre déduit du thème de la réponse et de la date',
      source: 'base des questions du Sénat (data.senat.fr), ministre déduit par CLAIR',
    },
    {
      debut: '2002-06-17',
      fin: '2012-06-18',
      etat: 'partielle',
      perimetre: 'Sénat seul',
      source: 'base des questions du Sénat (data.senat.fr)',
    },
    {
      // L'Assemblée de la 14e législature (étape 4), chargée une fois, sans
      // texte comme le Sénat d'avant 2017.
      debut: DEBUT_14E,
      fin: '2017-06-19',
      etat: 'complete',
      perimetre: null,
      source: 'questions de l’Assemblée nationale (14e législature) et base des questions du Sénat',
    },
    {
      debut: DEBUT_15E,
      fin: null,
      etat: 'complete',
      perimetre: null,
      source: 'questions de l’Assemblée nationale (15e législature et suivantes) et du Sénat',
    },
  ],
  reponsesSeance: [
    {
      debut: DEBUT_15E,
      fin: null,
      etat: 'complete',
      perimetre: null,
      source: 'comptes rendus des séances de l’Assemblée nationale et du Sénat',
    },
  ],
  application: [
    {
      // Les lois de la 12e législature et des suivantes (le baromètre commence
      // avec la loi du 19 juillet 2002). Début : Raffarin II (17 juin 2002),
      // pour qu'il ne soit pas « partiel » deux jours. Aucune loi promulguée
      // entre le 1er mai et le 20 juillet 2002 dans l'index LEGI (mesuré le
      // 12/12/2026).
      debut: '2002-06-17',
      fin: null,
      etat: 'complete',
      perimetre: null,
      source: 'baromètre de l’application des lois (LexImpact, Assemblée nationale), d’après Légifrance',
    },
  ],
};

export interface Couverture {
  etat: 'complete' | 'partielle' | 'aucune';
  /** Ce que couvrent les chiffres quand ils sont partiels, en clair ; null sinon */
  perimetre: string | null;
}

/** Des jours d'exercice : du début à la fin, null pour une fonction en cours. */
export interface Intervalle {
  debut: string;
  fin: string | null;
}

const JOUR_MS = 86_400_000;
const enJours = (jour: string): number => Math.round(Date.parse(`${jour}T00:00:00Z`) / JOUR_MS);
const versJour = (n: number): string => new Date(n * JOUR_MS).toISOString().slice(0, 10);

/** Les intervalles en jours entiers, bornes comprises, fusionnés et triés. */
function fusionner(intervalles: readonly Intervalle[], aujourdhui: string): Array<[number, number]> {
  const bornes = intervalles
    .map((i): [number, number] => [enJours(i.debut), enJours(i.fin ?? aujourdhui)])
    .filter(([a, b]) => a <= b)
    .sort((x, y) => x[0] - y[0]);
  const r: Array<[number, number]> = [];
  for (const [a, b] of bornes) {
    const dernier = r.at(-1);
    if (dernier && a <= dernier[1] + 1) dernier[1] = Math.max(dernier[1], b);
    else r.push([a, b]);
  }
  return r;
}

/** Nombre de jours d'exercice, bornes comprises, sans compter deux fois des postes simultanés. */
export function joursExercice(intervalles: readonly Intervalle[], aujourdhui: string): number {
  return fusionner(intervalles, aujourdhui).reduce((n, [a, b]) => n + (b - a + 1), 0);
}

/**
 * Les jours d'exercice où l'indicateur a des données : la base des rapports au
 * mois. Un membre en poste de 2012 à 2022 n'a de questions que depuis 2017 :
 * ses questions se rapportent à ses mois depuis 2017, pas à dix ans.
 */
export function joursCouverts(
  indicateur: Indicateur,
  intervalles: readonly Intervalle[],
  aujourdhui: string,
  periodes: readonly PeriodeCouverture[] = COUVERTURES[indicateur],
): number {
  let n = 0;
  for (const [a, b] of fusionner(intervalles, aujourdhui)) {
    for (const p of periodes) {
      const debut = Math.max(a, enJours(p.debut));
      const fin = Math.min(b, enJours(p.fin ?? aujourdhui));
      if (debut <= fin) n += fin - debut + 1;
    }
  }
  return n;
}

const dateFr = (jour: string): string => {
  const [a, m, j] = jour.split('-').map(Number);
  const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  return `${j === 1 ? '1er' : j} ${MOIS[m! - 1]} ${a}`;
};

/**
 * La couverture d'un indicateur sur des jours d'exercice (un gouvernement, les
 * postes d'un membre). `periodes` : celles de la table, par défaut.
 */
export function couverture(
  indicateur: Indicateur,
  intervalles: readonly Intervalle[],
  aujourdhui: string,
  periodes: readonly PeriodeCouverture[] = COUVERTURES[indicateur],
): Couverture {
  const jours = fusionner(intervalles, aujourdhui);
  if (jours.length === 0) return { etat: 'aucune', perimetre: null };

  let couverts = 0;
  let total = 0;
  let toutComplet = true;
  const perimetres: string[] = [];
  for (const [a, b] of jours) {
    total += b - a + 1;
    for (const p of periodes) {
      const debut = Math.max(a, enJours(p.debut));
      const fin = Math.min(b, enJours(p.fin ?? aujourdhui));
      if (debut > fin) continue;
      couverts += fin - debut + 1;
      if (p.etat === 'partielle') {
        toutComplet = false;
        // Morceau par morceau : « Sénat seul » n'est dit qu'une fois, même sur deux périodes.
        for (const m of p.perimetre?.split(' ; ') ?? []) if (!perimetres.includes(m)) perimetres.push(m);
      }
    }
  }

  if (couverts === 0) return { etat: 'aucune', perimetre: null };
  if (couverts >= total && toutComplet) return { etat: 'complete', perimetre: null };
  if (couverts < total) {
    // Des jours hors de toute période : on dit à partir de quand on sait.
    const premier = Math.min(...periodes.map((p) => enJours(p.debut)).filter((d) => d > jours[0]![0]));
    if (Number.isFinite(premier)) perimetres.push(`depuis le ${dateFr(versJour(premier))}`);
    else perimetres.push('une partie de la période seulement');
  }
  return { etat: 'partielle', perimetre: perimetres.join(' ; ') };
}

/** Vrai quand l'indicateur a au moins une donnée sur ces jours (couverture complète ou partielle). */
export function aDesDonnees(indicateur: Indicateur, debut: string, fin: string | null, aujourdhui: string = jourAParis(new Date())): boolean {
  return couverture(indicateur, [{ debut, fin }], aujourdhui).etat !== 'aucune';
}

/** La couverture de chaque indicateur sur des jours d'exercice : ce que les pages exposent (`couvertures`). */
export function couvertures(intervalles: readonly Intervalle[], aujourdhui: string = jourAParis(new Date())): Record<Indicateur, Couverture> {
  return Object.fromEntries(INDICATEURS.map((i) => [i, couverture(i, intervalles, aujourdhui)])) as Record<Indicateur, Couverture>;
}

/** La table, telle que l'API la publie avec ses réponses (et la méthodologie la décrit). */
export function tableCouvertures() {
  return INDICATEURS.map((indicateur) => ({ indicateur, periodes: COUVERTURES[indicateur] }));
}
