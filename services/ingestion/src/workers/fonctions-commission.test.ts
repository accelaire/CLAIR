import { describe, expect, it } from 'vitest';
import { chargerFonctionsCommission } from './fonctions-commission';

const j = (s: string) => new Date(`${s}T00:00:00Z`);
const LOIS = "Commission des lois constitutionnelles, de la législation et de l'administration générale de la République";
const ETRANGERES = 'Commission des affaires étrangères';
const ligne = (parlementaireId: string, qualite: string, commission: string | null, debut: string, fin: string | null, typeOrgane = 'COMPER', chambre = 'assemblee') => ({
  parlementaireId, typeOrgane, institution: 'Commission permanente', qualite, dateDebut: j(debut), dateFin: fin ? j(fin) : null,
  commission: commission ? { nom: commission } : null, parlementaire: { actif: true, chambre },
});
const charger = (lignes: ReturnType<typeof ligne>[], presidents: { id: string; groupeId: string }[] = []) => chargerFonctionsCommission({
  mandat: { findMany: async () => lignes }, parlementaire: { findMany: async () => presidents },
} as never, j('2026-12-28'));

describe('chargerFonctionsCommission', () => {
  it('date une présidence par la fin de la précédente (Vincent Caure)', async () => {
    const c = await charger([
      ligne('boudie', 'Président', LOIS, '2025-10-02', '2026-07-19'),
      ligne('caure', 'Président', LOIS, '2026-07-21', '2026-10-02'), ligne('caure', 'Président', LOIS, '2026-10-01', null),
    ]);
    expect(c.presideDepuis('caure')).toBe(2026);
    expect(c.presideDepuis('boudie')).toBeNull();
  });

  it('ne prend pas le renouvellement d’octobre pour un début, et lit la Conférence des présidents (Bruno Fuchs)', async () => {
    const c = await charger([
      ligne('fuchs', 'Présidents des commissions permanentes', null, '2024-10-09', '2026-10-02', 'CONFPT'),
      ligne('fuchs', 'Président', ETRANGERES, '2025-10-02', '2026-10-02'), ligne('fuchs', 'Président', ETRANGERES, '2026-10-01', null),
    ]);
    expect(c.presideDepuis('fuchs')).toBeNull();
    expect(c.contexte({ id: 'fuchs', groupeId: null }).presideAuPlusTardDepuis).toBe(2024);
  });

  it('donne la commission du jour et l’habituelle, sans prendre les membres pour des dirigeants', async () => {
    const c = await charger([ligne('benard', 'Membre', LOIS, '2026-02-05', '2026-12-12'), ligne('benard', 'Membre', ETRANGERES, '2026-12-12', null)]);
    expect(c.habituelle('benard')).toBe(LOIS);
    expect(c.contexte({ id: 'benard', groupeId: null }).siegeA?.map(s => s.commission)).toEqual([ETRANGERES, LOIS]);
    expect(c.parFiche.size).toBe(0);
  });

  it('dit si une autre personne préside le groupe', async () => {
    const c = await charger([], [{ id: 'attal', groupeId: 'epr' }]);
    expect(c.contexte({ id: 'becht', groupeId: 'epr' }).groupePresideParUnAutre).toBe(true);
    expect(c.contexte({ id: 'attal', groupeId: 'epr' }).groupePresideParUnAutre).toBe(false);
    expect(c.contexte({ id: 'autre', groupeId: 'horizons' }).groupePresideParUnAutre).toBe(false);
  });
});
