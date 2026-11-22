// =============================================================================
// Questions du Sénat (écrites, orales, au Gouvernement)
// =============================================================================
//
// `questions.zip` (data.senat.fr) : dump PostgreSQL de la base Questions,
// 284 Mo zippés, 1 Go de SQL, régénéré chaque nuit (Last-Modified vers 3 h 20
// UTC). Trois tables utiles :
// - `tam_questions` : une ligne par question depuis 1978 (on garde celles
//   déposées depuis le 21/06/2017) ;
// - `tam_reponses` : la réponse, une au plus par question sur la période ;
// - `tam_ministeres` : les ministères du Sénat, datés, avec le nom du ministre.
//
// Pièges, mesurés le 22/11/2026 :
// - `delaijoursrep1` ne correspond pas à l'écart des dates de JO pour 8 296 QE :
//   jamais lu, le délai se calcule sur les dates ;
// - les errata (`txterrque`, `txterrrep`) sont des consignes (« remplacer … par
//   … »), pas un texte corrigé : ajoutés à la suite du texte ;
// - une réponse publiée fait une question répondue, même quand le sort dit
//   « en cours » (75 cas) ou « fin de mandat » (1) ; une ligne de réponse sans
//   date ni texte (posée avant la séance d'une orale) n'en est pas une.
// =============================================================================

import { texteSource } from '../../utils/html-texte';
import { telechargerTablesDump, type DumpSenat, type LigneDump } from './sens-client';
import {
  dateJo,
  QuestionIllisible,
  type AttributionSource,
  type NatureQuestion,
  type QuestionSource,
  type StatutQuestion,
} from '../questions-source';

export const DUMP_QUESTIONS: DumpSenat = {
  url: 'https://data.senat.fr/data/questions/questions.zip',
  fichierSql: 'questions.sql',
  nom: 'questions',
};

/** Début de la couverture : 15e législature de l'AN, comme le bilan des gouvernements. */
export const DEBUT_QUESTIONS_SENAT = '2017-06-21';

const NATURES: Record<string, NatureQuestion> = { QE: 'ecrite', QOSD: 'orale', QG: 'gouvernement' };

/** `sortquestion` du dump. 200 (« directe ») n'existe plus depuis 2017 : lu comme inconnu. */
export function statutSenat(sorquecod: string | null, aUneReponse: boolean): StatutQuestion {
  if (aUneReponse) return 'repondue';
  switch (sorquecod) {
    case '0':
      return 'en_attente';
    case '10': // réponse reçue… mais aucune ligne de réponse
      throw new Error('sort « réponse reçue » sans réponse');
    case '20': // transformée (QE en QOSD)
    case '30': // transformée (autres)
      return 'transformee';
    case '50': // retirée
    case '60': // retirée (décès)
    case '80': // retirée (rappelée répondue)
      return 'retiree';
    case '70':
      return 'fin_mandat';
    case '100':
      return 'caduque';
    default:
      throw new Error(`sort inconnu : ${String(sorquecod)}`);
  }
}

export function urlQuestionSenat(reference: string, dateDepot: string): string {
  return `https://www.senat.fr/questions/base/${dateDepot.slice(0, 4)}/q${reference}.html`;
}

/**
 * Une copie détachée de `s`. Les champs du dump sont des sous-chaînes de leur
 * ligne (`split('\t')`), et V8 garde la ligne entière (texte et réponse
 * compris) tant qu'une sous-chaîne vit : une référence ou un matricule recopié
 * tel quel dans la question retenait toute sa ligne. Mesuré sur le dump du
 * 22/11/2026 : 726 Mo encore vivants après la lecture avant cette copie.
 */
const detacher = (s: string): string => (' ' + s).slice(1);

const chaine = (v: string | null | undefined): string | null => {
  const t = v?.trim();
  return t ? detacher(t) : null;
};
const texteDetache = (v: string | null | undefined): string | null => {
  const t = texteSource(v);
  return t === null ? null : detacher(t);
};

/** Texte suivi de son erratum, tel que le Sénat le publie. */
function avecErratum(texte: string | null, erratum: string | null | undefined): string | null {
  const e = texteDetache(erratum);
  if (!e) return texte;
  return texte ? `${texte}\n\nErratum : ${e}` : `Erratum : ${e}`;
}

export interface ContexteSenat {
  ministeres: ReadonlyMap<string, LigneDump>;
  /** uuid → reference des questions gardées (une QE transformée l'est en une orale postérieure). */
  referenceParUuid: ReadonlyMap<string, string>;
}

/**
 * Les ministères successivement chargés de la question : dépôt, transmission,
 * réponse, sans répéter un ministère qui reste le même d'une étape à l'autre.
 */
function attributionsSenat(q: LigneDump, reponse: LigneDump | undefined, ctx: ContexteSenat): AttributionSource[] {
  const etapes: Array<{ id: string | null; libelle: string | null; date: string | null }> = [
    { id: chaine(q.mindepotid), libelle: chaine(q.mindepotlib), date: dateJo(q.datejodepot) },
    { id: chaine(q.mintranid), libelle: chaine(q.mintranlib), date: dateJo(q.datejotran) },
  ];
  if (reponse) etapes.push({ id: chaine(reponse.minrepid), libelle: chaine(reponse.minreplib), date: dateJo(reponse.datejorep) });

  const r: AttributionSource[] = [];
  for (const e of etapes) {
    if (!e.id) continue;
    if (r.length > 0 && r[r.length - 1]!.ministereRef === e.id) continue;
    const m = ctx.ministeres.get(e.id);
    const libelle = chaine(m?.libellelong) ?? chaine(m?.libelle) ?? e.libelle;
    if (!libelle) throw new Error(`ministère ${e.id} sans libellé`);
    r.push({
      rang: r.length,
      ministereRef: e.id,
      libelle,
      libelleCourt: chaine(m?.libelle) ?? e.libelle,
      nomMinistre: chaine(m?.nomministre),
      dateJo: e.date,
    });
  }
  return r;
}

/** Une ligne de réponse sans date ni texte : posée avant la séance d'une orale, pas une réponse. */
export function reponseVide(r: LigneDump): boolean {
  return !chaine(r.datejorep) && !chaine(r.txtrep);
}

/** Une question du dump et sa réponse. Lève `QuestionIllisible`. */
export function questionSenat(q: LigneDump, ligneReponse: LigneDump | undefined, ctx: ContexteSenat): QuestionSource {
  const reponse = ligneReponse && !reponseVide(ligneReponse) ? ligneReponse : undefined;
  const uid = chaine(q.reference);
  if (!uid) throw new QuestionIllisible(`id ${q.id ?? '?'}`, 'reference absente');
  const illisible = (message: string) => new QuestionIllisible(uid, message);

  const nature = NATURES[chaine(q.natquecod) ?? ''];
  if (!nature) throw illisible(`nature inconnue : ${String(q.natquecod)}`);
  const legislature = Number(q.legislature);
  const numero = chaine(q.numero);
  const auteurRef = chaine(q.matricule);
  if (!Number.isInteger(legislature) || !numero || !auteurRef) throw illisible('identifiant ou auteur incomplet');
  const dateDepot = dateJo(q.datejodepot);
  if (!dateDepot) throw illisible('date de dépôt illisible');

  let statut: StatutQuestion;
  let attributions: AttributionSource[];
  try {
    statut = statutSenat(chaine(q.sorquecod), reponse !== undefined);
    attributions = attributionsSenat(q, reponse, ctx);
  } catch (e) {
    throw illisible((e as Error).message);
  }
  if (attributions.length === 0) throw illisible('aucun ministère attributaire');

  const dateReponse = reponse ? dateJo(reponse.datejorep) : null;
  if (reponse && !dateReponse) throw illisible('réponse sans date');

  const transformee = chaine(q.uuidtrans);
  return {
    uid,
    chambre: 'senat',
    nature,
    legislature,
    numero,
    auteurRef,
    groupeSource: chaine(q.groupe),
    titre: texteDetache(q.titre),
    rubrique: chaine(q.rubrique),
    texte: avecErratum(texteDetache(q.txtque), q.txterrque),
    dateDepot,
    statut,
    codeCloture: chaine(q.sorquecod),
    dateCloture: dateJo(q.datecloture),
    reponseTexte: reponse ? avecErratum(texteDetache(reponse.txtrep), reponse.txterrrep) : null,
    dateReponse,
    ministereReponse: reponse ? attributions[attributions.length - 1]!.libelle : null,
    dateSignalement: dateJo(q.datesignal),
    renouvellements: [],
    // `refquerappelee` = la référence de la question rappelée (5 660 sur 5 660,
    // mesuré), même d'avant 2017.
    questionRappeleeUid: chaine(q.refquerappelee),
    transformeeEnUid: transformee ? ctx.referenceParUuid.get(transformee) ?? null : null,
    urlSource: urlQuestionSenat(uid, dateDepot),
    attributions,
  };
}

export interface LectureQuestionsSenat {
  questions: QuestionSource[];
  /** Lignes du dump depuis le début de la couverture */
  lignes: number;
  illisibles: Array<{ uid: string; raison: string }>;
}

/**
 * Télécharge le dump (ou lit `archive`) et rend les questions déposées depuis
 * le 21/06/2017 avec leur réponse.
 */
export async function lireQuestionsSenat(options: { archive?: string } = {}): Promise<LectureQuestionsSenat> {
  // Rien n'est retenu des lignes écartées : une sous-chaîne d'une ligne garde
  // toute la ligne en mémoire (2,2 Go mesurés quand on gardait l'uuid de
  // chacune des 294 000 questions). Ce qui est gardé est copié (`detacher`).
  const gardees = new Set<string>();
  let questionsLues = false;

  const tables = await telechargerTablesDump(
    DUMP_QUESTIONS,
    ['tam_ministeres', 'tam_questions', 'tam_reponses'],
    {
      archive: options.archive,
      flux: true,
      filtres: {
        tam_questions: (l) => {
          questionsLues = true;
          const garder = (dateJo(l.datejodepot) ?? '') >= DEBUT_QUESTIONS_SENAT;
          if (garder && l.id) gardees.add(l.id);
          return garder;
        },
        tam_reponses: (l) => {
          // Le filtre des réponses s'appuie sur les questions déjà lues : un dump
          // qui les publierait avant ne doit pas les écarter toutes en silence.
          if (!questionsLues) throw new Error('tam_reponses avant tam_questions dans le dump : ordre inattendu');
          return !!l.idque && gardees.has(l.idque);
        },
      },
    },
  );

  const ministeres = new Map(tables.get('tam_ministeres')!.map((m) => [m.minid!, m]));
  const lignes = tables.get('tam_questions')!;
  const referenceParUuid = new Map(
    lignes.filter((l) => l.uuid && l.reference).map((l) => [detacher(l.uuid!), detacher(l.reference!)]),
  );
  const reponses = new Map<string, LigneDump>();
  // Une réponse par question (mesuré) ; deux, on ne choisit pas : question écartée.
  const doubles = new Set<string>();
  for (const r of tables.get('tam_reponses')!) {
    if (reponses.has(r.idque!)) doubles.add(r.idque!);
    reponses.set(r.idque!, r);
  }

  const ctx: ContexteSenat = { ministeres, referenceParUuid };
  const questions: QuestionSource[] = [];
  const illisibles: LectureQuestionsSenat['illisibles'] = [];
  const total = lignes.length;
  // Chaque ligne lâchée dès qu'elle est convertie : les textes ne sont jamais
  // en mémoire deux fois en entier (ligne du dump et question).
  for (let i = 0; i < total; i++) {
    const l = lignes[i]!;
    lignes[i] = undefined as unknown as LigneDump;
    try {
      if (doubles.has(l.id!)) throw new QuestionIllisible(l.reference ?? `id ${l.id}`, 'deux réponses dans le dump');
      questions.push(questionSenat(l, reponses.get(l.id!), ctx));
    } catch (e) {
      illisibles.push({ uid: l.reference ?? `id ${l.id}`, raison: (e as Error).message });
    }
    reponses.delete(l.id!);
  }
  tables.clear();
  return { questions, lignes: total, illisibles };
}
