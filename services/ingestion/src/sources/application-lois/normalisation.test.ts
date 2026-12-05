import { describe, it, expect } from 'vitest';
import {
  COLONNES_LOIS,
  COLONNES_MESURES,
  datePrevue,
  dateIso,
  etatMesure,
  LigneInvalide,
  motsCles,
  normaliserLoi,
  normaliserMesure,
  numeroDuTitre,
  texte,
  verifierColonnes,
  type LigneLoiSource,
  type LigneMesureSource,
} from './normalisation';

const jour = (iso: string) => new Date(`${iso}T00:00:00Z`);

// Lignes réelles du fichier du 04/12/2026, mots-clés raccourcis.
const LOI: LigneLoiSource = {
  'Date de publication de la loi': '2026-12-03',
  'Titre de la loi': 'LOI n° 2026-1112 du 3 décembre 2026 de finances de fin de gestion pour 2026',
  'Identifiant Légifrance de la loi': 'JORFTEXT000055181774',
  'Identifiant Légifrance du dossier législatif': '',
  'Identifiant Assemblée du dossier législatif': '',
  'Chemin Assemblée du dossier législatif': '',
  'Identifiant Sénat du dossier législatif': '',
  "Identifiant de la commission de l'Assemblée saisie au fond": '',
  "Libellé de la commission de l'Assemblée saisie au fond": '',
  'Législature': '17',
  'Présidence': 'Emmanuel Macron',
  'Gouvernement': 'LECORNU II',
  'Loi sans échéancier': 'oui',
  "Loi d'application directe": 'non',
  "Loi autorisant la ratification d'accords internationaux": 'non',
  "Loi d'habilitation (ordonnances)": 'non',
  'Loi de ratification (ordonnances)': 'non',
  'Nombre de mesures à appliquer': '0',
  'Nombre de mesures appliquées': '0',
  "Taux d'application des mesures": '0',
  'Mots-clés': '',
};

const MESURE: LigneMesureSource = {
  'Titre loi': "LOI n° 2002-1095 du 29 août 2002 portant création d'un dispositif de soutien à l'emploi des jeunes en entreprise",
  'Identifiant loi': 'JORFTEXT000000414656',
  'N° ordre': '1',
  'Articles': 'Article 1er 1°',
  'Article 1': '',
  'Identifiant article 1': '',
  'Article 2': '',
  'Identifiant article 2': '',
  'Article 3': '',
  'Identifiant article 3': '',
  'Base légale': 'Code du travail,\u00a0art.  L.322-4-6',
  'Objet': '',
  'Objectif initial de publication, observations': 'Décret n° 2002-1163 du 13/09/2002',
  'Identifiant décret': 'JORFTEXT000000597940',
  'Date prévue': '',
  'État': 'appliqué',
  "Délai d'application (en jours)": '17',
};

describe('verifierColonnes', () => {
  it('accepte les en-têtes attendus, BOM compris', () => {
    expect(() => verifierColonnes('lois', ['\uFEFF' + COLONNES_LOIS[0], ...COLONNES_LOIS.slice(1)])).not.toThrow();
    expect(() => verifierColonnes('mesures', [...COLONNES_MESURES])).not.toThrow();
  });
  it('refuse une colonne en moins, en plus ou renommée', () => {
    expect(() => verifierColonnes('lois', COLONNES_LOIS.slice(1))).toThrow(/colonnes inattendues/);
    expect(() => verifierColonnes('mesures', [...COLONNES_MESURES, 'Lien'])).toThrow(/colonnes inattendues/);
    expect(() => verifierColonnes('mesures', COLONNES_MESURES.map((c) => (c === 'État' ? 'Etat' : c)))).toThrow();
  });
});

describe('champs', () => {
  it('nettoie le texte : blancs réduits, entités décodées, vide = null', () => {
    expect(texte('  Code du travail,\u00a0art.  L.322-4-6 ')).toBe('Code du travail, art. L.322-4-6');
    expect(texte('Recherche &amp; développement')).toBe('Recherche & développement');
    expect(texte(' ')).toBeNull();
  });

  it('lit le numéro de la loi, le premier du titre', () => {
    expect(numeroDuTitre('LOI n° 2017-1339 du 15 septembre 2017 pour la confiance dans la vie politique')).toBe('2017-1339');
    expect(numeroDuTitre('LOI de finances rectificative pour 2002 (n° 2002-1050 du 6 août 2002)')).toBe('2002-1050');
    expect(numeroDuTitre('LOI organique n° 2005-779 du 12 juillet 2005 modifiant la loi organique n° 2001-692')).toBe('2005-779');
    expect(numeroDuTitre('Loi sans numéro')).toBeNull();
  });

  it('lit les dates et refuse une date qui n’existe pas', () => {
    expect(dateIso('2026-12-03')).toEqual(jour('2026-12-03'));
    expect(dateIso('2022-02-29')).toBeNull();
    expect(datePrevue('24/10/2024')).toEqual(jour('2024-10-24'));
    expect(datePrevue('31/12/24')).toEqual(jour('2024-12-31'));
    expect(datePrevue('Décret n° 2024-268 du 25 mars 2024')).toBeNull();
  });

  it('coupe les mots-clés sur les seules virgules collées', () => {
    expect(motsCles("DEVELOPPEMENT DURABLE,COMMISSION NATIONALE D'ORIENTATION, DE SUIVI,CREATION,,CREATION")).toEqual([
      'DEVELOPPEMENT DURABLE', "COMMISSION NATIONALE D'ORIENTATION, DE SUIVI", 'CREATION',
    ]);
    expect(motsCles('')).toEqual([]);
  });

  it('range les états, inconnu compris', () => {
    expect(etatMesure('appliqué')).toBe('appliquee');
    expect(etatMesure("en attente d'application")).toBe('en_attente');
    expect(etatMesure('en attente d’application')).toBe('en_attente');
    expect(etatMesure('sans objet')).toBe('sans_objet');
    expect(etatMesure('abrogé')).toBe('inconnu');
  });
});

describe('normaliserLoi', () => {
  it('lit une loi sans échéancier', () => {
    expect(normaliserLoi(LOI)).toEqual({
      jorftext: 'JORFTEXT000055181774',
      numero: '2026-1112',
      titre: 'LOI n° 2026-1112 du 3 décembre 2026 de finances de fin de gestion pour 2026',
      dateLoi: jour('2026-12-03'),
      legislature: 17,
      dossierLegifrance: null,
      anDossierUid: null,
      senatSignet: null,
      gouvernementSource: 'LECORNU II',
      commissionOrganeUid: null,
      commissionLibelle: null,
      applicationDirecte: false,
      sansEcheancier: true,
      ratificationAccord: false,
      habilitation: false,
      ratificationOrdonnances: false,
      mesuresAttendues: 0,
      mesuresAppliquees: 0,
      motsCles: [],
    });
  });

  it('met le signet Sénat en minuscules', () => {
    expect(normaliserLoi({ ...LOI, 'Identifiant Sénat du dossier législatif': 'PJL16-585' }).senatSignet).toBe('pjl16-585');
  });

  it('refuse un identifiant, une date, un booléen ou un compte illisible', () => {
    expect(() => normaliserLoi({ ...LOI, 'Identifiant Légifrance de la loi': 'JORFDOLE000017760713' })).toThrow(LigneInvalide);
    expect(() => normaliserLoi({ ...LOI, 'Date de publication de la loi': '03/12/2026' })).toThrow(LigneInvalide);
    expect(() => normaliserLoi({ ...LOI, "Loi d'application directe": 'peut-être' })).toThrow(LigneInvalide);
    expect(() => normaliserLoi({ ...LOI, 'Nombre de mesures appliquées': '1.0' })).toThrow(LigneInvalide);
  });
});

describe('normaliserMesure', () => {
  it('lit une mesure appliquée', () => {
    expect(normaliserMesure(MESURE)).toEqual({
      jorftextLoi: 'JORFTEXT000000414656',
      ordre: 1,
      articles: 'Article 1er 1°',
      baseLegale: 'Code du travail, art. L.322-4-6',
      objet: null,
      observation: 'Décret n° 2002-1163 du 13/09/2002',
      texteCid: 'JORFTEXT000000597940',
      datePrevue: null,
      datePrevueSource: null,
      etat: 'appliquee',
      etatSource: 'appliqué',
      delaiJours: 17,
    });
  });

  it('garde la date prévue brute quand elle n’est pas une date', () => {
    const m = normaliserMesure({ ...MESURE, 'Date prévue': 'Décret n° 2024-268 du 25 mars 2024', 'Identifiant décret': '', "Délai d'application (en jours)": '' });
    expect([m.datePrevue, m.datePrevueSource, m.texteCid, m.delaiJours]).toEqual([null, 'Décret n° 2024-268 du 25 mars 2024', null, null]);
  });

  it('refuse un ordre ou un texte d’application illisible', () => {
    expect(() => normaliserMesure({ ...MESURE, 'N° ordre': '' })).toThrow(LigneInvalide);
    expect(() => normaliserMesure({ ...MESURE, 'Identifiant décret': 'LEGITEXT000006072050' })).toThrow(LigneInvalide);
  });
});
