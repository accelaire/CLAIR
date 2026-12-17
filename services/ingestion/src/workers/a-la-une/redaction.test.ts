import { describe, expect, it } from 'vitest';
import { choisirVotes, composerFaits, controlerRedaction, effetDeLaMotion, rejetteLeTexte, seancesDepassees, lexiqueGroupes, lireReponseRedaction, nombresDe, promptRedaction, type DonneesFaits } from './redaction';

const donnees: DonneesFaits = {
  intitule: "Budget de l'État pour 2027",
  textes: [
    {
      titre: 'Projet de loi de finances pour 2027',
      procedure: 'Projet de loi de finances',
      etat: 'en_cours',
      depot: new Date('2026-10-01T10:00:00Z'),
      adoption: null,
      loi: null,
      navette: ['03/12/2026 — Commission mixte paritaire : désaccord'],
    },
    // Le même texte au Sénat : titre DOSLEG sans sa nature.
    { titre: 'pour 2027', procedure: 'Projet de loi de finances', etat: 'en_cours', depot: null, adoption: null, loi: null, navette: [] },
  ],
  votes: [
    {
      date: new Date('2026-12-14T00:00:00Z'),
      chambre: 'Assemblée nationale',
      titre: 'Motion de censure déposée en application de l’article 49, alinéa 3, de la Constitution',
      sort: 'rejete',
      solennel: false,
      motion: true,
      pour: 251,
      contre: null,
      abstention: null,
      groupes: [{ sigle: 'LFI-NFP', nom: 'La France insoumise - Nouveau Front Populaire', pour: 71, contre: null, abstention: null }],
    },
    {
      date: new Date('2026-12-10T00:00:00Z'),
      chambre: 'Assemblée nationale',
      titre: 'Première partie du projet de loi de finances pour 2027',
      sort: 'adopte',
      solennel: true,
      motion: false,
      pour: 289,
      contre: 270,
      abstention: 1,
      groupes: [{ sigle: 'RN', nom: 'Rassemblement National', pour: 0, contre: 123, abstention: 0 }],
    },
  ],
  evenements: [
    { date: new Date('2026-12-11T11:00:00Z'), avenir: false, nature: 'evenement', libelle: 'Engagement de la responsabilité du Gouvernement (article 49, alinéa 3) : Projet de loi de finances pour 2027' },
    { date: new Date('2026-12-16T14:00:00Z'), avenir: true, nature: 'seance', libelle: 'Projet de loi de finances pour 2027 (lecture définitive)' },
  ],
  presse: [{ titre: 'Budget : la censure se jouera lundi', media: 'Le Monde' }],
};

const faits = composerFaits(donnees);
const lexique = lexiqueGroupes([
  { sigle: 'RN', nom: 'Rassemblement National' },
  { sigle: 'LFI-NFP', nom: 'La France insoumise - Nouveau Front Populaire' },
  { sigle: 'SOC', nom: 'Socialistes et apparentés' },
  { sigle: 'NI', nom: 'Non inscrit' },
]);

const bon = {
  titre: 'Budget 2027 : la motion de censure rejetée après le 49.3',
  chapo:
    'Le 14 décembre, la motion de censure déposée après le 49.3 du 11 décembre a recueilli 251 voix, dont 71 du groupe LFI-NFP. ' +
    'Le projet de loi de finances pour 2027 est inscrit en séance le 16 décembre pour sa lecture définitive.',
};

describe('composerFaits', () => {
  it('met les faits en texte, sans la presse ni tiret cadratin', () => {
    expect(faits.texte).toContain("SUJET : Budget de l'État pour 2027");
    expect(faits.texte).toContain('Navette : 3 décembre 2026, Commission mixte paritaire : désaccord');
    expect(faits.texte).toContain('- Projet de loi de finances pour 2027 (Projet de loi de finances ; en cours d\'examen ; déposé le 1er octobre 2026)');
    expect(faits.texte).not.toContain('—');
    expect(faits.texte).not.toMatch(/^- pour 2027/m);
    expect(faits.texte.match(/^- Projet de loi de finances pour 2027/gm)).toHaveLength(1);
    expect(faits.texte).toContain('rejeté, 251 voix pour');
    expect(faits.texte).toContain('adopté par 289 voix pour, 270 contre, 1 abstention');
    expect(faits.texte).toContain('LFI-NFP (La France insoumise - Nouveau Front Populaire) : 71 pour');
    expect(faits.texte).toContain('RN (Rassemblement National) : 0 pour, 123 contre, 0 abstention');
    expect(faits.texte).toContain('(49.3)');
    expect(faits.texte).toContain('16 décembre 2026, prévu en séance');
    expect(faits.texte).not.toContain('Le Monde');
    expect(faits.presse).toEqual(['- Budget : la censure se jouera lundi [Le Monde]']);
  });

  it('ordonne les votes par date et donne un hash qui ignore la presse', () => {
    expect(faits.texte.indexOf('10 décembre 2026')).toBeLessThan(faits.texte.indexOf('14 décembre 2026'));
    expect(composerFaits({ ...donnees, presse: [] }).hash).toBe(faits.hash);
    expect(composerFaits({ ...donnees, votes: donnees.votes.slice(1) }).hash).not.toBe(faits.hash);
  });
});

describe('choisirVotes', () => {
  const jour = new Date('2026-12-15T00:00:00Z');
  const v = (id: string, natureVote: string | null, date = jour, importance = 3) => ({ id, date, importance, natureVote });

  it("garde le vote sur l'ensemble d'une séance du Sénat, même départagé par son id", () => {
    const amendements = ['s264', 's265', 's266', 's267', 's268', 's269', 's270', 's271', 's272'].map((id) => v(id, 'amendement'));
    const ids = choisirVotes([...amendements, v('s273', 'ensemble')], new Set(), 6).map((x) => x.id);
    expect(ids).toHaveLength(6);
    expect(ids[0]).toBe('s273');
  });

  it("met les motions de censure avec les votes décisifs, puis les plus récents d'abord", () => {
    const ids = choisirVotes(
      [v('a', 'amendement', new Date('2026-12-16')), v('m', 'motion', new Date('2026-12-14')), v('e', 'ensemble', new Date('2026-12-10'))],
      new Set(['m']),
      3,
    ).map((x) => x.id);
    expect(ids).toEqual(['m', 'e', 'a']);
  });
});

describe('seancesDepassees', () => {
  const ensemble = { chambre: 'senat', date: new Date('2026-12-15T00:00:00Z'), natureVote: 'ensemble', titre: "sur l'ensemble du projet de loi de cohésion républicaine" };
  const point = (cle: string, date: string, libelle: string) => ({ cle, date: new Date(date), libelle });

  it("écarte la « Suite » d'un texte que la chambre a déjà voté en entier", () => {
    const p = point('SENAT_AGENDA_20261216_1630:a', '2026-12-16T15:30:00Z', 'Suite PJL Cohésion républicaine');
    expect([...seancesDepassees([p], [ensemble])]).toEqual([p.cle]);
  });

  it("garde une nouvelle étape, l'autre chambre, la suite d'un vote sur une partie, et une suite lointaine", () => {
    const points = [
      point('SENAT_AGENDA_20261216_1630:b', '2026-12-16T15:30:00Z', 'Conclusions de la CMP sur le PJL Cohésion républicaine'),
      point('RUANR5L17S2026IDS1:c', '2026-12-16T15:30:00Z', 'Suite de la discussion du projet de loi de cohésion républicaine'),
      point('SENAT_AGENDA_20261215_1430:d', '2026-12-15T13:30:00Z', 'Suite PJL Cohésion républicaine'),
      point('SENAT_AGENDA_20261230_1430:e', '2026-12-30T13:30:00Z', 'Suite PJL Cohésion républicaine'),
    ];
    const partie = { chambre: 'assemblee', date: new Date('2026-12-15T00:00:00Z'), natureVote: 'ensemble', titre: "l'ensemble de la première partie du projet de loi de finances pour 2027" };
    expect(seancesDepassees(points, [ensemble, partie]).size).toBe(0);
  });
});

describe('nombresDe', () => {
  it('normalise les milliers et le 49.3', () => {
    expect(nombresDe('1 234 voix, 49-3, 49,3 et 49.3 le 11 décembre 2026')).toEqual(['1234', '49.3', '49.3', '49.3', '11', '2026']);
  });
});

describe('controlerRedaction', () => {
  it('garde un texte fidèle aux faits', () => {
    expect(controlerRedaction(bon, faits.texte, lexique)).toEqual([]);
  });

  it('refuse un nombre absent des faits', () => {
    const motifs = controlerRedaction({ ...bon, chapo: bon.chapo.replace('251', '262') }, faits.texte, lexique);
    expect(motifs).toEqual(['nombres absents des faits : 262']);
  });

  it('refuse un groupe absent des faits, sous quelque nom que ce soit', () => {
    expect(controlerRedaction({ ...bon, chapo: `${bon.chapo.slice(0, -1)}, selon les socialistes.` }, faits.texte, lexique)).toEqual([
      'groupe absent des faits : « socialistes »',
    ]);
    expect(controlerRedaction({ ...bon, chapo: bon.chapo.replace('LFI-NFP', 'des insoumis') }, faits.texte, lexique)).toEqual([]);
  });

  it('refuse le vocabulaire qui juge, les blocs et les dates relatives', () => {
    const motifs = (chapo: string) => controlerRedaction({ ...bon, chapo: `${bon.chapo} ${chapo}` }, faits.texte, lexique);
    expect(motifs('Un revers pour le Gouvernement.')).toContain('vocabulaire qui juge : « revers »');
    expect(motifs('Un échec cuisant.')).toContain('vocabulaire qui juge : « échec cuisant »');
    expect(motifs('Une affaire scandaleuse.')[0]).toMatch(/^vocabulaire qui juge/);
    expect(motifs('La gauche a voté pour.')).toContain('bloc politique : « La gauche »');
    expect(motifs('Le vote a eu lieu hier.')).toContain('date relative : « hier »');
    expect(motifs('Le vote aura lieu bientôt.')).toContain('date relative : « bientôt »');
    expect(motifs('Le texte n’a pas encore été voté.')).toContain('date relative : « pas encore »');
  });

  it('ne confond pas un groupe nommé avec un bloc ni un mot courant avec un sigle', () => {
    const faitsGdr = `${faits.texte}\n  GDR (Gauche démocrate et républicaine) : 17 pour`;
    const lex = lexiqueGroupes([{ sigle: 'GDR', nom: 'Gauche démocrate et républicaine' }]);
    expect(controlerRedaction({ ...bon, chapo: `${bon.chapo} Les 17 députés de la Gauche démocrate et républicaine ont voté pour.` }, faitsGdr, lex)).toEqual([]);
    // « ni » en minuscules n'est pas le sigle des non-inscrits
    expect(controlerRedaction({ ...bon, chapo: `${bon.chapo} Ni le texte ni la motion ne changent.` }, faits.texte, lexique)).toEqual([]);
  });

  it('borne la forme', () => {
    expect(controlerRedaction({ titre: 'Court', chapo: bon.chapo }, faits.texte, lexique)[0]).toMatch(/^titre de 5 caractères/);
    expect(controlerRedaction({ ...bon, titre: `${bon.titre}.` }, faits.texte, lexique)).toEqual(['point final au titre']);
    expect(controlerRedaction({ ...bon, chapo: `${bon.chapo} Une phrase. Encore une.` }, faits.texte, lexique)[0]).toMatch(/phrases/);
    expect(controlerRedaction({ ...bon, titre: 'Budget 2027 — la motion rejetée' }, faits.texte, lexique)).toEqual(['tiret cadratin']);
    expect(controlerRedaction({ ...bon, titre: '**Budget 2027** : la motion rejetée' }, faits.texte, lexique)).toEqual([
      'mise en forme (markdown ou retour à la ligne)',
    ]);
  });

  it('refuse une prédiction sur la mesure', () => {
    const motifs = controlerRedaction({ ...bon, chapo: 'Le 14 décembre, la motion a été rejetée. La mesure ne sera pas appliquée.' }, faits.texte, lexique);
    expect(motifs.some((m) => m.startsWith('prédiction sur la mesure'))).toBe(true);
  });

  it('sans faits, ne contrôle que ce qui ne dépend pas d’eux', () => {
    expect(controlerRedaction({ ...bon, chapo: bon.chapo.replace('251', '262') }, null, lexique)).toEqual([]);
  });
});

describe('controlerRedaction : titre sur un détail', () => {
  const chapo = 'Le Sénat a adopté le projet de loi le 15 décembre par 327 voix pour, 0 contre et 19 abstentions.';
  const faits = "15 décembre : 327 pour, 0 contre, 19 abstentions, amendement n° 108, article 5, article 49, alinéa 3 (49.3)";
  it('refuse un titre sur un amendement ou un article par son numéro', () => {
    for (const titre of ["Le Sénat rejette l'amendement du Gouvernement rétablissant l'article 5", 'Le Sénat supprime l’article 5 du projet de loi']) {
      expect(controlerRedaction({ titre, chapo }, faits, []).some((m) => m.startsWith('titre sur un amendement'))).toBe(true);
    }
  });
  it('accepte le 49.3 et un titre sur le texte', () => {
    for (const titre of ["Le Gouvernement engage sa responsabilité au titre de l'article 49, alinéa 3", 'Le Sénat adopte le projet de loi contre le racisme et l’antisémitisme']) {
      expect(controlerRedaction({ titre, chapo }, faits, []).filter((m) => m.startsWith('titre sur'))).toEqual([]);
    }
  });
});

describe('motions de procédure', () => {
  const qp = 'sur la motion n° 2, présentée par M. Olivier Henno au nom de la commission des affaires sociales, tendant à opposer la question préalable au projet de loi de financement de la sécurité sociale pour 2027';
  const irrecevabilite = "sur la motion n° 3, présentée par M. Patrick Kanner, tendant à opposer l’exception d’irrecevabilité au projet de loi";
  const rejetAn = 'la motion de rejet préalable, déposée par M. Stéphane Peu, du projet de loi constitutionnelle';
  const renvoi = 'sur la motion n° 6, présentée par M. Guillaume Gontard, tendant au renvoi en commission de la proposition de loi';

  it('donne leur effet : une motion de rejet adoptée fait tomber le texte', () => {
    expect(effetDeLaMotion({ titre: qp, sort: 'adopte', chambre: 'Sénat' })).toBe('le Sénat rejette le texte, sans examen de ses articles');
    expect(effetDeLaMotion({ titre: irrecevabilite, sort: 'adopte', chambre: 'senat' })).toBe('le Sénat rejette le texte, sans examen de ses articles');
    expect(effetDeLaMotion({ titre: rejetAn, sort: 'adopte', chambre: 'Assemblée nationale' })).toBe("l'Assemblée nationale rejette le texte, sans examen de ses articles");
    expect(effetDeLaMotion({ titre: qp, sort: 'rejete', chambre: 'Sénat' })).toBe("l'examen du texte se poursuit");
    expect(effetDeLaMotion({ titre: renvoi, sort: 'adopte', chambre: 'Sénat' })).toBe('le texte retourne en commission, son examen en séance est suspendu');
  });

  it("ne dit rien d'un autre vote ni d'une motion de censure", () => {
    expect(effetDeLaMotion({ titre: "l'ensemble du projet de loi", sort: 'adopte', chambre: 'Sénat' })).toBeNull();
    expect(effetDeLaMotion({ titre: 'Motion de censure déposée en application de l’article 49, alinéa 3', sort: 'rejete', chambre: 'Assemblée nationale' })).toBeNull();
  });

  it('compte une motion de rejet adoptée parmi les votes décisifs, pas une motion rejetée', () => {
    expect(rejetteLeTexte({ titre: qp, sort: 'adopte' })).toBe(true);
    expect(rejetteLeTexte({ titre: qp, sort: 'rejete' })).toBe(false);
    expect(rejetteLeTexte({ titre: renvoi, sort: 'adopte' })).toBe(false);
  });

  it("écrit l'effet dans les faits, après le résultat", () => {
    const vote = { date: new Date('2026-12-16T00:00:00Z'), chambre: 'Sénat', titre: qp, sort: 'adopte', solennel: false, motion: false, pour: 185, contre: 49, abstention: 14, groupes: [] };
    expect(composerFaits({ ...donnees, votes: [vote] }).texte).toContain(
      'adopté par 185 voix pour, 49 contre, 14 abstentions (effet : le Sénat rejette le texte, sans examen de ses articles)',
    );
  });

  it('refuse le nom de la motion au titre', () => {
    const chapo = 'Le 16 décembre, le Sénat a rejeté le projet de loi par 185 voix pour, 49 contre et 14 abstentions.';
    const faitsQp = '16 décembre : 185 pour, 49 contre, 14 abstentions';
    for (const titre of ['PLFSS 2027 : le Sénat rejette la question préalable et poursuit l’examen', 'Le Sénat adopte une motion de rejet du budget 2027']) {
      expect(controlerRedaction({ titre, chapo }, faitsQp, []).some((m) => m.startsWith('nom de motion au titre'))).toBe(true);
    }
    expect(controlerRedaction({ titre: 'Le Sénat rejette le PLFSS 2027 en nouvelle lecture', chapo }, faitsQp, []).filter((m) => m.startsWith('nom de motion'))).toEqual([]);
  });
});

describe('promptRedaction', () => {
  it('donne la date, les faits, la presse à part, et les motifs d’un refus', () => {
    const p = promptRedaction(faits, new Date('2026-12-14T17:00:00Z'), { texte: bon, motifs: ['nombres absents des faits : 262'] });
    expect(p).toContain('Nous sommes le 14 décembre 2026, 18:00.');
    expect(p.indexOf('FAITS')).toBeLessThan(p.indexOf('TITRES DE PRESSE'));
    expect(p).toContain('[Le Monde]');
    expect(p).toContain('- nombres absents des faits : 262');
  });
});

describe('lireReponseRedaction', () => {
  it('lit le JSON, même entouré de texte', () => {
    expect(lireReponseRedaction('Voici : {"titre":" Un  titre ","chapo":"Un chapô."}')).toEqual({ titre: 'Un titre', chapo: 'Un chapô.' });
    expect(lireReponseRedaction('{"titre":"Un titre","chapô":"Un chapô."}')).toEqual({ titre: 'Un titre', chapo: 'Un chapô.' });
  });

  it('rend null pour une réponse illisible ou incomplète', () => {
    expect(lireReponseRedaction('pas de JSON')).toBeNull();
    expect(lireReponseRedaction('{"titre":"Un titre"}')).toBeNull();
    expect(lireReponseRedaction('{"titre":')).toBeNull();
  });
});
