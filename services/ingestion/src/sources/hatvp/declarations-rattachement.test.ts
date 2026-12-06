import { describe, it, expect } from 'vitest';

import type { DeclarationListee } from './declarations-normalisation';
import { indexRattachement, rattacher, type MembreConnu, type ParlementaireConnu } from './declarations-rattachement';

const ligne = (p: Partial<DeclarationListee>): DeclarationListee => ({
  urlDossier: '/pages_nominatives/x', civilite: null, prenom: 'Élisabeth', nom: 'BORNE', typeMandat: 'depute',
  typeDocument: 'dia', qualite: null, departement: '14', dateDepot: '2025-01-01', datePublication: null,
  statut: 'Livrée', nomFichier: null, document: null, identifiantParlementaire: null, ...p,
});

const parl = (p: Partial<ParlementaireConnu & { sourceId: string | null }>): ParlementaireConnu & { sourceId: string | null } => ({
  id: 'p-borne', prenom: 'Élisabeth', nom: 'Borne', sourceId: 'PA1', mandats: [{ chambre: 'assemblee', dateFin: null, departement: '14' }], ...p,
});
const membre = (m: Partial<MembreConnu>): MembreConnu => ({
  id: 'm1', prenom: 'Alice', nom: 'Rufo', parlementaireId: null, finsPostes: [null], ...m,
});

const index = (d: { parlementaires?: ReturnType<typeof parl>[]; identifiants?: Array<{ sourceId: string; parlementaireId: string }>; membres?: MembreConnu[] }) =>
  indexRattachement({
    parlementaires: d.parlementaires ?? [], identifiants: d.identifiants ?? [], membres: d.membres ?? [], aujourdhui: '2026-12-06',
  });

describe('rattacher : parlementaires', () => {
  it('par l’identifiant publié par la HATVP, y compris un identifiant rangé (élu passé au Sénat)', () => {
    const i = index({ parlementaires: [parl({ id: 'p1', sourceId: 'PA841729' })], identifiants: [{ sourceId: '21077M', parlementaireId: 'p1' }] });
    expect(rattacher([ligne({ identifiantParlementaire: 'PA841729' })], i)).toMatchObject({ parlementaireId: 'p1', liaison: 'identifiant', conflit: null });
    expect(rattacher([ligne({ typeMandat: 'senateur', identifiantParlementaire: '21077M' })], i)).toMatchObject({ parlementaireId: 'p1', liaison: 'identifiant' });
  });

  it('deux identifiants de deux fiches : aucune', () => {
    const i = index({ parlementaires: [parl({ id: 'p1', sourceId: 'PA1' }), parl({ id: 'p2', sourceId: '1A', prenom: 'X', nom: 'Y' })] });
    const r = rattacher([ligne({ identifiantParlementaire: 'PA1' }), ligne({ typeMandat: 'senateur', identifiantParlementaire: '1A' })], i);
    expect(r).toMatchObject({ parlementaireId: null, liaison: null });
    expect(r.conflit).toMatch(/plusieurs fiches/);
  });

  it('un identifiant inconnu ne se rabat pas sur le nom', () => {
    const i = index({ parlementaires: [parl({ sourceId: 'PA1' })] });
    const r = rattacher([ligne({ identifiantParlementaire: 'PA999' })], i);
    expect(r.parlementaireId).toBeNull();
    expect(r.conflit).toMatch(/identifiant inconnu/);
  });

  it('sans identifiant : le nom exact, seul dans la chambre et le département', () => {
    expect(rattacher([ligne({})], index({ parlementaires: [parl({})] }))).toMatchObject({ parlementaireId: 'p-borne', liaison: 'nom_unique' });
    // Département différent
    expect(rattacher([ligne({ departement: '75' })], index({ parlementaires: [parl({})] })).parlementaireId).toBeNull();
    // Autre chambre
    expect(rattacher([ligne({ typeMandat: 'senateur' })], index({ parlementaires: [parl({})] })).parlementaireId).toBeNull();
    // Homonymes dans la chambre
    const r = rattacher([ligne({ departement: null })], index({
      parlementaires: [parl({}), parl({ id: 'p-autre', mandats: [{ chambre: 'assemblee', dateFin: null, departement: '33' }] })],
    }));
    expect(r.parlementaireId).toBeNull();
    expect(r.conflit).toMatch(/2 parlementaires/);
  });

  it('sans identifiant : un mandat fini depuis plus de deux ans ne compte pas', () => {
    const ancien = parl({ mandats: [{ chambre: 'assemblee', dateFin: '2022-06-21', departement: '14' }] });
    expect(rattacher([ligne({})], index({ parlementaires: [ancien] })).parlementaireId).toBeNull();
    const recent = parl({ mandats: [{ chambre: 'assemblee', dateFin: '2026-09-30', departement: '14' }] });
    expect(rattacher([ligne({ typeDocument: 'dspfm' })], index({ parlementaires: [recent] })).parlementaireId).toBe('p-borne');
  });

  it('le membre du Gouvernement qui porte cette fiche', () => {
    const i = index({ parlementaires: [parl({ id: 'p1', sourceId: 'PA1' })], membres: [membre({ id: 'm-borne', prenom: 'Élisabeth', nom: 'Borne', parlementaireId: 'p1' })] });
    expect(rattacher([ligne({ identifiantParlementaire: 'PA1' })], i)).toMatchObject({ parlementaireId: 'p1', membreGouvernementId: 'm-borne', liaison: 'identifiant' });
  });
});

describe('rattacher : membres du Gouvernement', () => {
  const gouv = (p: Partial<DeclarationListee> = {}) => ligne({ typeMandat: 'gouvernement', prenom: 'Alice', nom: 'RUFO', departement: null, ...p });

  it('le nom exact, seul parmi les membres en fonction ou partis depuis moins de deux ans', () => {
    expect(rattacher([gouv()], index({ membres: [membre({})] }))).toMatchObject({ membreGouvernementId: 'm1', parlementaireId: null, liaison: 'nom_unique' });
    expect(rattacher([gouv()], index({ membres: [membre({ finsPostes: ['2026-10-20'] })] })).membreGouvernementId).toBe('m1');
    expect(rattacher([gouv()], index({ membres: [membre({ finsPostes: ['2020-07-03'] })] })).membreGouvernementId).toBeNull();
  });

  it('deux membres du même nom : aucun', () => {
    const r = rattacher([gouv()], index({ membres: [membre({}), membre({ id: 'm2' })] }));
    expect(r.membreGouvernementId).toBeNull();
    expect(r.liaison).toBeNull();
    expect(r.conflit).toMatch(/2 membres/);
  });

  it('un ministre parlementaire : sa fiche aussi', () => {
    const r = rattacher([gouv({ prenom: 'Gérald', nom: 'DARMANIN' })], index({ membres: [membre({ prenom: 'Gérald', nom: 'Darmanin', parlementaireId: 'p-darmanin' })] }));
    expect(r).toMatchObject({ membreGouvernementId: 'm1', parlementaireId: 'p-darmanin', liaison: 'nom_unique' });
  });

  it('un membre dont la fiche contredit l’identifiant de la liste : pas de membre', () => {
    const i = index({
      parlementaires: [parl({ id: 'p1', sourceId: 'PA1', prenom: 'Alice', nom: 'Rufo' })],
      membres: [membre({ parlementaireId: 'p-autre' })],
    });
    const r = rattacher([ligne({ prenom: 'Alice', nom: 'RUFO', identifiantParlementaire: 'PA1' }), gouv()], i);
    expect(r).toMatchObject({ parlementaireId: 'p1', membreGouvernementId: null });
    expect(r.conflit).toMatch(/autre fiche/);
  });
});
