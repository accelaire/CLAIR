import { describe, expect, it } from 'vitest';
import type { LigneDump } from '../sources/senat/sens-client';
import { propositionsSenat } from './auteurs-textes';

const dump = (loi: Partial<LigneDump>, textes: LigneDump[], ecr: LigneDump[]): Map<string, LigneDump[]> => new Map([
  ['loi', [{ loicod: '1 ', typloicod: 'ppl ', signet: 'ppl25-444', ...loi } as LigneDump]],
  ['lecture', [{ loicod: '1', lecidt: '10' }]],
  ['lecass', [{ lecidt: '10', lecassidt: '100' }]],
  ['texte', textes],
  ['ecr', ecr],
  ['auteur', [{ autcod: 'A', autmat: '20082E' }, { autcod: 'B', autmat: '14030Q' }]],
]);
const texte = (texcod: string, origine: string, date: string): LigneDump => ({ texcod, lecassidt: '100 ', oritxtcod: `${origine} `, txtoritxtdat: `${date} 00:00:00` });

describe('propositionsSenat', () => {
  it('prend le premier signataire du premier texte déposé, pas l’ordre du fichier', () => {
    const t = dump({}, [texte('2', '1', '2026-05-01'), texte('1', '1', '2026-02-27')], [
      { texcod: '1', autcod: 'B', ecrnumtri: '2' }, { texcod: '1', autcod: 'A', ecrnumtri: '1' }, { texcod: '2', autcod: 'B', ecrnumtri: '1' },
    ]);
    expect(propositionsSenat(t)).toEqual([{ signet: 'ppl25-444', nature: 'proposition_loi', dateDepot: '2026-02-27', matricule: '20082E' }]);
  });

  it('distingue résolution et loi de programmation, écarte les projets et les textes venus de l’Assemblée', () => {
    const ecr = [{ texcod: '1', autcod: 'A', ecrnumtri: '1' }];
    const depose = [texte('1', '1', '2026-02-27')];
    expect(propositionsSenat(dump({ typloicod: 'pprp' }, depose, ecr))[0]?.nature).toBe('proposition_resolution');
    expect(propositionsSenat(dump({ typloicod: 'ppro' }, depose, ecr))[0]?.nature).toBe('proposition_loi');
    expect(propositionsSenat(dump({ typloicod: 'pjl' }, depose, ecr))).toEqual([]);
    expect(propositionsSenat(dump({}, [texte('1', '4', '2026-02-27')], ecr))).toEqual([]);
  });
});
