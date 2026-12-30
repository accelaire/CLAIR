import { describe, expect, it } from 'vitest';
import { indexerCommissions, lienDuMandat, type MandatALier } from './commission-d-un-mandat';

const index = indexerCommissions([
  { id: 'burundi', uid: 'PO1', nom: 'France-Burundi' },
  { id: 'cuba', uid: 'PO2', nom: 'France-République de Cuba' },
  { id: 'lois', uid: 'PO3', nom: 'Commission des lois' },
  { id: 'prospective', uid: 'PO4', nom: 'Délégation sénatoriale à la prospective' },
  { id: 'chili-16', uid: 'PO5', nom: 'France-Chili' },
  { id: 'chili-17', uid: 'PO6', nom: 'France-Chili' },
]);
const mandat = (m: Partial<MandatALier>): MandatALier => ({
  sourceUid: null, institution: null, organeRef: null, commissionId: null, ...m,
});
const lien = (m: Partial<MandatALier>, organes: [string, string][] = []) => lienDuMandat(mandat(m), index, new Map(organes));

describe('lienDuMandat', () => {
  it("suit l'identifiant d'organe avant le nom", () => {
    expect(lien({ organeRef: 'PO3', institution: 'France-Burundi' })).toEqual({ organeRef: 'PO3', commissionId: 'lois' });
  });

  it("retrouve l'identifiant d'organe par celui du mandat", () => {
    expect(lien({ sourceUid: 'PM9', institution: 'Commission permanente' }, [['PM9', 'PO3']])).toEqual({
      organeRef: 'PO3', commissionId: 'lois',
    });
  });

  it('accepte un nom exact, sans tenir compte des accents ni de la casse', () => {
    expect(lien({ organeRef: 'DELEGA-PROS', institution: 'delegation sénatoriale à la PROSPECTIVE ' })).toEqual({
      organeRef: 'DELEGA-PROS', commissionId: 'prospective',
    });
  });

  it("ne lie pas le Bureau du Sénat à un groupe d'amitié", () => {
    expect(lien({ sourceUid: 'SENBUR-3122', organeRef: 'SENAT-BUREAU', institution: 'Bureau du Sénat' })).toBeNull();
  });

  it.each(['Commission permanente', "Commission d'enquête", 'Commission', 'République', ''])(
    'ne lie rien sur un nom partiel : « %s »',
    (institution) => expect(lien({ institution })).toBeNull(),
  );

  it('ne choisit pas entre deux commissions du même nom', () => {
    expect(lien({ institution: 'France-Chili' })).toBeNull();
  });

  it("retire un lien que rien ne justifie", () => {
    expect(lien({ sourceUid: 'PM8', institution: 'Commission permanente', commissionId: 'cuba' })).toEqual({
      organeRef: null, commissionId: null,
    });
  });

  it("n'écrit rien quand le lien est déjà bon", () => {
    expect(lien({ organeRef: 'PO3', commissionId: 'lois' })).toBeNull();
  });
});
