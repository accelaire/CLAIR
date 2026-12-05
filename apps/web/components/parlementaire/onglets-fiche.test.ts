import { describe, expect, it } from 'vitest';
import { ongletsVisibles } from './onglets-fiche';
import { mentionFinDeMandat } from '../../lib/meta-parlementaire';

describe('ongletsVisibles', () => {
  it('masque les listes vides, dans l’ordre des onglets', () => {
    // Sébastien Lecornu : onze votes, tous empêchés ; ses prises de parole de ministre.
    expect(ongletsVisibles({ votes: 0, interventions: 167, amendements: 0, questions: 0 })).toEqual(['interventions']);
    expect(ongletsVisibles({ votes: 396, interventions: 0, amendements: 97, questions: 0 })).toEqual(['votes', 'amendements']);
    expect(ongletsVisibles({ votes: 0, interventions: 0, amendements: 0, questions: 0 })).toEqual([]);
    // Faucillon : ses questions au Gouvernement, après les amendements.
    expect(ongletsVisibles({ votes: 2_000, interventions: 300, amendements: 900, questions: 48 })).toEqual([
      'votes',
      'interventions',
      'amendements',
      'questions',
    ]);
    expect(ongletsVisibles({ votes: 2_000, interventions: 300, amendements: 900, questions: 0 })).not.toContain('questions');
  });

  it('garde un onglet dont la taille manque (réponse en cache avant son ajout)', () => {
    expect(ongletsVisibles({ votes: 10, interventions: 0, amendements: 3 })).toEqual(['votes', 'amendements', 'questions']);
  });

  it('garde tous les onglets sans la taille des listes (réponse en cache)', () => {
    expect(ongletsVisibles(undefined)).toEqual(['votes', 'interventions', 'amendements', 'questions']);
  });

  it('questions reçues : seulement pour un ministre qui en a reçu', () => {
    // Darmanin : 2 questions posées comme député, 9 418 reçues comme ministre.
    expect(ongletsVisibles({ votes: 34, interventions: 414, amendements: 0, questions: 2 }, 9_418)).toEqual([
      'votes',
      'interventions',
      'questions',
      'questions-recues',
    ]);
    expect(ongletsVisibles({ votes: 34, interventions: 414, amendements: 0, questions: 2 })).not.toContain('questions-recues');
  });

  it('ses lois : seulement pour un ministre dont un projet est devenu loi', () => {
    expect(ongletsVisibles({ votes: 34, interventions: 414, amendements: 0, questions: 2 }, 9_418, 31)).toEqual([
      'votes',
      'interventions',
      'questions',
      'questions-recues',
      'application',
    ]);
    expect(ongletsVisibles({ votes: 34, interventions: 414, amendements: 0, questions: 2 }, 9_418)).not.toContain('application');
  });
});

describe('mentionFinDeMandat', () => {
  it('nomme le mandat sous un titre au Gouvernement', () => {
    expect(mentionFinDeMandat('ancien sénateur', true, true)).toBe('Ancien sénateur · dernier groupe :');
    expect(mentionFinDeMandat('ancienne députée', true, false)).toBe('Ancienne députée');
  });

  it('garde « Mandat terminé » ailleurs', () => {
    expect(mentionFinDeMandat('ancien député', false, true)).toBe('Mandat terminé · dernier groupe :');
  });
});
