/**
 * Version de la détection des renvois au droit en vigueur
 * (workers/renvois-legi.ts). L'augmenter fait recalculer tous les amendements
 * au passage suivant : à faire à chaque changement de règle ou de tisseuse.
 *
 * Module à part, sans Prisma : `checks/data-quality.ts` la lit, et charger le
 * worker instancierait un client Prisma, qui lit `.env` au passage.
 */
export const VERSION_DETECTION = 2;
// 2 (11/2026) : l'exposé sommaire est lu aussi (`renvois_expose`).

/**
 * Version de la lecture des titres de scrutins (`scrutins_renvois`), à part :
 * changer l'une ne relance pas l'autre.
 */
export const VERSION_DETECTION_TITRES = 1;

/**
 * Version de la lecture des résumés IA (`resumes_renvois`), à part elle aussi.
 */
export const VERSION_DETECTION_RESUMES = 1;
