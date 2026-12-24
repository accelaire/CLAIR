import { describe, expect, it } from 'vitest';
import { lireRepertoire, type PublicationHatvp } from './repertoire';

const action = (champs: object = {}) => ({
  reponsablesPublics: ['Collaborateur du Président de la République'],
  decisionsConcernees: ['Lois, y compris constitutionnelles'],
  actionsMenees: ['Envoyer des pétitions, lettres ouvertes, tracts'],
  tiers: ['CABINET X (en propre)'],
  ...champs,
});
const activite = (identifiantFiche: string, actions: object[] = [action()], champs: object = {}) => ({
  publicationCourante: {
    identifiantFiche,
    objet: 'Défendre la filière',
    publicationDate: '28/03/2026 à 10:00:00',
    domainesIntervention: ['Agriculture'],
    actionsRepresentationInteret: actions,
    ...champs,
  },
});
const exercice = (exerciceId: number, champs: object = {}) => ({
  publicationCourante: { exerciceId, dateDebut: '01-01-2025', dateFin: '31-12-2025', noActivite: false, defautDeclaration: false, ...champs },
});
const organisation = (champs: object = {}): PublicationHatvp => ({
  identifiantNational: '123456789',
  typeIdentifiantNational: 'SIREN',
  denomination: 'CABINET X',
  categorieOrganisation: { label: 'Cabinet de conseil' },
  dateCreation: '20/02/2025 14:55:17',
  collaborateurs: [{}, {}],
  ...champs,
});
const lire = (...publications: PublicationHatvp[]) => lireRepertoire({ publications });

describe('lireRepertoire', () => {
  it('lit une organisation, ses exercices, ses activités et ses clients', () => {
    const { organisations, ecarts } = lire(organisation({
      nomUsage: 'X Conseil',
      sigleHatvp: 'X',
      dateCessation: '31/12/2025',
      motifDesinscription: 'CESSATION',
      exercices: [exercice(7, { montantDepense: '< 10 000 euros', nombreSalaries: 0.2, publicationDate: '15/03/2026 à 15:59:01', activites: [activite('ABC')] })],
      clients: [
        { denomination: 'CLIENT A', identifiantNational: '987654321', ancienClient: false, dateAjout: '03-10-2019 19:29', dateCessation: '01/01/2026' },
        { denomination: 'CLIENT B', identifiantNational: '987654322', dateDesactivation: '18-02-2021 12:08' },
      ],
    }));
    expect(ecarts).toMatchObject({ activitesIllisibles: 0, exercicesIllisibles: 0, responsablesInconnus: [] });
    const o = organisations[0]!;
    expect(o).toMatchObject({ siren: '123456789', nomUsage: 'X Conseil', sigle: 'X', nbPersonnes: 2, dateCessation: '2025-12-31', motifCessation: 'CESSATION' });
    expect(o.exercices).toEqual([{
      id: 7, dateDebut: '2025-01-01', dateFin: '2025-12-31', montantLibelle: '< 10 000 euros', montantMin: 0, montantMax: 10_000,
      effectif: 0.2, sansActivite: false, defautDeclaration: false, datePublication: '2026-03-15',
    }]);
    expect(o.activites[0]).toMatchObject({ id: 'ABC', exerciceId: 7, datePublication: '2026-03-28', observation: null, enPropre: true, tiers: [] });
    expect(o.clients).toEqual([
      { nom: 'CLIENT A', identifiantNational: '987654321', ancien: false, dateAjout: '2019-10-03', dateCessation: '2026-01-01' },
      { nom: 'CLIENT B', identifiantNational: '987654322', ancien: true, dateAjout: null, dateCessation: null },
    ]);
  });

  it('deux fiches de même objet restent deux activités', () => {
    const { organisations } = lire(organisation({
      exercices: [exercice(1, { dateDebut: '01-01-2024', dateFin: '31-12-2024', activites: [activite('A')] }), exercice(2, { activites: [activite('B')] })],
    }));
    expect(organisations[0]!.activites.map((a) => [a.id, a.exerciceId])).toEqual([['A', 1], ['B', 2]]);
  });

  it('réunit les actions d’une fiche, et sépare « en propre » des tiers', () => {
    const { organisations } = lire(organisation({
      exercices: [exercice(1, {
        activites: [activite('A', [
          action({ observation: 'Première note', tiers: ['CABINET X (en propre)', 'CLIENT A'] }),
          action({ observation: 'Seconde note', tiers: ['CLIENT B', 'CLIENT A'], reponsablesPublics: ['Collaborateur du Président de la République', 'Agent de l’État - Agent d’administration centrale de l’État'], responsablePublicAutre: 'Cabinet en charge du numérique' }),
        ])],
      })],
    }));
    expect(organisations[0]!.activites[0]).toMatchObject({
      observation: 'Première note\n\nSeconde note',
      enPropre: true,
      tiers: ['CLIENT A', 'CLIENT B'],
      ciblePrecision: 'Cabinet en charge du numérique',
      cibles: [{ type: 'presidence' }, { type: 'administration', organisme: 'Agent d’administration centrale de l’État' }],
    });
  });

  it('écarte et compte ce qui est illisible, sans jamais inventer une date', () => {
    const { organisations, ecarts } = lire(
      organisation({ exercices: [exercice(1, { activites: [activite('A', undefined, { publicationDate: undefined }), activite('B')] }), exercice(2, { dateFin: '' })] }),
      organisation({ identifiantNational: '' }),
    );
    expect(organisations[0]!.activites.map((a) => a.id)).toEqual(['B']);
    expect(ecarts).toMatchObject({ activitesIllisibles: 1, exercicesIllisibles: 1, organisationsSansIdentifiant: 1 });
  });

  it('refuse le fichier si une tranche de dépenses est inconnue', () => {
    expect(() => lire(organisation({ exercices: [exercice(1, { montantDepense: '> = 1 euro' })] }))).toThrow(/> = 1 euro/);
  });

  it('refuse un fichier qui a changé de forme', () => {
    for (const fichier of [null, {}, [], { publications: {} }]) expect(() => lireRepertoire(fichier)).toThrow(/illisible/);
  });

  it('même identifiant deux fois : la plus récente donne la fiche, dans les deux ordres', () => {
    const ancienne = organisation({ denomination: 'AVANT', dateCreation: '01/12/2020 08:00:00', exercices: [exercice(1)] });
    const recente = organisation({ denomination: 'APRÈS', dateCreation: '02/01/2021 08:00:00', exercices: [exercice(2)] });
    for (const ordre of [[ancienne, recente], [recente, ancienne]]) {
      const { organisations, ecarts } = lire(...ordre);
      expect(organisations).toHaveLength(1);
      expect(organisations[0]!.nom).toBe('APRÈS');
      expect(organisations[0]!.exercices.map((e) => e.id)).toEqual([1, 2]);
      expect(ecarts.organisationsEnDouble).toEqual(['123456789']);
    }
  });
});
