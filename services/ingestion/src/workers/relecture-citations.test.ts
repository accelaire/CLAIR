import { describe, expect, it } from 'vitest';
import { composerLot, depouiller, type Cle, type Verdict } from './relecture-citations';

const element = (cle: { citations: string[] } | { leurre: string }) => ({ organisation: 'O', registre: null, secteurs: null, antenne: null, relation: 'source', phrase: 'p', expose: 'e', cle });
const cle: Cle = { genere: '', elements: { 1: { citations: ['a', 'b'] }, 2: { citations: ['c'] }, 3: { leurre: 'l1' } } };
const verdicts = (...v: Array<Verdict['verdict']>): Verdict[] => v.map((verdict, i) => ({ id: i + 1, verdict, motif: 'm' }));

describe('relecture des citations', () => {
  it('ne montre au relecteur ni les leurres ni les identifiants', () => {
    const { lot, elements } = composerLot([element({ citations: ['a'] })], [element({ leurre: 'l' })], () => 0);
    expect(lot.map((e) => Object.keys(e))).toEqual(Array(2).fill(['id', 'organisation', 'registre', 'secteurs', 'antenne', 'relation', 'phrase', 'expose']));
    expect(Object.values(elements)).toHaveLength(2);
    expect(() => composerLot(Array.from({ length: 20 }, () => element({ citations: ['a'] })), [element({ leurre: 'l' })])).toThrow(/leurres/);
  });

  it('applique un verdict à toutes les citations du même texte', () => {
    expect(depouiller(cle, verdicts('juste', 'faux', 'faux'))).toEqual({ justes: ['a', 'b'], fausses: ['c'], leurres: 1, leurresAcceptes: 0 });
  });

  it('refuse un lot incomplet, un verdict inconnu ou un leurre accepté', () => {
    expect(() => depouiller(cle, verdicts('juste', 'faux'))).toThrow(/manquent/);
    expect(() => depouiller(cle, verdicts('juste', 'doute' as 'faux', 'faux'))).toThrow(/inconnu/);
    expect(() => depouiller(cle, verdicts('juste', 'juste', 'juste'))).toThrow(/leurres acceptés/);
  });
});
