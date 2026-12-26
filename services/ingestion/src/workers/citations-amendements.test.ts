import { beforeEach, describe, expect, it, vi } from 'vitest';

const { base, lots } = vi.hoisted(() => {
  const table = () => ({ findMany: vi.fn(), createMany: vi.fn(), update: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() });
  const tables = { acteurCite: table(), amendementSource: table(), amendementJumeau: table(), ecritureEnAttente: table(), amendement: table() };
  return { base: { ...tables, $transaction: vi.fn(async (f: (tx: unknown) => Promise<void>) => f(tables)) }, lots: [] as object[][] };
});
vi.mock('@prisma/client', () => ({ PrismaClient: vi.fn(() => base), Prisma: { sql: vi.fn() } }));
vi.mock('../utils/lecture-curseur', () => ({
  lireParCurseur: (_db: unknown, _requete: unknown, traiter: (l: AsyncIterable<object[]>) => unknown) =>
    traiter((async function* () { yield* lots; })()),
}));

import { comparerLiens, recalculerCitations } from './citations-amendements';
import { METHODE_CITATIONS } from './citations-regle';
import { A_RELIRE, A_VERIFIER, PLUS_RECONNU, TEXTE_CHANGE } from './preuves-lobbying';

const DISPOSITIF = Array.from({ length: 30 }, (_, i) => `mot${i}`).join(' ');
const amendement = (id: string, expose: string) => ({ id, chambre: 'assemblee', texteRef: 'T', dossierId: 'D', idDiscussionIdentique: null, dispositif: DISPOSITIF, expose });
/** Un sigle seul : la citation attend l'avis de Mistral. */
const ATTENTE = { retireLe: expect.any(Date), motifRetrait: A_VERIFIER };
const lien = (id: string, champs: object = {}) => ({ id, retireLe: null, motifRetrait: null, ...champs });

function corpus(...amendements: ReturnType<typeof amendement>[]) {
  lots.splice(0, lots.length, amendements);
  base.amendement.findMany.mockResolvedValue(amendements.map((a) => ({ id: a.id, exposeSommaire: a.expose })));
}

beforeEach(() => {
  for (const t of [base.acteurCite, base.amendementSource, base.amendementJumeau, base.ecritureEnAttente, base.amendement]) {
    for (const f of Object.values(t)) f.mockReset();
    t.findMany.mockResolvedValue([]);
  }
  lots.length = 0;
  base.$transaction.mockClear();
  base.acteurCite.findMany.mockResolvedValue([
    { id: 'fnsea', nom: 'FNSEA', ecritures: [{ texte: 'FNSEA' }], lobbyiste: null },
    { id: 'capeb', nom: 'CAPEB', ecritures: [{ texte: 'CAPEB' }], lobbyiste: null },
    { id: 'cocagne', nom: 'Réseau Cocagne', ecritures: [{ texte: 'Réseau Cocagne' }], lobbyiste: null },
  ]);
});

describe('recalculerCitations', () => {
  it('publie la source, le jumeau qui ne cite personne, et met le nom inconnu en attente', async () => {
    corpus(
      amendement('a1', 'Cet amendement a été travaillé avec la FNSEA et la Ligue du Bidule.'),
      amendement('a2', 'Un exposé tout autre.'),
      amendement('a3', 'Cet amendement a été travaillé avec la CAPEB Mayotte.'),
    );
    const bilan = await recalculerCitations();
    const phrase = 'Cet amendement a été travaillé avec la FNSEA et la Ligue du Bidule.';
    expect(base.amendementSource.createMany.mock.calls[0]![0].data).toEqual([
      { amendementId: 'a1', acteurId: 'fnsea', relation: 'source', phrase, nomTelQuel: null, methode: METHODE_CITATIONS, ...ATTENTE },
      { amendementId: 'a3', acteurId: 'capeb', relation: 'source', phrase: 'Cet amendement a été travaillé avec la CAPEB Mayotte.', nomTelQuel: 'CAPEB Mayotte', methode: METHODE_CITATIONS, ...ATTENTE },
    ]);
    // a3 ne cite qu'une antenne : ni jumeau d'a1, ni source pour a2.
    expect(base.amendementJumeau.createMany.mock.calls[0]![0].data).toEqual([{ amendementId: 'a2', citantId: 'a1', niveau: 'mesure', recouvrement: 0, methode: 'jumeaux-v1' }]);
    expect(base.ecritureEnAttente.createMany.mock.calls[0]![0].data).toEqual([{ cle: 'ligue du bidule', mention: 'Ligue du Bidule', occurrences: 1, exemple: phrase }]);
    expect(bilan).toMatchObject({ amendementsLus: 3, sources: { calcules: 2, crees: 2 }, jumeaux: { crees: 1 }, enAttente: { aRelire: 1, nouvelles: 1 } });
  });

  it('publie tout de suite un nom entier dans une phrase classique, pas un sigle ni une tournure inhabituelle', async () => {
    corpus(
      amendement('a1', 'Cet amendement a été travaillé avec le Réseau Cocagne.'),
      amendement('a2', 'Cet amendement a été travaillé avec la FNSEA.'),
      amendement('a3', 'Face à cette urgence, cet amendement, issu des propositions du Réseau Cocagne, crée un fonds.'),
    );
    const { sources } = await recalculerCitations();
    const creees = base.amendementSource.createMany.mock.calls[0]![0].data as Array<{ amendementId: string; motifRetrait?: string }>;
    expect(creees.map((s) => [s.amendementId, s.motifRetrait])).toEqual([['a1', undefined], ['a2', A_VERIFIER], ['a3', A_VERIFIER]]);
    expect(sources).toMatchObject({ crees: 3, misesEnAttente: 2 });
  });

  it('refait vérifier une citation en attente dont la phrase a changé, oublie celle qui n’est plus reconnue', async () => {
    corpus(amendement('a1', 'Cet amendement a été travaillé avec la FNSEA.'), amendement('a2', 'Cet amendement a été travaillé avec la CAPEB.'), amendement('a3', 'Exposé vidé.'));
    const attente = (id: string, motifRetrait: string, phrase: string, acteurId = 'fnsea') =>
      lien(id, { retireLe: new Date(), motifRetrait, amendementId: id, acteurId, relation: 'source', phrase, nomTelQuel: null });
    base.amendementSource.findMany.mockResolvedValue([
      attente('a1', A_RELIRE, 'Ancienne phrase.'),
      attente('a2', A_RELIRE, 'Cet amendement a été travaillé avec la CAPEB.', 'capeb'),
      attente('a3', A_VERIFIER, 'Phrase partie.'),
    ]);
    const { sources } = await recalculerCitations();
    expect(sources).toMatchObject({ crees: 0, modifies: 0, retires: 0 });
    expect(base.amendementSource.update.mock.calls).toEqual([[{ where: { id: 'a1' }, data: expect.objectContaining({ phrase: 'Cet amendement a été travaillé avec la FNSEA.', ...ATTENTE }) }]]);
    expect(base.amendementSource.deleteMany.mock.calls).toEqual([[{ where: { id: { in: ['a3'] }, motifRetrait: { in: [A_VERIFIER, A_RELIRE] } } }]]);
  });

  it('garde la phrase au lien le plus direct, puis la première', async () => {
    corpus(amendement('a1', 'Cet amendement est soutenu par la FNSEA.\nIl a été rédigé avec la FNSEA.\nCet amendement a été travaillé avec la FNSEA.'));
    await recalculerCitations();
    expect(base.amendementSource.createMany.mock.calls[0]![0].data).toMatchObject([{ relation: 'source', phrase: 'Il a été rédigé avec la FNSEA.' }]);
  });

  it('retire un lien en disant pourquoi : phrase disparue, ou plus reconnue', async () => {
    const autres = Array.from({ length: 40 }, (_, i) => amendement(`z${i}`, 'Cet amendement a été travaillé avec la FNSEA.'));
    corpus(...autres, amendement('a1', 'Exposé réécrit.'), amendement('a2', 'Travaux menés par la FNSEA.'));
    const phrase = 'Cet amendement a été travaillé avec la FNSEA.';
    base.amendementSource.findMany.mockResolvedValue([
      ...autres.map((a) => lien(`s-${a.id}`, { amendementId: a.id, acteurId: 'fnsea', relation: 'source', phrase, nomTelQuel: null, methode: 'citations-v1' })),
      lien('disparue', { amendementId: 'a1', acteurId: 'fnsea', phrase }),
      lien('non-reconnue', { amendementId: 'a2', acteurId: 'fnsea', phrase: 'Travaux menés par la FNSEA.' }),
    ]);
    const { sources } = await recalculerCitations();
    expect(sources).toMatchObject({ crees: 0, modifies: 0, retires: 2 });
    expect(base.amendementSource.updateMany.mock.calls.map(([q]) => [q.where.id.in, q.data.motifRetrait])).toEqual([
      [['disparue'], TEXTE_CHANGE],
      [['non-reconnue'], PLUS_RECONNU],
    ]);
  });

  it('refuse de retirer plus de 5 % des liens, et ne calcule rien sans dictionnaire', async () => {
    corpus(amendement('a1', 'Exposé vidé.'));
    base.amendementSource.findMany.mockResolvedValue([lien('s', { amendementId: 'a1', acteurId: 'fnsea', phrase: 'x' })]);
    await expect(recalculerCitations()).rejects.toThrow(/1 citations à retirer sur 1/);
    base.acteurCite.findMany.mockResolvedValue([]);
    await expect(recalculerCitations()).rejects.toThrow(/importer-preuves-lobbying/);
    expect(base.$transaction).not.toHaveBeenCalled();
  });

  it('laisse un nom déjà relu, met à jour un nom en attente, oublie celui qu’on ne voit plus', async () => {
    corpus(amendement('a1', 'Cet amendement a été travaillé avec la Ligue du Bidule et la Ligue du Machin.'));
    base.ecritureEnAttente.findMany.mockResolvedValue([
      { cle: 'ligue du bidule', mention: 'Ligue du Bidule', occurrences: 9, exemple: 'x', statut: 'refusee' },
      { cle: 'ligue du machin', mention: 'Ligue du Machin', occurrences: 9, exemple: 'x', statut: 'a_relire' },
      { cle: 'disparu', mention: 'Disparu', occurrences: 1, exemple: 'x', statut: 'a_relire' },
    ]);
    const { enAttente } = await recalculerCitations();
    expect(enAttente).toEqual({ aRelire: 1, nouvelles: 0 });
    expect(base.ecritureEnAttente.update.mock.calls).toEqual([[{ where: { cle: 'ligue du machin' }, data: expect.objectContaining({ occurrences: 1 }) }]]);
    expect(base.ecritureEnAttente.deleteMany).toHaveBeenCalledWith({ where: { cle: { in: ['disparu'] }, statut: 'a_relire' } });
  });

  it('rend la même file quel que soit l’ordre de lecture', async () => {
    const amendements = [
      amendement('a1', 'Cet amendement a été travaillé avec la Ligue du Bidule.'),
      amendement('a2', 'Il a été travaillé avec la Ligue du bidule.'),
      amendement('a3', 'Il a été rédigé avec la Ligue du bidule.'),
      amendement('a4', 'Il a été rédigé avec la Ligue du Bidule.'),
    ];
    for (const ordre of [amendements, [...amendements].reverse()]) {
      base.ecritureEnAttente.createMany.mockClear();
      corpus(...ordre);
      await recalculerCitations();
      // Deux fois chaque écriture : celle du plus petit id l'emporte.
      expect(base.ecritureEnAttente.createMany.mock.calls[0]![0].data).toEqual([
        { cle: 'ligue du bidule', mention: 'Ligue du Bidule', occurrences: 4, exemple: 'Cet amendement a été travaillé avec la Ligue du Bidule.' },
      ]);
    }
  });

  it('n’écrit rien à blanc', async () => {
    corpus(amendement('a1', 'Cet amendement a été travaillé avec la FNSEA.'));
    expect(await recalculerCitations({ dryRun: true })).toMatchObject({ sources: { crees: 1 } });
    expect(base.$transaction).not.toHaveBeenCalled();
  });
});

describe('comparerLiens', () => {
  const comparer = (enBase: Array<ReturnType<typeof lien> & { v: number }>, voulus: Array<[string, number]>) =>
    comparerLiens(enBase, new Map(voulus.map(([k, v]) => [k, { v }])), (e) => e.id, ['v']);
  const avant = (id: string, champs: object = {}) => ({ ...lien(id, champs), v: 1 });

  it('trie créés, modifiés, inchangés, retirés', () => {
    const d = comparer([avant('pareil'), avant('change'), avant('parti')], [['pareil', 1], ['change', 2], ['neuf', 1]]);
    expect([d.aCreer, d.aModifier.map((m) => m.existant.id), d.aRetirer.map((e) => e.id), d.inchanges]).toEqual([[{ v: 1 }], ['change'], ['parti'], 1]);
  });

  it('rétablit un retrait automatique qui revient, jamais un retrait à la main', () => {
    const retire = (motifRetrait: string) => ({ retireLe: new Date(), motifRetrait });
    const d = comparer([avant('auto', retire(PLUS_RECONNU)), avant('texte', retire(TEXTE_CHANGE)), avant('main', retire('demande')), avant('absent', retire(TEXTE_CHANGE))], [['auto', 1], ['texte', 1], ['main', 2]]);
    expect(d.aModifier.map((m) => m.existant.id)).toEqual(['auto', 'texte']);
    expect([d.aCreer, d.aRetirer, d.retiresALaMain]).toEqual([[], [], 1]);
  });
});
