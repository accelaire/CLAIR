import { describe, expect, it } from 'vitest';
import { chargerFonctionsLocalesEnVue, mandatsVoulus, reservesDesParlementaires, type PersonneSuivie } from './mandats-locaux';
import type { LigneRne } from '../sources/repertoire-elus/rne';

const jour = (j: string) => new Date(`${j}T00:00:00Z`);

const personne = (p: Partial<PersonneSuivie> & { id: string }): PersonneSuivie => ({
  slug: p.id, nom: 'Guiraud', prenom: 'David', dateNaissance: jour('1992-11-18'), chambre: 'assemblee', actif: false,
  sourceId: null, debutSiege: null, ...p,
});

const maire = (nom: string, prenom: string, dateNaissance: string, lieu: string): LigneRne & { sourceDate: string } => ({
  nom, prenom, sexe: 'M', dateNaissance, sourceDate: '2026-11-20',
  mandat: { type: 'maire', libelle: `Maire de ${lieu}`, depuis: '2026-03-27' },
  exercice: { famille: 'commune', role: 'maire', code: '59512', lieu },
});

describe('mandatsVoulus', () => {
  it('donne sa mairie à un ancien député, avec la date du fichier', () => {
    const { voulus, fiches } = mandatsVoulus([personne({ id: 'guiraud' })], [maire('GUIRAUD', 'David', '1992-11-18', 'Roubaix')], []);
    expect(fiches).toEqual({ total: 1, niveauA: 1, niveauB: 0, sansMandat: 0 });
    expect(voulus).toEqual([expect.objectContaining({
      parlementaireId: 'guiraud', cle: 'commune:maire:59512', libelle: 'Maire de Roubaix', confiance: 'A',
      dateDebut: jour('2026-03-27'), sourceDate: jour('2026-11-20'), disparuLe: null, reserve: null,
    })]);
  });

  it("n'attribue rien à un homonyme né un autre jour", () => {
    // David Guiraud, maire de Saint-Maurice-de-Cazevieille, est né en 1968.
    const { voulus } = mandatsVoulus([personne({ id: 'guiraud' })], [maire('GUIRAUD', 'David', '1968-07-08', 'Saint-Maurice-de-Cazevieille')], []);
    expect(voulus).toEqual([]);
  });

  it("écarte et signale un homonyme né le même jour, au prénom différent", () => {
    const { voulus, ecartes } = mandatsVoulus(
      [personne({ id: 'philippe-bas', nom: 'Bas', prenom: 'Philippe', dateNaissance: jour('1958-07-20') })],
      [maire('BAS', 'Patricia', '1958-07-20', "La Lande-d'Airou")], [],
    );
    expect(voulus).toEqual([]);
    expect(ecartes).toEqual(["philippe-bas : Patricia BAS, Maire de La Lande-d'Airou"]);
  });

  it("n'attribue pas le même élu à deux fiches", () => {
    const { voulus, ecartes } = mandatsVoulus(
      [personne({ id: 'a' }), personne({ id: 'b' })], [maire('GUIRAUD', 'David', '1992-11-18', 'Roubaix')], [],
    );
    expect(voulus).toEqual([]);
    expect(ecartes).toHaveLength(2);
  });
});

describe('reservesDesParlementaires', () => {
  const mandat = (parlementaireId: string, role: string, dateDebut: string, disparuLe: Date | null = null) => ({
    parlementaireId, famille: 'commune', role, lieu: 'Brignais', dateDebut: jour(dateDebut), disparuLe,
  });
  const reserve = (p: PersonneSuivie, m: ReturnType<typeof mandat>, senat = new Map()) =>
    reservesDesParlementaires([m], new Map([[p.id, p]]), senat)[0]!.reserve;

  it('publie la mairie gagnée par un député pendant son mandat (élection contestée)', () => {
    const ciotti = personne({ id: 'ciotti', actif: true, debutSiege: jour('2024-07-08') });
    expect(reserve(ciotti, mandat('ciotti', 'maire', '2026-03-27'))).toBeNull();
  });

  it("retient la fonction exécutive qu'un suppléant tenait avant d'entrer à l'Assemblée, pas son siège au conseil", () => {
    const suppleante = personne({ id: 's', actif: true, debutSiege: jour('2026-10-08') });
    expect(reserve(suppleante, mandat('s', 'adjoint', '2026-03-28'))).toBe('anterieur_au_siege');
    expect(reserve(suppleante, mandat('s', 'membre', '2026-03-28'))).toBeNull();
  });

  it('suit le Sénat pour un sénateur en exercice', () => {
    const berard = personne({ id: 'berard', actif: true, chambre: 'senat', sourceId: '21728A', debutSiege: jour('2026-10-01') });
    const senat = (enCours: boolean) => new Map([['21728A', [{ famille: 'commune' as const, role: 'maire' as const, lieu: 'Brignais', enCours }]]]);
    expect(reserve(berard, mandat('berard', 'maire', '2026-03-21'), senat(false))).toBe('termine_senat');
    expect(reserve(berard, mandat('berard', 'maire', '2026-03-21'), senat(true))).toBeNull();
  });

  it('ne dit rien des anciens parlementaires ni des mandats déjà clos', () => {
    const ancien = personne({ id: 'x', chambre: 'senat', sourceId: '1' });
    expect(reserve(ancien, mandat('x', 'maire', '2026-03-21'))).toBeNull();
    const depute = personne({ id: 'y', actif: true, debutSiege: jour('2026-10-08') });
    expect(reserve(depute, mandat('y', 'maire', '2026-03-21', jour('2027-02-20')))).toBeNull();
  });
});

describe('chargerFonctionsLocalesEnVue', () => {
  it('ne donne à la fiche IA que les mairies et présidences publiées', async () => {
    let where: unknown;
    const ligne = (parlementaireId: string, famille: string, role: string, libelle: string) =>
      ({ parlementaireId, cle: `${famille}:${role}:x`, famille, role, libelle });
    const prisma = {
      mandatLocal: {
        findMany: async (args: { where: unknown }) => {
          where = args.where;
          return [
            ligne('ciotti', 'commune', 'maire', 'Maire de Nice'),
            ligne('ciotti', 'intercommunalite', 'president', 'Président du conseil communautaire (Métropole)'),
            ligne('goujon', 'arrondissement', 'maire', "Maire d'arrondissement (Paris, 15e secteur)"),
            ligne('pecresse', 'region', 'president', 'Présidente du conseil régional (Île-de-France)'),
          ];
        },
      },
    };
    const fonctions = await chargerFonctionsLocalesEnVue(prisma as never);
    expect([...fonctions].map(([id, f]) => [id, f.map((x) => x.libelle)])).toEqual([
      ['ciotti', ['Maire de Nice']],
      ['pecresse', ['Présidente du conseil régional (Île-de-France)']],
    ]);
    expect(where).toMatchObject({ disparuLe: null, reserve: null });
  });
});
