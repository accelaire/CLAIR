// =============================================================================
// Dates de mandats d'une fiche IA, comparées à nos tables
// =============================================================================
//
// Le modèle reçoit les mandats datés et en perd en route : réélection de 2026
// oubliée (Alain Houpert), « sans interruption » malgré un passage au
// gouvernement (Éric Woerth), « conseiller municipal depuis 2020 » pour un mandat
// que le Répertoire national des élus ne connaît plus (relecture de 52 fiches le
// 2026-12-24). Chaque défaut dit la bonne donnée : il est renvoyé au modèle.
// =============================================================================

export interface MandatDate {
  chambre: string;
  legislature: number | null;
  mandature: number | null;
  dateDebut: Date;
  dateFin: Date | null;
}

export interface DatesMandatsContexte {
  mandatsParlementaires: MandatDate[];
  /** Postes ministériels, sans les présidences d'assemblée. */
  postesMinisteriels: { dateDebut: Date; dateFin: Date | null }[];
  /** Familles et rôles des mandats locaux en cours au répertoire. */
  mandatsLocaux: { famille: string; role: string }[];
}

type Chambre = 'assemblee' | 'senat';

/** Première année que couvrent nos mandats : une date plus ancienne n'y est pas vérifiable. */
const PREMIERE_ANNEE: Record<Chambre, number> = { assemblee: 2012, senat: 2004 };
const JOUR = 86_400_000;
/** Une dissolution laisse quelques semaines entre deux mandats. */
const ECART_MAX = 60 * JOUR;

const annee = (d: Date) => d.getUTCFullYear();
const NOM: Record<Chambre, string> = { assemblee: 'député', senat: 'sénateur' };
const MOT: Record<Chambre, string> = { assemblee: 'députée?(?!\\s+europ)', senat: 'sénat(?:eur|rice)' };
const ANNEES = String.raw`\d{4}(?:(?:,\s*|\s+et\s+|,?\s+puis\s+)(?:en\s+)?\d{4})*`;
const LOCAL = /maire|municipal|départemental|régional|général|communaut|métropol|intercommunal/iu;

/** Années où la personne a pu être élue à cette chambre, d'après nos tables. */
function anneesDeMandat(ctx: DatesMandatsContexte, chambre: Chambre): number[] {
  const annees = ctx.mandatsParlementaires
    .filter(m => m.chambre === chambre)
    .flatMap(m => [annee(m.dateDebut), ...(m.mandature ? [m.mandature] : [])]);
  return [...new Set(annees)].sort();
}

/** Dernière élection générale (ou renouvellement) gagnée après un premier mandat. */
function derniereReelection(ctx: DatesMandatsContexte, chambre: Chambre): number | null {
  const mandats = ctx.mandatsParlementaires.filter(m => m.chambre === chambre);
  const periode = (m: MandatDate) => m.legislature ?? m.mandature ?? 0;
  const derniere = Math.max(...mandats.map(periode));
  if (mandats.every(m => periode(m) === derniere)) return null;
  const debut = mandats
    .filter(m => periode(m) === derniere)
    .sort((a, b) => a.dateDebut.getTime() - b.dateDebut.getTime())[0]!.dateDebut;
  return chambre === 'senat' ? derniere : annee(debut);
}

/**
 * Mandats bout à bout, sans poste au gouvernement entre le premier et le dernier
 * jour. `depuis` : ce qui s'est fini cette année-là ou avant ne compte pas
 * (Guillaume Garot, ministre jusqu'en 2014, député sans interruption depuis).
 */
export function mandatsContinus(
  ctx: Pick<DatesMandatsContexte, 'mandatsParlementaires' | 'postesMinisteriels'>,
  depuis = 0,
): boolean {
  const compte = (p: { dateFin: Date | null }) => !p.dateFin || annee(p.dateFin) > depuis;
  const mandats = ctx.mandatsParlementaires.filter(compte)
    .sort((a, b) => a.dateDebut.getTime() - b.dateDebut.getTime());
  if (mandats.length === 0) return true;
  if (ctx.postesMinisteriels.some(compte)) return false;
  let fin = mandats[0]!.dateFin?.getTime() ?? Infinity;
  for (const m of mandats.slice(1)) {
    if (m.dateDebut.getTime() - fin > ECART_MAX) return false;
    fin = Math.max(fin, m.dateFin?.getTime() ?? Infinity);
  }
  return true;
}

const FONCTIONS_LOCALES: { motif: string; nom: string; tenue: (m: { famille: string; role: string }) => boolean }[] = [
  { motif: '(?<!adjointe? (?:au|à la) )maire', nom: 'maire', tenue: m => m.role === 'maire' || m.role === 'maire_delegue' },
  { motif: 'adjointe? (?:au|à la) maire', nom: 'adjoint au maire', tenue: m => m.role === 'adjoint' },
  { motif: 'conseill(?:er|ère) municipale?', nom: 'conseiller municipal', tenue: m => m.famille === 'commune' || m.famille === 'arrondissement' },
  { motif: 'conseill(?:er|ère) départementale?', nom: 'conseiller départemental', tenue: m => m.famille === 'departement' || m.famille === 'collectivite' },
  { motif: 'conseill(?:er|ère) régionale?', nom: 'conseiller régional', tenue: m => m.famille === 'region' || m.famille === 'collectivite' },
  { motif: 'conseill(?:er|ère) (?:communautaire|métropolitaine?)', nom: 'conseiller communautaire', tenue: m => m.famille === 'intercommunalite' || m.famille === 'collectivite' },
];

export function defautsDatesMandats(texte: string, ctx: DatesMandatsContexte): string[] {
  const defauts: string[] = [];
  const phrases = texte.split(/(?<=[.!?])\s+|\n+/u);

  for (const chambre of ['assemblee', 'senat'] as const) {
    const annees = anneesDeMandat(ctx, chambre);
    if (annees.length === 0) continue;
    const tables = `mandats de ${NOM[chambre]} commencés en ${annees.join(', ')}`;
    const connue = (a: number) => annees.includes(a) || a < PREMIERE_ANNEE[chambre];

    // « élu député en 2019 », « sénateur depuis 2018 » : année sans mandat.
    const elu = new RegExp(`(?<![\\p{L}])élue?\\s+${MOT[chambre]}(?![\\p{L}])[^.;,]{0,60}?(?<![\\p{L}])en\\s+(?:\\p{L}+\\s+)?(\\d{4})`, 'giu');
    const depuis = new RegExp(`(?<![\\p{L}])${MOT[chambre]}(?![\\p{L}])[^.;,]{0,80}?(?<![\\p{L}])depuis\\s+(?:\\p{L}+\\s+)?(\\d{4})`, 'giu');
    for (const m of [...texte.matchAll(elu), ...texte.matchAll(depuis)]) {
      if (LOCAL.test(m[0]) || connue(Number(m[1]))) continue;
      defauts.push(`année de mandat fausse : « …${m[0]}… » (${tables})`);
      break;
    }

    // « réélu à trois reprises » pour deux réélections. Seulement si la personne
    // n'a siégé que dans cette chambre, et depuis une année que nos mandats couvrent.
    const periodes = new Set(ctx.mandatsParlementaires.map(m => `${m.chambre}${m.legislature ?? m.mandature}`));
    const reprises = /(?<![\p{L}])réélue?\s+(?:(?!maire|conseill)[^.;,]){0,40}?à\s+(deux|trois|quatre|cinq)\s+reprises/iu.exec(texte);
    if (reprises && annees[0]! > PREMIERE_ANNEE[chambre] && ctx.mandatsParlementaires.every(m => m.chambre === chambre)) {
      const dites = ['deux', 'trois', 'quatre', 'cinq'].indexOf(reprises[1]!.toLowerCase()) + 2;
      if (dites > periodes.size - 1) {
        defauts.push(`nombre de réélections faux, il y en a ${periodes.size - 1} : « …${reprises[0]}… » (${tables})`);
      }
    }

    // Réélections énumérées sans la dernière.
    const derniere = derniereReelection(ctx, chambre);
    if (derniere === null) continue;
    const citees = new Set<number>();
    let enumeration: string | null = null;
    for (const phrase of phrases) {
      const autre = chambre === 'senat' ? MOT.assemblee : MOT.senat;
      for (const m of phrase.matchAll(new RegExp(`(?<![\\p{L}])(?:réélue?|élue?|reconduite?)(?![\\p{L}])([^.;]{0,80}?)(?<![\\p{L}])en\\s+(?:\\p{L}+\\s+)?(${ANNEES})`, 'giu'))) {
        if (LOCAL.test(m[1]!) || new RegExp(`(?<![\\p{L}])${autre}`, 'iu').test(m[1]!)) continue;
        const liste = m[2]!.match(/\d{4}/g)!.map(Number);
        for (const a of liste) citees.add(a);
        if (/^ré|^recon/i.test(m[0]) && liste.some(a => annees.includes(a))) enumeration ??= m[0];
      }
    }
    if (enumeration && !citees.has(derniere)) {
      defauts.push(`réélection de ${derniere} oubliée : « …${enumeration}… » (${tables})`);
    }
  }

  const sansInterruption = phrases.find(p =>
    /sans\s+(?:interruption|discontinuer)/iu.test(p) && /députée?|sénat|assemblée|parlement|siég/iu.test(p)
    // « jusqu'en 2024, date de son entrée au gouvernement » : la phrase dit elle-même l'interruption.
    && !/gouvernement|minist|revenir|retrouv/iu.test(p) && !LOCAL.test(p));
  const depuis = Number(/(?<![\p{L}])depuis\s+(?:\p{L}+\s+)?(\d{4})/iu.exec(sansInterruption ?? '')?.[1] ?? 0);
  if (sansInterruption && !mandatsContinus(ctx, depuis)) {
    defauts.push(`mandat dit sans interruption, alors qu'il y en a eu une (gouvernement ou mandat non consécutif) : « …${sansInterruption.trim()}… »`);
  }

  for (const f of FONCTIONS_LOCALES) {
    if (ctx.mandatsLocaux.some(f.tenue)) continue;
    const autres = '(?:(?!conseill|adjoint|maire|déput|sénat|présid|(?<![\\p{L}])et(?![\\p{L}]))[^.;,])';
    const m = new RegExp(`(?<![\\p{L}])(?<!anciens? )(?<!ancienne )${f.motif}(?![\\p{L}])${autres}{0,60}?(?<![\\p{L}])depuis\\s+(?:le\\s+)?(?:\\d{1,2}(?:er)?\\s+)?(?:\\p{L}+\\s+)?\\d{4}`, 'iu').exec(texte);
    if (m) defauts.push(`${f.nom} donné en cours, alors que le répertoire des élus ne le connaît pas ; écris « à partir de » : « …${m[0]}… »`);
  }

  return defauts;
}
