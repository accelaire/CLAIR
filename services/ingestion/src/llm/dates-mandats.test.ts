import { describe, expect, it } from 'vitest';
import { defautsDatesMandats, type DatesMandatsContexte } from './dates-mandats';

const j = (s: string) => new Date(`${s}T00:00:00Z`);
const senat = (mandature: number, debut: string, fin: string | null) =>
  ({ chambre: 'senat', legislature: null, mandature, dateDebut: j(debut), dateFin: fin ? j(fin) : null });
const an = (legislature: number, debut: string, fin: string | null) =>
  ({ chambre: 'assemblee', legislature, mandature: null, dateDebut: j(debut), dateFin: fin ? j(fin) : null });

const ctx = (c: Partial<DatesMandatsContexte>): DatesMandatsContexte =>
  ({ mandatsParlementaires: [], postesMinisteriels: [], mandatsLocaux: [], ...c });

const houpert = ctx({
  mandatsParlementaires: [senat(2008, '2008-10-01', '2014-09-30'), senat(2014, '2014-10-01', '2020-09-30'), senat(2020, '2020-10-01', '2026-09-30'), senat(2026, '2026-10-01', null)],
});
const deputee = ctx({
  mandatsParlementaires: [an(15, '2017-06-21', '2022-06-21'), an(16, '2022-06-22', '2024-06-09'), an(17, '2024-07-08', null)],
});

describe('defautsDatesMandats — réélections', () => {
  it('signale la dernière réélection oubliée, avec les bonnes dates', () => {
    const d = defautsDatesMandats('Élu sénateur en 2008, il a été réélu en 2014 et 2020.', houpert);
    expect(d).toHaveLength(1);
    expect(d[0]).toContain('réélection de 2026 oubliée');
    expect(d[0]).toContain('2008, 2014, 2020, 2026');
  });

  it.each([
    'Élu sénateur en 2008, il a été réélu en 2014, 2020 et 2026.',
    'Il a été réélu en 2014 et 2020. Il est reconduit en 2026.',
    'Il a été réélu maire en 2014 et 2020.',
    'Il siège au Sénat depuis 2008.',
  ])('accepte « %s »', t => expect(defautsDatesMandats(t, houpert)).toEqual([]));

  it('ne demande rien à qui n’a fait qu’un mandat', () => {
    expect(defautsDatesMandats('Élue députée en 2024.', ctx({ mandatsParlementaires: [an(17, '2024-07-08', null)] }))).toEqual([]);
  });
});

describe('defautsDatesMandats — années', () => {
  it.each(['Elle est élue députée en 2019.', 'Elle est députée du Rhône depuis 2020.'])('refuse « %s »', t =>
    expect(defautsDatesMandats(t, deputee)[0]).toContain('année de mandat fausse'));

  it.each([
    'Elle est députée du Rhône depuis 2017.',
    // Avant nos données : invérifiable, donc accepté.
    'Elle est élue députée pour la première fois en 2007.',
    'Elle est élue députée européenne en 2019.',
  ])('accepte « %s »', t => expect(defautsDatesMandats(t, deputee)).toEqual([]));
});

describe('defautsDatesMandats — sans interruption', () => {
  const texte = "Elle siège sans interruption à l'Assemblée nationale jusqu'en 2026.";
  it('refuse après un passage au gouvernement, ou un trou entre deux mandats', () => {
    expect(defautsDatesMandats(texte, { ...deputee, postesMinisteriels: [{ dateDebut: j('2020-07-06'), dateFin: j('2022-05-20') }] })).toHaveLength(1);
    expect(defautsDatesMandats(texte, ctx({ mandatsParlementaires: [an(15, '2017-06-21', '2022-06-21'), an(17, '2024-07-08', null)] }))).toHaveLength(1);
  });
  it('accepte des mandats bout à bout, dissolution comprise', () => {
    expect(defautsDatesMandats(texte, deputee)).toEqual([]);
  });
  it("accepte une phrase qui dit elle-même l'interruption", () => {
    expect(defautsDatesMandats("Il siège sans discontinuer jusqu'en 2024, avant d'entrer au gouvernement.",
      { ...deputee, postesMinisteriels: [{ dateDebut: j('2024-09-21'), dateFin: null }] })).toEqual([]);
  });
});

describe('defautsDatesMandats — nombre de réélections, reprise après le gouvernement', () => {
  it('compte les réélections de nos tables', () => {
    expect(defautsDatesMandats('Députée du Rhône, réélue à trois reprises.', deputee)[0]).toContain('il y en a 2');
    expect(defautsDatesMandats('Députée du Rhône, réélue à deux reprises.', deputee)).toEqual([]);
    expect(defautsDatesMandats('Réélue maire à trois reprises.', deputee)).toEqual([]);
  });

  it('« sans interruption depuis 2014 » est juste pour qui a quitté le gouvernement en 2014', () => {
    const garot = ctx({
      mandatsParlementaires: [an(14, '2012-06-20', '2012-07-21'), an(14, '2014-05-03', '2017-06-20'), an(15, '2017-06-21', null)],
      postesMinisteriels: [{ dateDebut: j('2012-06-21'), dateFin: j('2014-03-31') }],
    });
    expect(defautsDatesMandats('Il est député sans interruption depuis 2014.', garot)).toEqual([]);
    expect(defautsDatesMandats('Il est député sans interruption depuis 2012.', garot)).toHaveLength(1);
  });
});

describe('defautsDatesMandats — siège retrouvé en cours de mandature', () => {
  const givernet = ctx({
    mandatsParlementaires: [an(15, '2017-06-21', '2022-06-21'), an(16, '2022-06-22', '2024-06-09'), an(17, '2024-07-08', '2024-10-21'), an(17, '2025-01-24', null)],
  });
  it('refuse une élection en 2025, demande « retrouve son siège »', () => {
    const d = defautsDatesMandats("Elle a été élue députée de l'Ain en 2017, 2022 et 2025.", givernet);
    expect(d.some(x => x.includes('retrouve son siège'))).toBe(true);
  });
  it('ne prend pas une fin de mandat pour une élection', () => {
    expect(defautsDatesMandats('Élue députée en 2017 puis en 2022 et 2024, réélue, mais son mandat a pris fin en 2025.', givernet)).toEqual([]);
  });
  it('accepte la bonne chronologie', () => {
    expect(defautsDatesMandats("Élue députée en 2017, réélue en 2022 et 2024, elle retrouve son siège en 2025.", givernet)).toEqual([]);
  });
  it('une première entrée en cours de mandature reste une élection possible', () => {
    expect(defautsDatesMandats('Il est élu sénateur en 2019, puis réélu en 2020.',
      ctx({ mandatsParlementaires: [senat(2017, '2019-08-07', '2020-09-30'), senat(2020, '2020-10-01', null)] }))).toEqual([]);
  });
});

describe('defautsDatesMandats — ministre au présent, année en tête de phrase', () => {
  const canayer = { ...deputee, postesMinisteriels: [{ dateDebut: j('2024-09-21'), dateFin: j('2024-12-23') }] };
  it('refuse un ministre au présent dont le poste est fini', () => {
    expect(defautsDatesMandats('Actuellement ministre déléguée chargée de la Famille, elle siège.', canayer)).toHaveLength(1);
    expect(defautsDatesMandats('Elle est ministre de la Santé.', canayer)).toHaveLength(1);
    expect(defautsDatesMandats('En 2024, elle est nommée ministre déléguée.', canayer)).toEqual([]);
    expect(defautsDatesMandats('Elle est ministre de la Santé.', { ...canayer, postesMinisteriels: [{ dateDebut: j('2025-10-12'), dateFin: null }] })).toEqual([]);
  });
  it('lit « En 2023, elle a été élue sénatrice » et « devenant sénatrice en 2023 »', () => {
    const guerin = ctx({ mandatsParlementaires: [senat(2023, '2025-06-01', null)] });
    expect(defautsDatesMandats('En 2023, elle a été élue sénatrice de la Loire-Atlantique.', guerin)).toHaveLength(1);
    expect(defautsDatesMandats('Elle choisit une carrière récente, en devenant sénatrice en 2023.', guerin)).toHaveLength(1);
    expect(defautsDatesMandats('En 2025, elle devient sénatrice de la Loire-Atlantique.', guerin)).toEqual([]);
    expect(defautsDatesMandats('Candidate malheureuse en 2023, elle est élue sénatrice deux ans après.', guerin)).toEqual([]);
  });
});

describe('defautsDatesMandats — mandats locaux', () => {
  it.each([
    'Maire du Bourget depuis 2001, il siège au Sénat.',
    "Il est conseiller municipal d'Aurillac depuis mars 2020.",
    'Elle est conseillère départementale de l’Orne depuis 2021.',
  ])('refuse « %s » si le répertoire ne le connaît pas', t =>
    expect(defautsDatesMandats(t, houpert)[0]).toContain('le répertoire des élus ne le connaît pas'));

  it('accepte un mandat du répertoire, un mandat passé, et « à partir de »', () => {
    const enCours = { ...houpert, mandatsLocaux: [{ famille: 'commune', role: 'membre' }] };
    expect(defautsDatesMandats("Il est conseiller municipal d'Aurillac depuis 2020.", enCours)).toEqual([]);
    expect(defautsDatesMandats('Il a été maire du Bourget de 2001 à 2017.', houpert)).toEqual([]);
    expect(defautsDatesMandats('Conseiller municipal à partir de 2020, il est sénateur depuis 2008.', houpert)).toEqual([]);
    expect(defautsDatesMandats('Adjoint des Républicains depuis 2017.', houpert)).toEqual([]);
    expect(defautsDatesMandats('Il est élu conseiller municipal en 2014.', houpert)).toEqual([]);
    expect(defautsDatesMandats("En 2001, il est élu maire de Saint-André, un mandat qu'il conserve jusqu'à aujourd'hui.", houpert)).toHaveLength(1);
    expect(defautsDatesMandats("Il est élu maire de Saint-André, un mandat qu'il conserve jusqu'en 2017.", houpert)).toEqual([]);
    expect(defautsDatesMandats("Il est conseiller municipal d'Hénin-Beaumont de 2014 à 2017.", houpert)).toEqual([]);
    expect(defautsDatesMandats('Il est également conseiller municipal à Merville à partir de 2017.', houpert)).toHaveLength(1);
    expect(defautsDatesMandats('Elle est adjointe au maire de Perpignan depuis 2020.', houpert)).toHaveLength(1);
  });
});
