import { describe, it, expect } from 'vitest';
import { jourAParis, membresEntendus, normaliser, occurrenceRetenue, pointsDeLOdj, type PosteCandidat } from './auditions-gouvernement';

function poste(p: Partial<PosteCandidat> & { nom: string }): PosteCandidat {
  return {
    posteId: `poste-${p.nom}`,
    membreId: `membre-${p.nom}`,
    rangProtocolaire: 10,
    debut: '2026-10-12',
    fin: null,
    ...p,
    nom: normaliser(p.nom).trim(),
  };
}

describe('normaliser', () => {
  it('ignore accents, casse et ponctuation', () => {
    expect(normaliser("Audition de M. Laurent Nuñez, ministre de l'Intérieur."))
      .toBe(' audition de m laurent nunez , ministre de l interieur ');
    expect(normaliser('Édouard GEFFRAY')).toBe(' edouard geffray ');
  });

  it('découpe les noms composés et les apostrophes typographiques', () => {
    expect(normaliser('Jean-Noël Barrot')).toBe(' jean noel barrot ');
    expect(normaliser('Mme Amélie de Montchalin’s')).toBe(' mme amelie de montchalin s ');
  });

  it('décode les entités HTML laissées dans les ordres du jour', () => {
    expect(normaliser('Majda Adžovi&#263; &amp; M. X')).toBe(' majda adzovic m x ');
    expect(normaliser('Fran&#xE7;ois')).toBe(' francois ');
  });

  it('défait les ligatures', () => {
    expect(normaliser('Cœur Æther')).toBe(' coeur aether ');
  });

  it('rend un espace seul pour un texte vide', () => {
    expect(normaliser('')).toBe(' ');
    expect(normaliser(' — ')).toBe(' ');
  });
});

describe('normaliser, parenthèses', () => {
  it('garde les parenthèses en mots à part', () => {
    expect(normaliser('(Mme Olga Givernet)')).toBe(' ( mme olga givernet ) ');
  });
});

describe('pointsDeLOdj', () => {
  it("découpe aux retours à la ligne, aux « | » et au tiret d'intitulé, pas au point-virgule", () => {
    expect(pointsDeLOdj('PLF 2027 - Audition de Maud Bregeon | Examen du rapport\rAudition de A ; B')).toEqual([
      ' plf 2027 ', ' audition de maud bregeon ', ' examen du rapport ', ' audition de a b ',
    ]);
  });

  it("garde un nom composé d'un trait d'union", () => {
    expect(pointsDeLOdj('Audition de M. Jean-Noël Barrot')).toEqual([' audition de m jean noel barrot ']);
  });
});

// Cas relevés dans les ordres du jour réels (base locale, réunions depuis mai 2024).
describe('occurrenceRetenue', () => {
  const retenu = (texte: string, nom: string) =>
    pointsDeLOdj(texte).some((p) => occurrenceRetenue(p, normaliser(nom).trim()));

  it('retient une audition, une table ronde, une allocution', () => {
    expect(retenu("Audition de M. Jean-Noël Barrot, ministre de l'Europe et des affaires étrangères", 'Jean-Noël Barrot')).toBe(true);
    expect(retenu('table ronde sur le thème « Parité » réunissant M. Michel Fournier, ministre délégué chargé de la Ruralité, Mme Léa X', 'Michel Fournier')).toBe(true);
    expect(retenu('audition de M. Gérald Darmanin, garde des Sceaux, ministre de la Justice, ancien ministre de l’Intérieur, et de M. Grégory Canal, ancien conseiller du ministre', 'Gérald Darmanin')).toBe(true);
    expect(retenu('audition de M. Laurent Marcangeli, ministre de l’action publique, ancien député', 'Laurent Marcangeli')).toBe(true);
    expect(retenu('Table-ronde avec : M. Bruno Ricard, directeur des Archives nationales ; Mme Patricia Mirallès, ministre déléguée', 'Patricia Mirallès')).toBe(true);
  });

  it("écarte le ministre remplacé à la commission", () => {
    expect(retenu('élection du président de la commission, en remplacement de M. Jean-Noël Barrot, démissionnaire.', 'Jean-Noël Barrot')).toBe(false);
    expect(retenu('élection de deux vice-présidents, en remplacement de Mme Geneviève Darrieussecq et de M. Jean-Louis Thiériot', 'Jean-Louis Thiériot')).toBe(false);
    expect(retenu('nomination d’un vice-président, en remplacement de Mme Eléonore Caroit, nommée ministre déléguée', 'Eléonore Caroit')).toBe(false);
  });

  it('écarte le cabinet et les conseillers du ministre', () => {
    expect(retenu('audition de Mme Marie-Doha Besancenot, conseillère communication stratégique au cabinet de M. Jean-Noël Barrot, ministre', 'Jean-Noël Barrot')).toBe(false);
    expect(retenu('M. Gaëtan Santos, conseiller de la ministre Annie Genevard chargé du Parlement', 'Annie Genevard')).toBe(false);
    expect(retenu('Mme Alice Remory, conseillère parlementaire et M. Jordan Challier, conseiller spécial auprès du Cabinet de Stéphanie Rist, ministre de la santé', 'Stéphanie Rist')).toBe(false);
    expect(retenu('audition de M. Aurélien Rousseau, ancien directeur de cabinet de Mme Élisabeth Borne, ancienne première ministre', 'Élisabeth Borne')).toBe(false);
    expect(retenu('Cabinet de la ministre de la transition écologique (Mme Agnès Pannier Runacher) Mme Lisa Broutté, conseillère parlementaire', 'Agnès Pannier-Runacher')).toBe(false);
  });

  it("retient « ancien … » quand l'apposition suivante est un titre en cours", () => {
    expect(retenu('audition de M. Manuel Valls, ancien premier ministre, ministre d’État, ministre des outre-mer ; questions diverses', 'Manuel Valls')).toBe(true);
    expect(retenu('audition de Mme Élisabeth Borne, ancienne première ministre, dans le cadre des travaux', 'Élisabeth Borne')).toBe(false);
    expect(retenu('audition de Mme Charlotte Parmentier-Lecocq, ancienne ministre déléguée auprès de la ministre du travail, chargée de l’autonomie', 'Charlotte Parmentier-Lecocq')).toBe(false);
  });

  it('écarte un nom cité entre parenthèses ou suivi d’une qualité qui n’est pas celle de ministre', () => {
    expect(retenu('examen du rapport d’application de la loi (Mme Charlotte Parmentier-Lecocq et M. Sébastien Delogu, rapporteurs).', 'Charlotte Parmentier-Lecocq')).toBe(false);
    expect(retenu('M. Éric Woerth, député et ancien ministre, auteur du rapport Décentralisation', 'Éric Woerth')).toBe(false);
    expect(retenu('désignation d’un rapporteur, Mme Anne Le Hénanff, devenue ministre', 'Anne Le Hénanff')).toBe(false);
  });

  it("écarte l'auteur d'un texte", () => {
    expect(retenu('examen de la proposition de loi de Mme Aurore Bergé visant à renforcer la lutte contre les violences (n° 669)', 'Aurore Bergé')).toBe(false);
    expect(retenu('remise du rapport Femmes et sciences à Edouard Geffray, ministre de l’éducation nationale', 'Édouard Geffray')).toBe(true);
  });

  it('retient le nom si une autre occurrence du point est la bonne', () => {
    expect(retenu('audition de Mme Rachida Dati, ministre de la Culture, accompagnée de M. X, conseiller de Mme Rachida Dati', 'Rachida Dati')).toBe(true);
  });
});

describe('jourAParis', () => {
  it('rend le jour à Paris, pas en UTC', () => {
    // 23 h 30 UTC le 1er décembre = 0 h 30 le 2 à Paris (heure d'hiver)
    expect(jourAParis(new Date('2026-12-01T23:30:00Z'))).toBe('2026-12-02');
    // 22 h 30 UTC le 1er juillet = 0 h 30 le 2 à Paris (heure d'été)
    expect(jourAParis(new Date('2026-07-01T22:30:00Z'))).toBe('2026-07-02');
    expect(jourAParis(new Date('2026-12-01T10:00:00Z'))).toBe('2026-12-01');
  });
});

describe('membresEntendus', () => {
  const nunez = poste({ nom: 'Laurent Nunez' });

  it('retrouve un membre en fonction malgré les accents', () => {
    const odj = pointsDeLOdj("Audition de M. Laurent Nuñez, ministre de l'Intérieur");
    expect(membresEntendus(odj, '2026-11-04', [nunez])).toEqual([
      { membreId: 'membre-Laurent Nunez', posteId: 'poste-Laurent Nunez' },
    ]);
  });

  it('exige le prénom et le nom, en mots entiers', () => {
    expect(membresEntendus(pointsDeLOdj('Audition de M. Nuñez'), '2026-11-04', [nunez])).toEqual([]);
    expect(membresEntendus(pointsDeLOdj('Audition de M. Laurent Nunezzi'), '2026-11-04', [nunez])).toEqual([]);
    expect(membresEntendus(pointsDeLOdj('Audition de M. Florent Laurent Nunez'), '2026-11-04', [nunez])).toHaveLength(1);
  });

  it("respecte les bornes du poste, jour de début et jour de fin compris", () => {
    const p = poste({ nom: 'Jean-Michel Blanquer', debut: '2017-05-17', fin: '2022-05-20' });
    const odj = pointsDeLOdj("Audition de M. Jean-Michel Blanquer, ministre de l'éducation nationale");
    expect(membresEntendus(odj, '2026-11-04', [p])).toEqual([]);
    expect(membresEntendus(odj, '2017-05-16', [p])).toEqual([]);
    expect(membresEntendus(odj, '2017-05-17', [p])).toHaveLength(1);
    expect(membresEntendus(odj, '2022-05-20', [p])).toHaveLength(1);
    expect(membresEntendus(odj, '2022-05-21', [p])).toEqual([]);
  });

  it('garde un membre une fois, au poste le mieux placé ce jour-là', () => {
    const ministre = poste({ nom: 'Maud Bregeon', posteId: 'ministre', membreId: 'bregeon', rangProtocolaire: 5 });
    const porteParole = poste({ nom: 'Maud Bregeon', posteId: 'porte-parole', membreId: 'bregeon', rangProtocolaire: 30 });
    const odj = pointsDeLOdj('PLF 2027 - Audition de Maud Bregeon');
    expect(membresEntendus(odj, '2026-11-04', [porteParole, ministre])).toEqual([
      { membreId: 'bregeon', posteId: 'ministre' },
    ]);
  });

  it('à rang égal, garde le poste le plus ancien, puis le plus petit identifiant', () => {
    const a = poste({ nom: 'Maud Bregeon', posteId: 'b', membreId: 'bregeon', debut: '2026-10-01' });
    const b = poste({ nom: 'Maud Bregeon', posteId: 'a', membreId: 'bregeon', debut: '2026-10-12' });
    const c = poste({ nom: 'Maud Bregeon', posteId: 'c', membreId: 'bregeon', debut: '2026-10-01' });
    const odj = pointsDeLOdj('Audition de Maud Bregeon');
    expect(membresEntendus(odj, '2026-11-04', [b, c, a])).toEqual([{ membreId: 'bregeon', posteId: 'b' }]);
  });

  it('retrouve plusieurs membres d’une même audition, triés', () => {
    const postes = [poste({ nom: 'Stéphanie Rist' }), poste({ nom: 'Gérald Darmanin' }), poste({ nom: 'Édouard Geffray' })];
    const odj = pointsDeLOdj('PJL Protection des enfants - Audition de MM. Gérald Darmanin, Edouard Geffray et Mme Stéphanie Rist');
    expect(membresEntendus(odj, '2026-11-04', postes).map((a) => a.membreId)).toEqual([
      'membre-Gérald Darmanin', 'membre-Stéphanie Rist', 'membre-Édouard Geffray',
    ]);
  });

  it("rattache un ministre entendu dont le texte figure dans l'intitulé du point", () => {
    const odj = pointsDeLOdj('Projet de loi de finances pour 2027 - Audition de M. Laurent Nuñez, ministre de l’Intérieur');
    expect(membresEntendus(odj, '2026-11-04', [nunez])).toHaveLength(1);
  });

  it('ignore un poste sans nom exploitable', () => {
    expect(membresEntendus(pointsDeLOdj('Audition'), '2026-11-04', [{ ...nunez, nom: '' }])).toEqual([]);
  });
});
