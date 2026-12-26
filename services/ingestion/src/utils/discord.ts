// =============================================================================
// Envoi d'un message dans un salon Discord, par webhook
// =============================================================================

import { errorMessage } from './errors';
import { logger } from './logger';

export interface MessageDiscord {
  /** Texte au-dessus de l'encadré : le seul endroit où une mention prévient quelqu'un. */
  content?: string;
  embeds: Array<{
    title: string;
    description?: string;
    color: number;
    fields?: Array<{ name: string; value: string; inline?: boolean }>;
    footer?: { text: string };
    timestamp?: string;
  }>;
  /** Prévient le salon (@everyone). Sans elle, le message arrive sans notification. */
  alerte?: boolean;
}

const DELAI_MS = 15_000;
const ESSAIS = 3;
const ATTENTE_MAX_MS = 30_000;
/** Drapeau SUPPRESS_NOTIFICATIONS de l'API Discord. */
const SANS_NOTIFICATION = 1 << 12;

/** Retire d'un texte ce qui ne doit pas quitter le serveur : adresses de base, webhooks, clés. */
export function expurger(texte: string): string {
  return texte
    .replace(/\b(postgres(?:ql)?|rediss?):\/\/[^\s"'`]+/giu, '$1://***')
    .replace(/https?:\/\/[^\s"'`]*discord(?:app)?\.com\/api\/[^\s"'`]*/giu, '[webhook]')
    .replace(/\b(Bearer)\s+[\w.~+/=-]+/giu, '$1 ***')
    .replace(/((?:api[_-]?key|token|secret|password|key)["']?\s*[=:]\s*["']?)[^\s"'&,;}]+/giu, '$1***');
}

/** Ne lève jamais : un message perdu ne doit pas faire échouer une synchronisation. Rend `true` si Discord l'a accepté. */
export async function envoyerDiscord(
  webhook: string,
  message: MessageDiscord,
  options: { fetch?: typeof fetch; attendre?: (ms: number) => Promise<void> } = {},
): Promise<boolean> {
  const appeler = options.fetch ?? fetch;
  const attendre = options.attendre ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  let url: URL;
  try {
    // L'adresse peut porter `?thread_id=` pour écrire dans un fil : on complète, sans l'effacer.
    url = new URL(webhook.trim());
  } catch {
    logger.warn('Message Discord non envoyé : adresse du webhook illisible');
    return false;
  }
  url.searchParams.set('wait', 'true');

  const { alerte = false, content, embeds } = message;
  const texte = [alerte ? '@everyone' : null, content].filter(Boolean).join(' ');
  const corps = JSON.stringify({
    ...(texte ? { content: texte } : {}),
    embeds,
    // Un « @everyone » venu d'un message d'erreur ne prévient personne.
    allowed_mentions: { parse: alerte ? ['everyone'] : [] },
    ...(alerte ? {} : { flags: SANS_NOTIFICATION }),
  });

  let raison = '';
  for (let essai = 1; essai <= ESSAIS; essai++) {
    let attente = essai * 2_000;
    try {
      const reponse = await appeler(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: corps,
        signal: AbortSignal.timeout(DELAI_MS),
      });
      if (reponse.ok) return true;
      raison = `HTTP ${reponse.status}`;
      if (reponse.status === 429) attente = Number(reponse.headers.get('retry-after') ?? 2) * 1_000;
      else if (reponse.status < 500) break;
    } catch (error) {
      raison = expurger(errorMessage(error));
    }
    if (essai < ESSAIS) await attendre(Math.min(attente, ATTENTE_MAX_MS));
  }
  logger.warn({ raison }, 'Message Discord non envoyé');
  return false;
}
