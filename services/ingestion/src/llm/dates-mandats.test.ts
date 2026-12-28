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

  it('ne prend pas une fonction conservée en 2026 pour la réélection de 2026', () => {
    expect(defautsDatesMandats('Il a été réélu en 2014 et 2020. En 2023, il a été élu questeur du Sénat, une fonction conservée après le renouvellement de 2026.', houpert)[0]).toContain('réélection de 2026 oubliée');
  });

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

describe('defautsDatesMandats — mandat renouvelé et élections passées', () => {
  it.each([
    'Depuis 2024, elle est députée de la 11e circonscription.',
    'Elle est députée du Rhône depuis 2022.',
    "Depuis 2024, elle siège à l'Assemblée nationale.",
  ])('refuse « %s » pour une élue de 2017', t => {
    expect(defautsDatesMandats(t, deputee)[0]).toContain('écris « depuis 2017 »');
  });

  it.each([
    'Depuis 2024, elle est députée de la 17e législature.',
    'Depuis 2024, elle est de nouveau députée.',
    'Depuis 2017, elle est députée du Rhône.',
  ])('accepte « %s »', t => expect(defautsDatesMandats(t, deputee)).toEqual([]));

  it('accepte la date d’une élection dans une autre circonscription', () => {
    const ailleurs = ctx({ mandatsParlementaires: [{ ...an(16, '2022-07-23', '2024-06-09'), circonscriptionId: 'paris' }, { ...an(17, '2024-07-08', null), circonscriptionId: 'etranger' }] });
    expect(defautsDatesMandats("Elle est députée de la 8e circonscription des Français de l'étranger depuis 2024.", ailleurs)).toEqual([]);
  });

  it('accepte le retour après une interruption', () => {
    const revenue = ctx({ mandatsParlementaires: [an(14, '2012-06-20', '2017-06-20'), an(17, '2024-07-08', null)] });
    expect(defautsDatesMandats('Depuis 2024, elle est députée du Rhône.', revenue)).toEqual([]);
  });

  it.each([
    'Elle est candidate tête de liste pour les élections municipales de 2026 à Paris.',
    'Il siège aujourd’hui tout en préparant les élections municipales de 2026.',
    'Il conduit la liste de son parti aux élections municipales de 2026.',
  ])('refuse « %s »', t => expect(defautsDatesMandats(t, deputee)[0]).toContain('élection déjà tenue'));

  it.each([
    'Elle a conduit une liste aux élections municipales de 2026.',
    'En 2022, elle est candidate aux élections législatives.',
    'Il est sénateur de l’Aisne depuis les élections sénatoriales de 2026.',
  ])('accepte « %s »', t => expect(defautsDatesMandats(t, ctx({}))).toEqual([]));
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

// Relecture du 2026-12-25 : `mandature` est le dernier renouvellement avant l'entrée,
// pas une élection de la personne.
describe('defautsDatesMandats — renouvellement où la personne n’a pas été élue', () => {
  const retailleau = ctx({
    mandatsParlementaires: [senat(2004, '2004-10-01', '2014-09-30'), senat(2014, '2014-10-01', '2020-09-30'), senat(2020, '2020-10-01', '2024-10-21'), senat(2023, '2025-11-13', '2026-09-30'), senat(2026, '2026-10-01', null)],
    postesMinisteriels: [{ dateDebut: j('2024-09-22'), dateFin: j('2025-10-10') }],
  });
  it('lit toute la liste, pas sa première année', () => {
    expect(defautsDatesMandats('Il a été élu sénateur de Vendée à quatre reprises, en 2004, 2014, 2020 et 2023.', retailleau)[0]).toContain("année d'élection fausse");
    expect(defautsDatesMandats('Il a été élu sénateur de Vendée à quatre reprises, en 2004, 2014, 2020 et 2026.', retailleau)).toEqual([]);
  });

  it('« sans discontinuer de 2004 à 2024 » est juste : le gouvernement vient après', () => {
    expect(defautsDatesMandats('Il a été sénateur sans discontinuer de 2004 à 2024.', retailleau)).toEqual([]);
    expect(defautsDatesMandats('Il a été sénateur sans discontinuer de 2004 à 2026.', retailleau)).toHaveLength(1);
    expect(defautsDatesMandats("Sénateur, il siège sans interruption jusqu'en 2024.", retailleau)).toEqual([]);
  });

  it('ne réclame pas une réélection de 2023 à qui a retrouvé son siège en 2025', () => {
    const buffet = ctx({ mandatsParlementaires: retailleau.mandatsParlementaires.slice(0, 4) });
    expect(defautsDatesMandats('Élu sénateur en 2004, il a été réélu en 2014 et 2020.', buffet)).toEqual([]);
    expect(defautsDatesMandats('Élu sénateur du Rhône en 2004, il a été réélu à deux reprises.', buffet)).toEqual([]);
    expect(defautsDatesMandats('Élu sénateur du Rhône en 2004, il a été réélu à trois reprises.', buffet)[0]).toContain('il y en a 2');
  });

  it('les sénateurs des Français de l’étranger ont été élus en 2021, pas en 2020', () => {
    const cadic = ctx({ mandatsParlementaires: [senat(2014, '2014-10-01', '2021-09-30'), senat(2020, '2021-10-01', '2026-09-30'), senat(2026, '2026-10-01', null)] });
    expect(defautsDatesMandats('Il a été élu sénateur à trois reprises, en 2014, 2020 et 2026.', cadic)).toHaveLength(1);
    expect(defautsDatesMandats('Il a été élu sénateur à trois reprises, en 2014, 2021 et 2026.', cadic)).toEqual([]);
  });

  it('lit « élue lors des renouvellements de » et « après une élection en »', () => {
    const gacquerre = ctx({ mandatsParlementaires: [senat(2020, '2021-12-08', '2023-09-30'), senat(2023, '2023-10-02', null)] });
    expect(defautsDatesMandats('Elle siège au Sénat, après avoir été élue lors des renouvellements de 2020 et 2023.', gacquerre)).toHaveLength(1);
    const paire = ctx({ mandatsParlementaires: [senat(2023, '2026-04-20', '2026-09-30')] });
    expect(defautsDatesMandats("Son mandat s'est achevé en 2026, après une élection en 2023.", paire)).toHaveLength(1);
  });

  it.each([
    'Élue vice-présidente du Sénat en 2015.',
    'Il siège au Sénat. Maire de Sens, il est réélu maire en 2008 et 2015.',
    'Candidat au Sénat, il est battu puis élu suppléant en 2015.',
  ])('ne confond pas avec une autre élection : « %s »', t => expect(defautsDatesMandats(t, houpert)).toEqual([]));

  it("accepte l'année de l'autre chambre, et l'élection d'un ministre avant son premier mandat connu", () => {
    const giletti = ctx({ mandatsParlementaires: [...deputee.mandatsParlementaires, senat(2026, '2026-10-01', null)] });
    expect(defautsDatesMandats('Réélu en 2022 et 2024, il rejoint le Sénat en 2026.', giletti)).toEqual([]);
    const larcher = ctx({
      mandatsParlementaires: [senat(2004, '2007-10-01', '2011-09-30'), senat(2011, '2011-10-01', null)],
      postesMinisteriels: [{ dateDebut: j('2004-03-31'), dateFin: j('2007-05-15') }],
    });
    expect(defautsDatesMandats('Il a été élu sénateur en 1986, 2004 et 2011.', larcher)).toEqual([]);
  });
});

describe('defautsDatesMandats — refus qui bloquaient des fiches justes', () => {
  it('« préside le groupe depuis 2018 » ne date pas le mandat', () => {
    const kanner = ctx({ mandatsParlementaires: [senat(2017, '2017-10-02', '2023-09-30'), senat(2023, '2023-10-02', null)] });
    expect(defautsDatesMandats('Il est sénateur du Nord et préside le groupe socialiste au Sénat depuis 2018.', kanner)).toEqual([]);
    expect(defautsDatesMandats('Il est sénateur du Nord depuis 2018.', kanner)).toHaveLength(1);
  });
  it('un suppléant est élu avant de siéger', () => {
    const latreche = ctx({ mandatsParlementaires: [an(17, '2026-03-27', null)] });
    expect(defautsDatesMandats('Il est élu député suppléant en 2025.', latreche)).toEqual([]);
    expect(defautsDatesMandats('Il est élu député en 2025.', latreche)).toHaveLength(1);
  });
});
