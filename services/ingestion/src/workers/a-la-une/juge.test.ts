import { describe, it, expect } from 'vitest';
import { assemblerCandidats, lireReponseJuge, promptJuge, soumettreAuJuge, type FicheCandidat } from './juge';

const fiche = (cle: string, autres: Partial<FicheCandidat> = {}): FicheCandidat => ({
  cle, intitule: `Texte ${cle}`, similarite: null, titresOfficiels: [], auteurs: [], depot: null, etat: null, resume: null, duMoment: [], ...autres,
});

describe('assemblerCandidats', () => {
  const sim: Record<string, number> = { a: 0.9, b: 0.85, c: 0.8, d: 0.7 };
  const similariteDe = (cle: string) => sim[cle] ?? null;

  it('garde tous les textes du moment, puis complète par les voisins, la liste du centre d’abord', () => {
    const r = assemblerCandidats(
      [[{ cle: 'a', similarite: 0.9 }, { cle: 'b', similarite: 0.85 }], [{ cle: 'd', similarite: 0.7 }]],
      ['m1', 'b'],
      similariteDe,
      4,
    );
    expect(r.map((c) => c.cle)).toEqual(['a', 'b', 'd', 'm1']);
    // Plus de place : les textes du moment passent avant les voisins.
    expect(assemblerCandidats([[{ cle: 'a', similarite: 0.9 }]], ['m1', 'm2'], similariteDe, 2).map((c) => c.cle)).toEqual(['m1', 'm2']);
  });

  it('trie par similarité décroissante, les textes sans similarité en dernier, puis par clé', () => {
    const r = assemblerCandidats([[{ cle: 'c', similarite: 0.8 }, { cle: 'a', similarite: 0.9 }]], ['z', 'y'], similariteDe, 10);
    expect(r).toEqual([
      { cle: 'a', similarite: 0.9 },
      { cle: 'c', similarite: 0.8 },
      { cle: 'y', similarite: null },
      { cle: 'z', similarite: null },
    ]);
  });

  it('ne dépasse pas le maximum', () => {
    const voisins = ['a', 'b', 'c', 'd'].map((cle) => ({ cle, similarite: sim[cle]! }));
    expect(assemblerCandidats([voisins], [], similariteDe, 2).map((c) => c.cle)).toEqual(['a', 'b']);
  });
});

describe('lireReponseJuge', () => {
  it('lit les choix, « aucun » et ignore les identifiants hors liste', () => {
    const brut = '```json\n{"choix":{"1":"T2","2":"aucun","3":"T9","4":"[T1]","5":"Aucun "}}\n```';
    expect(lireReponseJuge(brut, 6, 3)).toEqual([1, null, undefined, 0, null, undefined]);
  });

  it('rend des choix indéfinis sur une réponse illisible', () => {
    expect(lireReponseJuge('pas de JSON', 2, 3)).toEqual([undefined, undefined]);
    expect(lireReponseJuge('{"choix":["T1"]}', 1, 3)).toEqual([undefined]);
    expect(lireReponseJuge('{"autre":{}}', 1, 3)).toEqual([undefined]);
  });

  it('refuse T0 et les valeurs qui ne sont pas des chaînes', () => {
    expect(lireReponseJuge('{"choix":{"1":"T0","2":1,"3":null}}', 3, 3)).toEqual([undefined, undefined, undefined]);
  });
});

describe('promptJuge', () => {
  const p = promptJuge(
    'presse',
    [{ texte: 'Budget : nouveau 49.3 à l’Assemblée', media: 'Le Monde' }, { texte: 'Le Sénat américain adopte une loi' }],
    [
      fiche('sujet:plf-2027', {
        intitule: 'Budget de l’État pour 2027',
        titresOfficiels: ['Projet de loi de finances pour 2027', 'Budget de l’État pour 2027'],
        auteurs: ['A', 'B', 'C', 'D', 'E'],
        depot: '2026-10-01',
        etat: 'en_cours',
        resume: 'x'.repeat(300),
        duMoment: ['11/12 Engagement de la responsabilité du Gouvernement', '10/12 vote : première partie', '09/12 en séance', '08/12 de trop'],
      }),
      fiche('dossier:X'),
    ],
    new Date('2026-12-13T10:00:00Z'),
  );

  it('numérote les titres et les candidats', () => {
    expect(p).toContain('1. Budget : nouveau 49.3 à l’Assemblée [Le Monde]\n2. Le Sénat américain adopte une loi\n');
    expect(p).toContain('[T1] Budget de l’État pour 2027');
    expect(p).toContain('[T2] Texte dossier:X');
    expect(p).toContain('Nous sommes le 13 décembre 2026.');
  });

  it('borne la fiche : intitulés différents du titre, 4 auteurs, résumé coupé, 3 événements', () => {
    expect(p).toContain('Intitulé officiel : Projet de loi de finances pour 2027');
    expect(p).not.toContain('Intitulé officiel : Budget de l’État pour 2027');
    expect(p).toContain('Auteurs : A, B, C, D…');
    expect(p).toContain(`Résumé : ${'x'.repeat(220)}…`);
    expect(p).toContain('Au Parlement ces jours-ci : 11/12 Engagement');
    expect(p).not.toContain('de trop');
  });
});

describe('soumettreAuJuge', () => {
  it("soumet toute histoire reprise par deux médias, même loin de tout texte", () => {
    expect(soumettreAuJuge(2, 0.7)).toBe(true);
  });
  it('soumet un article isolé proche d’un texte', () => {
    expect(soumettreAuJuge(1, 0.85)).toBe(true);
    expect(soumettreAuJuge(1, 0.91)).toBe(true);
  });
  it('laisse hors du juge un article isolé loin de tout texte, ou sans voisin', () => {
    expect(soumettreAuJuge(1, 0.849)).toBe(false);
    expect(soumettreAuJuge(1, null)).toBe(false);
  });
});
