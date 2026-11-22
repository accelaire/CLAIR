import { describe, it, expect } from 'vitest';
import { decoderEntites, estHtml, htmlVersTexte, texteSource } from './html-texte';

describe('decoderEntites', () => {
  it('décode en une seule passe : &amp;lt; reste &lt;', () => {
    expect(decoderEntites('a &amp;lt; b')).toBe('a &lt; b');
  });

  it('décode les entités numériques décimales et hexadécimales', () => {
    expect(decoderEntites('&#8364; &#339;uvre &#x20ac; &#X153; &#39;')).toBe("€ œuvre € œ '");
  });

  it('décode les entités nommées courantes, y compris accentuées', () => {
    expect(decoderEntites('&eacute;t&eacute; &agrave; 5&percnt; &laquo;&nbsp;oui&nbsp;&raquo;')).toBe(
      'été à 5% « oui »',
    );
  });

  it('laisse une entité inconnue ou hors Unicode telle quelle', () => {
    expect(decoderEntites('&inconnue; &#0; &#x110000;')).toBe('&inconnue; &#0; &#x110000;');
  });
});

describe('estHtml', () => {
  it('reconnaît une balise, pas un signe inférieur', () => {
    expect(estHtml('<p>texte</p>')).toBe(true);
    expect(estHtml('taux < 5 % et > 2 %')).toBe(false);
  });
});

describe('htmlVersTexte', () => {
  it("fait des paragraphes avec les blocs et ignore les sauts de ligne du HTML", () => {
    expect(htmlVersTexte('<p>Premier\nparagraphe.</p><p>Second.</p>')).toBe('Premier paragraphe.\n\nSecond.');
  });

  it("garde l'échange d'une QG de l'AN lisible, orateur par orateur", () => {
    const html =
      '</p><p align="CENTER"> SOUTIEN À L\'UKRAINE <a name=PG14></a> </p><br><strong>Mme la présidente . </strong>' +
      'La parole est à Mme Josy Poueyto.<br><br><strong>Mme Josy Poueyto . </strong>Le 24 février… <i>(Applaudissements</i> sur les bancs.)';
    expect(htmlVersTexte(html)).toBe(
      "SOUTIEN À L'UKRAINE\n\nMme la présidente . La parole est à Mme Josy Poueyto.\n\nMme Josy Poueyto . Le 24 février… (Applaudissements sur les bancs.)",
    );
  });

  it('sépare les cellules par « | » et les lignes de tableau par un saut de ligne', () => {
    const html = '<table><tr><th>Année</th><th>Montant</th></tr><tr><td>2024</td><td>1&#160;200 &#8364;</td></tr></table>';
    expect(htmlVersTexte(html)).toBe('Année | Montant\n2024 | 1 200 €');
  });

  it("décode les entités après avoir retiré les balises : un &lt; publié n'ouvre pas de balise", () => {
    expect(htmlVersTexte('<p>si x &lt;b&gt; y</p>')).toBe('si x <b> y');
  });

  it('rend null pour un fragment vide', () => {
    expect(htmlVersTexte('<p> </p><br>')).toBeNull();
  });
});

describe('texteSource', () => {
  it('garde les paragraphes d’un texte brut (Sénat)', () => {
    expect(texteSource('M. X attire l&#39;attention.\n\nIl demande…  ')).toBe("M. X attire l'attention.\n\nIl demande…");
  });

  it('réduit le HTML', () => {
    expect(texteSource('<div><p>Réponse.</p></div>')).toBe('Réponse.');
  });

  it('rend null pour une valeur absente', () => {
    expect(texteSource(null)).toBeNull();
    expect(texteSource('')).toBeNull();
  });
});
