import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchWikipediaBio } from './client';
import { WikimediaIndisponible } from '../wikimedia-http';

describe('fetchWikipediaBio', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const json = (corps: unknown) => new Response(JSON.stringify(corps));

  it("rend null quand aucun article ne porte le nom", async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(json(['Jeanne Dupont', []]))));
    expect(await fetchWikipediaBio('Jeanne', 'Dupont')).toBeNull();
  });

  it('rend la bio d’un article politique', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(json(['Jeanne Dupont', ['Jeanne Dupont']]))
        .mockResolvedValueOnce(
          json({ query: { pages: { '1': { title: 'Jeanne Dupont', extract: 'Jeanne Dupont est une députée française.' } } } }),
        ),
    );
    expect(await fetchWikipediaBio('Jeanne', 'Dupont')).toMatchObject({
      title: 'Jeanne Dupont',
      pageUrl: 'https://fr.wikipedia.org/wiki/Jeanne_Dupont',
    });
  });

  const article = (title: string, extract: string, plus = {}) => json({ query: { pages: { '1': { title, extract, ...plus } } } });

  it("demande l'article complet, sans `exintro` ni `exchars` que MediaWiki lit autrement", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(json(['Jeanne Dupont', ['Jeanne Dupont']]))
      .mockResolvedValueOnce(article('Jeanne Dupont', 'Jeanne Dupont est une députée.\n== Carrière ==\nMaire de Bron en 2008.'));
    vi.stubGlobal('fetch', fetch);
    expect((await fetchWikipediaBio('Jeanne', 'Dupont'))?.extract).toContain('Maire de Bron en 2008.');
    expect(String(fetch.mock.calls[1]![0])).not.toMatch(/exintro|exchars/);
  });

  it("passe la page d'homonymie et l'homonyme né une autre année", async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(json(['Jean Martin', ['Jean Martin', 'Jean Martin (1750-1835)', 'Jean Martin (homme politique)']]))
      .mockResolvedValueOnce(article('Jean Martin', 'Homme politique, sculpteur…', { pageprops: { disambiguation: '' } }))
      .mockResolvedValueOnce(article('Jean Martin (1750-1835)', 'Jean Martin, né le 3 avril 1750, est un député.'))
      .mockResolvedValueOnce(article('Jean Martin (homme politique)', 'Jean Martin, né le 10 juillet 1990, est un député.')));
    const r = await fetchWikipediaBio('Jean', 'Martin', { dateNaissance: new Date('1990-07-10T00:00:00Z') });
    expect(r?.title).toBe('Jean Martin (homme politique)');
  });

  it("lit d'abord l'article du politique, avant les noms qui commencent pareil", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(json(['Patrice Martin', ['Patrice Martin', 'Patrice Martin (sportif)', 'Patrice Martinez', 'Patrice Martinet', 'Patrice Martin (homme politique)']]))
      .mockResolvedValueOnce(article('Patrice Martin (homme politique)', 'Patrice Martin, né le 13 septembre 1963, est un homme politique.'));
    vi.stubGlobal('fetch', fetch);
    const r = await fetchWikipediaBio('Patrice', 'Martin', { dateNaissance: new Date('1963-09-13T00:00:00Z') });
    expect(r?.title).toBe('Patrice Martin (homme politique)');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('lève une erreur, au lieu de rendre null, quand Wikipédia reste en 429', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => Promise.resolve(new Response('', { status: 429, headers: { 'retry-after': '1' } }))),
    );
    const p = fetchWikipediaBio('Jeanne', 'Dupont');
    const attendu = expect(p).rejects.toBeInstanceOf(WikimediaIndisponible);
    await vi.advanceTimersByTimeAsync(10_000);
    await attendu;
  });
});
