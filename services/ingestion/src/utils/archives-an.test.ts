import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

const { axiosMock } = vi.hoisted(() => ({ axiosMock: Object.assign(vi.fn(), { get: vi.fn() }) }));
vi.mock('axios', () => ({ default: axiosMock }));

import { oublierArchivesAN, prechargerArchiveAN, telechargerArchiveAN } from './archives-an';

const URL_DEBATS = 'https://data.assemblee-nationale.fr/static/openData/repository/17/vp/syceronbrut/syseron.xml.zip';
const HIER = { etag: '"hier"', 'last-modified': 'Thu, 24 Dec 2026 03:05:37 GMT' };
const JOUR = { etag: '"jour"', 'last-modified': 'Fri, 25 Dec 2026 03:05:37 GMT' };
const TOUT = 'archive-du-jour-entiere';

/** Un flux qui livre `morceau` puis se coupe, comme un ECONNRESET. */
function coupee(morceau: string) {
  const flux = new Readable({ read() {} });
  flux.push(Buffer.from(morceau));
  setTimeout(() => flux.destroy(Object.assign(new Error('aborted'), { code: 'ECONNRESET' })), 20);
  return flux;
}
const entiere = (contenu: string, version: object) => ({
  status: 200, data: Readable.from([Buffer.from(contenu)]), headers: { ...version, 'content-length': String(contenu.length) },
});
const suite = (depuis: number) => ({
  status: 206,
  data: Readable.from([Buffer.from(TOUT.slice(depuis))]),
  headers: { ...JOUR, 'content-range': `bytes ${depuis}-${TOUT.length - 1}/${TOUT.length}` },
});
type Requete = { url: string; headers: Record<string, string> };
const requetes = () => axiosMock.mock.calls.map(([c]) => c as Requete);
const parOrigine = (url: string) => url.includes('?_=');

/** Versions annoncées au GET d'un octet. */
function annoncer(cache: object | null, origine: object | null) {
  axiosMock.get.mockImplementation(async (url: string) => {
    const version = parOrigine(url) ? origine : cache;
    if (!version) throw new Error('503');
    return { headers: version };
  });
}

let dossier: string;
let dest: string;
beforeEach(() => {
  axiosMock.mockReset();
  axiosMock.get.mockReset();
  dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'clair-test-an-'));
  dest = path.join(dossier, 'a.zip');
});
afterEach(() => {
  vi.useRealTimers();
  oublierArchivesAN();
  fs.rmSync(dossier, { recursive: true, force: true });
});
const lu = () => fs.readFileSync(dest, 'utf8');
const RAPIDE = { backoffMs: 1 };

describe('telechargerArchiveAN', () => {
  it('ne télécharge qu’une fois une version donnée, même si le lecteur a supprimé son fichier', async () => {
    annoncer(JOUR, JOUR);
    axiosMock.mockImplementation(async () => entiere(TOUT, JOUR));
    await telechargerArchiveAN(URL_DEBATS, dest);
    fs.rmSync(dest);
    expect(await telechargerArchiveAN(URL_DEBATS, dest)).toEqual({ bytes: TOUT.length });
    expect(lu()).toBe(TOUT);
    expect(axiosMock).toHaveBeenCalledTimes(1);
  });

  it('retélécharge quand une version est parue entre-temps', async () => {
    annoncer(HIER, HIER);
    axiosMock.mockImplementation(async () => entiere('veille', HIER));
    await telechargerArchiveAN(URL_DEBATS, dest);
    annoncer(JOUR, JOUR);
    axiosMock.mockImplementation(async () => entiere(TOUT, JOUR));
    await telechargerArchiveAN(URL_DEBATS, dest);
    expect(lu()).toBe(TOUT);
  });

  it('origine muette : garde sa copie, sauf si le cache a reçu une version plus récente', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    annoncer(HIER, HIER);
    axiosMock.mockImplementation(async () => entiere('veille', HIER));
    await telechargerArchiveAN(URL_DEBATS, dest);
    const relire = async () => {
      const p = telechargerArchiveAN(URL_DEBATS, dest);
      await vi.advanceTimersByTimeAsync(600_000);
      await p;
    };
    annoncer(HIER, null);
    await relire();
    expect(axiosMock).toHaveBeenCalledTimes(1);
    annoncer(JOUR, null);
    axiosMock.mockImplementation(async () => entiere(TOUT, JOUR));
    await relire();
    expect(lu()).toBe(TOUT);
  });

  it('reprend ce qu’un téléchargement échoué avait reçu', async () => {
    annoncer(JOUR, JOUR);
    axiosMock.mockImplementation(async (c: Requete) =>
      c.headers.Range ? { status: 206, data: coupee(''), headers: { ...JOUR, 'content-range': `bytes 7-22/${TOUT.length}` } }
        : { status: 200, data: coupee(TOUT.slice(0, 7)), headers: { ...JOUR, 'content-length': String(TOUT.length) } });
    await expect(telechargerArchiveAN(URL_DEBATS, dest, { ...RAPIDE, maxAttempts: 1, reprisesMax: 1 })).rejects.toThrow('aborted');

    axiosMock.mockClear();
    axiosMock.mockImplementation(async () => suite(7));
    await telechargerArchiveAN(URL_DEBATS, dest, RAPIDE);
    expect(requetes().map((r) => r.headers.Range)).toEqual(['bytes=7-']);
    expect(lu()).toBe(TOUT);
  });

  it('coupée à l’origine, finit par le cache dès qu’il sert la version du jour', async () => {
    annoncer(HIER, JOUR);
    axiosMock.mockImplementation(async (c: Requete) => {
      if (!parOrigine(c.url)) return suite(7);
      annoncer(JOUR, JOUR);
      return { status: 200, data: coupee(TOUT.slice(0, 7)), headers: { ...JOUR, 'content-length': String(TOUT.length) } };
    });
    await telechargerArchiveAN(URL_DEBATS, dest, RAPIDE);
    expect(requetes().map((r) => parOrigine(r.url))).toEqual([true, false]);
    expect(lu()).toBe(TOUT);
  });

  it('l’étape attend le téléchargement lancé en fond au lieu d’en ouvrir un second', async () => {
    annoncer(JOUR, JOUR);
    axiosMock.mockImplementation(async () => entiere(TOUT, JOUR));
    prechargerArchiveAN(URL_DEBATS);
    await telechargerArchiveAN(URL_DEBATS, dest);
    expect(lu()).toBe(TOUT);
    expect(axiosMock).toHaveBeenCalledTimes(1);
  });

  it('un échec en fond ne condamne pas l’étape : elle reprend la partie reçue', async () => {
    annoncer(JOUR, JOUR);
    let appels = 0;
    axiosMock.mockImplementation(async () => (++appels === 1
      ? { status: 200, data: coupee(TOUT.slice(0, 7)), headers: { ...JOUR, 'content-length': String(TOUT.length) } }
      : suite(7)));
    prechargerArchiveAN(URL_DEBATS, { ...RAPIDE, maxAttempts: 1, reprisesMax: 0 });
    await telechargerArchiveAN(URL_DEBATS, dest, RAPIDE);
    expect(requetes().map((r) => r.headers.Range)).toEqual([undefined, 'bytes=7-']);
    expect(lu()).toBe(TOUT);
  });
});
