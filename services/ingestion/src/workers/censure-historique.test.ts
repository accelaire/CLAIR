import { describe, expect, it, vi } from 'vitest';

vi.mock('@prisma/client', async (orig) => ({
  ...(await orig<object>()),
  PrismaClient: class {},
}));

import { scrutinsDesMotionsHistoriques } from './censure-historique';

describe('scrutinsDesMotionsHistoriques', () => {
  it('relie chaque motion au scrutin du même jour aux mêmes voix pour', () => {
    const resultat = scrutinsDesMotionsHistoriques(
      [
        { cle: 'AN-49-2-2013-03-15-1', date: new Date('2013-03-20T00:00:00Z'), pour: 228 },
        { cle: 'AN-49-3-2015-02-17-1-M1', date: new Date('2015-02-19T00:00:00Z'), pour: 234 },
        { cle: 'AN-49-3-2016-05-10-1-M1', date: new Date('2016-05-12T00:00:00Z'), pour: 246 },
      ],
      [
        { id: 'scrutin-292', jour: '2013-03-20', pour: 228 },
        { id: 'scrutin-1052', jour: '2015-02-19', pour: 234 },
      ],
    );

    expect(resultat).toEqual(
      new Map([
        ['AN-49-2-2013-03-15-1', 'scrutin-292'],
        ['AN-49-3-2015-02-17-1-M1', 'scrutin-1052'],
      ]),
    );
  });

  it('n’associe pas une motion et un scrutin du même jour aux voix différentes', () => {
    const resultat = scrutinsDesMotionsHistoriques(
      [{ cle: 'AN-49-2-2013-03-15-1', date: new Date('2013-03-20T00:00:00Z'), pour: 228 }],
      [{ id: 'scrutin-292', jour: '2013-03-20', pour: 227 }],
    );

    expect(resultat).toEqual(new Map());
  });

  it('n’établit aucun lien lorsque deux scrutins candidats ont le même jour et les mêmes voix', () => {
    const resultat = scrutinsDesMotionsHistoriques(
      [{ cle: 'AN-49-3-2015-02-17-1-M1', date: new Date('2015-02-19T00:00:00Z'), pour: 234 }],
      [
        { id: 'scrutin-1052-a', jour: '2015-02-19', pour: 234 },
        { id: 'scrutin-1052-b', jour: '2015-02-19', pour: 234 },
      ],
    );

    expect(resultat).toEqual(new Map());
  });

  it('n’établit aucun lien lorsque deux motions candidates correspondent au même scrutin', () => {
    const resultat = scrutinsDesMotionsHistoriques(
      [
        { cle: 'AN-49-3-2015-06-16-1-M1', date: new Date('2015-06-18T00:00:00Z'), pour: 198 },
        { cle: 'AN-49-3-2015-06-16-1-M2', date: new Date('2015-06-18T00:00:00Z'), pour: 198 },
      ],
      [{ id: 'scrutin-1126', jour: '2015-06-18', pour: 198 }],
    );

    expect(resultat).toEqual(new Map());
  });

  it('renvoie une Map vide sans motion ou sans scrutin', () => {
    const motion = { cle: 'AN-49-2-2013-03-15-1', date: new Date('2013-03-20T00:00:00Z'), pour: 228 };
    const scrutin = { id: 'scrutin-292', jour: '2013-03-20', pour: 228 };

    expect(scrutinsDesMotionsHistoriques([], [])).toEqual(new Map());
    expect(scrutinsDesMotionsHistoriques([], [scrutin])).toEqual(new Map());
    expect(scrutinsDesMotionsHistoriques([motion], [])).toEqual(new Map());
  });
});
