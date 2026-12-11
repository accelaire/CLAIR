import { describe, expect, it } from 'vitest';
import { ARTICLES_CONSTITUTION, ancreArticleConstitution, articleConstitution, libelleArticle } from './constitution';
import { ficheDuRenvoi, segmenterTitre, type RenvoiTitre } from './renvois-titre';

const CONSTITUTION = 'JORFTEXT000000571356';

function renvoi(titre: string, passage: string, r: Partial<RenvoiTitre> = {}): RenvoiTitre {
  const debut = titre.indexOf(passage);
  return {
    debut, fin: debut + passage.length, type: 'article', article: 'LEGIARTI000019241062', texte: CONSTITUTION,
    nature: 'CONSTITUTION', url: 'https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000019241062/2024-12-04',
    numero: '49', alinea: 3, intitule: 'Constitution du 4 octobre 1958', ...r,
  };
}

describe('segmenterTitre', () => {
  it('isole la référence, garde le reste du titre tel quel', () => {
    const titre = "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par M. X.";
    const segments = segmenterTitre(titre, [renvoi(titre, 'article 49, alinéa 3, de la Constitution')]);
    expect(segments.map((s) => s.texte)).toEqual([
      "la motion de censure déposée en application de l'", 'article 49, alinéa 3, de la Constitution', ' par M. X.',
    ]);
    expect(segments.map((s) => s.texte).join('')).toBe(titre);
    expect(segments[1]!.renvois).toHaveLength(1);
  });

  it("réunit les articles d'une énumération en un seul passage", () => {
    const titre = 'les collectivités régies par les articles 73 et 74 de la Constitution.';
    const segments = segmenterTitre(titre, [
      renvoi(titre, 'articles 73', { numero: '73', alinea: null }),
      renvoi(titre, '74', { numero: '74', alinea: null }),
    ]);
    expect(segments.map((s) => s.texte)).toEqual(['les collectivités régies par les ', 'articles 73 et 74', ' de la Constitution.']);
    expect(segments[1]!.renvois?.map((r) => r.numero)).toEqual(['73', '74']);
  });

  it('ne réunit pas deux références séparées par du texte, ni deux textes différents', () => {
    const titre = "l'article 49, alinéa 3, de la Constitution et l'article 13 de la loi n° 2019-816 du 2 août 2019";
    const segments = segmenterTitre(titre, [
      renvoi(titre, 'article 49, alinéa 3, de la Constitution'),
      renvoi(titre, 'article 13 de la loi n° 2019-816 du 2 août 2019', { texte: 'JORFTEXT000038872957', nature: 'LOI', numero: '13', alinea: null }),
    ]);
    expect(segments.filter((s) => s.renvois)).toHaveLength(2);
  });

  it('ignore un renvoi hors du titre ou qui en chevauche un autre', () => {
    const titre = "l'article 49, alinéa 3, de la Constitution";
    const bon = renvoi(titre, 'article 49, alinéa 3, de la Constitution');
    const segments = segmenterTitre(titre, [bon, { ...bon, debut: 10, fin: 20 }, { ...bon, debut: 0, fin: 999 }]);
    expect(segments.filter((s) => s.renvois)).toHaveLength(1);
    expect(segments.map((s) => s.texte).join('')).toBe(titre);
  });
});

describe('ficheDuRenvoi', () => {
  it("article de la Constitution : libellé et explication de l'alinéa", () => {
    const fiche = ficheDuRenvoi(renvoi('x article 49, alinéa 3, de la Constitution', 'article 49, alinéa 3, de la Constitution'));
    expect(fiche.titre).toBe('Article 49, alinéa 3, de la Constitution');
    expect(fiche.constitution?.objet).toBe('Le « 49.3 »');
  });

  it("alinéa sans explication propre : celle de l'article", () => {
    expect(articleConstitution('13', 5)?.objet).toBe('Les nominations du Président de la République');
    expect(articleConstitution('47-1', 2)?.objet).toBe('Le vote du budget de la Sécurité sociale');
    expect(articleConstitution('3', null)).toBeNull();
  });

  it("article d'une loi : libellé avec l'intitulé, sans explication", () => {
    const titre = "l'article 13 de la loi n° 2019-816 du 2 août 2019";
    const fiche = ficheDuRenvoi(renvoi(titre, 'article 13 de la loi n° 2019-816 du 2 août 2019', {
      texte: 'JORFTEXT000038872957', nature: 'LOI', numero: '13', alinea: null,
      intitule: 'Loi n° 2019-816 du 2 août 2019 relative aux compétences de la Collectivité européenne d’Alsace',
    }));
    expect(fiche.titre).toBe('Article 13 · Loi n° 2019-816 du 2 août 2019 relative aux compétences de la Collectivité européenne d’Alsace');
    expect(fiche.constitution).toBeNull();
  });

  it('texte cité en entier : son intitulé', () => {
    const titre = 'ratifiant l’ordonnance n° 2021-1605 du 8 décembre 2021';
    const fiche = ficheDuRenvoi(renvoi(titre, 'ordonnance n° 2021-1605 du 8 décembre 2021', {
      type: 'texte', article: null, texte: 'JORFTEXT000044464590', nature: 'ORDONNANCE', numero: null, alinea: null,
      intitule: 'Ordonnance n° 2021-1605 du 8 décembre 2021 étendant et adaptant…',
    }));
    expect(fiche.titre).toBe('Ordonnance n° 2021-1605 du 8 décembre 2021 étendant et adaptant…');
  });
});

describe('ARTICLES_CONSTITUTION', () => {
  it('une explication par article ou alinéa, ancres uniques, libellés', () => {
    const ancres = ARTICLES_CONSTITUTION.map(ancreArticleConstitution);
    expect(new Set(ancres).size).toBe(ancres.length);
    expect(ancreArticleConstitution({ numero: '49', alinea: 3 })).toBe('constitution-49-alinea-3');
    expect(libelleArticle('1')).toBe('Article 1er');
    // Pas de tiret cadratin dans les textes publics.
    expect(ARTICLES_CONSTITUTION.some((a) => /—/.test(a.explication + a.objet))).toBe(false);
  });
});
