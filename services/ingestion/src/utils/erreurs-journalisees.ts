// =============================================================================
// Erreurs journalisées par le processus en cours
// =============================================================================
//
// Les rattachements, les statistiques et l'IA ont chacun leur `catch` : un échec
// y est journalisé et le batch continue. Le bilan de nuit les lit ici, sans que
// chaque étape ait à les lui transmettre.

import { errorMessage } from './errors';

export interface ErreurJournalisee {
  message: string;
  detail: string | null;
  fois: number;
}

/** Au-delà, une boucle en échec remplirait la mémoire : les nouveaux messages ne sont plus retenus. */
const MESSAGES_MAX = 200;

const erreurs = new Map<string, ErreurJournalisee>();

/** Retient les arguments d'un `logger.error(objet?, message)`. Un même message compte une fois de plus. */
export function retenirErreur(args: readonly unknown[]): void {
  const [premier, second] = args;
  const message = typeof second === 'string' ? second : typeof premier === 'string' ? premier : errorMessage(premier);
  const deja = erreurs.get(message);
  if (deja) {
    deja.fois++;
    return;
  }
  if (erreurs.size >= MESSAGES_MAX) return;
  const objet = typeof premier === 'object' && premier !== null ? (premier as Record<string, unknown>) : {};
  const cause = objet.error ?? objet.err;
  erreurs.set(message, { message, detail: cause === undefined ? null : errorMessage(cause), fois: 1 });
}

export function erreursJournalisees(): ErreurJournalisee[] {
  return [...erreurs.values()].map((e) => ({ ...e }));
}

export function oublierErreurs(): void {
  erreurs.clear();
}
