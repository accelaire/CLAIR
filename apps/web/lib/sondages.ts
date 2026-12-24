// Prototype : moyenne des sondages d'intentions de vote, scénario par scénario.
// La même fonction sert à 2027 et au rétro-test de 2022.

export type Scores = Record<string, number>;

export interface EnqueteCalcul {
  institut: string;
  /** Dernier jour de terrain, `YYYY-MM-DD`. */
  fin: string;
  hypotheses: Scores[];
}

export interface Enquete extends EnqueteCalcul {
  id: string;
  commanditaire: string;
  debut: string;
  echantillon: number;
  notice: string | null;
  /** Chaque score relevé a été retrouvé dans le texte de la notice. */
  verifie: boolean;
}

export interface DonneesSondages {
  genere: string;
  scrutin: string;
  debut: string;
  candidats: Record<string, { nom: string; parti: string }>;
  enquetes: Enquete[];
  retro: {
    scrutin: string;
    resultats: Record<string, { nom: string; score: number }>;
    enquetes: EnqueteCalcul[];
  };
}

export interface LigneMoyenne {
  candidat: string;
  moyenne: number;
  min: number;
  max: number;
  parInstitut: { institut: string; fin: string; score: number }[];
}

/** Une enquête compte pendant 30 jours après sa fin de terrain. */
export const FENETRE_JOURS = 30;
/** En dessous, pas de moyenne : elle ne dirait que l'écart entre deux instituts. */
export const MIN_INSTITUTS = 3;

/** Les candidats dont la présence change les scores des autres : ils définissent le scénario. */
export const VARIABLES = ['Philippe', 'Attal', 'Retailleau', 'Lisnard'] as const;
/** Présents dans tous les scénarios proposés. */
export const FIXES = ['Le Pen', 'Mélenchon', 'Glucksmann'] as const;
/** Candidatures à plus de 8 % dans au moins une enquête : elles sortent du scénario commun. */
const HORS_SCENARIO = ['Hollande', 'Lagarde', 'Bardella'];

const JOUR_MS = 86_400_000;
export const versTemps = (jour: string) => Date.parse(`${jour}T00:00:00Z`);
export const versJour = (t: number) => new Date(t).toISOString().slice(0, 10);
export const ajouterJours = (jour: string, n: number) => versJour(versTemps(jour) + n * JOUR_MS);
export const joursEntre = (a: string, b: string) => Math.round((versTemps(b) - versTemps(a)) / JOUR_MS);

const moyenne = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

export function estDansScenario(scores: Scores, presents: readonly string[]): boolean {
  return (
    FIXES.every((c) => c in scores) &&
    HORS_SCENARIO.every((c) => !(c in scores)) &&
    VARIABLES.every((c) => c in scores === presents.includes(c))
  );
}

/** Une ligne par enquête : la moyenne de ses hypothèses retenues, candidat par candidat. */
function enquetesRetenues(enquetes: readonly EnqueteCalcul[], garder: (s: Scores) => boolean) {
  return enquetes.flatMap((e) => {
    const retenues = e.hypotheses.filter(garder);
    if (retenues.length === 0) return [];
    const scores: Scores = {};
    for (const c of new Set(retenues.flatMap((h) => Object.keys(h)))) {
      scores[c] = moyenne(retenues.flatMap((h) => (c in h ? [h[c]!] : [])));
    }
    return [{ institut: e.institut, fin: e.fin, scores }];
  });
}

/**
 * La moyenne à un jour donné : la dernière enquête de chaque institut sur
 * `FENETRE_JOURS`, chaque institut comptant une fois. Un institut qui publie
 * toutes les semaines ne pèse donc pas plus qu'un autre.
 */
export function moyenneAu(enquetes: readonly EnqueteCalcul[], jour: string, garder: (s: Scores) => boolean = () => true) {
  const debut = ajouterJours(jour, -FENETRE_JOURS);
  const derniere = new Map<string, { institut: string; fin: string; scores: Scores }>();
  for (const e of enquetesRetenues(enquetes, garder)) {
    if (e.fin > jour || e.fin < debut) continue;
    const vue = derniere.get(e.institut);
    if (!vue || e.fin > vue.fin) derniere.set(e.institut, e);
  }
  const retenues = [...derniere.values()];
  const lignes: LigneMoyenne[] = [...new Set(retenues.flatMap((e) => Object.keys(e.scores)))]
    .map((candidat) => {
      const parInstitut = retenues
        .filter((e) => candidat in e.scores)
        .map((e) => ({ institut: e.institut, fin: e.fin, score: e.scores[candidat]! }))
        .sort((a, b) => a.score - b.score);
      const v = parInstitut.map((x) => x.score);
      return { candidat, moyenne: moyenne(v), min: Math.min(...v), max: Math.max(...v), parInstitut };
    })
    // Un petit candidat testé par trop peu d'instituts n'a pas de moyenne.
    .filter((l) => l.parInstitut.length >= Math.min(MIN_INSTITUTS, retenues.length))
    .sort((a, b) => b.moyenne - a.moyenne || a.candidat.localeCompare(b.candidat, 'fr'));
  return { instituts: retenues.length, lignes };
}

/** Tous les scénarios testés, du plus testé au moins testé sur la fenêtre. */
export function scenariosTestes(enquetes: readonly EnqueteCalcul[], jour: string) {
  const sorties = [];
  for (let masque = 1; masque < 2 ** VARIABLES.length; masque++) {
    const presents = VARIABLES.filter((_, i) => masque & (1 << i));
    const m = moyenneAu(enquetes, jour, (s) => estDansScenario(s, presents));
    if (m.instituts > 0) sorties.push({ presents, ...m });
  }
  return sorties.sort((a, b) => b.instituts - a.instituts || b.presents.length - a.presents.length);
}

/** La moyenne de 2022, `distance` jours avant le vote, face au résultat des six premiers candidats. */
export function ecartsPasses(retro: DonneesSondages['retro'], distance: number) {
  const m = moyenneAu(retro.enquetes, ajouterJours(retro.scrutin, -distance));
  const lignes = Object.entries(retro.resultats)
    .slice(0, 6)
    .flatMap(([c, r]) => {
      const l = m.lignes.find((x) => x.candidat === c);
      return l ? [{ candidat: r.nom, moyenne: l.moyenne, resultat: r.score, ecart: l.moyenne - r.score }] : [];
    });
  return { lignes, erreur: lignes.reduce((s, l) => s + Math.abs(l.ecart), 0) / Math.max(1, lignes.length) };
}

/** Ce que montre l'encart de l'accueil : un extrait, pour ne pas y charger toutes les enquêtes. */
export function resumeAccueil(donnees: DonneesSondages) {
  const { enquetes, genere, scrutin, retro } = donnees;
  const scenario = scenariosTestes(enquetes, genere)[0]!;
  const distance = joursEntre(genere, scrutin);
  const arrondi = (v: number) => Math.round(v * 10) / 10;
  return {
    genere,
    distance,
    enquetes: enquetes.length,
    instituts: new Set(enquetes.map((e) => e.institut)).size,
    ecart2022: arrondi(ecartsPasses(retro, distance).erreur),
    scenario: { presents: scenario.presents, instituts: scenario.instituts },
    lignes: scenario.lignes.slice(0, 5).map((l) => ({
      candidat: l.candidat,
      nom: donnees.candidats[l.candidat]?.nom ?? l.candidat,
      moyenne: arrondi(l.moyenne),
      min: l.min,
      max: l.max,
    })),
  };
}
