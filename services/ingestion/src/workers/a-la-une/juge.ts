// =============================================================================
// À la une : le juge de rattachement (lot B de SPEC-A-LA-UNE)
// =============================================================================
//
// Un titre en texte libre (article de presse, point de l'ordre du jour,
// question au Gouvernement) est rattaché à un texte de CLAIR par un modèle de
// langage, EN ENSEMBLE FERMÉ : le modèle choisit parmi des candidats qu'on lui
// propose, ou répond « aucun ». Un identifiant hors de la liste est ignoré.
// Le modèle ne fait que ce choix : la chaleur et le classement restent
// déterministes (`regles.ts`, D3).
//
// Les candidats viennent de deux sources :
// - les textes les plus proches par embedding (le centre de l'histoire de
//   presse, puis chaque titre) ;
// - les textes dont le Parlement s'occupe EN CE MOMENT (vote, 49.3, motion de
//   censure, séance) : « Nouveau 49.3 sur le budget » ne ressemble à aucun
//   intitulé, mais le PLF de l'année vient de faire l'objet d'un 49.3. Leur
//   fiche dit ce qui vient de se passer.
//
// Un verdict se garde avec le signal (`une_signaux.rattachement` = 'juge' ou
// 'aucun') : un titre n'est jugé qu'une fois. Un titre que le juge n'a pas pu
// voir (plafond, panne) est rattaché comme au lot 0, par le plus proche voisin
// net, et sera jugé au passage suivant.
// =============================================================================

import pLimit from 'p-limit';
import type { PrismaClient } from '@prisma/client';
import { CLAIRMistralClient, type OptionsAppel } from '../../llm/mistral-client';
import { coutEstime } from '../../llm/tarifs';
import { errorMessage } from '../../utils/errors';
import { logger } from '../../utils/logger';
import type { Journal } from './journal';
import type { Voisin } from './regles';

export const JUGE = {
  /**
   * Modèle retenu au banc d'essai du 13/12/2026 (D6) : sur les mêmes 500
   * articles, Mistral Small 4 rattachait au texte voisin du même thème (les
   * 36 heures à l'âge de départ, une loi américaine à une PPL, le 49.3 du
   * budget de l'État au PLFSS) ; Mistral Large 4 refusait ces liens et
   * trouvait ceux que Small manquait (NIS 2). Large raisonne toujours : effort
   * minimal. Comparer à nouveau : `a-la-une --dry-run --modele-juge <modèle>`.
   */
  modele: 'mistral-large-4-0',
  fonction: 'a-la-une:juge',
  /** Candidats par embedding : autour du centre de l'histoire, puis de chaque titre */
  voisins: 15,
  voisinsParTitre: 3,
  /** Textes dont le Parlement s'occupe en ce moment, proposés en plus */
  duMoment: 10,
  candidatsMax: 25,
  /** Titres d'une même histoire jugés dans un appel */
  titresParAppel: 30,
  /** Plafonds : au-delà, le reste attend le passage suivant (D8) */
  appelsMaxParPassage: 40,
  budget24hUsd: 1,
  concurrence: 2,
  /**
   * Un article qu'un seul média publie et qu'aucun texte n'approche à ce
   * niveau n'est pas soumis au juge (voir `soumettreAuJuge`).
   */
  seuilIsole: 0.85,
} as const;

/**
 * Faut-il soumettre au juge une histoire de presse ? Pas un article isolé (un
 * seul média) loin de tout texte : la moitié des appels du juge partaient sur
 * ces articles (semaine du 11 au 18/12/2026), pour 12 % des rattachements, et
 * un article isolé ne pèse presque rien dans la chaleur. Il rejoint le juge
 * dès qu'un deuxième média reprend l'histoire.
 */
export function soumettreAuJuge(medias: number, similarite: number | null): boolean {
  return medias > 1 || (similarite ?? 0) >= JUGE.seuilIsole;
}

/** Réglages propres à un modèle : les grands modèles raisonnent toujours. */
const REGLAGES: Record<string, OptionsAppel> = {
  'mistral-large-4-0': { reasoningEffort: 'low', maxTokens: 6000 },
};
const MAX_TOKENS = 1200;

export type NatureTitre = 'presse' | 'seance' | 'qag';

export interface FicheCandidat {
  cle: string;
  intitule: string;
  similarite: number | null;
  titresOfficiels: string[];
  auteurs: string[];
  depot: string | null;
  etat: string | null;
  resume: string | null;
  /** Ce qui vient de se passer au Parlement sur ce texte, du plus récent au plus ancien */
  duMoment: string[];
}

/** Un titre à juger ; le média d'un article dit au juge d'où parle le titre. */
export interface TitreAJuger {
  cle: string;
  texte: string;
  media?: string | null;
}

export interface LotAJuger {
  nature: NatureTitre;
  titres: TitreAJuger[];
  candidats: FicheCandidat[];
  /** Les lots les plus prioritaires passent d'abord (nombre de médias de l'histoire) */
  priorite: number;
}

// -----------------------------------------------------------------------------
// Candidats
// -----------------------------------------------------------------------------

/**
 * Les clés candidates : tous les textes du moment, complétés par les voisins
 * d'embedding (la première liste d'abord, celle du centre), jusqu'à `max`.
 * Rendues de la plus proche à la moins proche (sans similarité : en dernier),
 * égalités par clé : l'ordre des candidats ne dépend que des données.
 */
export function assemblerCandidats(
  listes: Voisin[][],
  duMoment: string[],
  similariteDe: (cle: string) => number | null,
  max: number = JUGE.candidatsMax,
): { cle: string; similarite: number | null }[] {
  const retenues = new Set<string>(duMoment.slice(0, max));
  for (const liste of listes) {
    for (const v of liste) {
      if (retenues.size >= max) break;
      retenues.add(v.cle);
    }
  }
  return [...retenues]
    .map((cle) => ({ cle, similarite: similariteDe(cle) }))
    .sort((a, b) => (b.similarite ?? -Infinity) - (a.similarite ?? -Infinity) || (a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : 0));
}

// -----------------------------------------------------------------------------
// Prompt et réponse
// -----------------------------------------------------------------------------

export const SYSTEME_JUGE = `Tu relies des titres d'actualité (articles de presse, points de l'ordre du jour, questions au Gouvernement) aux textes examinés par le Parlement français.

Un titre PARLE D'UN texte quand il porte sur ce texte précis : son contenu, son dépôt, son examen, son vote, son adoption ou son rejet, un engagement de la responsabilité du Gouvernement (49.3) sur ce texte, une motion de censure déposée en réponse, sa promulgation ou sa décision du Conseil constitutionnel. La ligne « Au Parlement ces jours-ci » d'une fiche dit ce qui vient de se passer sur ce texte.

Réponds « aucun » :
- si le titre parle d'un autre pays, d'un parlement étranger, du Parlement européen ou d'une loi étrangère. Le média d'un article est donné entre crochets : un média étranger qui parle de « l'Assemblée nationale », du « Sénat », du « budget » ou d'une « commission des finances » sans nommer la France parle d'ordinaire du parlement de son pays ;
- si le titre traite seulement du même thème qu'un texte, sans parler de ce texte (un fait divers, une mesure prise par décret, une prise de position générale) ;
- si le titre ne nomme ni le Parlement ou l'un de ses membres, ni le Gouvernement, ni une loi, un projet, une proposition ou le budget : un fait qui « se concrétise » ou « change » sans dire qui le décide vient d'ordinaire d'une entreprise, d'un décret ou d'un autre pays ;
- si le titre annonce un fait du moment (dépôt, débat, vote, adoption) sur un texte dont la fiche ne montre rien de récent : un texte adopté ou promulgué il y a des mois n'est plus à l'ordre du jour, le titre parle d'un autre texte ;
- si plusieurs textes conviennent et que le titre ne permet pas de choisir ;
- dans le doute.

Tu ne t'appuies que sur les titres et les fiches fournies, sans inventer de lien qu'elles ne permettent pas. Réponds uniquement par un objet JSON.`;

const NATURES: Record<NatureTitre, string> = {
  presse: "TITRES D'ARTICLES DE PRESSE",
  seance: "POINTS DE L'ORDRE DU JOUR DE LA SÉANCE PUBLIQUE",
  qag: 'QUESTIONS AU GOUVERNEMENT (titre — rubrique)',
};

const jourFr = (d: Date) =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric' }).format(d);

/** Le message du juge : les titres numérotés, puis les fiches [T1]…[Tn]. */
export function promptJuge(nature: NatureTitre, titres: { texte: string; media?: string | null }[], candidats: FicheCandidat[], aujourdhui: Date): string {
  const fiches = candidats.map((c, i) => {
    const lignes = [`[T${i + 1}] ${c.intitule}`];
    for (const t of c.titresOfficiels.filter((t) => t !== c.intitule).slice(0, 2)) lignes.push(`  Intitulé officiel : ${t}`);
    if (c.auteurs.length) lignes.push(`  Auteurs : ${c.auteurs.slice(0, 4).join(', ')}${c.auteurs.length > 4 ? '…' : ''}`);
    const etapes = [c.depot ? `déposé le ${c.depot}` : null, c.etat ? `état : ${c.etat}` : null].filter(Boolean);
    if (etapes.length) lignes.push(`  ${etapes.join(' ; ')}`);
    if (c.resume) lignes.push(`  Résumé : ${c.resume.length > 220 ? `${c.resume.slice(0, 220)}…` : c.resume}`);
    if (c.duMoment.length) lignes.push(`  Au Parlement ces jours-ci : ${c.duMoment.slice(0, 3).join(' ; ')}`);
    return lignes.join('\n');
  });
  return `Nous sommes le ${jourFr(aujourdhui)}.

${NATURES[nature]}
${titres.map((t, i) => `${i + 1}. ${t.texte}${t.media ? ` [${t.media}]` : ''}`).join('\n')}

TEXTES CANDIDATS
${fiches.join('\n\n')}

Pour chaque titre, donne l'identifiant du texte dont il parle, ou "aucun".
Format : {"choix":{"1":"T3","2":"aucun"}}`;
}

/**
 * Le choix de chaque titre : l'indice du candidat (0 pour T1), null pour
 * « aucun », undefined si la réponse ne dit rien de lisible pour ce titre (ou
 * nomme un candidat hors de la liste).
 */
export function lireReponseJuge(brut: string, nbTitres: number, nbCandidats: number): (number | null | undefined)[] {
  const vide = Array.from({ length: nbTitres }, () => undefined);
  let choix: unknown;
  try {
    choix = (JSON.parse(brut.slice(brut.indexOf('{'), brut.lastIndexOf('}') + 1)) as { choix?: unknown }).choix;
  } catch {
    return vide;
  }
  if (!choix || typeof choix !== 'object' || Array.isArray(choix)) return vide;
  return vide.map((_, i) => {
    const v = (choix as Record<string, unknown>)[String(i + 1)];
    if (typeof v !== 'string') return undefined;
    const s = v.trim();
    if (/^aucun$/i.test(s)) return null;
    const m = /^\[?T(\d+)\]?$/i.exec(s);
    if (!m) return undefined;
    const k = Number(m[1]);
    return k >= 1 && k <= nbCandidats ? k - 1 : undefined;
  });
}

// -----------------------------------------------------------------------------
// Appels
// -----------------------------------------------------------------------------

export interface BilanJuge {
  modele: string;
  appels: number;
  echecs: number;
  /** Titres jugés : rattachés, « aucun » */
  rattaches: number;
  aucun: number;
  /** Titres laissés au passage suivant (plafond d'appels ou de dépense, panne) */
  reportes: number;
}

export class Juge {
  readonly bilan: BilanJuge;
  private readonly mistral: CLAIRMistralClient;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly journal: Journal,
    readonly modele: string = JUGE.modele,
  ) {
    this.mistral = new CLAIRMistralClient({ model: modele, temperature: 0 });
    this.bilan = { modele, appels: 0, echecs: 0, rattaches: 0, aucun: 0, reportes: 0 };
  }

  /** Dépense du juge sur les dernières 24 heures, journal de ce passage compris. */
  private async depense24h(maintenant: Date): Promise<number> {
    const r = await this.prisma.llmAppel.aggregate({
      where: { fonction: JUGE.fonction, createdAt: { gte: new Date(maintenant.getTime() - 24 * 3_600_000) } },
      _sum: { coutEstime: true },
    });
    return Number(r._sum.coutEstime ?? 0) + this.journal.coutDe(JUGE.fonction);
  }

  /**
   * Juge les lots, les plus prioritaires d'abord. Rend, pour chaque titre
   * jugé, la clé du texte retenu ou null (« aucun ») ; un titre absent du
   * résultat n'a pas été jugé.
   */
  async juger(lots: LotAJuger[], maintenant: Date): Promise<Map<string, string | null>> {
    const verdicts = new Map<string, string | null>();
    const appels = [...lots]
      .filter((l) => l.titres.length > 0 && l.candidats.length > 0)
      .sort((a, b) => b.priorite - a.priorite || (a.titres[0]!.cle < b.titres[0]!.cle ? -1 : 1))
      .flatMap((l) => {
        const morceaux: LotAJuger[] = [];
        for (let i = 0; i < l.titres.length; i += JUGE.titresParAppel) morceaux.push({ ...l, titres: l.titres.slice(i, i + JUGE.titresParAppel) });
        return morceaux;
      });
    const totalTitres = appels.reduce((a, l) => a + l.titres.length, 0);

    let depense = await this.depense24h(maintenant);
    let lances = 0;
    const limite = pLimit(JUGE.concurrence);
    const reglages = { maxTokens: MAX_TOKENS, ...REGLAGES[this.modele], json: true };

    await Promise.all(
      appels.map((lot) =>
        limite(async () => {
          if (lances >= JUGE.appelsMaxParPassage || depense >= JUGE.budget24hUsd) return;
          lances++;
          this.bilan.appels++;
          const prompt = promptJuge(lot.nature, lot.titres, lot.candidats, maintenant);
          const debut = Date.now();
          try {
            const r = await this.mistral.completeDetaille(SYSTEME_JUGE, prompt, reglages);
            const cout = coutEstime(this.modele, r.jetonsEntree, r.jetonsSortie);
            depense += cout ?? 0;
            this.journal.ajouter({
              fonction: JUGE.fonction, fournisseur: 'mistral', modele: this.modele,
              jetonsEntree: r.jetonsEntree, jetonsSortie: r.jetonsSortie, latenceMs: r.latenceMs, succes: true, coutEstime: cout,
            });
            const choix = lireReponseJuge(r.texte, lot.titres.length, lot.candidats.length);
            lot.titres.forEach((t, i) => {
              const c = choix[i];
              if (c === undefined) return;
              verdicts.set(t.cle, c === null ? null : lot.candidats[c]!.cle);
            });
          } catch (error) {
            this.bilan.echecs++;
            this.journal.ajouter({
              fonction: JUGE.fonction, fournisseur: 'mistral', modele: this.modele,
              jetonsEntree: 0, jetonsSortie: 0, latenceMs: Date.now() - debut, succes: false, coutEstime: null,
            });
            logger.warn({ error: errorMessage(error), titres: lot.titres.length }, 'À la une : juge en échec, titres reportés');
          }
        }),
      ),
    );

    for (const v of verdicts.values()) {
      if (v === null) this.bilan.aucun++;
      else this.bilan.rattaches++;
    }
    this.bilan.reportes = totalTitres - verdicts.size;
    return verdicts;
  }
}
