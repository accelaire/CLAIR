import { describe, it, expect } from 'vitest';
import { debutReelMandat, GROUPES_AN_SANS_COULEUR_SOURCE, periodesDepute, type ANMandat } from './deputes-client';

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe('debutReelMandat', () => {
  it("un suppléant commence à sa prise de fonction, pas à l'élection du titulaire", () => {
    // Suppléant de Gabriel Amard (Rhône, 6e) : élection du 7 juillet 2024, entrée le 8 octobre 2026.
    expect(debutReelMandat(d('2024-07-07'), d('2026-10-08'))).toEqual(d('2026-10-08'));
  });

  it("un élu commence le lendemain de l'élection", () => {
    expect(debutReelMandat(d('2024-07-07'), d('2024-07-08'))).toEqual(d('2024-07-08'));
  });

  it('garde la date publiée sans prise de fonction, ou si elle la précède', () => {
    expect(debutReelMandat(d('2024-07-07'), null)).toEqual(d('2024-07-07'));
    expect(debutReelMandat(d('2024-07-07'), d('2024-07-01'))).toEqual(d('2024-07-07'));
    expect(debutReelMandat(null, d('2024-07-08'))).toEqual(d('2024-07-08'));
  });
});

describe('periodesDepute', () => {
  // Jean-Louis Thiériot (PA643089), AMO30 de la 17e : député, ministre, de nouveau député.
  const mandat = (m: Partial<ANMandat> & { uid: string; typeOrgane: string; dateDebut: string }): ANMandat =>
    ({ '@xsi:type': 'MandatSimple_Type', acteurRef: 'PA643089', legislature: '17', ...m }) as ANMandat;
  const election = { lieu: { region: 'Île-de-France', departement: 'Seine-et-Marne', numDepartement: '77', numCirco: '3' }, causeMandat: 'élections générales', refCirconscription: '' };
  const mandats: ANMandat[] = [
    mandat({ uid: 'PM845679', typeOrgane: 'GP', dateDebut: '2024-07-19', dateFin: '2024-10-27', organes: { organeRef: 'PO845425' } }),
    mandat({ uid: 'PM859171', typeOrgane: 'GP', dateDebut: '2025-01-25', organes: { organeRef: 'PO845425' } }),
    mandat({ uid: 'PM858608', typeOrgane: 'GP', dateDebut: '2025-01-24', dateFin: '2025-01-24', organes: { organeRef: 'PO840056' } }),
    mandat({ uid: 'PM843432', typeOrgane: 'GP', dateDebut: '2024-07-08', dateFin: '2024-07-18', organes: { organeRef: 'PO840056' } }),
    mandat({ uid: 'PM858443', typeOrgane: 'ASSEMBLEE', dateDebut: '2024-07-07', mandature: { datePriseFonction: '2025-01-24' }, election }),
    mandat({ uid: 'PM843431', typeOrgane: 'ASSEMBLEE', dateDebut: '2024-07-07', dateFin: '2024-10-27', mandature: { datePriseFonction: '2024-07-08' }, election }),
    // Mandat d'une autre législature : ignoré.
    mandat({ uid: 'PM1', typeOrgane: 'ASSEMBLEE', legislature: '16', dateDebut: '2022-06-19', election }),
  ];

  it('rend chaque période de la législature, la plus ancienne d’abord, datée à la prise de fonction', () => {
    const p = periodesDepute(mandats, 17);
    expect(p.map((x) => [x.uid, x.dateDebut?.toISOString().slice(0, 10), x.dateFin?.toISOString().slice(0, 10) ?? null])).toEqual([
      ['PM843431', '2024-07-08', '2024-10-27'],
      ['PM858443', '2025-01-24', null],
    ]);
    expect(p[0]).toMatchObject({ departement: '77', numCirco: 3 });
  });

  it('donne à chaque période le groupe de la fin de la période, pas le groupe d’attente du premier jour', () => {
    // Groupe PO840056 (non-inscrits) les premiers jours, puis PO845425.
    expect(periodesDepute(mandats, 17).map((x) => x.groupeRef)).toEqual(['PO845425', 'PO845425']);
  });

  it('sans mandat de député dans la législature : aucune période', () => {
    expect(periodesDepute(mandats, 15)).toEqual([]);
  });
});

describe('GROUPES_AN_SANS_COULEUR_SOURCE', () => {
  it('donne une couleur hexadécimale et une position connue à chaque groupe de la 14e', () => {
    const positions = new Set(['extreme_gauche', 'gauche', 'centre_gauche', 'centre', 'centre_droit', 'droite', 'extreme_droite']);
    expect(Object.keys(GROUPES_AN_SANS_COULEUR_SOURCE)).toHaveLength(10);
    for (const { couleur, position } of Object.values(GROUPES_AN_SANS_COULEUR_SOURCE)) {
      expect(couleur).toMatch(/^#[0-9A-F]{6}$/);
      expect(positions.has(position)).toBe(true);
    }
  });
});
