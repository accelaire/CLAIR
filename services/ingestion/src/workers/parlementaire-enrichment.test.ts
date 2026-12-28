import { describe, it, expect } from 'vitest';
import { libelleCirconscription, miseAJourMandatEnrichi } from './parlementaire-enrichment';

// Organe de F. Boccaletti tel que le gardait le snapshot AMO10 de sa fiche
// après son départ de l'Assemblée, le 10/11/2026.
const commission = {
  typeOrgane: 'COMPER',
  institution: 'Commission permanente',
  qualite: 'Membre',
  dateDebut: '2024-07-20',
  sourceUid: 'PM846159',
  organeRef: 'PO59046',
};

describe('miseAJourMandatEnrichi', () => {
  it('ne rouvre pas un mandat que la source donne sans date de fin', () => {
    expect(miseAJourMandatEnrichi({ ...commission, dateFin: null })).not.toHaveProperty('dateFin');
    expect(miseAJourMandatEnrichi(commission)).not.toHaveProperty('dateFin');
  });

  it('écrit la date de fin que la source publie', () => {
    expect(miseAJourMandatEnrichi({ ...commission, dateFin: '2026-11-10' }).dateFin).toEqual(new Date('2026-11-10'));
  });
});

describe('libelleCirconscription', () => {
  it('ne laisse pas prendre le département pour un numéro de circonscription', () => {
    expect(libelleCirconscription({ nom: '33 - Circonscription 1', departement: '33', numero: 1 })).toBe('1re circonscription du département de code 33');
    expect(libelleCirconscription({ nom: '974 - Circonscription 7', departement: '974', numero: 7 })).toBe('7e circonscription du département de code 974');
    expect(libelleCirconscription({ nom: null, departement: 'Rhône', numero: 0 })).toBe('Rhône (0)');
  });
});
