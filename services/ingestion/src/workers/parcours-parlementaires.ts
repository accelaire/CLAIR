// =============================================================================
// Parcours des parlementaires (`parcours_parlementaires`)
// =============================================================================
//
// Études, métiers, engagements et anciens mandats locaux, relevés dans Wikipédia
// par `llm/parcours.ts`. Un article inchangé n'est pas redemandé au modèle : son
// empreinte (article, modèle, consigne) suffit. Les fiches jamais lues d'abord,
// puis les plus anciennement vérifiées.
// =============================================================================

import { createHash } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import pLimit from 'p-limit';
import { CLAIRMistralClient, ReponseVideMistral } from '../llm/mistral-client';
import { buildParcoursPrompt, lireFaits, SYSTEM_PROMPT_PARCOURS, VERSION_PARCOURS, type FaitParcours } from '../llm/parcours';
import { fetchWikipediaBio } from '../sources/wikipedia/client';
import { LEGISLATURE_AN_COURANTE, LEGISLATURE_DEBUT } from './mandats';
import { errorMessage } from '../utils/errors';
import { logger } from '../utils/logger';

/**
 * Mistral Small, essayé sur les mêmes 108 articles (2026-12-29), prend une réélection
 * pour une fin de mandat : une douzaine de fiches avec une date fausse, que la preuve
 * ne trahit pas (l'année y est), et 14 mairies ou présidences oubliées.
 */
const MODELE = 'mistral-large-4-0';
/** Il raisonne avant de répondre : à 8 000, une réponse sur six était coupée. */
const JETONS_MAX = 12_000;
/** À neuf appels de front, Mistral coupait la moitié des connexions. */
const APPELS_DE_FRONT = 4;

/** Les élus en exercice, et ceux qui ont siégé depuis le début de la législature (ministres, élus locaux…). */
const FICHES_SUIVIES: Prisma.ParlementaireWhereInput = {
  OR: [{ actif: true }, { mandatsParlementaires: { some: { dateFin: { gte: LEGISLATURE_DEBUT[LEGISLATURE_AN_COURANTE] } } } }],
};

export interface OptionsParcours {
  only?: string[];
  limit?: number;
  /** Redemander au modèle même si l'article n'a pas changé */
  force?: boolean;
  /** Afficher les faits et les rejets, sans rien écrire */
  preview?: boolean;
}

export interface RapportParcours {
  lus: number;
  generes: number;
  /** Parmi eux, les fiches qui n'avaient pas de parcours */
  crees: number;
  inchanges: number;
  sansArticle: number;
  erreurs: number;
  faits: number;
  rejets: number;
  jetonsEntree: number;
  jetonsSortie: number;
}

/** La réponse s'est arrêtée au plafond de jetons, avant ou pendant le JSON. */
export const reponseCoupee = (error: unknown): boolean =>
  error instanceof SyntaxError || (error instanceof ReponseVideMistral && error.finishReason === 'length');

export const empreinteArticle = (article: string): string =>
  createHash('sha256').update(`${VERSION_PARCOURS}|${MODELE}|${article}`).digest('hex');

export async function syncParcoursParlementaires(options: OptionsParcours = {}): Promise<RapportParcours> {
  const { only, limit = 50, force = false, preview = false } = options;
  const prisma = new PrismaClient();
  const mistral = new CLAIRMistralClient({ model: MODELE, temperature: 0 });
  const r: RapportParcours = { lus: 0, generes: 0, crees: 0, inchanges: 0, sansArticle: 0, erreurs: 0, faits: 0, rejets: 0, jetonsEntree: 0, jetonsSortie: 0 };
  try {
    const fiches = await prisma.parlementaire.findMany({
      where: only?.length ? { slug: { in: only } } : FICHES_SUIVIES,
      select: {
        id: true, slug: true, prenom: true, nom: true, chambre: true, dateNaissance: true,
        parcours: { select: { articleHash: true, verifieLe: true } },
      },
      orderBy: { id: 'asc' },
    });
    const aLire = fiches
      .sort((a, b) => (a.parcours?.verifieLe.getTime() ?? 0) - (b.parcours?.verifieLe.getTime() ?? 0))
      .slice(0, only?.length ? undefined : limit);

    const appels = pLimit(APPELS_DE_FRONT);
    // Wikipédia freine les rafales : un article à la fois.
    const lecture = pLimit(1);
    await Promise.all(aLire.map((p) => appels(async () => {
      try {
        const role = p.chambre === 'senat' ? 'sénateur' : 'député';
        const wiki = await lecture(() => fetchWikipediaBio(p.prenom, p.nom, { role, dateNaissance: p.dateNaissance }));
        r.lus++;
        const maintenant = new Date();
        if (!wiki) {
          r.sansArticle++;
          // Noté lu quand même : sans cela, la fiche reprendrait la première place chaque nuit.
          if (!preview) {
            await prisma.parcoursParlementaire.upsert({
              where: { parlementaireId: p.id },
              create: { parlementaireId: p.id, faits: [], articleUrl: '', articleHash: '', modele: MODELE, genereLe: maintenant, verifieLe: maintenant },
              update: { verifieLe: maintenant },
            });
          }
          return;
        }
        const articleHash = empreinteArticle(wiki.article);
        if (!force && p.parcours?.articleHash === articleHash) {
          r.inchanges++;
          if (!preview) await prisma.parcoursParlementaire.update({ where: { parlementaireId: p.id }, data: { verifieLe: maintenant } });
          return;
        }
        const demander = (maxTokens: number) => mistral.complete(SYSTEM_PROMPT_PARCOURS, buildParcoursPrompt(p.prenom, p.nom, wiki.article), {
          maxTokens, json: true, reasoningEffort: 'low',
        });
        const lire = async (maxTokens: number) => lireFaits(await demander(maxTokens), wiki.article, `${p.prenom} ${p.nom}`);
        const { faits, rejets } = await lire(JETONS_MAX).catch((error: unknown) => {
          // Un article long peut épuiser les jetons en raisonnement, et rendre une réponse
          // vide ou un JSON coupé (4 sur 98 le 2026-12-29) : une seconde chance, une seule.
          if (reponseCoupee(error)) return lire(JETONS_MAX * 2);
          throw error;
        });
        r.generes++;
        r.faits += faits.length;
        r.rejets += rejets.length;
        if (rejets.length > 0) logger.debug({ slug: p.slug, rejets }, 'Parcours : faits écartés');
        if (preview) {
          afficher(p.slug, faits, rejets);
          return;
        }
        const data = {
          faits: faits as unknown as Prisma.InputJsonValue, articleUrl: wiki.pageUrl, articleHash, modele: MODELE,
          genereLe: maintenant, verifieLe: maintenant,
        };
        if (!p.parcours) r.crees++;
        await prisma.parcoursParlementaire.upsert({ where: { parlementaireId: p.id }, create: { parlementaireId: p.id, ...data }, update: data });
      } catch (error) {
        // La fiche garde son parcours et sera relue au prochain passage.
        r.erreurs++;
        logger.warn({ slug: p.slug, error: errorMessage(error) }, 'Parcours non lu');
      }
    })));
    r.jetonsEntree = mistral.totalTokensIn;
    r.jetonsSortie = mistral.totalTokensOut;
    logger.info({ ...r, preview }, 'Parcours des parlementaires à jour');
    return r;
  } finally {
    await prisma.$disconnect();
  }
}

function afficher(slug: string, faits: readonly FaitParcours[], rejets: readonly { raison: string; brut: unknown }[]): void {
  const lignes = faits.map((f) => `  ${f.debut ?? ''}${f.fin ? `-${f.fin}` : f.termine ? '-?' : ''}\t${f.texte}\n\t\t« ${f.preuves.join(' / ')} »`);
  console.log([`\n### ${slug}`, ...lignes, ...rejets.map((x) => `  ✗ ${x.raison} : ${(x.brut as { texte?: string } | null)?.texte ?? ''}`)].join('\n'));
}
