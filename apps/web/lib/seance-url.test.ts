import { describe, expect, it } from 'vitest';
import { seanceDeLaPriseHref, seanceDuVoteHref, voteDOrigine } from './seance-url';

// Scrutin n° 8836 : le débat rattaché commence au rang 98 (défense du 2044,
// discussion commune), M. Sansu défend le 3898 au rang 126.
const SEANCE = { uid: 'RUANR5L17S2027IDS30948', rang: 98 };

describe('seanceDeLaPriseHref', () => {
  it('mène à la prise elle-même quand elle est dans la séance du vote', () => {
    const href = seanceDeLaPriseHref(SEANCE, 's8836', { seanceId: SEANCE.uid, ordre: 126 });
    expect(href).toBe('/reunions/RUANR5L17S2027IDS30948?vote=s8836&rang=126');
    expect(voteDOrigine(href.split('?')[1])).toEqual({ vote: 's8836', rang: 126 });
  });

  it('garde le début du débat pour une prise d’une autre séance ou sans rang', () => {
    const debut = seanceDuVoteHref(SEANCE, 's8836');
    expect(seanceDeLaPriseHref(SEANCE, 's8836', { seanceId: 'RUANR5L17S2027IDS30947', ordre: 12 })).toBe(debut);
    expect(seanceDeLaPriseHref(SEANCE, 's8836', { seanceId: SEANCE.uid, ordre: null })).toBe(debut);
    expect(seanceDeLaPriseHref(SEANCE, 's8836', { ordre: 126 })).toBe(debut);
  });
});
