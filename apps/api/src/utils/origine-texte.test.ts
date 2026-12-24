import type { PrismaClient } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { avecOrigine, blocsDeConcordance, enContexte, parRelation, versSource } from './origine-texte';

afterEach(() => void vi.unstubAllEnvs());

const acteur = { id: 'fnsea', nom: 'FNSEA', lobbyisteId: 'L1' };

describe('avecOrigine', () => {
  const modele = (lignes: unknown[] = []) => ({ findMany: vi.fn().mockResolvedValue(lignes), groupBy: vi.fn().mockResolvedValue(lignes) });
  const base = () => ({
    amendementSource: modele([{ amendementId: 'A', relation: 'source', phrase: 'Travaillé avec la FNSEA.', nomTelQuel: null, acteur }]),
    amendementJumeau: modele([{ amendementId: 'B', _count: { _all: 3 } }]),
    concordance: modele(),
  });

  it('ne lit rien et n’ajoute rien tant que le drapeau est baissé', async () => {
    vi.stubEnv('LOBBYING_PREUVES', '');
    const prisma = base();
    const amendements = [{ id: 'A' }];
    expect(await avecOrigine(prisma as unknown as PrismaClient, amendements)).toBe(amendements);
    expect(prisma.amendementSource.findMany).not.toHaveBeenCalled();
  });

  it('donne les sources et les comptes de chaque amendement', async () => {
    vi.stubEnv('LOBBYING_PREUVES', '1');
    const [a, b] = await avecOrigine(base() as unknown as PrismaClient, [{ id: 'A' }, { id: 'B' }]);
    expect(a).toEqual({
      id: 'A',
      sources: [{ relation: 'source', phrase: 'Travaillé avec la FNSEA.', acteur: { slug: 'fnsea', nom: 'FNSEA', lobbyisteId: 'L1', antenneLocale: false } }],
      jumeauxCitantsCount: 0,
      concordancesCount: 0,
    });
    expect(b).toEqual({ id: 'B', sources: [], jumeauxCitantsCount: 3, concordancesCount: 0 });
  });

  it('ne compte que des preuves publiées, et jamais une fiche masquée', async () => {
    vi.stubEnv('LOBBYING_PREUVES', '1');
    const prisma = base();
    await avecOrigine(prisma as unknown as PrismaClient, [{ id: 'A' }]);
    expect(prisma.amendementSource.findMany.mock.calls[0][0].where).toMatchObject({ retireLe: null, acteur: { retireLe: null } });
    expect(prisma.amendementJumeau.groupBy.mock.calls[0][0].where).toMatchObject({ retireLe: null, citant: { sourcesCitees: { some: { retireLe: null } } } });
    expect(prisma.concordance.groupBy.mock.calls[0][0].where).toMatchObject({ sens: 'meme', retireLe: null, activite: { masquee: null } });
  });
});

describe('versSource', () => {
  it('ne relie jamais une antenne locale à la fiche nationale', () => {
    expect(versSource({ relation: 'source', phrase: '…', nomTelQuel: 'FNSEA du Gard', acteur }).acteur).toEqual({
      slug: null,
      nom: 'FNSEA du Gard',
      lobbyisteId: null,
      antenneLocale: true,
    });
  });

  it('met la relation la plus directe d’abord', () => {
    expect([{ relation: 'soutenu' }, { relation: 'demande' }, { relation: 'source' }].sort(parRelation).map((s) => s.relation)).toEqual(['source', 'demande', 'soutenu']);
  });
});

describe('enContexte', () => {
  it('situe le passage malgré d’autres espaces, et coupe entre deux mots', () => {
    const texte = `${'début '.repeat(60)}il faut\u00a0maintenir\nle budget de l’enveloppe${' suite'.repeat(60)}`;
    const { avant, passage, apres } = enContexte(texte, 'maintenir le budget');
    expect(passage).toBe('maintenir le budget');
    expect(avant).toMatch(/^… début .*début il faut $/);
    expect(apres).toMatch(/^ de l’enveloppe suite.* suite …$/);
  });

  it('donne le texte entier quand il est court, et le passage seul quand il n’y est plus', () => {
    expect(enContexte('Vise à maintenir le budget.', 'maintenir le budget')).toEqual({ avant: 'Vise à ', passage: 'maintenir le budget', apres: '.' });
    expect(enContexte('Autre texte.', 'maintenir le budget')).toEqual({ avant: '', passage: 'maintenir le budget', apres: '' });
    expect(enContexte(null, 'maintenir le budget').avant).toBe('');
  });
});

describe('blocsDeConcordance', () => {
  const EXPOSE = 'Il propose de limiter la sous-traitance au second rang pour les marchés passés en lots séparés. Il crée aussi un fonds dédié aux artisans du bâtiment.';
  const concordance = (fiche: string, organisation: string, passage: string, champs: object = {}) => ({
    amendementId: 'A',
    champHatvp: 'objet',
    passageHatvp: passage,
    champAmendement: 'expose',
    passageAmendement: passage,
    activite: {
      id: fiche, objet: passage, observation: null, datePublication: new Date('2024-03-01'), enPropre: false, tiers: Array.from({ length: 12 }, (_, i) => `CLIENT ${i}`),
      retireeLe: null, dernierePresenceLe: null, exercice: { dateDebut: new Date('2023-01-01'), dateFin: new Date('2023-12-31') },
      lobbyiste: { id: organisation, nom: organisation, nomUsage: null },
    },
    ...champs,
  });

  it('réunit les déclarations d’un même passage, la plus longue en tête', () => {
    const blocs = blocsDeConcordance({ exposeSommaire: EXPOSE, dispositif: null }, [
      concordance('F2', 'FFB 28', 'au second rang pour les marchés passés en lots séparés'),
      concordance('F1', 'FFB 90', 'limiter la sous-traitance au second rang pour les marchés passés en lots séparés'),
      concordance('F3', 'CAPEB', 'un fonds dédié aux artisans du bâtiment'),
    ]);
    expect(blocs.map((b) => b.declarations.map((d) => d.fiche))).toEqual([['F1', 'F2'], ['F3']]);
    expect(blocs[0]!.passageAmendement.passage).toBe('limiter la sous-traitance au second rang pour les marchés passés en lots séparés');
    expect(blocs[0]!.declarations[0]).toMatchObject({ tiersCount: 12, organisation: { id: 'FFB 90' } });
    expect(blocs[0]!.declarations[0]!.tiers).toHaveLength(10);
  });

  it('sépare l’exposé du dispositif, et tait un passage que l’amendement n’a plus', () => {
    const passage = 'un fonds dédié aux artisans du bâtiment';
    const blocs = blocsDeConcordance({ exposeSommaire: EXPOSE, dispositif: `Il est créé ${passage}.` }, [
      concordance('F1', 'CAPEB', passage),
      concordance('F2', 'CAPEB', passage, { champAmendement: 'dispositif' }),
      concordance('F3', 'CAPEB', 'un passage que le texte ne contient pas'),
    ]);
    expect(blocs.map((b) => [b.champAmendement, b.declarations[0]!.fiche])).toEqual([['expose', 'F1'], ['dispositif', 'F2']]);
  });
});
