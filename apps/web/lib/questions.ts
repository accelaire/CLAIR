// Questions au Gouvernement (G2, #125) : types des réponses de l'API, libellés
// et règles d'affichage des statistiques, communs à la fiche d'un
// parlementaire et aux pages des gouvernements et de leurs membres. Une question
// n'a pas de page à elle : elle se déplie dans la liste de la fiche.
//
// Les définitions sont celles de l'API (apps/api/src/modules/questions/
// questions-stats.ts) et de la page méthodologie :
// - taux de réponse = répondues / (répondues + en attente depuis plus de deux
//   mois, le délai réglementaire) ;
// - les caduques (closes sans réponse par la fin de la législature ou un
//   changement de gouvernement) sont hors de ce taux, mais leur nombre
//   l'accompagne toujours (D3) ;
// - pour un poste ou un gouvernement terminé, ce taux vaut presque toujours
//   100 % par construction : on affiche alors le taux caduques comprises (D3 bis).

import type { FonctionGouvernementale, PersonneGouvernement } from './gouvernements';

export type NatureQuestion = 'ecrite' | 'orale' | 'gouvernement';
export type StatutQuestion = 'en_attente' | 'repondue' | 'retiree' | 'caduque' | 'fin_mandat' | 'transformee' | 'annulee';
export type ChambreQuestion = 'assemblee' | 'senat';

export const NATURES_QUESTION: readonly NatureQuestion[] = ['ecrite', 'orale', 'gouvernement'];

/** Statistiques des questions écrites ou orales d'un poste, d'un membre ou d'un gouvernement. */
export interface StatsNatureQuestions {
  recues: number;
  parChambre: { assemblee: number; senat: number };
  repondues: number;
  tauxReponse: number | null;
  tauxReponseCaduquesComprises: number | null;
  caduques: number;
  enAttente: number;
  enAttenteHorsDelai: number;
  closesSansReponse: { retirees: number; transformees: number; finMandat: number; annulees: number };
  /** Null pour un cumul de postes : une médiane ne s'additionne pas. */
  delaiMedianJours: number | null;
  reponduesDansLesDelais: number;
  partDansLesDelais: number | null;
  signalement: { signalees: number; repondues: number; reponduesDansLesDixJours: number; delaiMedianJours: number | null };
}

export interface StatsQuestions {
  ecrites: StatsNatureQuestions;
  orales: StatsNatureQuestions;
  /** Posées et répondues en séance le même jour : ni taux ni délai, des comptes seulement. */
  gouvernement: { recues: number; parChambre: { assemblee: number; senat: number } };
  /**
   * Questions au ministre déduit du thème de la réponse et de la date (Sénat
   * avant 2017, surtout avant juin 2002) : comptées dans les chiffres d'un gouvernement ou d'un
   * domaine, à part pour une personne. Absent d'une réponse en cache plus ancienne.
   */
  deduites?: { nombre: number; comptees: boolean };
}

/** Ce que couvrent des chiffres (couverture.ts de l'API). */
export interface CouvertureQuestions {
  etat: 'complete' | 'partielle' | 'aucune';
  perimetre: string | null;
}

export interface SourceQuestions {
  nom: string;
  url: string;
}

/** Le poste ministériel d'une question (celui qui a répondu, ou le dernier attributaire). */
export interface PosteQuestion {
  uid: string;
  qualite: string;
  intitule: string;
  intituleCourt: string | null;
  dateDebut: string;
  dateFin: string | null;
  membre: { slug: string; civilite: string | null; prenom: string; nom: string; parlementaireSlug: string | null };
  gouvernement: { uid: string; slug: string };
}

/** Une ligne de la liste des questions d'un parlementaire. */
export interface QuestionListee {
  uid: string;
  chambre: ChambreQuestion;
  nature: NatureQuestion;
  legislature: number | null;
  numero: string;
  titre: string | null;
  rubrique: string | null;
  dateDepot: string;
  statut: StatutQuestion;
  dateCloture: string | null;
  dateReponse: string | null;
  delaiJours: number | null;
  dansLesDelais: boolean | null;
  ministere: string | null;
  groupeSource: string | null;
  signalee: boolean;
  poste: PosteQuestion | null;
  /** Ministre déduit du thème de la réponse et de la date (Sénat avant 2017) ; absent d'une réponse en cache plus ancienne. */
  ministreDeduit?: boolean;
  urlSource: string | null;
}

/** L'auteur d'une question reçue par un ministre. */
export interface AuteurQuestion {
  ref: string | null;
  groupeSource: string | null;
  /** Null si l'auteur n'a pas été rattaché à une fiche. */
  parlementaire: { slug: string; sexe: string | null; prenom: string; nom: string; chambre: string } | null;
}

/** Une ligne de `GET /questions?membre=` : la question et son auteur. */
export interface QuestionRecue extends QuestionListee {
  auteur: AuteurQuestion;
}

export interface PageQuestions<Q extends QuestionListee = QuestionListee> {
  data: Q[];
  parNature: Record<NatureQuestion, number>;
  meta: { total: number; page: number; limit: number; totalPages: number; hasNext: boolean; hasPrev: boolean };
  source: SourceQuestions;
}

export interface RenvoiQuestion {
  uid: string;
  dateDepot: string | null;
  enBase: boolean;
}

/** `GET /questions/:uid`. */
export interface QuestionDetail {
  uid: string;
  chambre: ChambreQuestion;
  nature: NatureQuestion;
  legislature: number | null;
  numero: string;
  titre: string | null;
  rubrique: string | null;
  /** Null pour une question au Gouvernement de l'Assemblée : l'échange est dans la réponse. */
  texte: string | null;
  dateDepot: string;
  statut: StatutQuestion;
  codeCloture: string | null;
  dateCloture: string | null;
  auteur: {
    ref: string | null;
    groupeSource: string | null;
    parlementaire: {
      slug: string;
      sexe: string | null;
      prenom: string;
      nom: string;
      chambre: string;
      photoUrl: string | null;
    } | null;
  };
  reponse: {
    date: string | null;
    texte: string | null;
    ministere: string | null;
    delaiJours: number | null;
    dansLesDelais: boolean | null;
  } | null;
  poste: PosteQuestion | null;
  liaison: string | null;
  attributions: Array<{
    rang: number;
    libelle: string;
    libelleCourt: string | null;
    nomMinistre: string | null;
    dateJo: string | null;
    poste: PosteQuestion | null;
  }>;
  dateSignalement: string | null;
  renouvellements: string[];
  questionRappelee: RenvoiQuestion | null;
  rappels: Array<{ uid: string; dateDepot: string; statut: StatutQuestion }>;
  transformeeEn: RenvoiQuestion | null;
  issueDe: { uid: string; dateDepot: string } | null;
  /**
   * QG : l'échange en séance. Assemblée : la séance à l'agenda
   * (`/reunions/:reunionUid`) et son compte rendu ; Sénat : ni l'un ni l'autre,
   * mais `url`, l'échange dans le compte rendu publié par senat.fr. `url` est
   * absent d'une réponse mise en cache avant son ajout.
   */
  seance: { reunionUid: string | null; uid: string | null; date: string; url?: string | null } | null;
  interventions: Array<{ id: string; role: string }>;
  urlSource: string | null;
}

/** Un poste de `GET /gouvernements/:slug/questions` ou de `/gouvernements/membres/:slug/questions`. */
export interface PosteAvecQuestions {
  uid: string;
  qualite: string;
  rangProtocolaire?: number;
  intitule: string;
  intituleCourt: string | null;
  domaine: string | null;
  dateDebut: string;
  dateFin: string | null;
  /** Sur les postes d'un gouvernement ; absent sur ceux d'un membre. */
  membre?: PersonneGouvernement;
  /** Sur les postes d'un membre. */
  gouvernement?: { slug: string; nom: string } | null;
  /** Null avant juin 2017 : pas de données, et non zéro. */
  questions: StatsQuestions | null;
}

export interface QuestionsDuGouvernement {
  data: {
    gouvernement: { uid: string; slug: string; nom: string; dateDebut: string; dateFin: string | null; enCours: boolean };
    couverture: 'depuis_2017' | 'avant_2017';
    /** Ce que couvrent ses questions ; absent d'une réponse ancienne. */
    couvertureQuestions?: CouvertureQuestions;
    total: StatsQuestions | null;
    /** Par domaine de portefeuille, dans l'ordre de présentation d'un gouvernement ; absent d'une réponse ancienne. */
    domaines?: Array<{ cle: string; libelle: string; questions: StatsQuestions | null; postes: string[] }>;
    postes: PosteAvecQuestions[];
  };
  dateCalcul: string;
  source: SourceQuestions;
}

export interface QuestionsDuMembre {
  data: {
    membre: PersonneGouvernement & { slug: string };
    /** Ce que couvrent ses questions, sur tous ses postes ; absent d'une réponse ancienne. */
    couvertureQuestions?: CouvertureQuestions;
    total: StatsQuestions | null;
    postes: PosteAvecQuestions[];
  };
  dateCalcul: string;
  source: SourceQuestions;
}

export const LIBELLES_NATURE_QUESTION: Record<NatureQuestion, { singulier: string; pluriel: string; onglet: string }> = {
  ecrite: { singulier: 'Question écrite', pluriel: 'questions écrites', onglet: 'Écrites' },
  orale: { singulier: 'Question orale sans débat', pluriel: 'questions orales sans débat', onglet: 'Orales sans débat' },
  gouvernement: { singulier: 'Question au Gouvernement', pluriel: 'questions au Gouvernement en séance', onglet: 'En séance' },
};

export const LIBELLES_STATUT_QUESTION: Record<StatutQuestion, string> = {
  en_attente: 'En attente de réponse',
  repondue: 'Répondue',
  retiree: 'Retirée',
  caduque: 'Caduque, sans réponse',
  fin_mandat: 'Close : fin du mandat de l’auteur',
  transformee: 'Transformée',
  annulee: 'Séance annulée',
};

/** Les statuts proposés en filtre, dans l'ordre où on les cherche. */
export const STATUTS_FILTRE: readonly StatutQuestion[] = [
  'repondue',
  'en_attente',
  'caduque',
  'retiree',
  'transformee',
  'fin_mandat',
  'annulee',
];

export const LIBELLES_CHAMBRE_QUESTION: Record<ChambreQuestion, string> = {
  assemblee: 'Assemblée nationale',
  senat: 'Sénat',
};

/** « QE n° 4224 », « QOSD n° 842 », « QG n° 1851 » : la référence que publient les deux chambres. */
export function referenceQuestion(q: { nature: NatureQuestion; numero: string; legislature: number | null; chambre: ChambreQuestion }): string {
  const sigle = q.nature === 'ecrite' ? 'QE' : q.nature === 'orale' ? 'QOSD' : 'QG';
  const numero = q.numero.replace(/^0+(?=\d)/, '');
  return q.chambre === 'assemblee' && q.legislature ? `${sigle} n° ${numero} (${q.legislature}e législature)` : `${sigle} n° ${numero}`;
}

/** 61,6 % ; « — » sans valeur. */
export function pourcentage(v: number | null): string {
  return v === null ? '—' : `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}\u00a0%`;
}

/** « le jour même », « 1 jour », « 126 jours ». */
export function delaiEnJours(jours: number | null): string | null {
  if (jours === null) return null;
  if (jours === 0) return 'le jour même';
  return `${jours.toLocaleString('fr-FR')} jour${jours > 1 ? 's' : ''}`;
}

/** Une part en pourcentage à une décimale, comme l'API : 99,6 % ne s'arrondit pas en 100 %. */
function part(n: number, sur: number): number | null {
  return sur > 0 ? Math.round((n / sur) * 1000) / 10 : null;
}

const VIDE: StatsNatureQuestions = {
  recues: 0,
  parChambre: { assemblee: 0, senat: 0 },
  repondues: 0,
  tauxReponse: null,
  tauxReponseCaduquesComprises: null,
  caduques: 0,
  enAttente: 0,
  enAttenteHorsDelai: 0,
  closesSansReponse: { retirees: 0, transformees: 0, finMandat: 0, annulees: 0 },
  delaiMedianJours: null,
  reponduesDansLesDelais: 0,
  partDansLesDelais: null,
  signalement: { signalees: 0, repondues: 0, reponduesDansLesDixJours: 0, delaiMedianJours: null },
};

/**
 * La somme des statistiques de plusieurs postes (des postes reconduits d'un
 * gouvernement à l'autre, sur la frise d'une fiche). Les comptes s'ajoutent et
 * les taux se recalculent sur eux ; les médianes ne s'additionnent pas : null
 * dès qu'il y a plus d'un poste. Null si aucun poste n'a de données.
 */
export function cumulerStatsQuestions(liste: ReadonlyArray<StatsQuestions | null | undefined>): StatsQuestions | null {
  const avec = liste.filter((s): s is StatsQuestions => !!s);
  if (avec.length === 0) return null;
  if (avec.length === 1) return avec[0]!;
  const nature = (cle: 'ecrites' | 'orales'): StatsNatureQuestions => {
    const t = avec.reduce<StatsNatureQuestions>(
      (a, s) => {
        const b = s[cle];
        return {
          ...a,
          recues: a.recues + b.recues,
          parChambre: { assemblee: a.parChambre.assemblee + b.parChambre.assemblee, senat: a.parChambre.senat + b.parChambre.senat },
          repondues: a.repondues + b.repondues,
          caduques: a.caduques + b.caduques,
          enAttente: a.enAttente + b.enAttente,
          enAttenteHorsDelai: a.enAttenteHorsDelai + b.enAttenteHorsDelai,
          closesSansReponse: {
            retirees: a.closesSansReponse.retirees + b.closesSansReponse.retirees,
            transformees: a.closesSansReponse.transformees + b.closesSansReponse.transformees,
            finMandat: a.closesSansReponse.finMandat + b.closesSansReponse.finMandat,
            annulees: a.closesSansReponse.annulees + b.closesSansReponse.annulees,
          },
          reponduesDansLesDelais: a.reponduesDansLesDelais + b.reponduesDansLesDelais,
          signalement: {
            signalees: a.signalement.signalees + b.signalement.signalees,
            repondues: a.signalement.repondues + b.signalement.repondues,
            reponduesDansLesDixJours: a.signalement.reponduesDansLesDixJours + b.signalement.reponduesDansLesDixJours,
            delaiMedianJours: null,
          },
        };
      },
      VIDE,
    );
    return {
      ...t,
      tauxReponse: part(t.repondues, t.repondues + t.enAttenteHorsDelai),
      tauxReponseCaduquesComprises: part(t.repondues, t.repondues + t.enAttenteHorsDelai + t.caduques),
      partDansLesDelais: part(t.reponduesDansLesDelais, t.repondues),
      delaiMedianJours: null,
    };
  };
  return {
    ecrites: nature('ecrites'),
    orales: nature('orales'),
    gouvernement: avec.reduce(
      (a, s) => ({
        recues: a.recues + s.gouvernement.recues,
        parChambre: {
          assemblee: a.parChambre.assemblee + s.gouvernement.parChambre.assemblee,
          senat: a.parChambre.senat + s.gouvernement.parChambre.senat,
        },
      }),
      { recues: 0, parChambre: { assemblee: 0, senat: 0 } },
    ),
  };
}

/**
 * « Dont 81 écrites, 2 orales sans débat et 3 posées en séance. », dans
 * l'infobulle de la carte de la fiche : les natures présentes seulement, rien
 * s'il n'y en a qu'une.
 */
export function detailParNature(n: Record<NatureQuestion, number> | null | undefined): string | undefined {
  if (!n) return undefined;
  const fr = (v: number) => v.toLocaleString('fr-FR');
  const morceaux = [
    n.ecrite > 0 && `${fr(n.ecrite)} écrite${n.ecrite > 1 ? 's' : ''}`,
    n.orale > 0 && `${fr(n.orale)} orale${n.orale > 1 ? 's' : ''} sans débat`,
    n.gouvernement > 0 && `${fr(n.gouvernement)} posée${n.gouvernement > 1 ? 's' : ''} en séance`,
  ].filter((m): m is string => !!m);
  if (morceaux.length < 2) return undefined;
  return `Dont ${morceaux.slice(0, -1).join(', ')} et ${morceaux[morceaux.length - 1]}.`;
}

/** Questions reçues, toutes natures. */
export function totalRecues(s: StatsQuestions | null | undefined): number {
  return s ? s.ecrites.recues + s.orales.recues + s.gouvernement.recues : 0;
}

/**
 * Le taux de réponse à afficher, et ce qui doit l'accompagner (D3, D3 bis).
 *
 * En fonction : répondues / (répondues + en attente hors délai), les caduques
 * comptées à côté. Terminé : ce taux vaut presque toujours 100 % (ce qui n'a
 * pas eu de réponse est devenu caduc ou a suivi le ministère), d'où le taux
 * caduques comprises.
 */
export function tauxAffiche(s: StatsNatureQuestions, termine: boolean): {
  valeur: number | null;
  libelle: string;
  caduques: string;
} {
  return {
    valeur: termine ? s.tauxReponseCaduquesComprises : s.tauxReponse,
    libelle: termine ? 'Taux de réponse, caduques comprises' : 'Taux de réponse',
    caduques: `${s.caduques.toLocaleString('fr-FR')} caduque${s.caduques > 1 ? 's' : ''} sans réponse`,
  };
}

/**
 * Le membre du Gouvernement dont la fiche doit montrer les questions reçues :
 * celui d'un poste couvert par les données (depuis juin 2017). Null sinon, et
 * aucune requête n'est faite.
 */
export function membreAvecQuestions(fonctions: readonly FonctionGouvernementale[] | null | undefined): string | null {
  return fonctions?.find((f) => f.membreSlug && f.questions)?.membreSlug ?? null;
}
