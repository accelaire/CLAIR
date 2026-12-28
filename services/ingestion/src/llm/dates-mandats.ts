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
  circonscriptionId?: string | null;
}

export interface DatesMandatsContexte {
  mandatsParlementaires: MandatDate[];
  /** Postes ministériels, sans les présidences d'assemblée. */
  postesMinisteriels: { dateDebut: Date; dateFin: Date | null }[];
  /** Familles et rôles des mandats locaux en cours au répertoire. */
  mandatsLocaux: { famille: string; role: string }[];
}

type Chambre = 'assemblee' | 'senat';

/**
 * Candidature au présent à une élection déjà tenue : « elle est candidate tête de liste
 * pour les municipales de 2026 » (Danièle Obono, écrit en décembre 2026). Un scrutin
 * s'ajoute ici une fois passé.
 */
const SCRUTIN_PASSE = /(?:municipales|sénatoriales)[^.;]{0,30}2026/iu;
const CANDIDATURE_AU_PRESENT =
  /(?<![\p{L}])(?:(?:est|sera)\s+(?:actuellement\s+|également\s+|aussi\s+)?(?:la\s+|le\s+)?(?:candidate?|tête\s+de\s+liste)|(?<!(?:(?<![\p{L}])a|ayant|avoir)\s+(?:\p{L}+\s+)?)conduit|conduira|mène|mènera|(?:se\s+)?prépar(?:e|ant)|brigue|envisage)(?![\p{L}])/iu;

/** « depuis 2024 » suivi de l'une de ces formules date bien la législature ou un retour. */
const NOUVEAU_MANDAT = /législature|(?:de|à)\s+nouveau|nouveau\s+mandat|réélue?|reconduit|fois(?![\p{L}])/iu;

/** Première année que couvrent nos mandats : une date plus ancienne n'y est pas vérifiable. */
const PREMIERE_ANNEE: Record<Chambre, number> = { assemblee: 2012, senat: 2004 };
const JOUR = 86_400_000;
/** Une dissolution laisse quelques semaines entre deux mandats. */
const ECART_MAX = 60 * JOUR;

const annee = (d: Date) => d.getUTCFullYear();
const NOM: Record<Chambre, string> = { assemblee: 'député', senat: 'sénateur' };
// Ni député européen, ni « député suppléant » : le suppléant est élu avant de siéger (Alim Latrèche).
const MOT: Record<Chambre, string> = { assemblee: 'députée?(?!\\s+(?:europ|suppléant))', senat: 'sénat(?:eur|rice)(?!\\s+suppléant)' };
const ANNEES = String.raw`\d{4}(?:(?:,\s*|\s+et\s+|,?\s+puis\s+)(?:en\s+)?\d{4})*`;
/** « sénateur du Nord et préside le groupe socialiste depuis 2018 » : l'année est celle du groupe. */
const MEME_FONCTION = '(?:(?!présid|membre|sièg|dirig|occup|rapport|questeur|secrétaire|porte-parole)[^.;,])';
const LOCAL = /maire|municipal|départemental|régional|général|communaut|métropol|intercommunal/iu;

const PARLEMENT: Record<Chambre, RegExp> = { assemblee: /Assemblée nationale|législatives/u, senat: /Sénat(?!eur|rice)|sénatoriale/u };
/** Une candidature n'est pas une élection. */
const CANDIDAT = /(?<![\p{L}])(?:candidat|battue?|sans\s+succès|échou|suppléant|européen)/iu;

/** « élue vice-présidente du Sénat en 2024 », « réélu à ces deux fonctions » : pas le mandat. */
const AUTRE_ELECTION = /présid|questeur|secrétaire|rapporteu|(?<![\p{L}])ces\s+deux/iu;

/** Années où un mandat de cette chambre a commencé, d'après nos tables. */
function anneesDeMandat(ctx: DatesMandatsContexte, chambre: Chambre): number[] {
  return [...new Set(ctx.mandatsParlementaires.filter(m => m.chambre === chambre).map(m => annee(m.dateDebut)))].sort();
}

/**
 * Mandat commencé à une élection générale ou un renouvellement. `mandature` ne le
 * dit pas : c'est le dernier renouvellement du Sénat AVANT l'entrée. Bruno
 * Retailleau, revenu du gouvernement en 2025, y porte 2023, année où son
 * département ne votait pas : la fiche le disait « élu en 2023 ».
 * 2021 : les sénateurs des Français de l'étranger, élus un an après les autres.
 */
export function auRenouvellement(m: Pick<MandatDate, 'chambre' | 'dateDebut'>): boolean {
  const mois = m.dateDebut.getUTCMonth() + 1;
  return m.chambre === 'senat'
    ? [9, 10].includes(mois) && [2004, 2008, 2011, 2014, 2017, 2020, 2021, 2023, 2026].includes(annee(m.dateDebut))
    : [6, 7].includes(mois) && [2012, 2017, 2022, 2024].includes(annee(m.dateDebut));
}

/**
 * Années où la personne a retrouvé son siège en cours de période (retour du
 * gouvernement, suppléant rappelé) : un nouveau mandat dans nos tables, pas une
 * réélection (Olga Givernet, « élue en 2017, 2022 et 2025 »). Une élection
 * partielle y est aussi, faute de la distinguer : « retrouve son siège » reste juste.
 */
export function anneesDeReprise(mandatsParlementaires: MandatDate[], chambre: string): number[] {
  const mandats = mandatsParlementaires.filter(m => m.chambre === chambre)
    .sort((a, b) => a.dateDebut.getTime() - b.dateDebut.getTime());
  const generales = new Set(mandats.filter(m => auRenouvellement(m)).map(m => annee(m.dateDebut)));
  return [...new Set(mandats.slice(1).filter(m => !auRenouvellement(m)).map(m => annee(m.dateDebut)))]
    .filter(a => !generales.has(a));
}

/**
 * Année où a commencé la suite de mandats sans trou, dans la même circonscription, qui
 * contient celui de l'année donnée : Caroline Yadan, suppléante à Paris en 2022, est bien
 * députée des Français de l'étranger depuis 2024.
 */
function debutDeSuite(ctx: DatesMandatsContexte, chambre: Chambre, a: number): number {
  const mandats = ctx.mandatsParlementaires.filter(m => m.chambre === chambre)
    .sort((x, y) => x.dateDebut.getTime() - y.dateDebut.getTime());
  let i = mandats.findIndex(m => annee(m.dateDebut) === a);
  if (i < 0) return a;
  const meme = (x: MandatDate, y: MandatDate) => !x.circonscriptionId || !y.circonscriptionId || x.circonscriptionId === y.circonscriptionId;
  while (i > 0 && meme(mandats[i - 1]!, mandats[i]!) && mandats[i - 1]!.dateFin && mandats[i]!.dateDebut.getTime() - mandats[i - 1]!.dateFin!.getTime() <= ECART_MAX) i--;
  return annee(mandats[i]!.dateDebut);
}

/** Dernière élection générale (ou renouvellement) gagnée après un premier mandat. */
function derniereReelection(ctx: DatesMandatsContexte, chambre: Chambre): number | null {
  const mandats = ctx.mandatsParlementaires.filter(m => m.chambre === chambre);
  const derniere = Math.max(0, ...mandats.filter(auRenouvellement).map(m => annee(m.dateDebut)));
  return derniere > 0 && mandats.some(m => annee(m.dateDebut) < derniere) ? derniere : null;
}

/**
 * Mandats bout à bout, sans poste au gouvernement entre le premier et le dernier
 * jour. `depuis` : ce qui s'est fini cette année-là ou avant ne compte pas
 * (Guillaume Garot, ministre jusqu'en 2014, député sans interruption depuis).
 * `jusque` : ce qui commence cette année-là ou après non plus (Bruno Retailleau,
 * sénateur « sans discontinuer de 2004 à 2024 », nommé ministre en 2024).
 */
export function mandatsContinus(
  ctx: Pick<DatesMandatsContexte, 'mandatsParlementaires' | 'postesMinisteriels'>,
  depuis = 0,
  jusque = Infinity,
): boolean {
  const compte = (p: { dateDebut: Date; dateFin: Date | null }) =>
    (!p.dateFin || annee(p.dateFin) > depuis) && annee(p.dateDebut) < jusque;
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
    const reprises = anneesDeReprise(ctx.mandatsParlementaires, chambre);
    const elections = annees.filter(a => !reprises.includes(a));
    const tables = `mandats de ${NOM[chambre]} commencés en ${(elections.length > 0 ? elections : annees).join(', ')}`
      + (reprises.length > 0 ? ` ; siège retrouvé en cours de mandature en ${reprises.join(', ')}` : '');
    const connue = (a: number) => annees.includes(a) || a < PREMIERE_ANNEE[chambre];

    // « élu député en 2019 », « sénateur depuis 2018 » : année sans mandat.
    const elu = new RegExp(`(?<![\\p{L}])élue?\\s+${MOT[chambre]}(?![\\p{L}])[^.;,]{0,60}?(?<![\\p{L}])en\\s+(?:\\p{L}+\\s+)?(\\d{4})`, 'giu');
    const depuis = new RegExp(`(?<![\\p{L}])${MOT[chambre]}(?![\\p{L}])${MEME_FONCTION}{0,80}?(?<![\\p{L}])depuis\\s+(?:\\p{L}+\\s+)?(\\d{4})`, 'giu');
    // « En 2023, elle a été élue sénatrice » (Marie-Pierre Bessin-Guérin, entrée en 2025),
    // en tête de phrase : « candidat en 2022, il est élu député » deux ans après est juste.
    const enTete = new RegExp(`(?<=^|[.!?\\n]\\s*)en\\s+(?:\\p{L}+\\s+)?(\\d{4}),?\\s+(?:(?!réél|avant|après|puis|(?<![\\p{L}])et(?![\\p{L}]))[^.;,\\d]){0,40}?(?<![\\p{L}])(?:élue?|devient|devenue?)\\s+${MOT[chambre]}(?![\\p{L}])`, 'giu');
    const devenu = new RegExp(`(?<![\\p{L}])(?:devient|devenue?|devenant)\\s+${MOT[chambre]}(?![\\p{L}])[^.;,\\d]{0,60}?(?<![\\p{L}])en\\s+(?:\\p{L}+\\s+)?(\\d{4})`, 'giu');
    for (const m of [elu, depuis, enTete, devenu].flatMap(motif => [...texte.matchAll(motif)])) {
      if (LOCAL.test(m[0]) || connue(Number(m[1]))) continue;
      defauts.push(`année de mandat fausse : « …${m[0]}… » (${tables})`);
      break;
    }

    // « Depuis 2024, elle est députée » pour une élue de 2017 (Clémentine Autain) :
    // l'année est celle d'une réélection, sans interruption avant elle.
    const depuisElle = new RegExp(`(?<![\\p{L}])depuis\\s+(?:\\p{L}+\\s+)?(\\d{4}),?\\s+(?:il|elle)\\s+(?:(?:est|siège\\s+comme)\\s+(?:une?\\s+)?${MOT[chambre]}(?![\\p{L}])|siège\\s+${chambre === 'senat' ? 'au\\s+Sénat' : "à\\s+l['’]Assemblée"})`, 'iu');
    const renouvele = phrases.map(p => (NOUVEAU_MANDAT.test(p) ? null : depuisElle.exec(p)
      ?? new RegExp(depuis.source, 'iu').exec(p))).find(m => m && !LOCAL.test(m[0]) && debutDeSuite(ctx, chambre, Number(m[1])) < Number(m[1]));
    if (renouvele) {
      defauts.push(`mandat daté d'une réélection ; écris « depuis ${debutDeSuite(ctx, chambre, Number(renouvele[1]))} », ou cite la réélection : « …${renouvele[0]}… » (${tables})`);
    }

    // « réélu à trois reprises » pour deux réélections. Seulement si la personne
    // n'a siégé que dans cette chambre, et depuis une année que nos mandats couvrent.
    // Au Sénat, `mandature` compte le retour du gouvernement pour une période de plus.
    const periodes = new Set([...ctx.mandatsParlementaires].sort((a, b) => a.dateDebut.getTime() - b.dateDebut.getTime()).map((m, i) => (
      chambre === 'senat' ? (i > 0 && !auRenouvellement(m) ? null : annee(m.dateDebut)) : m.legislature)).filter(p => p !== null));
    const fois = /(?<![\p{L}])réélue?\s+(?:(?!maire|conseill)[^.;,]){0,40}?à\s+(deux|trois|quatre|cinq)\s+reprises/iu.exec(texte);
    // Première année de nos données : vérifiable si le texte dit lui-même « élu sénateur en 2004 ».
    const premiereDite = new RegExp(`(?<![\\p{L}])élue?\\s+${MOT[chambre]}(?![\\p{L}])[^.;,]{0,60}?(?<![\\p{L}])en\\s+${annees[0]}`, 'iu').test(texte);
    if (fois && (annees[0]! > PREMIERE_ANNEE[chambre] || premiereDite) && ctx.mandatsParlementaires.every(m => m.chambre === chambre)) {
      const dites = ['deux', 'trois', 'quatre', 'cinq'].indexOf(fois[1]!.toLowerCase()) + 2;
      if (dites > periodes.size - 1) {
        defauts.push(`nombre de réélections faux, il y en a ${periodes.size - 1} : « …${fois[0]}… » (${tables})`);
      }
    }

    // Réélections énumérées sans la dernière.
    const derniere = derniereReelection(ctx, chambre);
    const citees = new Set<number>();
    let enumeration: string | null = null;
    let repriseElue: string | null = null;
    let fausse: string | null = null;
    // Une année de l'autre chambre est juste sauf si la phrase dit « sénateur » ou « député »
    // à côté. Avant le premier mandat connu, un ministre a pu être élu puis nommé (Gérard
    // Larcher, élu en 2004, ministre jusqu'en 2007).
    const ailleurs = ctx.mandatsParlementaires.filter(m => m.chambre !== chambre).map(m => annee(m.dateDebut));
    const ministreAvant = ctx.postesMinisteriels.some(p => annee(p.dateDebut) <= annees[0]!);
    const anneeFausse = (a: number) => !connue(a) && !ailleurs.includes(a) && !(ministreAvant && a < annees[0]!);
    for (const phrase of phrases) {
      // « Son mandat s'achève en 2026, après une élection en 2023 » (Sandra Paire, entrée en 2026).
      const election = /(?<![\p{L}])(?:son|une)\s+élection(?:\s+(?:au\s+Sénat|à\s+l['’]Assemblée(?:\s+nationale)?))?\s+en\s+(?:\p{L}+\s+)?(\d{4})/iu.exec(phrase);
      if (election && ctx.mandatsParlementaires.every(m => m.chambre === chambre) && /mandat|siège|Sénat|Assemblée|parlement/iu.test(phrase)
        && !LOCAL.test(phrase) && !CANDIDAT.test(phrase) && anneeFausse(Number(election[1]))) fausse ??= election[0];
      const autre = chambre === 'senat' ? MOT.assemblee : MOT.senat;
      for (const m of phrase.matchAll(new RegExp(`(?<![\\p{L}])(?:réélue?|élue?|reconduite?)(?![\\p{L}])([^.;]{0,80}?)(?<![\\p{L}])(?:en|renouvellements?\\s+de)\\s+(?:\\p{L}+\\s+)?(${ANNEES})`, 'giu'))) {
        // « élu en 2020, mais son mandat a pris fin en 2026 » : 2026 n'est pas une élection.
        if (LOCAL.test(m[1]!) || /(?<![\p{L}])(?:fin|mais|jusqu|quitt|démissionn|avant|nommé)/iu.test(m[1]!) || new RegExp(`(?<![\\p{L}])${autre}`, 'iu').test(m[1]!)) continue;
        const liste = m[2]!.match(/\d{4}/g)!.map(Number);
        // « élu questeur, fonction conservée après le renouvellement de 2026 » (Antoine Lefèvre)
        // ne dit pas sa réélection de sénateur.
        if (!AUTRE_ELECTION.test(m[1]!)) for (const a of liste) citees.add(a);
        // Toutes les années de la liste, pas la première seule : « élu sénateur à quatre
        // reprises, en 2004, 2014, 2020 et 2023 ». Hors des phrases qui parlent aussi d'un
        // mandat local (« maire réélu en 2008 et 2014 »).
        if (!LOCAL.test(phrase) && !CANDIDAT.test(phrase) && (new RegExp(MOT[chambre], 'iu').test(phrase) || PARLEMENT[chambre].test(phrase))
          && !AUTRE_ELECTION.test(m[1]!) && liste.some(anneeFausse)) fausse ??= m[0];
        const national = new RegExp(MOT[chambre], 'iu').test(m[0]) || liste.some(a => annees.includes(a) && !reprises.includes(a));
        if (national && liste.some(a => reprises.includes(a))) repriseElue ??= m[0];
        if (/^ré|^recon/i.test(m[0]) && liste.some(a => annees.includes(a))) enumeration ??= m[0];
      }
    }
    if (fausse && !defauts.some(d => d.startsWith('année de mandat fausse'))) {
      defauts.push(`année d'élection fausse : « …${fausse}… » (${tables})`);
    }
    if (repriseElue) {
      defauts.push(`siège retrouvé présenté comme une élection ; sépare les deux : élections en ${elections.join(', ')}, puis « retrouve son siège en ${reprises.join(', ')} » : « …${repriseElue}… »`);
    }
    if (derniere !== null && enumeration && !citees.has(derniere)) {
      defauts.push(`réélection de ${derniere} oubliée : « …${enumeration}… » (${tables})`);
    }
  }

  const candidature = phrases.find(p => SCRUTIN_PASSE.test(p) && CANDIDATURE_AU_PRESENT.test(p));
  if (candidature) {
    defauts.push(`candidature au présent à une élection déjà tenue ; écris au passé (« a été candidate en 2026 »), ou retire-la : « …${candidature.trim().slice(0, 160)}… »`);
  }

  const sansInterruption = phrases.find(p =>
    /sans\s+(?:interruption|discontinuer)/iu.test(p) && /députée?|sénat|assemblée|parlement|siég/iu.test(p)
    // « jusqu'en 2024, date de son entrée au gouvernement » : la phrase dit elle-même l'interruption.
    && !/gouvernement|minist|revenir|retrouv/iu.test(p) && !LOCAL.test(p));
  const depuis = Number(/(?<![\p{L}])depuis\s+(?:\p{L}+\s+)?(\d{4})/iu.exec(sansInterruption ?? '')?.[1] ?? 0);
  const bornes = /(?<![\p{L}])sans\s+(?:interruption|discontinuer)(?:\s+de\s+(\d{4})\s+à|[^.;,]{0,60}?\s+jusqu['’]en)\s+(\d{4})/iu.exec(sansInterruption ?? '');
  if (sansInterruption && !(bornes ? mandatsContinus(ctx, Number(bornes[1] ?? 0), Number(bornes[2])) : mandatsContinus(ctx, depuis))) {
    defauts.push(`mandat dit sans interruption, alors qu'il y en a eu une (gouvernement ou mandat non consécutif) : « …${sansInterruption.trim()}… »`);
  }

  // « Actuellement ministre déléguée » deux ans après (Agnès Canayer).
  if (!ctx.postesMinisteriels.some(p => p.dateFin === null)) {
    const ministre = /(?<![\p{L}])(?:(?:est|reste|demeure)\s+(?:actuellement\s+|aujourd['’]hui\s+|toujours\s+)?|(?:actuellement|aujourd['’]hui),?\s+(?:il est\s+|elle est\s+)?)(?:une?\s+)?(?:ministre|secrétaire d['’]État)(?![\p{L}])[^.;,]{0,60}/iu.exec(texte);
    if (ministre) defauts.push(`ministre au présent, alors que cette fonction est terminée : « …${ministre[0]}… »`);
  }

  for (const f of FONCTIONS_LOCALES) {
    if (ctx.mandatsLocaux.some(f.tenue)) continue;
    const autres = '(?:(?!conseill|adjoint|maire|déput|sénat|présid|(?<![\\p{L}])et(?![\\p{L}]))[^.;,])';
    const m = new RegExp(`(?<![\\p{L}])(?<!anciens? )(?<!ancienne )${f.motif}(?![\\p{L}])${autres}{0,60}?(?<![\\p{L}])depuis\\s+(?:le\\s+)?(?:\\d{1,2}(?:er)?\\s+)?(?:\\p{L}+\\s+)?\\d{4}`, 'iu').exec(texte);
    // « il est également conseiller municipal », sans date.
    const present = new RegExp(`(?<![\\p{L}])(?:est|reste|demeure)\\s+(?:également\\s+|aussi\\s+|toujours\\s+|actuellement\\s+|aujourd['’]hui\\s+)?${f.motif}(?![\\p{L}])(?![^.]{0,90}?(?<![\\p{L}])de\\s+\\d{4}\\s+à\\s+\\d{4})[^.;,]{0,50}`, 'iu').exec(texte);
    // « élu maire en 2001, un mandat qu'il conserve jusqu'à aujourd'hui » (Olivier Henno).
    const conserve = new RegExp(`(?<![\\p{L}])(?<!anciens? )${f.motif}(?![\\p{L}])(?:(?!conseill|adjoint|maire|déput|sénat|présid)[^.;]){0,80}?(?:jusqu['’]à\\s+(?:aujourd['’]hui|ce\\s+jour)|(?:occupe|exerce|conserve)\\s+(?:encore|toujours))(?![\\p{L}])`, 'iu').exec(texte);
    const trouve = m ?? present ?? conserve;
    if (trouve) defauts.push(`${f.nom} donné en cours, alors que le répertoire des élus ne le connaît pas ; écris au passé, avec « à partir de » : « …${trouve[0]}… »`);
  }

  return defauts;
}
