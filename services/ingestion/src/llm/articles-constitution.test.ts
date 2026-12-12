import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import {
  ARTICLES_CONSTITUTION, articlesConstitutionCites, explicationDe, hashConstitution, libelleArticle,
} from './articles-constitution';

const md5 = (s: string) => createHash('md5').update(s, 'utf8').digest('hex');
const constitution = (num: string, alinea?: number) => ({
  debut: 0, fin: 1, type: 'article', article: 'LEGIARTI000019241062', cid: 'JORFTEXT000000571356',
  nature: 'CONSTITUTION', num, ...(alinea === undefined ? {} : { alinea }),
});
const titre = (t: string, renvois: unknown[], empreinte = md5(t)) => ({
  titre: t, renvoisLegi: { renvois, empreinteTitre: empreinte },
});

describe('table des articles de la Constitution', () => {
  it('est celle du site, sans doublon', () => {
    expect(ARTICLES_CONSTITUTION.length).toBeGreaterThanOrEqual(26);
    const cles = ARTICLES_CONSTITUTION.map((a) => `${a.numero}.${a.alinea ?? ''}`);
    expect(new Set(cles).size).toBe(cles.length);
    for (const a of ARTICLES_CONSTITUTION) {
      expect(a.objet.length).toBeGreaterThan(3);
      expect(a.explication.length).toBeGreaterThan(40);
    }
  });

  it("prend l'alinéa expliqué, sinon l'article", () => {
    expect(explicationDe('49', 3)?.objet).toBe('Le « 49.3 »');
    expect(explicationDe('49')?.alinea).toBeUndefined();
    expect(explicationDe('47-1', 2)?.numero).toBe('47-1');
    expect(explicationDe('45')).toBeUndefined();
  });
});

describe('articlesConstitutionCites', () => {
  it('retient les articles de la Constitution cités, dans leur ordre, sans doublon', () => {
    const cites = articlesConstitutionCites([
      titre('motion de censure (article 49, alinéa 3, de la Constitution)', [constitution('49', 3)]),
      titre('proposition de résolution (article 34-1 de la Constitution)', [constitution('34-1')]),
      titre('autre motion (article 49, alinéa 3, de la Constitution)', [constitution('49', 3)]),
    ]);
    expect(cites.map(libelleArticle)).toEqual(['Article 34-1', 'Article 49, alinéa 3']);
  });

  it("ignore les autres textes, les articles non expliqués et les titres changés depuis le calcul", () => {
    const code = { ...constitution('L121-1'), nature: 'CODE', cid: 'LEGITEXT000006069565' };
    expect(articlesConstitutionCites([
      titre("l'article L. 121-1 du code de la consommation", [code]),
      titre("l'article 45 de la Constitution", [constitution('45')]),
      titre('titre réécrit', [constitution('34-1')], md5('ancien titre')),
      titre('la Constitution', [{ ...constitution('1'), type: 'texte', num: undefined }]),
      { titre: 'sans renvois', renvoisLegi: null },
    ])).toEqual([]);
  });
});

describe('hashConstitution', () => {
  it("n'ajoute rien sans article cité, pour ne pas régénérer les autres résumés", () => {
    expect(hashConstitution([])).toEqual([]);
  });

  it("dépend de l'explication : la corriger régénère les résumés qui s'en servent", () => {
    const a = explicationDe('34-1')!;
    expect(hashConstitution([a])).not.toEqual(hashConstitution([{ ...a, explication: `${a.explication} Corrigé.` }]));
  });
});
