// =============================================================================
// Questions au Gouvernement : ce que les deux sources livrent au worker
// =============================================================================
//
// L'Assemblée (un JSON par question) et le Sénat (dump PostgreSQL) sont lus par
// leur client, qui rend des `QuestionSource` : même forme, mêmes statuts, dates
// du Journal officiel au format AAAA-MM-JJ. Le rattachement aux fiches et aux
// postes ministériels se fait ensuite, en base (workers/questions.ts).
// =============================================================================

export type ChambreQuestion = 'assemblee' | 'senat';
export type NatureQuestion = 'ecrite' | 'orale' | 'gouvernement';

/**
 * - `repondue` : réponse publiée au JO ;
 * - `en_attente` : ni réponse ni clôture ;
 * - `caduque` : close sans réponse par la fin de la législature (AN) ou la
 *   formation d'un nouveau gouvernement (Sénat) ;
 * - `fin_mandat` : close par le départ de son auteur ;
 * - `retiree` : retirée par l'auteur, à son décès, ou doublon ;
 * - `transformee` : QE devenue orale (Sénat) ;
 * - `annulee` : séance de questions orales annulée (AN).
 */
export type StatutQuestion = 'en_attente' | 'repondue' | 'retiree' | 'caduque' | 'fin_mandat' | 'transformee' | 'annulee';

export const STATUTS_QUESTION: readonly StatutQuestion[] = [
  'en_attente', 'repondue', 'retiree', 'caduque', 'fin_mandat', 'transformee', 'annulee',
];

export interface AttributionSource {
  /** Ordre de la source, à partir de 0. */
  rang: number;
  /** Organe PO… (AN 16e et suivantes), minid (Sénat), null (AN 15e). */
  ministereRef: string | null;
  libelle: string;
  libelleCourt: string | null;
  /** Sénat : « M. Bruno RETAILLEAU ». */
  nomMinistre: string | null;
  /** AAAA-MM-JJ */
  dateJo: string | null;
}

export interface QuestionSource {
  uid: string;
  chambre: ChambreQuestion;
  nature: NatureQuestion;
  legislature: number;
  numero: string;
  auteurRef: string;
  groupeSource: string | null;
  titre: string | null;
  rubrique: string | null;
  texte: string | null;
  /** AAAA-MM-JJ, date du JO de la question (QG : du JO des débats). */
  dateDepot: string;
  statut: StatutQuestion;
  codeCloture: string | null;
  dateCloture: string | null;
  reponseTexte: string | null;
  dateReponse: string | null;
  ministereReponse: string | null;
  dateSignalement: string | null;
  renouvellements: string[];
  questionRappeleeUid: string | null;
  transformeeEnUid: string | null;
  urlSource: string;
  attributions: AttributionSource[];
}

/** Une question que la source publie mais qu'on ne peut pas lire : comptée, jamais écrite à moitié. */
export class QuestionIllisible extends Error {
  constructor(public readonly uid: string, message: string) {
    super(`${uid} : ${message}`);
    this.name = 'QuestionIllisible';
  }
}

/**
 * Une date de JO au format AAAA-MM-JJ, ou null. Accepte l'ISO (AN 16e et
 * suivantes, avec ou sans heure ; Sénat « 2024-10-03 00:00:00 ») et
 * JJ/MM/AAAA (AN 15e). Une date qui n'existe pas au calendrier est rejetée.
 */
export function dateJo(valeur: unknown): string | null {
  if (typeof valeur !== 'string') return null;
  const v = valeur.trim();
  let a: string, m: string, j: string;
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(v);
  const fr = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
  if (iso) [, a, m, j] = iso as unknown as [string, string, string, string];
  else if (fr) [, j, m, a] = fr as unknown as [string, string, string, string];
  else return null;
  const d = new Date(Date.UTC(Number(a), Number(m) - 1, Number(j)));
  if (d.getUTCFullYear() !== Number(a) || d.getUTCMonth() !== Number(m) - 1 || d.getUTCDate() !== Number(j)) return null;
  return `${a}-${m}-${j}`;
}
