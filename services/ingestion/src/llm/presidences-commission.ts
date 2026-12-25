// =============================================================================
// Présidences de commission d'une fiche IA, comparées à nos tables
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
// présent y est vérifiable, par le nom du président en cours.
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

export interface FonctionsCommissionContexte {
  /** Les fonctions de la personne, simples appartenances exclues. */
  fonctions: FonctionCommission[];
  /** Commissions dont le président en cours est connu, tous parlementaires confondus. */
  presideesAujourdHui: { chambre: Chambre; commission: string }[];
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
const PRESIDENCE = new RegExp(
  `(?<![\\p{L}-])(?<!vice\\s)présid(?:e|a|é|ée|ent|ente|ence|er|ant)(?![\\p{L}])${ENTRE}(?<![\\p{L}])commission\\s+(?:permanente\\s+)?((?:des|de\\s+la|de\\s+l['’]|du)[^.;]{0,90})`,
  'giu',
);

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

/** Présidences de commission que nos tables démentent, avec la bonne donnée. */
export function defautsPresidences(
  texte: string,
  ctx: FonctionsCommissionContexte,
  chambres: Chambre[],
): string[] {
  for (const phrase of texte.split(/(?<=[.!?])\s+|\n+/u)) {
    for (const m of phrase.matchAll(PRESIDENCE)) {
      if (presideeAilleurs(phrase, m.index, m.index + m[0].length)) continue;
      // L'intitulé suit le mot « commission » : au-delà, c'est la suite de la phrase.
      const intitule = m[1]!.slice(0, 50);
      if (domaines(intitule).length === 0) continue;
      const nommee: Chambre | null = /Assemblée/iu.test(phrase) ? (/Sénat/iu.test(phrase) ? null : 'assemblee')
        : /Sénat/iu.test(phrase) ? 'senat' : null;
      const chambre = nommee ?? (chambres.length === 1 ? chambres[0]! : null);
      if (!chambre) continue;

      const siennes = ctx.fonctions.filter(f => f.chambre === chambre && communs(f.commission, intitule));
      const presidences = siennes.filter(f => estPresidence(f.qualite));
      const present = /^préside$/iu.test(m[0].split(/\s/u)[0]!) && !PERIODE_CLOSE.test(phrase);
      const connue = ctx.presideesAujourdHui.some(c => c.chambre === chambre && communs(c.commission, intitule));

      const reelles = regrouperFonctions(siennes)
        .map(f => `${f.qualite} de ${annee(f.dateDebut)} à ${f.dateFin ? annee(f.dateFin) : "aujourd'hui"}`).join(', ');
      const nosDonnees = reelles || (chambre === 'senat' ? 'aucune fonction dans cette commission, au plus membre' : "ne la préside pas aujourd'hui");

      if (present && connue && !presidences.some(f => !f.dateFin)) {
        return [`présidence de commission au présent, alors qu'une autre personne la préside ; écris au passé, ou retire-la : « …${m[0].trim()}… » (nos données : ${nosDonnees})`];
      }
      if (chambre !== 'senat') continue;
      if (presidences.length === 0) {
        return [`présidence de commission fausse : « …${m[0].trim()}… » (nos données : ${nosDonnees})`];
      }
      // « de 2014 à 2020 », « depuis 2023 », juste après l'intitulé.
      const suite = phrase.slice(m.index + m[0].length - m[1]!.length);
      const dates = /(?<![\p{L}])(?:(?:de|entre)\s+(?:\p{L}+\s+)?(\d{4})\s+(?:à|et)\s+(?:\p{L}+\s+)?(\d{4})|depuis\s+(?:\p{L}+\s+)?(\d{4}))/iu.exec(suite.slice(0, 160));
      const citees = dates ? [dates[1], dates[2], dates[3]].filter(Boolean).map(Number) : [];
      const hors = citees.find(a => !presidences.some(f => a >= annee(f.dateDebut) && (!f.dateFin || a <= annee(f.dateFin))));
      if (hors) {
        return [`année de présidence fausse (${hors}) : « …${phrase.trim().slice(0, 200)}… » (nos données : ${nosDonnees})`];
      }
    }
  }
  return [];
}
