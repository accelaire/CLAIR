import { describe, expect, it } from 'vitest';
import { refusFusion, slugSepare, type FicheAFusionner } from './identite-fiches';

describe('slugSepare', () => {
  it('garde le slug de la personne quand il est libre', () => {
    expect(slugSepare('jean-louis-masson', '01060R', false)).toBe('jean-louis-masson');
  });

  it('suffixe le matricule quand le slug est pris, comme les anciens sénateurs (senat-histo)', () => {
    expect(slugSepare('jean-louis-masson', '01060R', true)).toBe('jean-louis-masson-01060r');
  });
});

describe('refusFusion', () => {
  const depute: FicheAFusionner = {
    id: 'pa569',
    slug: 'philippe-bonnecarrere',
    chambre: 'assemblee',
    sourceId: 'PA569',
    prenom: 'Philippe',
    nom: 'Bonnecarrère',
    dateNaissance: new Date('1955-07-12T00:00:00Z'),
    actif: true,
  };
  const senateur: FicheAFusionner = {
    ...depute,
    id: '14089y',
    slug: 'philippe-bonnecarrere-14089y',
    chambre: 'senat',
    sourceId: '14089Y',
    nom: 'BONNECARRÈRE',
    // Une autre source peut stocker une autre heure du même jour.
    dateNaissance: new Date('1955-07-12T12:00:00Z'),
    actif: false,
  };

  it('accepte la même personne dans les deux chambres, nom en capitales et accent compris', () => {
    expect(refusFusion(depute, senateur)).toBeNull();
  });

  it('refuse deux fiches de la même chambre', () => {
    expect(refusFusion(depute, { ...senateur, chambre: 'assemblee' })).toMatch(/deux fiches assemblee/);
  });

  it('refuse des homonymes nés un autre jour (Jean-Louis Masson)', () => {
    expect(refusFusion(depute, { ...senateur, dateNaissance: new Date('1947-01-01T00:00:00Z') })).toMatch(/naissance/);
    expect(refusFusion({ ...depute, dateNaissance: null }, { ...senateur, dateNaissance: null })).toMatch(/naissance/);
  });

  it('refuse des noms différents', () => {
    expect(refusFusion(depute, { ...senateur, prenom: 'Pierre' })).toMatch(/noms différents/);
  });

  it('refuse d’absorber la fiche active : sa chambre la synchronise', () => {
    expect(refusFusion({ ...senateur, actif: false }, { ...depute, actif: true })).toMatch(/est active/);
  });

  it('refuse une fiche sans identifiant à ranger, et une fiche dans elle-même', () => {
    expect(refusFusion(depute, { ...senateur, sourceId: null })).toMatch(/identifiant/);
    expect(refusFusion(depute, depute)).toMatch(/elle-même/);
  });
});
