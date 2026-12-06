import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

import { DeclarationsHatvpService, garderDernierContenu, publication, versDeclaration } from './declarations-hatvp.service';

const ligne = (p: Partial<Parameters<typeof versDeclaration>[0]> = {}): Parameters<typeof versDeclaration>[0] => ({
  id: 'd1',
  typeMandat: 'depute',
  typeDocument: 'dia',
  qualite: 'Député du Rhône',
  dateDepot: new Date('2024-08-04T00:00:00Z'),
  datePublication: new Date('2025-06-17T00:00:00Z'),
  statut: 'Livrée',
  document: 'lahmar-abdelkader-dia31320-depute-69.pdf',
  contenu: { version: 1, sections: {} },
  declarant: { urlDossier: '/pages_nominatives/lahmar-abdelkader-27452' },
  ...p,
});

describe('publication', () => {
  it('une déclaration livrée avec son document est publiée', () => {
    expect(publication(ligne())).toBe('publiee');
  });
  it('le patrimoine d’un parlementaire, même « Livrée », se consulte en préfecture (LO 135-2)', () => {
    expect(publication(ligne({ typeDocument: 'dsp', document: null }))).toBe('prefecture');
    expect(publication(ligne({ typeMandat: 'senateur', typeDocument: 'dspm', document: 'x.pdf' }))).toBe('prefecture');
  });
  it('le patrimoine d’un ministre est publié', () => {
    expect(publication(ligne({ typeMandat: 'gouvernement', typeDocument: 'dsp' }))).toBe('publiee');
  });
  it('lit les statuts d’attente', () => {
    expect(publication(ligne({ statut: 'Déclaration déposée - publication à venir', document: null }))).toBe('a_venir');
    expect(publication(ligne({ statut: 'Déclaration déposée - publication en préfecture à venir', document: null }))).toBe('prefecture_a_venir');
    expect(publication(ligne({ statut: 'En cours', document: null }))).toBe('en_cours');
    expect(publication(ligne({ statut: '', typeDocument: 'appreciation' }))).toBe('publiee');
  });
});

describe('versDeclaration', () => {
  it('donne le PDF, la page et le contenu d’une déclaration d’intérêts publiée', () => {
    const d = versDeclaration(ligne(), true);
    expect(d).toMatchObject({
      libelle: 'Déclaration d’intérêts et d’activités',
      dateDepot: '2024-08-04',
      datePublication: '2025-06-17',
      publication: 'publiee',
      document: 'https://www.hatvp.fr/livraison/dossiers/lahmar-abdelkader-dia31320-depute-69.pdf',
      urlDossier: 'https://www.hatvp.fr/pages_nominatives/lahmar-abdelkader-27452',
      contenuDisponible: true,
      contenu: { version: 1, sections: {} },
    });
  });

  it('sans le contenu pour le bloc de la fiche', () => {
    const d = versDeclaration(ligne(), false);
    expect(d.contenuDisponible).toBe(true);
    expect('contenu' in d).toBe(false);
  });

  it('ni date de publication, ni document, ni contenu pour le patrimoine d’un parlementaire', () => {
    const d = versDeclaration(ligne({ typeDocument: 'dsp', document: 'x.pdf', contenu: { x: 1 } }), true);
    expect(d).toMatchObject({ publication: 'prefecture', datePublication: null, document: null, contenu: null, contenuDisponible: false });
  });
});

describe('DeclarationsHatvpService', () => {
  it('lit les déclarations d’un membre et, s’il est parlementaire, celles de son mandat', async () => {
    const findMany = vi.fn().mockResolvedValue([ligne()]);
    const findUnique = vi.fn().mockResolvedValue({ lastModified: new Date('2026-12-02T15:10:08Z'), lastSyncAt: new Date() });
    const service = new DeclarationsHatvpService({ hatvpDeclaration: { findMany }, sourceState: { findUnique } } as unknown as PrismaClient);
    const r = await service.duMembre({ id: 'm1', parlementaireId: 'p1' });
    expect(findMany.mock.calls[0]![0].where).toEqual({
      declarant: { OR: [{ membreGouvernementId: 'm1' }, { parlementaireId: 'p1' }] },
    });
    expect(r.data.declarations).toHaveLength(1);
    expect(r.source).toMatchObject({ licence: 'Licence Ouverte', miseAJour: '2026-12-02' });

    await service.duMembre({ id: 'm2', parlementaireId: null });
    expect(findMany.mock.calls[1]![0].where).toEqual({ declarant: { membreGouvernementId: 'm2' } });
  });

  it('trie de façon totale, les plus récentes d’abord', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const sourceState = { findUnique: vi.fn().mockResolvedValue(null) };
    await new DeclarationsHatvpService({ hatvpDeclaration: { findMany }, sourceState } as unknown as PrismaClient).duParlementaire('p1');
    expect(findMany.mock.calls[0]![0].orderBy.at(-1)).toEqual({ id: 'asc' });
  });
});

describe('garderDernierContenu', () => {
  it('le contenu de la seule déclaration la plus récente de chaque fonction', () => {
    const r = garderDernierContenu([
      versDeclaration(ligne({ id: 'gouv', typeMandat: 'gouvernement', typeDocument: 'di' }), true),
      versDeclaration(ligne({ id: 'recente' }), true),
      versDeclaration(ligne({ id: 'ancienne', typeDocument: 'diam' }), true),
      versDeclaration(ligne({ id: 'patrimoine', typeDocument: 'dsp' }), true),
    ]);
    expect(r.map((d) => [d.id, 'contenu' in d && d.contenu !== null, d.contenuDisponible])).toEqual([
      ['gouv', true, true], ['recente', true, true], ['ancienne', false, true], ['patrimoine', false, false],
    ]);
  });
});
