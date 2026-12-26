import { describe, expect, it } from 'vitest';
import { grouperParFiche, misEnAvant, rassembler, type AmendementDuPassage, type Ligne } from './passages';

const amendement = (id: string, groupe: string | null, chambre = 'assemblee'): AmendementDuPassage => ({
  id, uid: id, numero: id, chambre, sort: null, dateDepot: new Date('2025-10-20'), auteurLibelle: null, groupe, dossier: null,
});
const ligne = (fiche: string, passage: string, a: AmendementDuPassage, organisationId = `org-${fiche}`, theme: string | null = `theme-${fiche}`): Ligne => ({ fiche, organisationId, theme, passage, amendement: a });

describe('un passage par activité déclarée', () => {
  it('ne compte que les amendements qui contiennent le passage affiché', () => {
    const [p] = grouperParFiche([
      ligne('f', 'reconstituer leur cheptel en deux ans', amendement('1', 'DR')),
      ligne('f', 'Reconstituer leur  cheptel en deux ans', amendement('2', 'EPR')),
      ligne('f', 'une tout autre demande de la même fiche', amendement('3', 'SOC')),
    ]);
    expect(p).toMatchObject({ groupes: ['assemblee:DR', 'assemblee:EPR'] });
    expect(p!.amendements.map((a) => a.uid)).toEqual(['1', '2']);
  });

  it('un passage plus long contient le plus court, jamais l’inverse', () => {
    const [p] = grouperParFiche([
      ligne('f', 'délai laissé pour reconstituer leur cheptel', amendement('1', 'DR')),
      ligne('f', 'reconstituer leur cheptel', amendement('2', 'EPR')),
    ]);
    expect(p!.passage).toBe('reconstituer leur cheptel');
    expect(p!.amendements).toHaveLength(2);
  });

  it('un amendement ne compte qu’une fois, les non-inscrits ne sont pas un groupe', () => {
    const [p] = grouperParFiche([ligne('f', 'x', amendement('1', 'NI')), ligne('f', 'x', amendement('1', 'NI')), ligne('f', 'x', amendement('2', null))]);
    expect(p).toMatchObject({ groupes: [] });
    expect(p!.amendements).toHaveLength(2);
  });

  it('un même sigle dans les deux chambres fait deux groupes', () => {
    expect(grouperParFiche([ligne('f', 'x', amendement('1', 'LR')), ligne('f', 'x', amendement('2', 'LR', 'senat'))])[0]!.groupes).toEqual(['assemblee:LR', 'senat:LR']);
  });
});

describe('rassembler', () => {
  it('nomme les autres organisations au lieu de répéter le passage, sans se nommer soi-même', () => {
    const [a1, a2] = [amendement('1', 'DR'), amendement('2', 'EPR')];
    const passages = rassembler(grouperParFiche([
      ligne('a', 'même demande ici', a1), ligne('a', 'même demande ici', a2),
      ligne('b', 'même demande', a1), ligne('c', 'demande', a2, 'org-a'), ligne('d', 'autre', amendement('3', 'SOC')),
    ]));
    expect(passages.map((p) => [p.fiche, p.aussi.map((o) => o.organisationId)])).toEqual([['a', ['org-b']], ['d', []]]);
  });
});

describe('mis en avant', () => {
  it('le plus de groupes d’abord, un par organisation et par domaine', () => {
    const passages = rassembler(grouperParFiche([
      ligne('peu', 'p1', amendement('1', 'DR'), 'o1', 'Santé'),
      ligne('trois', 'p2', amendement('2', 'DR'), 'o2', 'Santé'), ligne('trois', 'p2', amendement('3', 'SOC'), 'o2', 'Santé'), ligne('trois', 'p2', amendement('4', 'RN'), 'o2', 'Santé'),
      ligne('deux', 'p3', amendement('5', 'DR'), 'o2', 'Energie'), ligne('deux', 'p3', amendement('6', 'SOC'), 'o2', 'Energie'),
      ligne('sans', 'p4', amendement('7', 'DR'), 'o4', null),
      ligne('un', 'p5', amendement('8', 'DR'), 'o5', 'Justice'),
    ]));
    expect(misEnAvant(passages, 5).map((p) => p.fiche)).toEqual(['trois', 'un']);
    expect(misEnAvant(passages, 1)).toHaveLength(1);
  });
});
