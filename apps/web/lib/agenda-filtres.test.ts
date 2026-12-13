import { describe, expect, it } from 'vitest';
import {
  AUCUN_FILTRE,
  actePasse,
  categorieDeReunion,
  evenementPasse,
  lireFiltres,
  nombreDeFiltres,
  normaliserRecherche,
  optionsOrganes,
  reunionPasse,
  type FiltresAgenda,
  type ReunionFiltrable,
} from './agenda-filtres';

const filtres = (f: Partial<FiltresAgenda>): FiltresAgenda => ({ ...AUCUN_FILTRE, ...f });
const params = (q: string) => new URLSearchParams(q);

const finances: ReunionFiltrable = {
  uid: 'RUANR5L17S2027IDC461449',
  type: 'commission',
  dateDebut: '2026-10-28T15:00:00.000Z',
  odjResume: 'audition de M. Laurent Nuñez, ministre de l’Intérieur',
  captationVideo: true,
  commission: { slug: 'cion-fin-an', nom: 'Commission des finances', type: 'permanente', chambre: 'assemblee' },
  membresGouvernement: [{ prenom: 'Laurent', nom: 'Nunez' }],
};
const seanceSenat: ReunionFiltrable = {
  uid: 'SENAT_AGENDA_SEANCE_20261028',
  type: 'seance',
  dateDebut: '2026-10-28T13:30:00.000Z',
  odjResume: 'Projet de loi de finances pour 2027',
  commission: { slug: 'senat', nom: 'Sénat', type: 'hemicycle', chambre: 'senat' },
};
const amitie: ReunionFiltrable = {
  uid: 'RUANR5L17S2027IDC1',
  type: 'commission',
  dateDebut: '2026-10-28T10:00:00.000Z',
  odjResume: 'Déjeuner en l’honneur de l’ambassadeur',
  commission: { slug: 'ga-italie', nom: "Groupe d'amitié France-Italie", type: 'groupe_amitie', chambre: 'assemblee' },
};
const rapporteurs: ReunionFiltrable = { uid: 'RUANR5L17S2027IDC2', type: 'commission', dateDebut: '2026-10-28T09:00:00.000Z', commission: null };

describe('categorieDeReunion', () => {
  it('range chaque nature d’organe', () => {
    expect(categorieDeReunion(seanceSenat)).toBe('seances');
    expect(categorieDeReunion(finances)).toBe('commissions');
    expect(categorieDeReunion(amitie)).toBe('autres');
    expect(categorieDeReunion({ type: 'commission', commission: { type: 'mission_info' } })).toBe('missions');
    expect(categorieDeReunion({ type: 'initiative_parlementaire', commission: null })).toBe('autres');
  });

  it('met avec les missions une réunion AN sans organe rattaché', () => {
    expect(categorieDeReunion(rapporteurs)).toBe('missions');
  });
});

describe('lireFiltres', () => {
  it('lit les filtres et ignore les valeurs inconnues', () => {
    expect(lireFiltres(params('q=nunez&chambre=senat&types=seances,gouvernement,inconnu&organes=a,b&video=1'))).toEqual({
      q: 'nunez', chambre: 'senat', types: ['seances', 'gouvernement'], organes: ['a', 'b'], video: true,
    });
    expect(lireFiltres(params('chambre=europe&video=oui'))).toEqual(AUCUN_FILTRE);
  });

  it('traduit l’ancien paramètre `type` des liens déjà partagés', () => {
    expect(lireFiltres(params('type=seance')).types).toEqual(['seances']);
    expect(lireFiltres(params('type=commission')).types).toEqual(['commissions', 'missions', 'autres']);
    expect(lireFiltres(params('type=evenement')).types).toEqual(['reperes']);
    expect(lireFiltres(params('type=seance&types=gouvernement')).types).toEqual(['gouvernement']);
  });

  it('compte un filtre par critère', () => {
    expect(nombreDeFiltres(AUCUN_FILTRE)).toBe(0);
    expect(nombreDeFiltres(filtres({ q: ' ', types: ['seances', 'reperes'], video: true }))).toBe(2);
  });
});

describe('normaliserRecherche', () => {
  it('ignore accents, casse et ponctuation', () => {
    expect(normaliserRecherche('  Nuñez, l’Intérieur ')).toBe('nunez l interieur');
  });
});

describe('reunionPasse', () => {
  it('laisse tout passer sans filtre', () => {
    for (const r of [finances, seanceSenat, amitie, rapporteurs]) expect(reunionPasse(r, AUCUN_FILTRE)).toBe(true);
  });

  it('filtre par chambre, y compris sans organe rattaché', () => {
    expect(reunionPasse(seanceSenat, filtres({ chambre: 'assemblee' }))).toBe(false);
    expect(reunionPasse(rapporteurs, filtres({ chambre: 'assemblee' }))).toBe(true);
  });

  it('cumule les types cochés, et compte une audition dans « Gouvernement »', () => {
    const f = filtres({ types: ['seances', 'gouvernement'] });
    expect(reunionPasse(seanceSenat, f)).toBe(true);
    expect(reunionPasse(finances, f)).toBe(true);
    expect(reunionPasse(amitie, f)).toBe(false);
    expect(reunionPasse(finances, filtres({ types: ['autres'] }))).toBe(false);
  });

  it('filtre par organe et sur la vidéo', () => {
    expect(reunionPasse(finances, filtres({ organes: ['cion-fin-an'] }))).toBe(true);
    expect(reunionPasse(amitie, filtres({ organes: ['cion-fin-an'] }))).toBe(false);
    expect(reunionPasse(rapporteurs, filtres({ organes: ['cion-fin-an'] }))).toBe(false);
    expect(reunionPasse(finances, filtres({ video: true }))).toBe(true);
    expect(reunionPasse(amitie, filtres({ video: true }))).toBe(false);
    expect(reunionPasse({ ...amitie, urlVideo: 'https://videos.assemblee-nationale.fr/x' }, filtres({ video: true }))).toBe(true);
  });

  it('cherche tous les mots, sans accents, dans l’ordre du jour, l’organe et les ministres entendus', () => {
    expect(reunionPasse(finances, filtres({ q: 'nunez interieur' }))).toBe(true);
    expect(reunionPasse(finances, filtres({ q: 'finances' }))).toBe(true);
    expect(reunionPasse(finances, filtres({ q: 'nunez budget' }))).toBe(false);
    expect(reunionPasse(seanceSenat, filtres({ q: 'séance' }))).toBe(true);
  });
});

describe('evenementPasse et actePasse', () => {
  const repere = { titre: 'Suspension des travaux', description: null, chambre: null };
  const acte = { chambre: 'assemblee', textes: ['49.3', 'Projet de loi de finances pour 2026'] };

  it('montre repères et actes sans filtre, ou quand leur type est coché', () => {
    expect(evenementPasse(repere, AUCUN_FILTRE)).toBe(true);
    expect(actePasse(acte, AUCUN_FILTRE)).toBe(true);
    expect(evenementPasse(repere, filtres({ types: ['reperes'] }))).toBe(true);
    expect(evenementPasse(repere, filtres({ types: ['seances'] }))).toBe(false);
    expect(actePasse(acte, filtres({ types: ['gouvernement'] }))).toBe(true);
    expect(actePasse(acte, filtres({ types: ['commissions'] }))).toBe(false);
  });

  it('les cache quand on cherche des réunions par organe ou par vidéo, sauf type coché', () => {
    expect(evenementPasse(repere, filtres({ organes: ['x'] }))).toBe(false);
    expect(actePasse(acte, filtres({ video: true }))).toBe(false);
    expect(actePasse(acte, filtres({ video: true, types: ['gouvernement'] }))).toBe(true);
  });

  it('garde ce qui ne relève d’aucune chambre, et cherche dans le texte', () => {
    expect(evenementPasse(repere, filtres({ chambre: 'senat' }))).toBe(true);
    expect(actePasse(acte, filtres({ chambre: 'senat' }))).toBe(false);
    expect(actePasse(acte, filtres({ q: 'finances 2026' }))).toBe(true);
    expect(evenementPasse(repere, filtres({ q: 'budget' }))).toBe(false);
  });
});

describe('optionsOrganes', () => {
  it('compte les réunions par organe, hors séance, les plus actifs d’abord', () => {
    const autreFinances = { ...finances, uid: 'RUANR5L17S2027IDC3' };
    expect(optionsOrganes([finances, autreFinances, amitie, seanceSenat, rapporteurs], '')).toEqual([
      { value: 'cion-fin-an', label: 'Commission des finances (AN)', count: 2 },
      { value: 'ga-italie', label: "Groupe d'amitié France-Italie (AN)", count: 1 },
    ]);
  });

  it('ne garde que la chambre choisie, sans la répéter', () => {
    expect(optionsOrganes([finances, amitie], 'senat')).toEqual([]);
    expect(optionsOrganes([finances], 'assemblee')).toEqual([{ value: 'cion-fin-an', label: 'Commission des finances', count: 1 }]);
  });
});
