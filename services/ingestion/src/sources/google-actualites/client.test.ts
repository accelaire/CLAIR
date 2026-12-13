import { describe, it, expect } from 'vitest';
import { domaineDe, lireFluxRss, urlRecherche } from './client';

const FLUX = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<item>
  <title>Budget 2027 : l&#39;Assemblée adopte la première partie - Le Média</title>
  <link>https://news.google.com/rss/articles/abc?oc=5</link>
  <pubDate>Fri, 11 Dec 2026 17:42:00 GMT</pubDate>
  <source url="https://www.LeMedia.example/">Le Média</source>
</item>
<item>
  <title><![CDATA[Sénat &amp; collectivités]]></title>
  <link>https://news.google.com/rss/articles/def</link>
  <pubDate>pas une date</pubDate>
</item>
<item>
  <title>Sans lien</title>
</item>
<item>
  <title>Lien relatif</title>
  <link>/articles/ghi</link>
</item>
</channel></rss>`;

describe('lireFluxRss', () => {
  const articles = lireFluxRss(FLUX);

  it('ne garde que les articles avec un titre et un lien absolu', () => {
    expect(articles.map((a) => a.url)).toEqual([
      'https://news.google.com/rss/articles/abc?oc=5',
      'https://news.google.com/rss/articles/def',
    ]);
  });

  it('retire le suffixe du média et décode les entités', () => {
    expect(articles[0]).toEqual({
      titre: "Budget 2027 : l'Assemblée adopte la première partie",
      media: 'Le Média',
      domaine: 'lemedia.example',
      url: 'https://news.google.com/rss/articles/abc?oc=5',
      date: '2026-12-11T17:42:00.000Z',
    });
  });

  it('lit le CDATA et laisse la date nulle quand elle est illisible', () => {
    expect(articles[1]).toMatchObject({ titre: 'Sénat & collectivités', media: null, domaine: null, date: null });
  });
});

describe('urlRecherche', () => {
  it('encode la requête et fixe la langue et le pays', () => {
    expect(urlRecherche('Sénat when:2d')).toBe(
      'https://news.google.com/rss/search?q=S%C3%A9nat%20when%3A2d&hl=fr&gl=FR&ceid=FR:fr',
    );
  });
});

describe('domaineDe', () => {
  it('garde l’hôte en minuscules, sans www.', () => {
    expect(domaineDe('https://www.Parti-Exemple.fr/actualites')).toBe('parti-exemple.fr');
    expect(domaineDe('https://actu.orange.fr')).toBe('actu.orange.fr');
  });

  it('rend null pour une URL absente ou illisible', () => {
    expect(domaineDe(undefined)).toBeNull();
    expect(domaineDe('pas une url')).toBeNull();
  });
});
