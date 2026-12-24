import { describe, expect, it } from 'vitest';
import { couplesAComparer, ficheJumeau, niveauDe, recouvrement, suitesDe } from './jumeaux-regle';

const LONG = Array.from({ length: 30 }, (_, i) => `mot${i}`).join(' ');
const amendement = (id: string, champs: Partial<Parameters<typeof ficheJumeau>[0]> = {}) =>
  ficheJumeau({ id, chambre: 'assemblee', texteRef: 'T1', dossierId: 'D1', idDiscussionIdentique: null, dispositif: LONG, ...champs });

describe('ficheJumeau', () => {
  it('ignore casse, accents et ponctuation, pas les chiffres', () => {
    const cle = (dispositif: string) => amendement('a', { dispositif }).dispositif;
    expect(cle('Après l’alinéa 3, supprimer le cœur.')).toBe(cle('APRÈS L’ALINEA 3 : supprimer le coeur'));
    expect(cle('Supprimer l’alinéa 3')).not.toBe(cle('Supprimer l’alinéa 4'));
  });
});

describe('recouvrement', () => {
  it('rapporte les suites communes à l’exposé le plus court', () => {
    const court = suitesDe('un deux trois quatre cinq six');
    expect(recouvrement(court, suitesDe('zéro un deux trois quatre cinq six sept huit neuf'))).toBe(1);
    expect(recouvrement(court, suitesDe('un deux trois quatre cinq sept'))).toBe(0.5);
    expect(recouvrement(court, suitesDe(null))).toBe(0);
  });
});

describe('niveauDe', () => {
  const [court, autre] = [{ dispositif: 'x', mots: 4 }, { dispositif: 'y', mots: 4 }];
  const [long, longAutre] = [{ dispositif: 'l', mots: 25 }, { dispositif: 'm', mots: 25 }];
  it.each([
    [court, court, 0.6, 'copie'],
    [court, court, 0.59, 'officiel'],
    [court, court, 0.29, null], // « Supprimer cet article », exposés sans rapport
    [long, long, 0, 'mesure'],
    [court, autre, 0.8, 'copie'],
    [court, autre, 0.3, 'officiel'],
    [court, longAutre, 0, 'officiel'],
    [court, autre, 0.1, null],
  ])('%o et %o à %s → %s', (a, b, r, niveau) => {
    expect(niveauDe(a, b, r)).toBe(niveau);
  });
});

describe('couplesAComparer', () => {
  const cites = new Set(['cite']);
  const couples = (...fiches: ReturnType<typeof amendement>[]) => couplesAComparer(fiches, (id) => id.startsWith('muet'), (id) => cites.has(id)).map(([a, b]) => `${a.id}-${b.id}`);

  it('même dispositif, dans le même dossier seulement', () => {
    expect(couples(amendement('cite'), amendement('muet1', { texteRef: 'T2' }), amendement('muet2', { dossierId: 'D2' }))).toEqual(['muet1-cite']);
  });

  it('sans dossier, dans le même texte seulement', () => {
    const sans = { dossierId: null };
    expect(couples(amendement('cite', sans), amendement('muet1', sans), amendement('muet2', { ...sans, texteRef: 'T2' }))).toEqual(['muet1-cite']);
  });

  it('identiques officiels, de la même chambre et du même texte', () => {
    const d = (dispositif: string, champs = {}) => ({ dispositif, idDiscussionIdentique: '7', ...champs });
    expect(couples(amendement('cite', d('Supprimer cet article.')), amendement('muet1', d('Supprimer l’article.')), amendement('muet2', d('Supprimer.', { chambre: 'senat' })))).toEqual(['muet1-cite']);
  });

  it('un court dispositif commun ne suffit pas, et un couple ne sort qu’une fois', () => {
    expect(couples(amendement('cite', { dispositif: 'Supprimer cet article.' }), amendement('muet1', { dispositif: 'Supprimer cet article.' }))).toEqual([]);
    expect(couples(amendement('cite', { idDiscussionIdentique: '7' }), amendement('muet1', { idDiscussionIdentique: '7' }))).toEqual(['muet1-cite']);
  });

  it('laisse un amendement qui cite, même une antenne', () => {
    expect(couples(amendement('cite'), amendement('antenne'))).toEqual([]);
  });
});
