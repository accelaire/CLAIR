// =============================================================================
// Worker : Mistral vérifie les citations à risque avant leur publication
// =============================================================================
//
// `clair:citations` met en attente les citations nouvelles qu'un sigle ou une
// phrase inhabituelle rend douteuses (`garde-fou-regle.ts`). Tous les trois jours,
// Mistral les relit : sans objection, la citation est publiée ; sinon elle attend
// la relecture par lots (`relecture-citations.ts`). Une panne ne publie rien : la
// citation reste à vérifier.
// =============================================================================

import pLimit from 'p-limit';
import { PrismaClient } from '@prisma/client';
import { CLAIRMistralClient, ReponseVideMistral, type OptionsAppel, type ReponseDetaillee } from '../llm/mistral-client';
import { coutEstime } from '../llm/tarifs';
import { errorMessage } from '../utils/errors';
import { logger } from '../utils/logger';
import { suiteDeMots } from '../utils/passage';
import { tranches } from '../utils/synchro-differentielle';
import { Journal } from './a-la-une/journal';
import { lireOrganisations } from './citations-amendements';
import {
  CONSIGNE_DEPARTAGE,
  CONSIGNE_PHRASE,
  CONSIGNE_SIGLE,
  estUneAutre,
  lireReponsePhrase,
  lireReponseSigle,
  questionDepartage,
  questionPhrase,
  questionSigle,
  risquesDe,
  type CitationAVerifier,
  type Objection,
} from './garde-fou-regle';
import { A_RELIRE, A_VERIFIER } from './preuves-lobbying';

let client: PrismaClient | undefined;
const db = (): PrismaClient => (client ??= new PrismaClient());

export const GARDE_FOU = {
  /** Mistral Small 4 laissait passer plus de la moitié des erreurs connues (26/12/2026). */
  modele: 'mistral-large-4-0',
  fonction: 'lobbying:citations',
  concurrence: 8,
  /** Au-delà, le reste attend le passage suivant. Une semaine de budget en donne 300 environ. */
  citationsMax: 600,
  /** Dollars par passage : dix fois un passage ordinaire. */
  budgetUsd: 5,
} as const;
/** Large raisonne avant de répondre : à moins de jetons, la réponse arrive vide. */
const REGLAGES: OptionsAppel = { json: true, reasoningEffort: 'low', maxTokens: 6000 };
const DETAILS_MAX = 20;

export interface MiseDeCote {
  organisation: string;
  amendement: string;
  raison: string;
}

export interface BilanGardeFou {
  verifiees: number;
  publiees: number;
  misesDeCote: number;
  /** Mistral injoignable, ou au-delà du plafond : reprises au passage suivant. */
  reportees: number;
  appels: number;
  coutUsd: number;
  /** Les premières mises de côté, pour le bilan de nuit. */
  detail: MiseDeCote[];
}

/** Ce que le worker attend du modèle. */
export type Interroger = (consigne: string, question: string) => Promise<ReponseDetaillee>;

/** Une réponse reçue mais inutilisable : la redemander donnerait la même. */
class ReponseIllisible extends Error {}

/** La première objection, ou `null`. Lève si Mistral est injoignable. */
export async function verifier(c: CitationAVerifier, interroger: Interroger): Promise<Objection> {
  const demander = async <T>(consigne: string, question: string, lire: (texte: string) => T): Promise<T> => {
    let texte: string;
    try {
      ({ texte } = await interroger(consigne, question));
    } catch (error) {
      // Sur un sigle inconnu, le modèle énumère jusqu'à épuiser ses jetons.
      if (error instanceof ReponseVideMistral) throw new ReponseIllisible(error.message);
      throw error;
    }
    try {
      return lire(texte);
    } catch (error) {
      throw new ReponseIllisible(errorMessage(error));
    }
  };

  const { sigle, phrase } = risquesDe(c);
  try {
    if (sigle) {
      const { objection, autreNom } = await demander(CONSIGNE_SIGLE, questionSigle(c, sigle), (t) => lireReponseSigle(t, c.organisation));
      if (objection && (autreNom === null || (await demander(CONSIGNE_DEPARTAGE, questionDepartage(c, sigle, autreNom), estUneAutre)))) return objection;
    }
    return phrase ? await demander(CONSIGNE_PHRASE, questionPhrase(c), lireReponsePhrase) : null;
  } catch (error) {
    if (error instanceof ReponseIllisible) return "Mistral n'a pas su répondre";
    throw error;
  }
}

/** Vérifie les citations en attente. `dryRun` : interroge Mistral, n'écrit que la dépense. */
export async function verifierCitations(options: { dryRun?: boolean; interroger?: Interroger } = {}): Promise<BilanGardeFou> {
  const bilan: BilanGardeFou = { verifiees: 0, publiees: 0, misesDeCote: 0, reportees: 0, appels: 0, coutUsd: 0, detail: [] };
  const lignes = await db().amendementSource.findMany({
    where: { motifRetrait: A_VERIFIER, retireLe: { not: null } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, acteurId: true, relation: true, phrase: true, nomTelQuel: true, amendement: { select: { uid: true, exposeSommaire: true, dossier: { select: { titre: true } } } } },
  });
  if (lignes.length === 0) {
    logger.info(bilan, 'Garde-fou des citations : rien à vérifier');
    return bilan;
  }

  // Le même amendement déposé par vingt élus n'est lu qu'une fois.
  const parTexte = new Map<string, typeof lignes>();
  for (const l of lignes) {
    const cle = [l.acteurId, l.relation, l.nomTelQuel, l.phrase, suiteDeMots(l.amendement.exposeSommaire ?? '')].join('|');
    const memes = parTexte.get(cle);
    if (memes) memes.push(l);
    else parTexte.set(cle, [l]);
  }

  const organisations = new Map((await lireOrganisations(db())).map((o) => [o.id, o]));
  const journal = new Journal();
  const interroger = options.interroger ?? interrogerMistral();
  const compter: Interroger = async (consigne, question) => {
    bilan.appels++;
    const debut = Date.now();
    const commun = { fonction: GARDE_FOU.fonction, fournisseur: 'mistral', modele: GARDE_FOU.modele };
    try {
      const r = await interroger(consigne, question);
      journal.ajouter({ ...commun, jetonsEntree: r.jetonsEntree, jetonsSortie: r.jetonsSortie, latenceMs: r.latenceMs, succes: true, coutEstime: coutEstime(GARDE_FOU.modele, r.jetonsEntree, r.jetonsSortie) });
      return r;
    } catch (error) {
      // Une réponse vide est facturée quand même.
      const [jetonsEntree, jetonsSortie] = error instanceof ReponseVideMistral ? [error.jetonsEntree, error.jetonsSortie] : [0, 0];
      journal.ajouter({ ...commun, jetonsEntree, jetonsSortie, latenceMs: Date.now() - debut, succes: false, coutEstime: coutEstime(GARDE_FOU.modele, jetonsEntree, jetonsSortie) });
      throw error;
    }
  };

  const publier: string[] = [];
  const relire: string[] = [];
  let pannes = 0;
  const limite = pLimit(GARDE_FOU.concurrence);
  await Promise.all(
    [...parTexte.values()].slice(0, GARDE_FOU.citationsMax).map((memes) =>
      limite(async () => {
        if (journal.cout >= GARDE_FOU.budgetUsd) return;
        const [l] = memes as [(typeof lignes)[number]];
        const organisation = organisations.get(l.acteurId)!;
        try {
          const objection = await verifier(
            { phrase: l.phrase, relation: l.relation, nomTelQuel: l.nomTelQuel, expose: l.amendement.exposeSommaire ?? '', dossier: l.amendement.dossier?.titre ?? null, organisation },
            compter,
          );
          (objection ? relire : publier).push(...memes.map((m) => m.id));
          if (objection) bilan.detail.push({ organisation: organisation.nom, amendement: l.amendement.uid, raison: objection });
        } catch (error) {
          pannes++;
          logger.warn({ error: errorMessage(error), amendement: l.amendement.uid }, 'Garde-fou des citations : Mistral injoignable, reportée');
        }
      }),
    ),
  );

  await journal.ecrire(db());
  if (!options.dryRun) {
    // `a_verifier` : une citation dépubliée à la main pendant le passage le reste.
    for (const lot of tranches(publier, 1000)) await db().amendementSource.updateMany({ where: { id: { in: lot }, motifRetrait: A_VERIFIER }, data: { retireLe: null, motifRetrait: null } });
    for (const lot of tranches(relire, 1000)) await db().amendementSource.updateMany({ where: { id: { in: lot }, motifRetrait: A_VERIFIER }, data: { motifRetrait: A_RELIRE } });
  }

  bilan.publiees = publier.length;
  bilan.misesDeCote = relire.length;
  bilan.verifiees = publier.length + relire.length;
  bilan.reportees = lignes.length - bilan.verifiees;
  bilan.coutUsd = Math.round(journal.cout * 10_000) / 10_000;
  bilan.detail = bilan.detail.sort((a, b) => a.organisation.localeCompare(b.organisation) || (a.amendement < b.amendement ? -1 : 1)).slice(0, DETAILS_MAX);
  logger.info({ ...bilan, detail: bilan.detail.length, dryRun: options.dryRun ?? false }, 'Garde-fou des citations');
  // Rien n'a abouti : la source est en échec, et repart la nuit suivante au lieu d'attendre trois jours.
  if (bilan.verifiees === 0) throw new Error(`Mistral n'a répondu pour aucune des ${pannes} citations à vérifier`);
  return bilan;
}

function interrogerMistral(): Interroger {
  const mistral = new CLAIRMistralClient({ model: GARDE_FOU.modele, temperature: 0 });
  return (consigne, question) => mistral.completeDetaille(consigne, question, REGLAGES);
}
