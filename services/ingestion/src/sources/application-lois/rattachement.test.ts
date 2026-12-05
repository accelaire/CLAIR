import { describe, it, expect } from 'vitest';
import { gouvernementALaDate, rattacher, type IndexDossiers } from './rattachement';

const index: IndexDossiers = {
  anParUid: new Map([['DLR5L15N42368', 'an-42368'], ['DLR5L16N1', 'an-1'], ['DLR5L16N2', 'an-2']]),
  senatParSignet: new Map([['pjl21-662', 'sen-662'], ['ppl22-1', 'sen-1']]),
  anParNumero: new Map([['2022-1462', ['an-43285']], ['2023-1', ['an-1']], ['2023-2', ['an-3']], ['2023-9', ['an-8', 'an-9']]]),
  senatParNumero: new Map([['2022-1461', ['sen-662']], ['2022-1462', ['sen-662b']], ['2023-1', ['sen-1']]]),
};
const loi = (anDossierUid: string | null, senatSignet: string | null, numero: string | null) => ({ anDossierUid, senatSignet, numero });

describe('rattacher', () => {
  it('trouve le dossier AN par son uid, même sans numéro de loi chez nous (dossier de la 15e poursuivi)', () => {
    expect(rattacher(loi('DLR5L15N42368', 'pjl21-662', '2022-1461'), index)).toEqual({
      dossierAnId: 'an-42368', dossierSenatId: 'sen-662', conflits: [],
    });
  });

  it('se rabat sur le numéro quand l’uid publié n’existe pas chez nous', () => {
    expect(rattacher(loi('DLR5L14N35824', null, '2022-1462'), index)).toEqual({
      dossierAnId: 'an-43285', dossierSenatId: 'sen-662b', conflits: [],
    });
  });

  it('accepte deux clés qui désignent le même dossier', () => {
    expect(rattacher(loi('DLR5L16N1', 'ppl22-1', '2023-1'), index)).toEqual({ dossierAnId: 'an-1', dossierSenatId: 'sen-1', conflits: [] });
  });

  it('ne rattache rien dans une chambre où deux clés désignent deux dossiers', () => {
    expect(rattacher(loi('DLR5L16N2', null, '2023-2'), index)).toEqual({ dossierAnId: null, dossierSenatId: null, conflits: ['assemblee'] });
    expect(rattacher(loi(null, null, '2023-9'), index)).toEqual({ dossierAnId: null, dossierSenatId: null, conflits: ['assemblee'] });
  });

  it('ne rattache rien sans clé connue', () => {
    expect(rattacher(loi(null, null, '2026-1112'), index)).toEqual({ dossierAnId: null, dossierSenatId: null, conflits: [] });
  });
});

describe('gouvernementALaDate', () => {
  const j = (iso: string) => new Date(`${iso}T00:00:00Z`);
  const g = [
    { id: 'fillon-1', dateDebut: j('2007-05-17') },
    { id: 'fillon-2', dateDebut: j('2007-06-18') },
    { id: 'lecornu-2', dateDebut: j('2025-10-11') },
  ];
  it('prend le dernier gouvernement nommé ce jour-là ou avant', () => {
    expect(gouvernementALaDate(j('2007-06-17'), g)).toBe('fillon-1');
    expect(gouvernementALaDate(j('2007-06-18'), g)).toBe('fillon-2');
    expect(gouvernementALaDate(j('2026-12-03'), g)).toBe('lecornu-2');
  });
  it('null avant le premier gouvernement connu', () => {
    expect(gouvernementALaDate(j('2007-05-16'), g)).toBeNull();
  });
});
