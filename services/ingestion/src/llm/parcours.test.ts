import { describe, expect, it } from 'vitest';
import { lireFaits, ordonnerFaits, reverifierFait, verifierFait, type FaitParcours } from './parcours';

const NOM = 'Camille Durand';
const verifier = (article: string, fait: Record<string, unknown>) =>
  verifierFait({ type: 'mandat_local', debut: null, fin: null, preuves: [article], ...fait }, article, NOM);

describe('verifierFait', () => {
  it('garde un fait que la phrase prouve, apostrophes et espaces insécables compris', () => {
    const r = verifier('Directeur de l’IUT du Limousin (2010-2020), Camille Durand est maire de Meuzac de 2008 à 2020.', {
      texte: 'Maire de Meuzac', debut: 2008, fin: 2020,
      preuves: ["Directeur de l'IUT du Limousin (2010-2020), Camille Durand est maire de Meuzac de 2008 à 2020."],
    });
    expect(r).toMatchObject({ fait: { texte: 'Maire de Meuzac', debut: 2008, fin: 2020, termine: true } });
  });

  it('publie le texte avec ses guillemets, que la comparaison ignore', () => {
    const r = verifier('Elle est serveuse au café « La Tocade » de Blois.', { type: 'profession', texte: 'Serveuse au café « La Tocade » de Blois.' });
    expect(r).toMatchObject({ fait: { texte: 'Serveuse au café « La Tocade » de Blois' } });
  });

  it('écarte un fait dont la preuve n’est pas dans l’article', () => {
    expect(verifier('Elle est avocate.', { texte: 'Maire de Pons', preuves: ['Elle est maire de Pons depuis 1995.'] })).toEqual({ rejet: 'preuve introuvable' });
  });

  it('retire une année que la preuve ne porte pas, sans perdre le fait ni sa fin', () => {
    const r = verifier('En janvier 2016, il est élu président du conseil régional.', { texte: 'Président du conseil régional', debut: 2016, fin: 2024 });
    expect(r).toMatchObject({ fait: { debut: 2016, fin: null, termine: true } });
  });

  it('n’invente pas une tête de liste', () => {
    const phrase = 'Elle se présente sur la liste RPR-UDF des élections municipales de Nice de 1995.';
    expect(verifier(phrase, { type: 'candidature', texte: 'Tête de liste RPR-UDF aux élections municipales de Nice' })).toHaveProperty('rejet');
    expect(verifier(phrase, { type: 'candidature', texte: 'Candidate sur la liste RPR-UDF aux élections municipales de Nice' })).toHaveProperty('fait');
  });

  it('écarte les mandats nationaux, mais pas le métier d’un collaborateur', () => {
    expect(verifier('Elle est élue députée du Rhône en 2022.', { texte: 'Députée du Rhône' })).toEqual({ rejet: 'mandat national' });
    expect(verifier('Il est attaché parlementaire de Jean Petit, député du Cher.', { type: 'fonction', texte: 'Attaché parlementaire de Jean Petit, député du Cher' }))
      .toHaveProperty('fait');
  });

  it.each([
    ['salaire et rumeur', 'Il aurait continué à percevoir son salaire de policier après son élection.', 'Policier'],
    ['condamnation', 'En 2024, elle est condamnée pour diffamation, alors conseillère municipale de Pons.', 'Conseillère municipale de Pons'],
    ['famille', 'Ses parents sont employés par la commune.', 'Parents employés par la commune'],
    ['soutien', 'Il soutient Paul Martin pour la primaire de 2016.', 'Soutien de Paul Martin à la primaire'],
  ])('écarte un sujet hors parcours : %s', (_, phrase, texte) => {
    expect(verifier(phrase, { type: 'fonction', texte })).toEqual({ rejet: 'sujet écarté' });
  });

  it('écarte une adhésion sans date, qui se lirait au présent', () => {
    const phrase = 'Membre du parti Les Républicains, elle est maire de Rimplas.';
    expect(verifier(phrase, { type: 'parti', texte: 'Membre du parti Les Républicains' })).toEqual({ rejet: 'adhésion sans date' });
  });

  it('écarte un mot que l’article n’emploie pas', () => {
    expect(verifier('Il devient adjoint au maire de Dijon.', { texte: 'Adjoint au maire de Dijon, chargé des finances' })).toEqual({ rejet: 'mots absents : finances' });
  });
});

describe('lireFaits', () => {
  it('garde les faits prouvés, écarte les autres et les doublons', () => {
    const article = 'Elle est maire de Pons de 1995 à 2017.';
    const fait = { type: 'mandat_local', texte: 'Maire de Pons', debut: 1995, fin: 2017, preuves: [article] };
    const r = lireFaits(JSON.stringify({ faits: [fait, fait, { ...fait, preuves: ['inventé de toutes pièces'] }] }), article, NOM);
    expect(r.faits).toHaveLength(1);
    expect(r.rejets).toHaveLength(1);
  });

  it('lève sur une réponse coupée ou sans liste', () => {
    expect(() => lireFaits('{"faits":[{"type"', '', NOM)).toThrow();
    expect(() => lireFaits('{}', '', NOM)).toThrow('Réponse sans liste');
  });
});

it('ordonnerFaits : études et métiers sans date, puis dans l’ordre du temps', () => {
  const f = (texte: string, type: FaitParcours['type'], debut: number | null, fin: number | null = null): FaitParcours =>
    ({ texte, type, debut, fin, termine: fin !== null, preuves: [] });
  expect(ordonnerFaits([f('d', 'mandat_local', 2014), f('b', 'profession', null), f('c', 'mandat_local', null, 2001), f('a', 'formation', null)]).map((x) => x.texte))
    .toEqual(['a', 'b', 'c', 'd']);
});

describe('reverifierFait', () => {
  const fait: FaitParcours = { type: 'mandat_local', texte: 'Maire de Pons', debut: 1995, fin: null, termine: false, preuves: ['Elle est maire de Pons en 1995.'] };

  it('accepte un fait que ses preuves portent encore', () => {
    expect(reverifierFait(fait, NOM)).toBeNull();
  });

  it('relève une année absente des preuves et un sujet exclu depuis', () => {
    expect(reverifierFait({ ...fait, fin: 2001 }, NOM)).toBe('année sans preuve');
    expect(reverifierFait({ ...fait, texte: 'Condamnée en appel', preuves: ['Elle est condamnée en appel en 1995.'] }, NOM)).toBe('sujet écarté');
  });
});
