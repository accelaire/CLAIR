import { mkdtemp, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { base } = vi.hoisted(() => {
  const table = () => ({ findMany: vi.fn(), findUnique: vi.fn(), createMany: vi.fn((q: unknown) => q), updateMany: vi.fn((q: unknown) => q) });
  return { base: { acteurCite: table(), ecritureActeur: table(), ecritureEnAttente: table(), lobbyiste: table(), $transaction: vi.fn() } };
});
vi.mock('@prisma/client', () => ({ PrismaClient: vi.fn(() => base) }));

import { chercheurDeCandidats, composerLot, depouiller, importerRelecture, slugDActeur, type Cle, type Verdict } from './relecture-ecritures';

const nom = (n: number) => ({ mention: `Nom ${n}`, occurrences: 1, exemple: 'x', candidats: [], cle: { attente: `nom ${n}` } });
const leurre = { mention: 'FNSEA', occurrences: 1, exemple: 'x', candidats: [], cle: { leurre: { acteur: 'fnsea', identifiantNational: '1' } } };
const refus = (id: number): Verdict => ({ id, decision: 'refusee', motif: 'débris' });

describe('composerLot', () => {
  it('mélange noms et leurres sans rien dire de ce qu’ils sont', () => {
    const { lot, elements } = composerLot([nom(1), nom(2)], [leurre]);
    expect(lot.map((e) => e.id)).toEqual([1, 2, 3]);
    expect(JSON.stringify(lot)).not.toMatch(/leurre|attente|cle/);
    expect(Object.values(elements)).toContainEqual(leurre.cle);
  });

  it('refuse un lot sans assez de leurres', () => {
    expect(() => composerLot([nom(1)], [])).toThrow(/leurres/);
  });
});

describe('chercheurDeCandidats', () => {
  const organisation = (acteur: string | null, identifiantNational: string, n: string) => ({ acteur, identifiantNational, nom: n, sigle: null, noms: [n] });
  const chercher = chercheurDeCandidats([organisation(null, '1', 'FEDERATION DES INSTITUTIONS PARITAIRES'), organisation('fnsea', '2', 'FNSEA'), organisation(null, '3', 'Médecins du Monde')]);

  it('rapproche aux accents et à la casse près, le plus proche d’abord', () => {
    expect(chercher('Fédération des institutions paritaires')[0]).toMatchObject({ identifiantNational: '1' });
    expect(chercher('Bidule')).toEqual([]);
  });

  it('cache la bonne organisation d’un leurre', () => {
    expect(chercher('FNSEA', 'fnsea')).toEqual([]);
  });
});

describe('depouiller', () => {
  const cle: Cle = { genere: '', elements: { 1: { leurre: { acteur: 'fnsea', identifiantNational: '1' } }, 2: { attente: 'nom 2' } } };

  it('accepte un leurre refusé, non relié, ou reconnu pour ce qu’il est', () => {
    for (const v of [refus(1), { id: 1, decision: 'organisation', nom: 'FNSEA', motif: 'm' }, { id: 1, decision: 'organisation', acteur: 'fnsea', motif: 'm' }] as Verdict[]) {
      expect(depouiller(cle, [v, refus(2)])).toMatchObject({ leurres: 1, leurresAcceptes: 0, juges: [{ attente: 'nom 2' }] });
    }
  });

  it('refuse le lot si un leurre est relié à une autre organisation', () => {
    expect(() => depouiller(cle, [{ id: 1, decision: 'organisation', identifiantNational: '9', motif: 'm' }, refus(2)])).toThrow(/1 leurres acceptés sur 1/);
  });

  it('refuse un verdict manquant, vide, inconnu ou trop court', () => {
    expect(() => depouiller(cle, [refus(1)])).toThrow(/manquent : 2/);
    expect(() => depouiller(cle, [refus(1), { id: 2, decision: 'organisation', motif: 'm' }])).toThrow(/non désignée/);
    expect(() => depouiller(cle, [refus(1), { ...refus(2), decision: 'peut-être' as 'refusee' }])).toThrow(/décision inconnue/);
    expect(() => depouiller(cle, [refus(1), { id: 2, decision: 'organisation', nom: 'Bidule', ecritures: ['B.'], motif: 'm' }])).toThrow(/trop courte/);
  });
});

describe('importerRelecture', () => {
  const importer = async (...verdicts: Array<Omit<Verdict, 'id' | 'motif'>>) => {
    const dossier = await mkdtemp(join(tmpdir(), 'lot-'));
    const elements: Cle['elements'] = { 1: { leurre: { acteur: 'fnsea', identifiantNational: '1' } } };
    verdicts.forEach((_, i) => (elements[i + 2] = { attente: `nom ${i + 2}` }));
    await writeFile(join(dossier, 'cle.json'), JSON.stringify({ genere: '', elements }));
    await writeFile(join(dossier, 'verdicts.json'), JSON.stringify([refus(1), ...verdicts.map((v, i) => ({ ...v, id: i + 2, motif: 'm' }))]));
    base.ecritureEnAttente.findMany.mockResolvedValue(verdicts.map((_, i) => ({ cle: `nom ${i + 2}`, mention: `Nom ${i + 2}` })));
    return importerRelecture(dossier);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    base.acteurCite.findMany.mockResolvedValue([{ id: 'fnsea', nom: 'FNSEA', identifiantNational: '1' }]);
    base.ecritureActeur.findMany.mockResolvedValue([{ texte: 'FNSEA', acteurId: 'fnsea' }]);
    base.lobbyiste.findUnique.mockImplementation(async ({ where }) => (where.identifiantNational === '2' ? { id: 'fiche-2', nom: 'LIGUE BIDULE', nomUsage: 'Ligue du Bidule' } : null));
  });

  it('rattache, crée avec ou sans fiche, refuse', async () => {
    const bilan = await importer(
      { decision: 'organisation', identifiantNational: '1' },
      { decision: 'organisation', identifiantNational: '2' },
      { decision: 'organisation', identifiantNational: null, nom: 'Collectif Vacataires', ecritures: ['collectif Vacataires'] },
      { decision: 'refusee' },
    );
    expect(bilan).toMatchObject({ ajoutees: 3, refusees: 1, acteursCrees: 2, dejaTraites: 0 });
    expect(base.acteurCite.createMany.mock.calls[0]![0]).toEqual({
      data: [
        { id: 'ligue-du-bidule', nom: 'Ligue du Bidule', identifiantNational: '2', lobbyisteId: 'fiche-2' },
        { id: 'collectif-vacataires', nom: 'Collectif Vacataires', identifiantNational: null, lobbyisteId: null },
      ],
    });
    expect(base.ecritureActeur.createMany.mock.calls[0]![0]).toEqual({
      data: [
        { texte: 'Nom 2', acteurId: 'fnsea' },
        { texte: 'Nom 3', acteurId: 'ligue-du-bidule' },
        { texte: 'collectif Vacataires', acteurId: 'collectif-vacataires' },
      ],
    });
  });

  it.each([
    [{ decision: 'organisation', acteur: 'inconnu' }, /acteur inconnu/],
    [{ decision: 'organisation', identifiantNational: '404' }, /pas au répertoire/],
    [{ decision: 'organisation', nom: 'Fnsea' }, /existe déjà/],
    [{ decision: 'organisation', nom: 'Bidule', ecritures: ['FNSEA'] }, /désigne déjà fnsea/],
  ] as const)('refuse %o', async (verdict, erreur) => {
    await expect(importer(verdict as unknown as Verdict)).rejects.toThrow(erreur);
    expect(base.$transaction).not.toHaveBeenCalled();
  });

  it('refuse une écriture que seuls les accents distinguent d’une autre', async () => {
    base.ecritureActeur.findMany.mockResolvedValue([{ texte: 'Fédération du Bidule', acteurId: 'fnsea' }]);
    await expect(importer({ decision: 'organisation', nom: 'Autre', ecritures: ['Federation du bidule'] })).rejects.toThrow(/deux acteurs/);
  });
});

it('slugDActeur', () => {
  expect(slugDActeur('Fédération des acteurs de l’Œuvre (FAO)')).toBe('federation-des-acteurs-de-l-oeuvre-fao');
});
