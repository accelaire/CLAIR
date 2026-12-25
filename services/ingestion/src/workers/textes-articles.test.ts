import { EventEmitter } from 'events';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Une page de l'AN sans article (budget, page d'un autre texte) est redemandée
// chaque nuit, mais ne doit être retéléchargée que si elle a changé. Le vrai
// client tourne ici face à un faux serveur qui suit les règles relevées sur le
// CDN de l'AN : 304 si la page n'est pas plus récente que la date envoyée.
const { base, serveur } = vi.hoisted(() => ({
  base: {
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
    amendement: { groupBy: vi.fn() },
    texteArticle: { groupBy: vi.fn() },
    sourceState: { findUnique: vi.fn(), upsert: vi.fn() },
  },
  serveur: {
    pages: new Map<string, { modifieLe?: string; html: string } | 'coupure' | 404>(),
    demandes: [] as { ref: string; siModifieDepuis?: string; statut: number | 'coupure' }[],
  },
}));
vi.mock('@prisma/client', async (importActual) => ({
  ...(await importActual<typeof import('@prisma/client')>()),
  PrismaClient: vi.fn(() => base),
}));
vi.mock('https', () => ({
  get: (url: string, options: { headers: Record<string, string> }, repondre: (res: EventEmitter) => void) => {
    const ref = url.match(/([^/]+)\.html$/)![1]!;
    const siModifieDepuis = options.headers['If-Modified-Since'];
    const page = serveur.pages.get(ref) ?? 404;
    const req = new EventEmitter();
    queueMicrotask(() => {
      if (page === 'coupure') {
        serveur.demandes.push({ ref, siModifieDepuis, statut: 'coupure' });
        req.emit('error', new Error('aborted'));
        return;
      }
      const inchangee =
        page !== 404 && siModifieDepuis && page.modifieLe && Date.parse(page.modifieLe) <= Date.parse(siModifieDepuis);
      const statusCode = page === 404 ? 404 : inchangee ? 304 : 200;
      serveur.demandes.push({ ref, siModifieDepuis, statut: statusCode });
      const res = Object.assign(new EventEmitter(), {
        statusCode,
        headers: page === 404 ? {} : { 'last-modified': page.modifieLe },
      });
      repondre(res);
      if (statusCode === 200) res.emit('data', Buffer.from((page as { html: string }).html));
      res.emit('end');
    });
    return req;
  },
}));

import { EMPREINTE_LECTEUR } from '../sources/assemblee-nationale/textes-client';
import { syncTextesArticles, type TextesArticlesSyncOptions } from './textes-articles';

const ANCIENNE = 'Wed, 27 Sep 2023 12:55:32 GMT';
const PLUS_ANCIENNE = 'Mon, 04 Sep 2023 08:00:00 GMT';
const NOUVELLE = 'Tue, 05 Nov 2024 10:00:00 GMT';
const BUDGET = '<p>PROJET DE LOI de finances</p><table><tr><td>État A</td></tr></table>';
const LISIBLE = '<p>PROJET DE LOI</p><p class="assnat9ArticleNum">Article 1er</p><p>Le code est modifié.</p>';

let etat: { metadata: unknown } | null;
const ecrits: unknown[] = [];

/** Une nuit : rend le compte rendu et les demandes faites à l'AN. */
async function nuit(options: TextesArticlesSyncOptions = {}) {
  serveur.demandes.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  const passe = syncTextesArticles(options);
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  return { resultat: await passe, statuts: serveur.demandes.map((d) => d.statut) };
}

beforeEach(() => {
  etat = null;
  ecrits.length = 0;
  serveur.pages.clear();
  base.$queryRaw.mockImplementation(async () =>
    [...serveur.pages.keys()].map((texte_ref) => ({ texte_ref, legislature: 17, dossier_id: null })),
  );
  base.amendement.groupBy.mockResolvedValue([]);
  base.texteArticle.groupBy.mockResolvedValue([]);
  base.sourceState.findUnique.mockImplementation(async () => etat);
  base.sourceState.upsert.mockReset();
  base.sourceState.upsert.mockImplementation(async ({ update }: { update: { metadata: unknown } }) => {
    etat = { metadata: structuredClone(update.metadata) };
  });
  base.$transaction.mockImplementation(async (passe: (tx: unknown) => unknown) =>
    passe({
      texteArticle: {
        findMany: async () => [],
        createMany: async ({ data }: { data: unknown[] }) => ecrits.push(...data),
      },
    }),
  );
});

describe('textes sans article, nuit après nuit', () => {
  it('ne retélécharge pas une page inchangée, et rend le même compte', async () => {
    serveur.pages.set('PRJLANR5L16B1680', { modifieLe: ANCIENNE, html: BUDGET });
    // Sous une référence de proposition, l'AN sert un projet de loi.
    serveur.pages.set('PIONANR5L17B3430', { modifieLe: ANCIENNE, html: LISIBLE });

    const premiere = await nuit();
    const seconde = await nuit();

    expect(premiere.statuts).toEqual([200, 200]);
    expect(seconde.statuts).toEqual([304, 304]);
    expect(seconde.resultat).toEqual({ ...premiere.resultat, pagesInchangees: 2 });
    expect(seconde.resultat).toMatchObject({ textesGabaritInconnu: 1, textesNonServis: 1 });
    expect(ecrits).toEqual([]);
  });

  it('ingère la page le jour où l’AN la modifie, puis l’oublie', async () => {
    serveur.pages.set('PRJLANR5L16B1680', { modifieLe: ANCIENNE, html: BUDGET });
    await nuit();
    serveur.pages.set('PRJLANR5L16B1680', { modifieLe: NOUVELLE, html: LISIBLE });

    const { statuts, resultat } = await nuit();

    expect(statuts).toEqual([200]);
    expect(resultat).toMatchObject({ textesTraites: 1, articlesEcrits: 1 });
    expect(ecrits).toHaveLength(1);
    expect(etat?.metadata).toMatchObject({ pages: {} });
  });

  it('retélécharge une page remplacée par une version plus ancienne', async () => {
    serveur.pages.set('PRJLANR5L16B1680', { modifieLe: ANCIENNE, html: BUDGET });
    await nuit();
    serveur.pages.set('PRJLANR5L16B1680', { modifieLe: PLUS_ANCIENNE, html: LISIBLE });

    const { statuts, resultat } = await nuit();

    expect(statuts).toEqual([304, 200]);
    expect(resultat.articlesEcrits).toBe(1);
  });

  it('relit en entier une page récente, ou sans date', async () => {
    serveur.pages.set('PIONANR5L17B3579', { modifieLe: new Date(Date.now() - 86_400_000).toUTCString(), html: BUDGET });
    serveur.pages.set('PRJLANR5L17B0001', { html: BUDGET });
    await nuit();

    expect((await nuit()).statuts).toEqual([200, 200]);
  });

  it('redemande la page après une coupure ou une absence', async () => {
    serveur.pages.set('PRJLANR5L16B1680', 'coupure');
    serveur.pages.set('PRJLANR5L16B0017', 404);
    expect((await nuit()).resultat.textesNonServis).toBe(2);
    serveur.pages.set('PRJLANR5L16B1680', { modifieLe: ANCIENNE, html: LISIBLE });
    serveur.pages.set('PRJLANR5L16B0017', { modifieLe: ANCIENNE, html: LISIBLE });

    expect((await nuit()).resultat).toMatchObject({ textesTraites: 2, articlesEcrits: 2 });
  });

  it('garde la page notée quand la vérification échoue', async () => {
    serveur.pages.set('PRJLANR5L16B1680', { modifieLe: ANCIENNE, html: BUDGET });
    await nuit();
    serveur.pages.set('PRJLANR5L16B1680', 'coupure');
    await nuit();
    serveur.pages.set('PRJLANR5L16B1680', { modifieLe: ANCIENNE, html: BUDGET });

    expect((await nuit()).statuts).toEqual([304]);
  });
});

describe('tout relire', () => {
  beforeEach(async () => {
    serveur.pages.set('PRJLANR5L16B1680', { modifieLe: ANCIENNE, html: BUDGET });
    await nuit();
  });

  it('avec --force', async () => {
    expect((await nuit({ force: true })).statuts).toEqual([200]);
  });

  it('quand le lecteur a changé', async () => {
    expect(etat?.metadata).toMatchObject({ lecteur: EMPREINTE_LECTEUR });
    etat = { metadata: { ...(etat!.metadata as object), lecteur: 'ancien' } };

    expect((await nuit()).statuts).toEqual([200]);
  });

  it('sans rien noter en essai à blanc', async () => {
    base.sourceState.upsert.mockClear();
    await nuit({ dryRun: true });

    expect(base.sourceState.upsert).not.toHaveBeenCalled();
  });
});
