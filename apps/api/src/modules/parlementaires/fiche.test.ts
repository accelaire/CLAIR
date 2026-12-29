import { describe, expect, it, vi } from 'vitest';
import { dejaDansLesMandats, parcoursDuParlementaire, textesDeposesDuParlementaire } from './fiche';

const fait = (texte: string, plus = {}) => ({ type: 'mandat_local', texte, debut: 2026, fin: null, termine: false, ...plus });

describe('dejaDansLesMandats', () => {
  const mandats = [{ libelle: 'Maire de Menton', lieu: 'Menton' }, { libelle: 'Présidente', lieu: 'CA de la Riviera Francaise' }];
  it('reconnaît un mandat en cours, accents compris', () => {
    expect(dejaDansLesMandats(fait('Maire de Menton'), mandats)).toBe(true);
    expect(dejaDansLesMandats(fait('Présidente de la communauté d’agglomération de la Riviera française'), mandats)).toBe(true);
  });
  it('garde un mandat fini au même endroit, un autre lieu, un autre type', () => {
    expect(dejaDansLesMandats(fait('Adjointe au maire de Menton', { termine: true }), mandats)).toBe(false);
    expect(dejaDansLesMandats(fait('Conseillère municipale de Nice'), mandats)).toBe(false);
    expect(dejaDansLesMandats(fait('Avocate à Menton', { type: 'profession' }), mandats)).toBe(false);
  });
});

it('le parcours est servi sans ses preuves, et null s’il n’a plus rien à dire', async () => {
  const lire = (faits: unknown) => ({ parcoursParlementaire: { findUnique: vi.fn().mockResolvedValue({ faits, articleUrl: 'u', verifieLe: new Date('2026-12-28') }) } });
  const r = await parcoursDuParlementaire(lire([{ ...fait('Maire de Pons', { fin: 2017, termine: true }), preuves: ['x'] }]) as never, 'p', []);
  expect(r?.faits).toEqual([{ type: 'mandat_local', texte: 'Maire de Pons', debut: 2026, fin: 2017, termine: true }]);
  const doublon = [{ lieu: 'Menton', libelle: 'Maire de Menton' }] as never;
  expect(await parcoursDuParlementaire(lire([fait('Maire de Menton')]) as never, 'p', doublon)).toBeNull();
});

it('un texte redéposé ne compte qu’une fois, le plus récent gardé', async () => {
  const ligne = (uid: string, titre: string, date: string) => ({ nature: 'proposition_loi', dateDepot: new Date(date), dossier: { uid, titre, titreCourt: null, procedureLibelle: null, etat: null } });
  const prisma = { dossierAuteur: { findMany: vi.fn().mockResolvedValue([
    ligne('b', 'Forces de l’ordre', '2024-12-18'), ligne('a', "Forces de l'ordre", '2024-12-02'), ligne('c', 'Secourisme', '2023-08-28'),
  ]) } };
  const r = await textesDeposesDuParlementaire(prisma as never, 'p');
  expect(r.total).toBe(2);
  expect(r.textes.map((t) => t.uid)).toEqual(['b', 'c']);
});
