// =============================================================================
// Présidences, vice-présidences et commissions d'une fiche IA, comparées à nos tables
// =============================================================================
//
// Le Sénat ne donne au modèle que des appartenances, sans fonction : il écrivait
// « a présidé la commission de la culture » pour un vice-président (Michel Savin,
// relu le 2026-12-25), ou gardait au présent une présidence passée à un autre
// (Christian Cambon, Aurélie Trouvé).
//
// Le Sénat publie toutes ses fonctions datées : une présidence absente de nos
// tables y est fausse. L'Assemblée ne publie que les mandats récents d'un député
// en exercice (Éric Coquerel, président depuis 2022, daté de 2025) : seul le
// présent y est vérifiable, par le nom du président en cours. Il en va de même
// des vice-présidences (Philippe Ballard, simple membre depuis 2025), de la
// commission où l'on siège (Édouard Bénard) et de la présidence d'un groupe
// (Olivier Becht, « préside le groupe Agir ensemble », disparu en 2022).
// =============================================================================

export type Chambre = 'assemblee' | 'senat';

export interface FonctionCommission {
  chambre: Chambre;
  /** « Commission des finances ». */
  commission: string;
  /** « Président », « Vice-Présidente », « Rapporteur général ». */
  qualite: string;
  dateDebut: Date;
  dateFin: Date | null;
}

export interface SiegeEnCommission {
  chambre: Chambre;
  commission: string;
  /** Année d'entrée que nos tables connaissent. */
  depuis?: number;
}

export interface FonctionsCommissionContexte {
  /** Les fonctions de la personne, simples appartenances exclues. */
  fonctions: FonctionCommission[];
  /** Commissions dont le président en cours est connu, tous parlementaires confondus. */
  presideesAujourdHui: { chambre: Chambre; commission: string }[];
  /** Commissions dont les vice-présidents en cours sont connus. */
  vicePresideesAujourdHui?: { chambre: Chambre; commission: string }[];
  /** Commissions où elle siège : celle du jour et, à l'Assemblée, l'habituelle. Absent : inconnues. */
  siegeA?: SiegeEnCommission[];
  /** Vice-présidence de l'Assemblée en cours ; absent si inconnue. */
  vicePresideAssemblee?: boolean;
  /** Plus ancienne année où nos tables la voient déjà présider sa commission (Assemblée). */
  presideAuPlusTardDepuis?: number | null;
  /** Année où sa présidence a commencé (Assemblée), quand celle d'une autre personne finit juste avant. */
  presideDepuis?: number | null;
  /** Vrai si une autre personne préside son groupe politique. */
  groupePresideParUnAutre?: boolean;
}

export interface Appartenance {
  commission: string;
  dateDebut: Date;
  dateFin: Date | null;
}

/**
 * Commission où un député siège le plus, sur les trois derniers mois. Celle du jour
 * ne suffit pas : les groupes déplacent leurs membres d'une commission à l'autre le
 * temps d'un vote (Antoine Léaument, vingt-sept changements entre mai et novembre 2026).
 * Sur un an, un vrai changement d'octobre restait invisible jusqu'au printemps (Jérémie Iordanoff).
 */
export function commissionHabituelle(appartenances: Appartenance[], aujourdHui: Date): string | null {
  const depuis = aujourdHui.getTime() - 90 * 86_400_000;
  const durees = new Map<string, number>();
  for (const a of appartenances) {
    const duree = Math.min(a.dateFin?.getTime() ?? Infinity, aujourdHui.getTime()) - Math.max(a.dateDebut.getTime(), depuis);
    if (duree >= 0) durees.set(a.commission, (durees.get(a.commission) ?? 0) + duree);
  }
  return [...durees].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

const DOMAINES: [string, RegExp][] = [
  ['finances', /finances/iu],
  ['lois', /(?<![\p{L}])lois(?![\p{L}])/iu],
  ['sociales', /affaires\s+sociales/iu],
  ['economiques', /affaires\s+économiques|(?<![\p{L}])de\s+l['’]économie,/iu],
  ['etrangeres', /affaires\s+étrangères/iu],
  ['defense', /défense/iu],
  ['culture', /culture|éducation/iu],
  ['durable', /développement\s+durable|aménagement\s+du\s+territoire/iu],
  ['europeennes', /affaires\s+européennes/iu],
];

/** Domaines nommés par un intitulé, officiel ou raccourci (« commission des Lois »). */
export function domaines(commission: string): string[] {
  // « de l'économie générale et du contrôle budgétaire » : c'est celle des finances.
  return DOMAINES.filter(([, motif]) => motif.test(commission)).map(([nom]) => nom);
}

const communs = (a: string, b: string) => domaines(a).some(d => domaines(b).includes(d));
export const estPresidence = (qualite: string) => /^présidente?$/iu.test(qualite.trim());
const annee = (d: Date) => d.getUTCFullYear();

/** Clés des présidences en cours, pour l'empreinte de la fiche. */
export function presidencesEnCours(fonctions: FonctionCommission[]): string[] {
  return [...new Set(fonctions.filter(f => estPresidence(f.qualite) && !f.dateFin)
    .map(f => `${f.chambre}:${domaines(f.commission).join('+')}`))].sort();
}

/** Mêmes fonction et commission d'une période à la suivante : une seule ligne. */
export function regrouperFonctions(fonctions: FonctionCommission[]): FonctionCommission[] {
  const lignes: FonctionCommission[] = [];
  for (const f of [...fonctions].sort((a, b) => a.dateDebut.getTime() - b.dateDebut.getTime())) {
    const suite = lignes.find(l => l.chambre === f.chambre && l.qualite.toLowerCase() === f.qualite.toLowerCase()
      && l.commission === f.commission && l.dateFin !== null
      && f.dateDebut.getTime() - l.dateFin.getTime() < 60 * 86_400_000);
    if (suite) suite.dateFin = f.dateFin;
    else lignes.push({ ...f });
  }
  return lignes;
}

const AILLEURS = /conseil\s+(?:régional|départemental|général|municipal|de\s+Paris)|département|(?<![\p{L}])région|européen(?![\p{L}])|Assemblée\s+de\s+Corse|métropol|agglomération|communauté\s+de\s+communes/iu;
const PERIODE_CLOSE = /jusqu['’]|(?<![\p{L}])(?:de|entre)\s+(?:\p{L}+\s+)?\d{4}\s+(?:à|et)\s|\d{4}\s*[-–]\s*\d{4}/iu;
// Entre « préside » et « commission », rien qui désigne autre chose (« préside le
// groupe socialiste et siège à la commission… »).
const ENTRE = "(?:(?!commission|présid|groupe|sièg|siég|membre|particip|délégation|conseil|office|association|mission|assemblée|rapport)[^.;]){0,60}?";
// « la commission des finances », « la commission sénatoriale dédiée à la culture ».
const COMMISSION = "(?<![\\p{L}])commission\\s+(?:(?:permanente|sénatoriale|parlementaire)\\s+)?"
  + "((?:des|de\\s+la|de\\s+l(?=['’])|du(?!\\s+secret)|dédiée|chargée|consacrée|en\\s+charge)(?![\\p{L}])[^.;]{0,90})";
const PRESIDENCE = new RegExp(
  `(?<![\\p{L}-])(?<!vice\\s)présid(?:e|a|é|ée|ent|ente|ence|er|ant)(?![\\p{L}])${ENTRE}${COMMISSION}`,
  'giu',
);
const VICE_PRESIDENCE = new RegExp(
  `(?<![\\p{L}-])vice[-\\s]président(?:e|s|es)?(?![\\p{L}])${ENTRE}${COMMISSION}`,
  'giu',
);
// « siège à la commission… », « est membre de la commission… », « Membre de la commission…, il… ».
const APPARTENANCE = new RegExp(
  '(?:(?<![\\p{L}])(?<!(?:son|leur|un)\\s)siège|(?<![\\p{L}])est\\s+(?:\\p{L}+\\s+)?membre|^Membre)(?![\\p{L}])'
    + `${ENTRE}${COMMISSION}`,
  'giu',
);
const VICE_PRESIDENCE_ASSEMBLEE = /(?<![\p{L}-])vice[-\s]présidente?\s+de\s+l['’]Assemblée(?:\s+nationale)?/giu;
const PRESIDENCES_VAGUES = /(?<![\p{L}-])présid(?:e|a|é|er|ant|ente?)\s+(?:de\s+)?(?:des|plusieurs|nombreuses|diverses)\s+commissions(?!\s+(?:d['’]enquête|spéciales|mixtes|départementales|municipales))/iu;
const PRESIDENCE_GROUPE = new RegExp(
  '(?<![\\p{L}-])(?<!vice\\s)présid(?:e|ente?)(?![\\p{L}])\\s+(?:\\p{L}+\\s+)?(?:depuis\\s+(?:\\p{L}+\\s+)?\\d{4},?\\s+)?(?:le|du|un|d[\'’]un)\\s+groupe(?![\\p{L}])'
    + "(?!\\s+(?:d['’]|de\\s+travail|de\\s+suivi|français|interparlementaire|inter-?commission|sénatorial|national))",
  'giu',
);
const DEPUIS_SON_ELECTION = /(?<![\p{L}])(?:depuis|dès)\s+(?:son|sa)\s+(?:élection|réélection|arrivée|entrée)(?![\p{L}])(?!\s+à\s+(?:cette\s+fonction|ce\s+poste|sa\s+tête|la\s+(?:présidence|tête)))/iu;
// « Élu député, il préside depuis la commission des lois » (Vincent Caure).
const DEPUIS_LORS = /(?<![\p{L}])préside\s+depuis\s+(?:lors|la|cette\s+date)(?![\p{L}])/iu;

/** Le nom d'une fonction (« président de… ») est-il au présent dans sa proposition ? */
function auPresent(phrase: string, debut: number, fin: number): boolean {
  if (PERIODE_CLOSE.test(phrase)) return false;
  const avant = phrase.slice(0, debut);
  const proposition = avant.slice(Math.max(avant.lastIndexOf(';'), avant.lastIndexOf(', puis')) + 1);
  if (/(?<![\p{L}])(?:été|était|fut|devien\p{L}+|deven\p{L}+|élue?|nommée?|désignée?|ancien(?:ne)?|ex|occupé|exercé|après|avant|comme)(?![\p{L}])/iu.test(proposition.slice(-70))) return false;
  // « s'est investi en tant que président » ne dit rien du présent (Claude Raynal).
  return /(?<![\p{L}'’])(?:est|reste|demeure|occupe|exerce|assure|assume|actuel(?:le)?|actuellement|aujourd['’]hui|désormais|depuis)(?![\p{L}])/iu.test(proposition.slice(-90))
    || (avant.trim() === '' && /^[^.;]*,\s+(?:il|elle)\s/iu.test(phrase.slice(fin - 90)))
    // « Vice-président de la commission… depuis 2022. », sans verbe (Frédéric Petit).
    || /^[^.;,]*(?<![\p{L}])depuis\s+(?:\p{L}+\s+)?\d{4}/iu.test(phrase.slice(debut));
}

/** Chambre dont parle la phrase ; `null` si rien ne permet de trancher. */
function chambreDe(phrase: string, chambres: Chambre[]): Chambre | null {
  if (/Assemblée/iu.test(phrase)) return /Sénat/iu.test(phrase) ? null : 'assemblee';
  if (/Sénat/iu.test(phrase)) return 'senat';
  return chambres.length === 1 ? chambres[0]! : null;
}

/**
 * La présidence est celle d'une autre assemblée : « au conseil départemental, où il
 * préside la commission des finances ». Mais « ancien maire et président de communauté
 * de communes, il préside la commission… » parle bien de sa chambre (Jean-François Longeot).
 */
function presideeAilleurs(phrase: string, debut: number, fin: number): boolean {
  const avant = phrase.slice(0, debut);
  const proposition = avant.slice(Math.max(avant.lastIndexOf(','), avant.lastIndexOf(';')) + 1);
  const relative = /^\s*(?:où|dont|et|puis)(?![\p{L}])/iu.test(proposition) || /^(?:au|à\s+la|dans|pour)\s/iu.test(avant);
  const voisinage = `${relative ? avant : proposition} ${phrase.slice(debut, fin + 60)}`;
  return AILLEURS.test(voisinage.replace(/affaires\s+européennes/giu, ''));
}

const estVicePresidence = (qualite: string) => /^vice-présidente?(?![\p{L}])/iu.test(qualite.trim());
const resumer = (fonctions: FonctionCommission[]) => regrouperFonctions(fonctions)
  .map(f => `${f.qualite} de ${annee(f.dateDebut)} à ${f.dateFin ? annee(f.dateFin) : "aujourd'hui"}`).join(', ');

/** Années hors de la fonction : « de 2014 à 2020 », « depuis 2023 », juste après l'intitulé. */
function anneeHors(suite: string, periodes: FonctionCommission[]): number | undefined {
  const dates = /(?<![\p{L}])(?:(?:de|entre)\s+(?:\p{L}+\s+)?(\d{4})\s+(?:à|et)\s+(?:\p{L}+\s+)?(\d{4})|depuis\s+(?:\p{L}+\s+)?(\d{4}))/iu.exec(suite.slice(0, 160));
  const citees = dates ? [dates[1], dates[2], dates[3]].filter(Boolean).map(Number) : [];
  return citees.find(a => !periodes.some(f => a >= annee(f.dateDebut) && (!f.dateFin || a <= annee(f.dateFin))));
}

/** Présidences de commission que nos tables démentent, avec la bonne donnée. */
function defautPresidence(phrase: string, ctx: FonctionsCommissionContexte, chambres: Chambre[]): string | null {
  for (const m of phrase.matchAll(PRESIDENCE)) {
    if (presideeAilleurs(phrase, m.index, m.index + m[0].length)) continue;
    // L'intitulé suit le mot « commission » : au-delà, c'est la suite de la phrase.
    const intitule = m[1]!.slice(0, 50);
    if (domaines(intitule).length === 0) continue;
    const chambre = chambreDe(phrase, chambres);
    if (!chambre) continue;

    const siennes = ctx.fonctions.filter(f => f.chambre === chambre && communs(f.commission, intitule));
    const presidences = siennes.filter(f => estPresidence(f.qualite));
    const mot = m[0].split(/\s/u)[0]!;
    const present = /^préside$/iu.test(mot) ? !PERIODE_CLOSE.test(phrase)
      : /^présidente?$/iu.test(mot) && auPresent(phrase, m.index, m.index + m[0].length);
    const connue = ctx.presideesAujourdHui.some(c => c.chambre === chambre && communs(c.commission, intitule));
    const enCours = presidences.some(f => !f.dateFin);
    const nosDonnees = resumer(siennes) || (chambre === 'senat' ? 'aucune fonction dans cette commission, au plus membre' : "ne la préside pas aujourd'hui");

    if (present && connue && !enCours) {
      return `présidence de commission au présent, alors qu'une autre personne la préside ; écris au passé, ou retire-la : « …${m[0].trim()}… » (nos données : ${nosDonnees})`;
    }
    if (enCours && (DEPUIS_SON_ELECTION.test(phrase) || (chambre === 'assemblee' && DEPUIS_LORS.test(phrase)))) {
      return `présidence de commission datée de l'élection, ce que rien n'établit ; écris ${ctx.presideDepuis ? `« depuis ${ctx.presideDepuis} »` : 'seulement « préside »'}, dans une phrase à part de l'élection : « …${phrase.trim().slice(0, 160)}… »`;
    }
    const suite = phrase.slice(m.index + m[0].length - m[1]!.length);
    if (chambre !== 'senat') {
      // Nos dates de l'Assemblée repartent à chaque renouvellement d'octobre : elles
      // prouvent qu'une présidence a commencé avant l'année citée, jamais après.
      const depuis = /(?<![\p{L}])depuis\s+(?:\p{L}+\s+)?(\d{4})/iu.exec(phrase);
      const plusTard = ctx.presideAuPlusTardDepuis;
      if (enCours && depuis && ctx.presideDepuis && Number(depuis[1]) !== ctx.presideDepuis) {
        return `année de présidence fausse (${depuis[1]}), commencée en ${ctx.presideDepuis} : « …${phrase.trim().slice(0, 160)}… »`;
      }
      if (enCours && depuis && plusTard && Number(depuis[1]) > plusTard) {
        return `année de présidence fausse (${depuis[1]}), commencée au plus tard en ${plusTard} : écris-la sans date, sauf si une source la donne : « …${phrase.trim().slice(0, 160)}… »`;
      }
      continue;
    }
    if (presidences.length === 0) {
      return `présidence de commission fausse : « …${m[0].trim()}… » (nos données : ${nosDonnees})`;
    }
    const hors = anneeHors(suite, presidences);
    if (hors) {
      return `année de présidence fausse (${hors}) : « …${phrase.trim().slice(0, 200)}… » (nos données : ${nosDonnees})`;
    }
  }
  return null;
}

/** Vice-présidences : fausses au Sénat, ou passées et écrites au présent. */
function defautVicePresidence(phrase: string, ctx: FonctionsCommissionContexte, chambres: Chambre[]): string | null {
  for (const m of phrase.matchAll(VICE_PRESIDENCE)) {
    if (presideeAilleurs(phrase, m.index, m.index + m[0].length)) continue;
    const intitule = m[1]!.slice(0, 50);
    const chambre = chambreDe(phrase, chambres);
    if (!chambre || domaines(intitule).length === 0) continue;
    const siennes = ctx.fonctions.filter(f => f.chambre === chambre && communs(f.commission, intitule));
    const enCours = siennes.some(f => estVicePresidence(f.qualite) && !f.dateFin);
    const connue = ctx.vicePresideesAujourdHui?.some(c => c.chambre === chambre && communs(c.commission, intitule));
    if (connue && !enCours && auPresent(phrase, m.index, m.index + m[0].length)) {
      return `vice-présidence de commission au présent, alors qu'elle est terminée ; écris au passé, ou retire-la : « …${m[0].trim()}… » (nos données : ${resumer(siennes) || "aujourd'hui simple membre"})`;
    }
    // « de 2022 à 2024 » pour une vice-présidence de 2026 (Nathalie Oziol). L'historique
    // de l'Assemblée est incomplet : seule une période entièrement étrangère est refusée.
    const vices = siennes.filter(f => estVicePresidence(f.qualite));
    const dates = /(?<![\p{L}])(?:de|entre)\s+(\d{4})\s+(?:à|et)\s+(\d{4})/iu.exec(phrase.slice(m.index + m[0].length - m[1]!.length));
    if (vices.length > 0 && dates && !vices.some(f => Number(dates[1]) <= (f.dateFin ? annee(f.dateFin) : Infinity) && Number(dates[2]) >= annee(f.dateDebut))) {
      return `années de vice-présidence fausses : « …${dates[0]}… » (nos données : ${resumer(vices)})`;
    }
  }
  return null;
}

/** Commission où la personne ne siège pas, donnée au présent. */
function defautAppartenance(phrase: string, ctx: FonctionsCommissionContexte, chambres: Chambre[]): string | null {
  if (!ctx.siegeA?.length || PERIODE_CLOSE.test(phrase)) return null;
  for (const m of phrase.matchAll(APPARTENANCE)) {
    if (presideeAilleurs(phrase, m.index, m.index + m[0].length)) continue;
    const intitule = m[1]!.slice(0, 50);
    const chambre = chambreDe(phrase, chambres);
    if (!chambre || domaines(intitule).length === 0) continue;
    const siennes = ctx.siegeA.filter(c => c.chambre === chambre);
    if (siennes.length > 0 && !siennes.some(c => communs(c.commission, intitule))) {
      return `commission où la personne ne siège pas aujourd'hui ; écris au passé, ou retire-la : « …${m[0].trim()}… » (nos données : ${siennes.map(c => c.commission).join(', ')})`;
    }
    const citee = anneeDEntree(phrase, m.index, m.index + m[0].length - m[1]!.length);
    if (citee && siennes.length > 0 && !siennes.some(c => communs(c.commission, intitule) && c.depuis === citee)) {
      return `date d'entrée en commission que nos données n'établissent pas ; retire cette date : « …${phrase.trim().slice(0, 160)}… »`;
    }
  }
  return null;
}

/** « Depuis 2020, il siège à la commission… », « est membre de la commission… depuis 2020 ». */
function anneeDEntree(phrase: string, debut: number, intitule: number): number | null {
  const avant = /(?:^|[,;]\s*|\s(?:et|puis)\s+)depuis\s+(?:\p{L}+\s+)?(\d{4}),?\s+(?:(?:il|elle)\s+)?$/iu.exec(phrase.slice(0, debut));
  if (avant) return Number(avant[1]);
  const apres = /^([^.;]{0,160}?)(?<![\p{L}])(?:depuis|à\s+partir\s+de)\s+(?:\p{L}+\s+)?(\d{4})/iu.exec(phrase.slice(intitule));
  // Un autre verbe ou un autre mandat entre les deux : la date est la sienne.
  return apres && !/(?<![\p{L}])(?:où|puis|mais|il|elle|qui|a|est|présid\p{L}*|siège|membre|député\p{L}*|sénat\p{L}*|maire|conseil\p{L}*|groupe|délégation)(?![\p{L}])/iu.test(apres[1]!)
    ? Number(apres[2]) : null;
}

function defautVicePresidenceAssemblee(phrase: string, ctx: FonctionsCommissionContexte): string | null {
  if (ctx.vicePresideAssemblee !== false) return null;
  for (const m of phrase.matchAll(VICE_PRESIDENCE_ASSEMBLEE)) {
    if (auPresent(phrase, m.index, m.index + m[0].length)) {
      return `vice-présidence de l'Assemblée au présent, alors qu'elle est terminée ; écris au passé, avec ses deux années, ou retire-la : « …${phrase.trim().slice(0, 160)}… »`;
    }
  }
  return null;
}

function defautPresidenceGroupe(phrase: string, ctx: FonctionsCommissionContexte): string | null {
  if (!ctx.groupePresideParUnAutre) return null;
  for (const m of phrase.matchAll(PRESIDENCE_GROUPE)) {
    // « Après un passage au gouvernement en 2022-2024, il préside depuis 2024 le groupe » :
    // la période close est celle d'une autre fonction (Olivier Becht).
    if (PERIODE_CLOSE.test(phrase) && !/depuis/iu.test(m[0])) continue;
    const fin = m.index + m[0].length;
    if (AILLEURS.test(phrase) || /Île-de-France|municipal/iu.test(phrase)) continue;
    if (/^préside(?![\p{L}])/iu.test(m[0]) || auPresent(phrase, m.index, fin)) {
      return `présidence de groupe au présent, alors qu'une autre personne préside son groupe ; écris au passé, ou retire-la : « …${phrase.slice(m.index, fin + 50).trim()}… »`;
    }
  }
  return null;
}

/** Fonctions en commission et présidences de groupe que nos tables démentent. */
export function defautsPresidences(
  texte: string,
  ctx: FonctionsCommissionContexte,
  chambres: Chambre[],
): string[] {
  // Un défaut par règle : le modèle les corrige ensemble au nouvel essai.
  const defauts: (string | null)[] = [null, null, null, null, null, null];
  const senatSeul = chambres.length === 1 && chambres[0] === 'senat';
  const aPreside = ctx.fonctions.some(f => estPresidence(f.qualite));
  for (const phrase of texte.split(/(?<=[.!?])\s+|\n+/u)) {
    defauts[0] ??= defautPresidence(phrase, ctx, chambres);
    defauts[1] ??= defautVicePresidence(phrase, ctx, chambres);
    defauts[2] ??= defautAppartenance(phrase, ctx, chambres);
    defauts[3] ??= defautPresidenceGroupe(phrase, ctx);
    defauts[5] ??= defautVicePresidenceAssemblee(phrase, ctx);
    const vague = senatSeul && !aPreside && !AILLEURS.test(phrase) ? PRESIDENCES_VAGUES.exec(phrase) : null;
    if (vague) defauts[4] ??= `présidence de commission fausse : « …${vague[0]}… » (nos données : ${resumer(ctx.fonctions) || 'aucune présidence de commission au Sénat'})`;
  }
  return defauts.filter((d): d is string => d !== null);
}
