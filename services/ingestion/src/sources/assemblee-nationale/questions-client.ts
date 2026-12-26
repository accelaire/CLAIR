// =============================================================================
// Questions de l'Assemblée nationale (écrites, au Gouvernement, orales sans débat)
// =============================================================================
//
// Trois archives par législature, un JSON par question, régénérées chaque nuit
// pour la législature en cours (Last-Modified entre 1 h 20 et 2 h 10 UTC) ;
// celles de la 15e et de la 16e sont figées. Voir SPEC-QUESTIONS-GOUVERNEMENT.md.
// La 14e (figée en avril 2018, chargée une fois : SPEC-HISTORIQUE-GOUVERNEMENTS.md
// §14) publie un seul JSON par archive, lu en flux.
//
// Pièges de la source, tous mesurés le 22/11/2026 :
// - la 15e publie ses dates en JJ/MM/AAAA, la 16e et la 17e en ISO ;
// - la 15e ne publie ni organe ni date de JO pour les ministères attributaires
//   (libellés seuls) : le rattachement au poste se fait alors par libellé ;
// - une QG n'a pas de texte de question : la « réponse » est l'échange du
//   compte rendu, en HTML, daté du JO des débats (le lendemain de la séance) ;
// - un erratum ajoute une entrée à `texteQuestion` / `texteReponse` : la
//   dernière porte le texte corrigé, la première la date de publication ;
// - l'Assemblée n'a pas de code « caduque » : les questions sans réponse à la
//   fin d'une législature sont closes `FM` (fin de mandat) ce jour-là, comme
//   celles d'un député qui part en cours de législature (FIN_LEGISLATURE_AN).
// =============================================================================

import { execFile } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { promisify } from 'util';
import { telechargerArchiveAN } from '../../utils/archives-an';
import { texteSource } from '../../utils/html-texte';
import { objetsDuTableau } from '../../utils/json-flux';
import { logger } from '../../utils/logger';
import {
  dateJo,
  QuestionIllisible,
  type AttributionSource,
  type NatureQuestion,
  type QuestionSource,
  type StatutQuestion,
} from '../questions-source';

const execFileAsync = promisify(execFile);

/** Début du périmètre : la 15e (juin 2017), comme le bilan des gouvernements. */
export const PREMIERE_LEGISLATURE_QUESTIONS_AN = 15;

/**
 * Dernier jour de chaque législature close. Un `FM` daté de ce jour ou après
 * est une question caduque (toutes les questions sans réponse tombent ce
 * jour-là : 10 042 le 21/06/2022, 6 757 le 11/06/2024) ; avant, c'est le départ
 * de son auteur. À compléter à la fin de la 17e : le contrôle
 * `questions_fin_mandat_en_masse` le rappelle.
 */
export const FIN_LEGISLATURE_AN: Readonly<Record<number, string>> = {
  14: '2017-06-20',
  15: '2022-06-21',
  16: '2024-06-09',
};

const NATURES: Record<string, NatureQuestion> = { QE: 'ecrite', QOSD: 'orale', QG: 'gouvernement' };

export interface ArchiveQuestionsAN {
  legislature: number;
  nature: NatureQuestion;
  url: string;
}

/** Les noms d'archive diffèrent selon la législature (`_XIV`, `_XV`) : figés ici, jamais devinés. */
const SUFFIXES_ARCHIVES: Readonly<Record<number, string>> = { 14: '_XIV', 15: '_XV' };

export function archivesQuestionsAN(legislature: number): ArchiveQuestionsAN[] {
  const suffixe = SUFFIXES_ARCHIVES[legislature] ?? '';
  const base = `https://data.assemblee-nationale.fr/static/openData/repository/${legislature}/questions`;
  return [
    { legislature, nature: 'ecrite', url: `${base}/questions_ecrites/Questions_ecrites${suffixe}.json.zip` },
    { legislature, nature: 'gouvernement', url: `${base}/questions_gouvernement/Questions_gouvernement${suffixe}.json.zip` },
    { legislature, nature: 'orale', url: `${base}/questions_orales_sans_debat/Questions_orales_sans_debat${suffixe}.json.zip` },
  ];
}

export function urlQuestionAN(legislature: number, uid: string): string {
  return `https://www.assemblee-nationale.fr/dyn/${legislature}/questions/${uid}`;
}

// =============================================================================
// Lecture d'un fichier
// =============================================================================

type Json = Record<string, unknown>;
const estObjet = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === null || v === undefined ? [] : [v]);
const chaine = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const objet = (v: unknown): Json => (estObjet(v) ? v : {});

/** Le statut d'une question d'après son code de clôture. */
export function statutAN(
  code: string | null,
  legislature: number,
  dateCloture: string | null,
  aUneReponse: boolean,
): StatutQuestion {
  switch (code) {
    case null:
      // Aucune n'est publiée ainsi (mesuré), mais une réponse vaut réponse.
      return aUneReponse ? 'repondue' : 'en_attente';
    case 'REP_PUB':
      return 'repondue';
    case 'FM': {
      const fin = FIN_LEGISLATURE_AN[legislature];
      return fin && dateCloture && dateCloture >= fin ? 'caduque' : 'fin_mandat';
    }
    case 'AU': // retrait à l'initiative de l'auteur
    case 'ID': // question identique à une autre
      return 'retiree';
    case 'ANSE': // séance de questions orales annulée
      return 'annulee';
    default:
      throw new Error(`code de clôture inconnu : ${code}`);
  }
}

interface TexteDate {
  texte: string | null;
  /** Date de la première publication. */
  date: string | null;
}

/** `texteQuestion` / `texteReponse` : la première entrée date, la dernière (erratum) porte le texte. */
function texteEtDate(conteneur: unknown, cle: string): TexteDate | null {
  const entrees = liste(objet(conteneur)[cle]).filter(estObjet);
  if (entrees.length === 0) return null;
  const premiere = entrees[0]!;
  const derniere = entrees[entrees.length - 1]!;
  return { texte: texteSource(chaine(derniere.texte)), date: dateJo(objet(premiere.infoJO).dateJO) };
}

/** Une question de l'archive (`{ question: … }`). Lève `QuestionIllisible`. */
export function parserQuestionAN(json: unknown): QuestionSource {
  const q = objet(objet(json).question);
  const uid = chaine(q.uid);
  if (!uid) throw new QuestionIllisible('?', 'uid absent');
  const illisible = (message: string) => new QuestionIllisible(uid, message);

  const nature = NATURES[chaine(q.type) ?? ''];
  if (!nature) throw illisible(`type inconnu : ${String(q.type)}`);
  const identifiant = objet(q.identifiant);
  const legislature = Number(chaine(identifiant.legislature));
  const numero = chaine(identifiant.numero);
  if (!Number.isInteger(legislature) || !numero) throw illisible('identifiant incomplet');

  const auteur = objet(q.auteur);
  const auteurRef = chaine(objet(auteur.identite).acteurRef);
  if (!auteurRef) throw illisible('auteur sans acteurRef');

  const indexation = objet(q.indexationAN);
  // Le titre : `analyses.analyse` en 16e et 17e, `ANALYSE.ANA` en 15e (toutes
  // les questions de la 15e, sauf 19 QG qui n'en ont pas). Sans lui, la 15e
  // entière n'avait pour titre que sa rubrique (« santé », « entreprises »).
  const analyses = [...liste(objet(indexation.analyses).analyse), ...liste(objet(indexation.ANALYSE).ANA)]
    .map(chaine)
    .filter((a): a is string => !!a);

  const question = texteEtDate(q.textesQuestion, 'texteQuestion');
  const reponse = texteEtDate(q.textesReponse, 'texteReponse');
  const cloture = objet(q.cloture);
  const codeCloture = chaine(cloture.codeCloture);
  const dateCloture = dateJo(cloture.dateCloture) ?? dateJo(objet(cloture.infoJO).dateJO);

  // Une QG n'a pas de texte : sa date est celle du JO des débats.
  const dateDepot = nature === 'gouvernement' ? reponse?.date ?? dateCloture : question?.date ?? null;
  if (!dateDepot) throw illisible('date de dépôt illisible');

  let statut: StatutQuestion;
  try {
    statut = statutAN(codeCloture, legislature, dateCloture, reponse !== null);
  } catch (e) {
    throw illisible((e as Error).message);
  }

  const attributions: AttributionSource[] = liste(objet(q.minAttribs).minAttrib)
    .filter(estObjet)
    .map((a, rang) => {
      const d = objet(a.denomination);
      const libelle = chaine(d.developpe) ?? chaine(d.abrege);
      if (!libelle) throw illisible(`attribution ${rang} sans libellé`);
      return {
        rang,
        ministereRef: chaine(d.organeRef),
        libelle,
        libelleCourt: chaine(d.abrege),
        nomMinistre: null,
        dateJo: dateJo(objet(a.infoJO).dateJO),
      };
    });
  if (attributions.length === 0) throw illisible('aucun ministère attributaire');

  const repondue = statut === 'repondue';
  const dateReponse = repondue ? reponse?.date ?? dateCloture : null;
  if (repondue && !dateReponse) throw illisible('réponse sans date');

  const signalement = objet(q.signalement);
  const renouvellements = [
    ...new Set(
      liste(objet(q.renouvellements).renouvellement)
        .map((r) => dateJo(objet(objet(r).infoJO).dateJO))
        .filter((d): d is string => !!d),
    ),
  ].sort();

  return {
    uid,
    chambre: 'assemblee',
    nature,
    legislature,
    numero,
    auteurRef,
    groupeSource: chaine(objet(auteur.groupe).abrege),
    titre: analyses.length > 0 ? analyses.join(' ; ') : null,
    rubrique: chaine(indexation.rubrique),
    texte: nature === 'gouvernement' ? null : question?.texte ?? null,
    dateDepot,
    statut,
    codeCloture,
    dateCloture,
    reponseTexte: repondue ? reponse?.texte ?? null : null,
    dateReponse,
    ministereReponse: repondue ? attributions[attributions.length - 1]!.libelle : null,
    dateSignalement: dateJo(objet(signalement.infoJO).dateJO) ?? dateJo(signalement.dateDepotSignal),
    renouvellements,
    questionRappeleeUid: null,
    transformeeEnUid: null,
    urlSource: urlQuestionAN(legislature, uid),
    attributions,
  };
}

// =============================================================================
// Lecture d'une archive
// =============================================================================

export interface LectureArchiveAN {
  /** Questions de l'archive : fichiers JSON, ou éléments du JSON unique de la 14e */
  fichiers: number;
  /** Questions écartées, avec la raison */
  illisibles: Array<{ fichier: string; raison: string }>;
}

/**
 * Les questions brutes d'une archive extraite, au format `{ question: … }`.
 * Depuis la 15e : un fichier par question dans `json/`. En 14e : un seul JSON
 * (`{"questionsEcrites": {"question": [ … ]}}`), lu en flux.
 */
async function* questionsBrutes(extrait: string): AsyncGenerator<{ nom: string; lire: () => Promise<unknown> }> {
  const dossier = path.join(extrait, 'json');
  if (fs.existsSync(dossier)) {
    const noms = (await fs.promises.readdir(dossier)).filter((n) => n.endsWith('.json')).sort();
    for (const nom of noms) {
      yield { nom, lire: async () => JSON.parse(await fs.promises.readFile(path.join(dossier, nom), 'utf-8')) };
    }
    return;
  }
  const uniques = (await fs.promises.readdir(extrait)).filter((n) => n.endsWith('.json'));
  if (uniques.length !== 1) throw new Error(`archive sans dossier json/ ni JSON unique : ${uniques.length} fichiers .json`);
  let rang = 0;
  for await (const question of objetsDuTableau(fs.createReadStream(path.join(extrait, uniques[0]!)), 3)) {
    rang++;
    const uid = chaine(objet(question).uid) ?? `élément ${rang}`;
    yield { nom: uid, lire: async () => ({ question }) };
  }
}

/**
 * Télécharge une archive (ou lit `zip`, déjà téléchargé), puis passe ses
 * questions à `traiter` par lots : les fichiers JSON bruts ne sont jamais tous
 * en mémoire, seules les questions converties le sont, si l'appelant les garde.
 * Le répertoire temporaire est effacé dans tous les cas.
 */
export async function lireArchiveQuestionsAN(
  archive: ArchiveQuestionsAN,
  traiter: (lot: QuestionSource[]) => Promise<void>,
  options: { zip?: string; taille?: number } = {},
): Promise<LectureArchiveAN> {
  const taille = options.taille ?? 2_000;
  const racine = await fs.promises.mkdtemp(path.join(os.tmpdir(), `clair-questions-an-${archive.legislature}-`));
  try {
    let zip = options.zip;
    if (!zip) {
      zip = path.join(racine, 'archive.zip');
      // Les archives figées sont servies par un CDN qui coupe souvent : la
      // reprise (Range) ne perd rien, il faut seulement la laisser insister.
      const { bytes } = await telechargerArchiveAN(archive.url, zip, { maxAttempts: 8, backoffMs: 10_000 });
      logger.info({ url: archive.url, mo: (bytes / 1024 / 1024).toFixed(1) }, 'Archive de questions AN téléchargée');
    }
    const extrait = path.join(racine, 'extrait');
    await fs.promises.mkdir(extrait);
    await execFileAsync('unzip', ['-q', '-o', zip, '-d', extrait], { maxBuffer: 64 * 1024 * 1024 });
    if (!options.zip) await fs.promises.rm(zip, { force: true });

    const illisibles: LectureArchiveAN['illisibles'] = [];
    let fichiers = 0;
    let lot: QuestionSource[] = [];
    for await (const { nom, lire } of questionsBrutes(extrait)) {
      fichiers++;
      try {
        const question = parserQuestionAN(await lire());
        if (question.legislature !== archive.legislature || question.nature !== archive.nature) {
          throw new QuestionIllisible(question.uid, `${question.nature} de la ${question.legislature}e dans l'archive ${archive.nature} de la ${archive.legislature}e`);
        }
        lot.push(question);
      } catch (e) {
        illisibles.push({ fichier: nom, raison: (e as Error).message });
      }
      if (lot.length >= taille) {
        await traiter(lot);
        lot = [];
      }
    }
    if (lot.length > 0) await traiter(lot);
    return { fichiers, illisibles };
  } finally {
    await fs.promises.rm(racine, { recursive: true, force: true }).catch(() => {});
  }
}
