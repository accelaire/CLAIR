import { describe, it, expect } from 'vitest';
import { depotsDeReference, depotsHistoriques, depotsSenat } from './dosleg-depots';
import type { LigneDump } from './sens-client';

const t = (o: Record<string, LigneDump[]>) => new Map(Object.entries(o));

const ORITXT = [
  { oritxtcod: '1', oriordre: '0', oritxtado: 'N' }, // déposé au Sénat
  { oritxtcod: '29', oriordre: '2', oritxtado: 'O' }, // de la commission
  { oritxtcod: '11', oriordre: '1', oritxtado: 'O' }, // adopté par le Sénat
  { oritxtcod: '9', oriordre: '1', oritxtado: 'D' }, // adopté définitivement par le Sénat
  { oritxtcod: '15', oriordre: '1', oritxtado: 'N' }, // retiré par son auteur
];

function dump(textesSuivants: Array<{ texcod: string; oritxtcod: string }>, typloicod = 'pjl', date = '2026-09-16 00:00:00', origineDepot = '1') {
  return t({
    loi: [{ loicod: 'L1', typloicod, signet: 'pjl25-952', etaloicod: '01', loient: 'Réparation des dommages', loitit: null, loiint: 'Projet de loi relatif à la réparation des dommages' }],
    lecture: [{ lecidt: 'LE1', loicod: 'L1' }],
    lecass: [{ lecassidt: 'LA1', lecidt: 'LE1' }],
    texte: [{ texcod: '100', lecassidt: 'LA1', oritxtcod: origineDepot, txtoritxtdat: date, texnum: '801' }, ...textesSuivants.map((x) => ({ ...x, lecassidt: 'LA1', txtoritxtdat: '2026-10-01 00:00:00' }))],
    oritxt: ORITXT,
    ecr: [
      { texcod: '100', autcod: 'A2', ecrnumtri: '2' },
      { texcod: '100', autcod: 'A1', ecrnumtri: '1' },
      { texcod: '100', autcod: 'S1', ecrnumtri: '3' },
    ],
    auteur: [
      { autcod: 'A1', typautcod: '4  ', prenom: 'Laurent', nomuse: 'NUNEZ', autfct: "ministre de l'intérieur" },
      { autcod: 'A2', typautcod: '4  ', prenom: 'Gérald', nomuse: 'DARMANIN', autfct: 'garde des sceaux, ministre de la justice' },
      { autcod: 'S1', typautcod: '1  ', prenom: 'Un', nomuse: 'SÉNATEUR', autfct: null },
    ],
  });
}

describe('depotsSenat', () => {
  it('lit les ministres auteurs du texte de dépôt, dans l’ordre, sans les autres auteurs', () => {
    const [d] = depotsSenat(dump([]), '2017-06-21');
    expect(d).toMatchObject({ signet: 'pjl25-952', chambre: 'senat', typloicod: 'pjl', dateDepot: '2026-09-16', numeroTexte: 801, examine: false, adopteDefinitivement: false, promulgue: false });
    expect(d!.titreLong).toBe('Projet de loi relatif à la réparation des dommages');
    expect(d!.ministres.map((m) => [m.rang, m.nom])).toEqual([[1, 'NUNEZ'], [2, 'DARMANIN']]);
  });

  it('un texte de commission ou un retrait n’est pas un examen ; une adoption en séance l’est', () => {
    expect(depotsSenat(dump([{ texcod: '101', oritxtcod: '29' }, { texcod: '102', oritxtcod: '15' }]), '2017-06-21')[0]!.examine).toBe(false);
    const [examine] = depotsSenat(dump([{ texcod: '101', oritxtcod: '11' }]), '2017-06-21');
    expect([examine!.examine, examine!.adopteDefinitivement]).toEqual([true, false]);
    expect(depotsSenat(dump([{ texcod: '101', oritxtcod: '9' }]), '2017-06-21')[0]!.adopteDefinitivement).toBe(true);
  });

  it('écarte les propositions de loi et les dépôts antérieurs à la date', () => {
    expect(depotsSenat(dump([], 'ppl'), '2017-06-21')).toEqual([]);
    expect(depotsSenat(dump([], 'pjl', '2017-06-01 00:00:00'), '2017-06-21')).toEqual([]);
  });
});

describe('depotsHistoriques', () => {
  it('lit aussi les dépôts à l’Assemblée, bornés à la période [début, avant[', () => {
    const [an] = depotsHistoriques(dump([], 'pjl', '1999-03-10 00:00:00', '4'), '1977-10-01', '2017-06-21');
    expect(an).toMatchObject({ chambre: 'assemblee', dateDepot: '1999-03-10' });
    expect(an!.ministres.map((m) => m.nom)).toEqual(['NUNEZ', 'DARMANIN']);
    expect(depotsHistoriques(dump([], 'pjl', '2017-06-21 00:00:00'), '1977-10-01', '2017-06-21')).toEqual([]);
    expect(depotsHistoriques(dump([], 'pjl', '1977-09-30 00:00:00'), '1977-10-01', '2017-06-21')).toEqual([]);
  });

  it('la nuit ne lit jamais un dépôt à l’Assemblée', () => {
    expect(depotsSenat(dump([], 'pjl', '2026-09-16 00:00:00', '4'), '2017-06-21')).toEqual([]);
  });
});

describe('depotsDeReference : un dépôt par texte « déposé » qui suit un retrait', () => {
  // La convention d'extradition avec le Cambodge, raccourcie : déposée à
  // l'Assemblée, retirée, déposée au Sénat ; puis le texte adopté par le
  // Sénat, « déposé » à l'Assemblée sans retrait (une transmission).
  const textes = [
    { texcod: '1', oritxtcod: '4', txtoritxtdat: '2016-09-28 00:00:00', texnum: '4065' },
    { texcod: '2', oritxtcod: '24', txtoritxtdat: '2017-04-20 00:00:00', texnum: '' },
    { texcod: '3', oritxtcod: '1', txtoritxtdat: '2017-04-27 00:00:00', texnum: '523' },
    { texcod: '4', oritxtcod: '11', txtoritxtdat: '2017-06-01 00:00:00', texnum: '90' },
    { texcod: '5', oritxtcod: '4', txtoritxtdat: '2017-06-02 00:00:00', texnum: '12' },
    // Retrait et nouveau dépôt le même jour, puis un texte « déposé » qui suit
    // sans retrait : le retrait du jour ne rouvre pas un dépôt.
    { texcod: '6', oritxtcod: '24', txtoritxtdat: '2022-06-15 00:00:00', texnum: '' },
    { texcod: '7', oritxtcod: '1', txtoritxtdat: '2022-06-15 00:00:00', texnum: '665' },
    { texcod: '8', oritxtcod: '1', txtoritxtdat: '2022-07-16 00:00:00', texnum: '739' },
  ];
  const tables = t({
    loi: [{ loicod: 'L1', typloicod: 'cvn', signet: 'pjl16-523', etaloicod: '01', loient: 'Cambodge', loitit: null, loiint: null }],
    lecture: [{ lecidt: 'LE1', loicod: 'L1' }],
    lecass: [{ lecassidt: 'LA1', lecidt: 'LE1' }],
    texte: textes.map((x) => ({ ...x, lecassidt: 'LA1' })),
    oritxt: [
      { oritxtcod: '1', oriordre: '0', codass: 'S', oritxtado: 'N' },
      { oritxtcod: '4', oriordre: '0', codass: 'A', oritxtado: 'N' },
      { oritxtcod: '11', oriordre: '1', codass: 'S', oritxtado: 'O' },
      { oritxtcod: '24', oriordre: '1', codass: 'I', oritxtado: 'N' },
    ],
    ecr: [],
    auteur: [],
  });

  it('coupe au retrait, garde la transmission dans son dépôt, et lit les décisions par chambre', () => {
    const depots = depotsDeReference(tables);
    expect(depots.map((d) => [d.chambre, d.dateDepot, d.numeroTexte])).toEqual([
      ['assemblee', '2016-09-28', 4065],
      ['senat', '2017-04-27', 523],
      ['senat', '2022-06-15', 665],
    ]);
    expect(depots[2]!.textes!.map((x) => x.numero)).toEqual([665, 739]);
    expect(depots[1]!.textes).toEqual([
      { chambre: 'senat', numero: 523, date: '2017-04-27' },
      { chambre: 'assemblee', numero: 12, date: '2017-06-02' },
    ]);
    expect(depots[1]!.decisions).toEqual([{ chambre: 'senat', date: '2017-06-01' }]);
  });

  it('la nuit ne lit que les dépôts ouverts au Sénat', () => {
    expect(depotsSenat(tables, '2016-01-01').map((d) => d.dateDepot)).toEqual(['2017-04-27', '2022-06-15']);
  });
});
