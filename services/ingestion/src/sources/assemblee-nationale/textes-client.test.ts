import { describe, it, expect } from 'vitest';
import {
  parseArticles,
  articleKeyFromLibelle,
  articleKeyFromArticleVise,
  texteUrl,
  pageDUnAutreTexte,
} from './textes-client';

// Reproduit les pièges réels de la page AN : feuille de style qui déclare la
// classe des articles, libellé réparti sur plusieurs lignes, image base64 dans
// le corps, et références légales découpées par des <span>.
const HTML = `
<html><head><style>
  .assnat9ArticleNum0 { font-weight:bold }
  .assnat9ArticleNum { font-weight:bold }
</style></head><body>
<p class="assnat9ArticleNum">
    Article 1er
</p>
<p class="assnatLoiTexte">Le code est ainsi modifi&eacute;&nbsp;:</p>
<p class="assnat9ArticleNum">
    Article 15
</p>
<p class="assnatLoiTexte">
  <span style="z-index:78"><img src="data:image/png;base64,iVBORw0KGgoAAAAN"></span>
  <span>Art.</span><span> L.</span><span> 1111</span><span>&#8209;</span><span>12</span><span>&#8209;</span><span>13.</span>
  &#8211; Une commission de contr&ocirc;le et d&rsquo;&eacute;valuation assure&nbsp;:
</p>
<p class="assnatLoiTexte">&laquo;&#160;1&deg; Le contr&ocirc;le a posteriori.&#160;&raquo;</p>
<p class="assnat9ArticleNum" style="page-break-after:avoid">
    Article 4 bis (nouveau)
</p>
<p class="assnatLoiTexte">Dispositions transitoires.</p>
</body></html>`;

describe('parseArticles', () => {
  const articles = parseArticles(HTML);

  it("ignore la feuille de style et n'extrait que les vrais articles", () => {
    expect(articles.map((a) => a.libelle)).toEqual([
      'Article 1er',
      'Article 15',
      'Article 4 bis (nouveau)',
    ]);
  });

  it('normalise le numéro sur la forme utilisée par article_vise', () => {
    expect(articles.map((a) => a.numero)).toEqual(['PREMIER', '15', '4 BIS']);
  });

  it('numérote les articles dans leur ordre d’apparition', () => {
    expect(articles.map((a) => a.ordre)).toEqual([1, 2, 3]);
  });

  it('retire les images base64 du contenu', () => {
    expect(articles.some((a) => a.contenu.includes('base64'))).toBe(false);
  });

  it('ne coupe pas les références légales enrobées de <span>', () => {
    const art15 = articles.find((a) => a.numero === '15')!;
    expect(art15.contenu).toContain('Art. L. 1111‑12‑13.');
  });

  it('décode les entités nommées et numériques', () => {
    const art15 = articles.find((a) => a.numero === '15')!;
    expect(art15.contenu).toContain('contrôle et d’évaluation');
    expect(art15.contenu).toContain('« 1° Le contrôle a posteriori. »');
  });

  it("borne le contenu d'un article au libellé suivant", () => {
    const art1 = articles.find((a) => a.numero === 'PREMIER')!;
    expect(art1.contenu).toBe('Le code est ainsi modifié :');
  });

  it('ne rend aucun article sur une page sans marqueur', () => {
    expect(parseArticles('<html><body><p>rien</p></body></html>')).toEqual([]);
  });
});

describe('parseArticles, gabarits imbriqués', () => {
  const contenus = (html: string) => parseArticles(html).map((a) => [a.numero, a.contenu]);

  // PIONANR5L16B0647 : chaque marqueur et chaque paragraphe dans ses propres
  // <div>, les notes de bas de page après le dispositif.
  it('lit les articles quand marqueurs et paragraphes sont enrobés de <div>', () => {
    const html = `<body><div class="assnatSection2">
      <p class="assnatLoiTexte">L’article 1er ajoute…</p>
      <div>
        <div><p class="assnat9ArticleNum"><a>Article 1<span>er</span></a></p></div>
        <span></span>
        <div><p class="assnatLoiTexte">Premier alinéa.</p></div>
        <div><p class="assnatLoiTexte">Second alinéa.</p></div>
        <div><p class="assnat9ArticleNum">Article 2</p></div>
        <div><p class="assnatLoiTexte">Gage.</p></div>
      </div>
      <p>([1]) https://exemple.fr/note</p>
    </div></body>`;
    expect(contenus(html)).toEqual([
      ['PREMIER', 'Premier alinéa.\nSecond alinéa.'],
      ['2', 'Gage.'],
    ]);
  });

  // PIONANR5L16B0841 : un seul article, seul dans son <div>.
  it('lit un article unique enrobé seul dans son <div>', () => {
    const html = `<body><div class="assnatSection2"><div>
      <div><p class="assnat9ArticleNum">Article unique</p></div>
      <div><p class="assnatLoiTexte">Le texte.</p></div>
    </div><p>Liste des cosignataires</p></div></body>`;
    expect(contenus(html)).toEqual([['UNIQUE', 'Le texte.']]);
  });

  // PRJLANR5L17B2247 : articles des deux parties d'une loi de finances dans deux
  // sections, états législatifs annexés dans une troisième.
  it("ne franchit pas une frontière de section et ignore les sections sans article", () => {
    const html = `<body>
      <div class="assnatSection2"><p class="assnat9ArticleNum">Article 1er</p><p>Première partie.</p></div>
      <div class="assnatSection3"><p>SECONDE PARTIE</p><p class="assnat9ArticleNum">Article 2</p><p>Seconde partie.</p></div>
      <div class="assnatSection4"><p>ÉTATS LÉGISLATIFS ANNEXÉS</p></div>
    </body>`;
    expect(contenus(html)).toEqual([
      ['PREMIER', 'Première partie.'],
      ['2', 'Seconde partie.'],
    ]);
  });
});

describe('articleKeyFromLibelle', () => {
  it.each([
    ['Article 1er', 'PREMIER'],
    ['Article premier', 'PREMIER'],
    ['Article 15', '15'],
    ['Article unique', 'UNIQUE'],
    ['Article 4 bis', '4 BIS'],
    ['Article 1er A (nouveau)', 'PREMIER A'],
  ])('%s → %s', (libelle, attendu) => {
    expect(articleKeyFromLibelle(libelle)).toBe(attendu);
  });
});

describe('articleKeyFromArticleVise', () => {
  it('lit un article visé simple', () => {
    expect(articleKeyFromArticleVise('ART. 15')).toEqual({ key: '15', apres: false });
  });

  it('lit « ART. PREMIER », la forme la plus fréquente en base', () => {
    expect(articleKeyFromArticleVise('ART. PREMIER')).toEqual({ key: 'PREMIER', apres: false });
  });

  it('distingue un amendement portant article additionnel', () => {
    expect(articleKeyFromArticleVise('APRÈS ART. 3')).toEqual({ key: '3', apres: true });
  });

  it('rejette ce qui ne vise pas un article', () => {
    expect(articleKeyFromArticleVise('TITRE')).toBeNull();
  });

  it('se raccorde à la clé issue du libellé', () => {
    expect(articleKeyFromArticleVise('ART. PREMIER')!.key).toBe(articleKeyFromLibelle('Article 1er'));
  });
});

describe('pageDUnAutreTexte', () => {
  const page = (couverture: string) =>
    `<html><head><style>.assnat9ArticleNum0 { }</style></head><body>${couverture}
     <p class="assnat9ArticleNum">Article 1er</p><p>Le projet de loi de finances est modifié.</p></body></html>`;

  it("écarte un projet de loi servi sous la référence d'une proposition", () => {
    const html = page('<p>PROJET DE LOI</p><p>MODIFIÉ PAR LE SÉNAT, relatif à la protection des enfants</p>');
    expect(pageDUnAutreTexte('PIONANR5L17B3430', html)).toBe(true);
    expect(pageDUnAutreTexte('PRJLANR5L17B3430', html)).toBe(false);
  });

  it('accepte une proposition, même quand la couverture coupe le mot', () => {
    expect(pageDUnAutreTexte('PIONANR5L15B1394', page('<p>pro</p><p>POSITION DE LOI ORGANIQUE</p>'))).toBe(false);
    expect(pageDUnAutreTexte('PNREANR5L17B0001', page('<p>PROPOSITION DE RÉSOLUTION EUROPÉENNE</p>'))).toBe(false);
  });

  it("ne lit pas la nature dans les articles, et n'écarte rien sans couverture lisible", () => {
    expect(pageDUnAutreTexte('PIONANR5L17B0001', page(''))).toBe(false);
  });
});

describe('texteUrl', () => {
  it('indexe la page par le texteRef stocké sur les amendements', () => {
    expect(texteUrl('PIONANR5L17BTC1364')).toBe(
      'https://www.assemblee-nationale.fr/dyn/opendata/PIONANR5L17BTC1364.html'
    );
  });
});
