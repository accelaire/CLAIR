import { describe, expect, it } from 'vitest';
import {
  passagesPetition,
  citationRetrouvee,
  passageExact,
  legislatureAN,
  lireReponseLiens,
  nomsDUsage,
  referencesCitees,
  sessionSenat,
} from './petitions-textes-regles';

describe('referencesCitees', () => {
  it('lit les numéros de loi', () => {
    const refs = referencesCitees('Abrogeons la loi n° 2018-166 et la Loi n°2018‑771 du 5 septembre 2018.');
    expect(refs.map((r) => r.type === 'loi' && r.numero)).toEqual(['2018-166', '2018-771']);
  });

  it('lit le numéro d’une proposition ou d’un projet après son intitulé', () => {
    const refs = referencesCitees(
      'Le projet de loi n°3714 - Article 1. Retrait de la PPL n° 1133 sur les rave-parties. ' +
        'La proposition de loi visant à reconnaître une présomption de légitime défense (n°691) est dangereuse.',
    );
    expect(refs.map((r) => r.type === 'texte' && r.numero)).toEqual([3714, 1133, 691]);
  });

  it('ne franchit pas une fin de phrase pour trouver un numéro', () => {
    expect(referencesCitees('Une proposition de loi a été déposée. Voir le n° 12 de la revue.')).toEqual([]);
  });

  it('ne lit pas une année comme un numéro de PPL', () => {
    expect(referencesCitees('La PPL 2024 sur les retraites')).toEqual([]);
  });

  it('lit un signet du Sénat écrit en toutes lettres', () => {
    expect(referencesCitees('la proposition de loi PPL19-319 « diverses mesures sociales »')).toEqual([
      { type: 'signet_senat', signet: 'ppl19-319', extrait: 'PPL19-319' },
    ]);
  });

  it('lit les liens officiels sans relire leurs chiffres', () => {
    const refs = referencesCitees(
      'Voir https://www.senat.fr/leg/ppl24-768.pdf, https://www.assemblee-nationale.fr/dyn/17/textes/l17b0788_proposition-resolution ' +
        'et https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000052153461.',
    );
    expect(refs).toEqual([
      { type: 'signet_senat', signet: 'ppl24-768', extrait: 'https://www.senat.fr/leg/ppl24-768.pdf' },
      { type: 'texte', numero: 788, legislature: 17, extrait: 'https://www.assemblee-nationale.fr/dyn/17/textes/l17b0788_proposition-resolution' },
      { type: 'legifrance', cid: 'JORFTEXT000052153461', extrait: 'https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000052153461' },
    ]);
  });

  it('dédoublonne une même référence', () => {
    expect(referencesCitees('PPL n°691. Encore la PPL n°691.')).toHaveLength(1);
  });
});

describe('nomsDUsage', () => {
  it('lit les noms propres qui suivent « loi »', () => {
    expect(nomsDUsage('Non à la Loi Duplomb, ni à la loi Kasbarian-Bergé')).toEqual(['duplomb', 'kasbarian', 'berge']);
  });

  it('ignore les mots communs', () => {
    expect(nomsDUsage('la loi française et la loi du 5 mars')).toEqual([]);
  });

  it('lit les noms après une civilité ou une fonction', () => {
    expect(nomsDUsage('Non, Monsieur Duplomb ! Le sénateur Menonville et M. Fesneau')).toEqual(['duplomb', 'menonville', 'fesneau']);
  });
});

describe('citationRetrouvee', () => {
  const texte = 'Nous demandons l’abrogation immédiate de la loi Duplomb.\n\nElle réintroduit   l’acétamipride.';

  it('retrouve une citation aux apostrophes et blancs près', () => {
    expect(citationRetrouvee("l'abrogation immédiate de la loi Duplomb", texte)).toBe(true);
    expect(citationRetrouvee('Elle réintroduit l’acétamipride', texte)).toBe(true);
  });

  it('accepte des coupes marquées dans l’ordre du texte', () => {
    expect(citationRetrouvee('Nous demandons […] la loi Duplomb', texte)).toBe(true);
    expect(citationRetrouvee('la loi Duplomb ... Nous demandons', texte)).toBe(false);
  });

  it('refuse une citation reformulée ou trop courte', () => {
    expect(citationRetrouvee('Nous voulons abroger la loi Duplomb', texte)).toBe(false);
    expect(citationRetrouvee('loi Duplomb', texte)).toBe(false);
  });
});

describe('sessionSenat et legislatureAN', () => {
  it('ouvre la session le 1er octobre', () => {
    expect(sessionSenat(new Date('2025-09-30'))).toBe(2024);
    expect(sessionSenat(new Date('2025-10-01'))).toBe(2025);
  });

  it('suit les législatures', () => {
    expect(legislatureAN(new Date('2021-03-22'))).toBe(15);
    expect(legislatureAN(new Date('2023-11-07'))).toBe(16);
    expect(legislatureAN(new Date('2025-03-14'))).toBe(17);
  });
});

describe('lireReponseLiens', () => {
  const ids = new Set(['T1', 'T2']);

  it('lit un bloc JSON et écarte les identifiants inconnus ou répétés', () => {
    const brut = '```json\n{"liens":[{"id":"T2","citation":" c ","raison":"r"},{"id":"T9","citation":"c","raison":"r"},{"id":"T2","citation":"d","raison":"r"}]}\n```';
    expect(lireReponseLiens(brut, ids)).toEqual([{ id: 'T2', citation: 'c', raison: 'r' }]);
  });

  it('rend null sur une réponse illisible', () => {
    expect(lireReponseLiens('pas de json', ids)).toBeNull();
    expect(lireReponseLiens('{"autre":1}', ids)).toBeNull();
  });
});

describe('passageExact', () => {
  const texte = 'Non à la Loi Duplomb — Pour la santé, la sécurité, l’intelligence collective.\n\nJe m’oppose  donc à la Loi Duplomb.';

  it('rend le passage tel que la pétition l’écrit', () => {
    expect(passageExact("Pour la santé, la sécurité, l'intelligence collective", texte)).toBe('Pour la santé, la sécurité, l’intelligence collective');
    expect(passageExact('je m’oppose donc à la loi duplomb', texte)).toBe('Je m’oppose donc à la Loi Duplomb');
  });

  it('couvre les coupes du premier au dernier morceau', () => {
    expect(passageExact('Non à la Loi Duplomb […] l’intelligence collective', texte)).toBe('Non à la Loi Duplomb — Pour la santé, la sécurité, l’intelligence collective');
  });

  it('rend null hors du texte', () => {
    expect(passageExact('Nous voulons abroger la loi Duplomb', texte)).toBeNull();
  });

  it('garde le premier morceau quand les coupes couvrent plus de 400 caractères', () => {
    const long = `Non à la Loi Duplomb — Pour la santé.\n\n${'Un plaidoyer. '.repeat(40)}\n\nJe m’oppose donc à la Loi Duplomb.`;
    expect(passageExact('Non à la Loi Duplomb — Pour la santé. [...] Je m’oppose donc à la Loi Duplomb.', long)).toBe('Non à la Loi Duplomb — Pour la santé.');
    expect(passageExact('Non à […] Je m’oppose donc à la Loi Duplomb.', long)).toBe('Je m’oppose donc à la Loi Duplomb.');
  });
});

describe('passagesPetition', () => {
  const zucman =
    'Parce que l’injustice fiscale affaiblit notre démocratie, nous demandons la revote et l’adoption de la taxe Zucman. ' +
    'Proposée par l’économiste Gabriel Zucman, elle vise à instaurer un impôt minimal de 2 % sur le patrimoine des ultra-riches.' +
    'Aujourd’hui, les 0,01 % les plus riches paient proportionnellement moins d’impôts que la majorité des Français.\n\n' +
    'Ce que nous demandons :\n1) Le revote immédiat de la taxe Zucman à l’Assemblée et son adoption définitive par le Parlement et le Sénat.';

  it('regroupe les phrases sans dépasser la longueur voulue', () => {
    const passages = passagesPetition(zucman, 200);
    expect(passages.length).toBeGreaterThan(2);
    expect(passages.every((ps) => ps.length <= 200)).toBe(true);
    expect(passages.some((ps) => ps.includes('impôt minimal de 2 % sur le patrimoine des ultra-riches'))).toBe(true);
  });

  it('coupe une phrase collée à la suivante (« ultra-riches.Aujourd’hui »)', () => {
    expect(passagesPetition(zucman, 130).some((ps) => ps.endsWith('ultra-riches.'))).toBe(true);
  });

  it('écarte les bribes et borne le nombre de passages', () => {
    expect(passagesPetition('Signez. Partagez.')).toEqual([]);
    expect(passagesPetition(zucman, 60, 2)).toHaveLength(2);
  });
});
