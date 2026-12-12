import { describe, it, expect } from 'vitest';
import {
  chaleur,
  chaleurFond,
  contribution,
  decider,
  eligibleFond,
  normer,
  plusProches,
  pointGenerique,
  pointsDeLOrdreDuJour,
  regrouperHistoires,
  retenir,
  slugifier,
  SEUILS,
  type Famille,
  type SignalNote,
  type SujetEnLice,
} from './regles';

const H = 3_600_000;
const MAINTENANT = new Date('2026-12-10T14:00:00Z');
const il_y_a = (heures: number) => new Date(MAINTENANT.getTime() - heures * H);

const signal = (famille: Famille, heures: number, poids = 1, extra: Partial<SignalNote> = {}): SignalNote => ({
  famille,
  cle: `${famille}-${heures}-${Math.random()}`,
  date: il_y_a(heures),
  poids,
  ...extra,
});

describe('contribution', () => {
  it('décroît avec le temps', () => {
    expect(contribution(signal('vote', 0, 4), MAINTENANT, 24)).toBe(4);
    expect(contribution(signal('vote', 24, 4), MAINTENANT, 24)).toBeCloseTo(4 / Math.E, 6);
  });

  it("compte plein une séance à venir proche, rien au-delà de l'horizon", () => {
    expect(contribution(signal('seance', -20, 3), MAINTENANT, 12)).toBe(3);
    expect(contribution(signal('seance', -40, 3), MAINTENANT, 12)).toBe(0);
  });

  it('ignore tout autre signal postérieur (passage rejoué)', () => {
    expect(contribution(signal('vote', -1, 3), MAINTENANT, 24)).toBe(0);
  });
});

describe('chaleur', () => {
  it('ne compte chaque média qu’une fois, par son article le plus frais', () => {
    const { detail } = chaleur(
      [
        signal('presse', 0, 1, { media: 'A' }),
        signal('presse', 1, 1, { media: 'A' }),
        signal('presse', 0, 1, { media: 'B' }),
      ],
      MAINTENANT,
    );
    expect(detail.medias).toBe(2);
    expect(detail.presse).toBe(2);
  });

  it('plafonne chaque famille', () => {
    const votes = Array.from({ length: 200 }, () => signal('vote', 0, 1));
    expect(chaleur(votes, MAINTENANT).total).toBe(6);
  });

  it('additionne les familles', () => {
    const { total, detail } = chaleur([signal('seance', 0, 3), signal('presse', 0, 1, { media: 'A' })], MAINTENANT);
    expect(total).toBe(4);
    expect(Object.keys(detail).sort()).toEqual(['medias', 'presse', 'seance']);
  });
});

describe('fond', () => {
  const latents = [
    signal('vote', 24, 2),
    signal('vote', 72, 2),
    signal('seance', 150, 3),
    signal('presse', 10, 1, { media: 'A' }),
    signal('presse', 30, 1, { media: 'B' }),
    signal('presse', 100, 1, { media: 'C' }),
  ];

  it('demande trois jours de Parlement et trois articles', () => {
    expect(eligibleFond(latents, MAINTENANT)).toBe(true);
    expect(eligibleFond(latents.slice(1), MAINTENANT)).toBe(false);
    expect(eligibleFond(latents.slice(0, 5), MAINTENANT)).toBe(false);
  });

  it('ignore ce qui sort de la fenêtre de 14 jours', () => {
    expect(chaleurFond([signal('vote', 15 * 24, 5)], MAINTENANT)).toBe(0);
    expect(chaleurFond([signal('vote', 24, 5)], MAINTENANT)).toBeGreaterThan(4);
  });
});

const sujet = (cle: string, extra: Partial<SujetEnLice> = {}): SujetEnLice => ({
  cle,
  etat: 'candidat',
  piste: null,
  chaleur: 0,
  chaleurFond: 0,
  familles: new Set(),
  eligibleFond: false,
  dernierSignal: il_y_a(1),
  dernierSignalParlement: il_y_a(1),
  entreeUne: null,
  epingle: false,
  masque: false,
  ...extra,
});
const chaudParlementEtPresse = new Set<Famille>(['seance', 'presse']);

describe('decider', () => {
  it('fait entrer un sujet chaud qui a deux familles dont une du Parlement', () => {
    const d = decider([sujet('a', { chaleur: 7, familles: chaudParlementEtPresse })], MAINTENANT);
    expect(d.get('a')).toEqual({ etat: 'a_la_une', piste: 'chaud', entreeUne: MAINTENANT, sortieUne: null });
  });

  it('refuse une rafale de presse seule, et une seule famille', () => {
    const d = decider(
      [
        sujet('presse', { chaleur: 9, familles: new Set(['presse']) }),
        sujet('votes', { chaleur: 9, familles: new Set(['vote']) }),
      ],
      MAINTENANT,
    );
    expect(d.get('presse')?.etat).toBe('candidat');
    expect(d.get('votes')?.etat).toBe('candidat');
  });

  it('garde un sujet en place entre les deux seuils (hystérésis)', () => {
    const enPlace = sujet('a', { etat: 'a_la_une', piste: 'chaud', chaleur: SEUILS.sortie + 0.1, entreeUne: il_y_a(10) });
    expect(decider([enPlace], MAINTENANT).get('a')?.etat).toBe('a_la_une');
    const froid = { ...enPlace, chaleur: SEUILS.sortie - 0.1 };
    expect(decider([froid], MAINTENANT).get('a')).toEqual({
      etat: 'en_retrait',
      piste: null,
      entreeUne: il_y_a(10),
      sortieUne: MAINTENANT,
    });
  });

  it('garde un sujet froid tant qu’il n’a pas fait sa durée minimale', () => {
    const recent = sujet('a', { etat: 'a_la_une', piste: 'chaud', chaleur: 0.5, entreeUne: il_y_a(2) });
    expect(decider([recent], MAINTENANT).get('a')?.etat).toBe('a_la_une');
  });

  it('sort un sujet sans signal du Parlement depuis 7 jours, même chaud', () => {
    const presseSeule = sujet('a', {
      etat: 'a_la_une',
      piste: 'chaud',
      chaleur: 9,
      entreeUne: il_y_a(200),
      dernierSignalParlement: il_y_a(8 * 24),
    });
    expect(decider([presseSeule], MAINTENANT).get('a')?.etat).toBe('en_retrait');
  });

  it('limite à trois places, les plus chaudes, dans un ordre total', () => {
    const d = decider(
      ['d', 'c', 'b', 'a'].map((cle) => sujet(cle, { chaleur: 7, familles: chaudParlementEtPresse })),
      MAINTENANT,
    );
    // À chaleur égale, la clé départage.
    expect(['a', 'b', 'c', 'd'].map((c) => d.get(c)?.etat)).toEqual(['a_la_une', 'a_la_une', 'a_la_une', 'candidat']);
  });

  it('ne déloge un sujet en place que pour un entrant deux fois plus chaud, après la durée minimale', () => {
    const enPlace = ['a', 'b', 'c'].map((cle, i) =>
      sujet(cle, { etat: 'a_la_une', piste: 'chaud', chaleur: 4 + i, entreeUne: il_y_a(10), familles: chaudParlementEtPresse }),
    );
    const tiede = sujet('x', { chaleur: 7, familles: chaudParlementEtPresse });
    expect(decider([...enPlace, tiede], MAINTENANT).get('x')?.etat).toBe('candidat');
    const brulant = { ...tiede, chaleur: 8 };
    const d = decider([...enPlace, brulant], MAINTENANT);
    expect(d.get('x')?.etat).toBe('a_la_une');
    expect(d.get('a')?.etat).toBe('en_retrait');
    const recents = enPlace.map((s) => ({ ...s, entreeUne: il_y_a(1) }));
    expect(decider([...recents, brulant], MAINTENANT).get('x')?.etat).toBe('candidat');
  });

  it('épingle et masque, quoi que dise le score', () => {
    const d = decider(
      [
        sujet('froid', { epingle: true }),
        sujet('masque', { masque: true, etat: 'a_la_une', piste: 'chaud', chaleur: 10, entreeUne: il_y_a(1) }),
      ],
      MAINTENANT,
    );
    expect(d.get('froid')?.piste).toBe('chaud');
    expect(d.get('masque')?.etat).toBe('en_retrait');
  });

  it('donne la place de fond au plus chaud des latents qui ne sont pas à chaud', () => {
    const d = decider(
      [
        sujet('chaud', { chaleur: 9, familles: chaudParlementEtPresse, eligibleFond: true, chaleurFond: 20 }),
        sujet('latent1', { eligibleFond: true, chaleurFond: 5 }),
        sujet('latent2', { eligibleFond: true, chaleurFond: 8 }),
      ],
      MAINTENANT,
    );
    expect(d.get('chaud')?.piste).toBe('chaud');
    expect(d.get('latent2')?.piste).toBe('fond');
    expect(d.get('latent1')?.etat).toBe('candidat');
  });

  it('garde la date d’entrée quand un sujet passe du fond au chaud', () => {
    const fond = sujet('a', { etat: 'a_la_une', piste: 'fond', entreeUne: il_y_a(48), chaleur: 8, familles: chaudParlementEtPresse });
    expect(decider([fond], MAINTENANT).get('a')).toMatchObject({ piste: 'chaud', entreeUne: il_y_a(48) });
  });

  it('archive après 30 jours sans signal, et réveille un archivé qui revient', () => {
    const d = decider(
      [
        sujet('vieux', { etat: 'en_retrait', dernierSignal: il_y_a(31 * 24) }),
        sujet('revenu', { etat: 'archive', dernierSignal: il_y_a(2) }),
      ],
      MAINTENANT,
    );
    expect(d.get('vieux')?.etat).toBe('archive');
    expect(d.get('revenu')?.etat).toBe('candidat');
  });
});

describe('vecteurs', () => {
  const v = (...x: number[]) => normer(x);

  it('regroupe les titres proches en une histoire, clé du premier article', () => {
    const h = regrouperHistoires(
      [
        { cle: 'b', date: il_y_a(1), vecteur: v(1, 0.05, 0) },
        { cle: 'a', date: il_y_a(3), vecteur: v(1, 0, 0) },
        { cle: 'c', date: il_y_a(2), vecteur: v(0, 1, 0) },
      ],
      0.9,
    );
    expect(h.map((x) => [x.cle, x.articles.map((a) => a.cle)])).toEqual([
      ['a', ['a', 'b']],
      ['c', ['c']],
    ]);
  });

  it('trouve les plus proches et ne tranche que si le premier est net', () => {
    const textes = [
      { cle: 'plf', vecteur: v(1, 0, 0) },
      { cle: 'plfss', vecteur: v(0.99, 0.14, 0) },
      { cle: 'autre', vecteur: v(0, 0, 1) },
    ];
    const voisins = plusProches(v(1, 0, 0), textes, 2);
    expect(voisins.map((x) => x.cle)).toEqual(['plf', 'plfss']);
    expect(retenir(voisins, 0.8, 0.015)).toBeNull();
    expect(retenir(voisins, 0.8, 0.005)?.cle).toBe('plf');
    expect(retenir(plusProches(v(0, 0.2, 1), textes, 2), 0.99)).toBeNull();
  });
});

describe('ordre du jour', () => {
  it('découpe, nettoie et dédoublonne les points', () => {
    expect(
      pointsDeLOrdreDuJour("Questions au Gouvernement | Vote solennel sur l'ensemble du PLF\n- vote solennel sur l'ensemble du PLF"),
    ).toEqual(['Questions au Gouvernement', "Vote solennel sur l'ensemble du PLF"]);
  });

  it('écarte les points sans texte, sur le libellé entier seulement', () => {
    expect(pointGenerique('Questions au Gouvernement')).toBe(true);
    expect(pointGenerique("Questions d'actualité au Gouvernement.")).toBe(true);
    expect(pointGenerique('Explications de vote et scrutin public solennel PLFSS')).toBe(false);
    expect(pointGenerique('Proposition de loi sur les questions au gouvernement')).toBe(false);
  });
});

describe('slugifier', () => {
  it('produit un slug court et lisible', () => {
    expect(slugifier('Projet de loi de finances pour 2027')).toBe('projet-de-loi-de-finances-pour-2027');
    expect(slugifier('« Sécurité » & ordre')).toBe('securite-ordre');
    expect(slugifier('!!!')).toBe('sujet');
    expect(slugifier('a'.repeat(100)).length).toBe(80);
  });
});
