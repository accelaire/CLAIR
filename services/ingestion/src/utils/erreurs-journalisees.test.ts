import { beforeEach, describe, expect, it } from 'vitest';
import { erreursJournalisees, oublierErreurs } from './erreurs-journalisees';
import { logger } from './logger';

describe('erreurs journalisées', () => {
  beforeEach(oublierErreurs);

  it('retient chaque logger.error une fois, avec sa première cause et son compte', () => {
    logger.error({ error: 'première' }, 'Étape échouée');
    logger.error({ error: 'seconde' }, 'Étape échouée');
    logger.error('Sans objet');
    logger.error(new Error('nue'));
    expect(erreursJournalisees()).toEqual([
      { message: 'Étape échouée', detail: 'première', fois: 2 },
      { message: 'Sans objet', detail: null, fois: 1 },
      { message: 'nue', detail: null, fois: 1 },
    ]);
  });

  it('ignore les avertissements', () => {
    logger.warn({ error: 'x' }, 'Avertissement');
    expect(erreursJournalisees()).toEqual([]);
  });

  it('ne retient pas plus de 200 messages différents', () => {
    for (let i = 0; i < 250; i++) logger.error(`erreur ${i}`);
    expect(erreursJournalisees()).toHaveLength(200);
  });
});
