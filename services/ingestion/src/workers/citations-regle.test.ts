import { beforeAll, describe, expect, it } from 'vitest';
import corrections from '../sources/lobbying-preuves/corrections.json';
import ecarts from '../sources/lobbying-preuves/ecarts.json';
import { corriger, DOSSIER_LIVRAISON, lireLivraison } from '../sources/lobbying-preuves/livraison';
import corriges from './__fixtures__/citations-cas-corriges.json';
import cas from './__fixtures__/citations-cas-de-controle.json';
import { decouperEnPhrases, Lecteur, phrasesDOrigine, type ActeurConnu } from './citations-regle';

interface Cas {
  phrase: string;
  attendu?: Array<{ acteur: string; antenneLocale: boolean }>;
  /** Acteur nommé qui n'est pas la source ; nul : aucun ne l'est. */
  refuse?: string | null;
}

let acteurs: ActeurConnu[];
let lecteur: Lecteur;
beforeAll(async () => {
  acteurs = corriger(await lireLivraison(DOSSIER_LIVRAISON), corrections as Parameters<typeof corriger>[1]).acteurs.map((a) => ({ id: a.slug, nom: a.nom, ecritures: a.ecritures }));
  lecteur = new Lecteur(acteurs, ecarts);
});
const cites = (phrase: string) => lecteur.lire(phrase).citations.map((c) => c.acteurId);
const lue = (phrase: string) => lecteur.lire(phrase).citations;

describe('les 5 176 phrases relues', () => {
  it('donnent toutes exactement les organisations attendues, vingt-neuf lectures de la livraison étant corrigées', () => {
    expect(cas).toHaveLength(5176);
    const correction = new Map(corriges.map((c) => [c.phrase, c]));
    expect(correction.size).toBe(29);
    expect((cas as Cas[]).filter((c) => correction.has(c.phrase))).toHaveLength(29);
    const rates = (cas as Cas[]).map((c) => correction.get(c.phrase) ?? c).filter((c: Cas) => {
      const obtenu = lue(c.phrase);
      if (!c.attendu) return c.refuse ? obtenu.some((o) => o.acteurId === c.refuse) : obtenu.length > 0;
      const cle = (l: Array<[string, boolean]>) => l.map((x) => x.join()).sort().join(' ');
      return cle(obtenu.map((o) => [o.acteurId, o.antenne !== null])) !== cle(c.attendu.map((a) => [a.acteur, a.antenneLocale]));
    });
    expect(rates).toEqual([]);
  });

  it('sont toutes reconnues dans un exposé', () => {
    expect((cas as Cas[]).filter((c) => !phrasesDOrigine(`Exposé.\n${c.phrase}\nFin.`).includes(c.phrase))).toEqual([]);
  });
});

describe('phrasesDOrigine', () => {
  it('garde une phrase courte, écarte un argument', () => {
    expect(phrasesDOrigine('Amendement suggéré par EDF.')).toHaveLength(1);
    expect(phrasesDOrigine('Les prix montent, comme le rappelle la FNSEA avec raison.')).toEqual([]);
    expect(phrasesDOrigine('Les prêts réalisés par l’AFD financent des projets.')).toEqual([]);
  });

  it('ne coupe pas après une abréviation, et ne rend une phrase qu’une fois', () => {
    expect(decouperEnPhrases('Travaillé avec M. Dupont. Il vise l’art. L. 121-1.')).toEqual(['Travaillé avec M. Dupont.', 'Il vise l’art. L. 121-1.']);
    expect(phrasesDOrigine('Amendement travaillé avec EDF.\nAmendement travaillé avec EDF.')).toHaveLength(1);
  });

  it('coupe après un point-virgule, pas après « &amp; »', () => {
    expect(decouperEnPhrases('Travaillé avec Citoyens &amp; Justice ; Il vise les juges.')).toEqual(['Travaillé avec Citoyens &amp; Justice ;', 'Il vise les juges.']);
  });

  it('normalise espaces et tirets insécables', () => {
    expect(phrasesDOrigine('Cet amendement a été travaillé\u00a0avec la\u202fFNSEA et Prom\u2011Haies.')).toEqual(['Cet amendement a été travaillé avec la FNSEA et Prom-Haies.']);
  });
});

describe('sigles partagés', () => {
  it('SER : le syndicat, sauf si la phrase parle du groupe du Sénat', () => {
    expect(cites('Cet amendement a été travaillé avec le SER.')).toEqual(['syndicat-des-energies-renouvelables-ser']);
    expect(cites('Cet amendement a été travaillé avec le groupe SER.')).toEqual([]);
    expect(cites('Cet amendement a été travaillé avec les sénateurs SER.')).toEqual([]);
  });

  const selon = (phrase: string, expose: string) => lecteur.selonLExpose(lue(phrase), `${expose} ${phrase}`).map((c) => c.acteurId);

  it('FAS : la solidarité, ou les ascenseurs quand l’exposé ne parle que d’eux', () => {
    const phrase = 'Cet amendement a été travaillé avec la FAS.';
    expect(selon(phrase, 'Il faut des places d’hébergement.')).toEqual(['federation-des-acteurs-de-la-solidarite']);
    expect(selon(phrase, 'La modernisation des ascenseurs améliore l’accessibilité.')).toEqual(['federation-des-ascenseurs']);
    expect(selon('Cet amendement est soutenu par la Fédération des acteurs de la solidarité (FAS).', 'Sans ascenseur.')).toEqual(['federation-des-acteurs-de-la-solidarite']);
  });

  it('AMF : les maires, jamais le régulateur des marchés', () => {
    const phrase = 'Cet amendement a été travaillé avec l’AMF, l’ADLC et l’ACPR.';
    expect(selon('Cet amendement a été travaillé avec l’AMF.', 'La dotation des communes baisse.')).toEqual(['association-des-maires-de-france-amf']);
    expect(selon(phrase, 'La concurrence et les consultations des juristes.')).toEqual([]);
    expect(selon('Cet amendement a été travaillé avec l’Association des maires de France.', 'Les marchés financiers montent.')).toEqual(['association-des-maires-de-france-amf']);
  });

  it('ADLC et CNL : ni l’Autorité de la concurrence, ni le Centre national du livre', () => {
    expect(selon('Cet amendement a été travaillé avec le CNL.', 'Les librairies souffrent.')).toEqual([]);
    expect(selon('Cet amendement a été travaillé avec la CNL.', 'Les locataires paient trop.')).toEqual(['cnl']);
    expect(selon('Cet amendement a été travaillé avec l’ADLC.', 'La concurrence est faussée.')).toEqual([]);
  });

  it('« mouvement associatif » : l’organisation, pas le nom commun', () => {
    expect(cites('Cet amendement a été travaillé avec le Mouvement associatif.')).toEqual(['mouvement-associatif']);
    expect(cites('Cet amendement a été rédigé en lien avec AVECsanté, mouvement associatif national représentant les Maisons de Santé.')).not.toContain('mouvement-associatif');
  });

  it('UNAF : les familles, ou les apiculteurs', () => {
    expect(cites('Cet amendement a été travaillé avec l’UNAF.')).toEqual(['unaf']);
    expect(cites('Cet amendement sur l’apiculture a été travaillé avec l’UNAF.')).toEqual(['union-nationale-de-l-apiculture-francaise']);
  });

  it('SOL et Mouvement Sol sont deux organisations', () => {
    const [sol] = cites('Cet amendement a été travaillé avec SOL.');
    const [mouvement] = cites('Cet amendement a été travaillé avec le Mouvement SOL.');
    expect(sol).toBeDefined();
    expect(mouvement).toBeDefined();
    expect(sol).not.toBe(mouvement);
  });

  it('CNAM : inconnue, jamais la CNAMS', () => {
    expect(lecteur.lire('Cet amendement a été travaillé avec la CNAM.')).toEqual({ citations: [], inconnus: ['CNAM'] });
  });

  it('OIP : les prisons, pas « Open Internet Project »', () => {
    const [oip] = cites('Cet amendement a été travaillé avec l’OIP.');
    expect(acteurs.find((a) => a.id === oip)?.nom).toMatch(/prisons/i);
  });

  it('un sigle ou un nom court se reconnaît à sa casse', () => {
    expect(cites('Cet amendement a été travaillé avec AIDES.')).toEqual(['aides']);
    expect(cites('Cet amendement a été travaillé avec les aides à domicile.')).toEqual([]);
  });
});

describe('nommée dans la phrase, sans être la source', () => {
  it('la source d’un autre amendement', () => {
    expect(cites('L’amendement n° 12, travaillé avec la FNSEA, proposait déjà cette mesure.')).toEqual([]);
    expect(cites('Cet amendement de repli à l’amendement n° 12 a été travaillé avec la FNSEA.')).toEqual(['fnsea']);
    expect(cites('L’amendement travaillé avec la FNSEA vise 2027.')).toEqual(['fnsea']);
    expect(cites('À la différence de l’amendement proposé par la FNSEA, il est proposé ici de limiter le crédit.')).toEqual([]);
  });

  it('sans ralentir sur une longue suite de mots ou de capitales', () => {
    const debut = performance.now();
    for (const mot of ['mesure ', 'ABCD ', 'ABCD']) lecteur.lire(`Un amendement ${mot.repeat(40)} travaillé avec la FNSEA.`);
    expect(performance.now() - debut).toBeLessThan(1000);
  });

  it('qui nomme ou crée autre chose que l’amendement', () => {
    expect(cites('Cet amendement prévoit que les membres et experts soient désignés sur proposition de la FNSEA.')).toEqual([]);
    expect(cites('Cet amendement a été travaillé avec Mobilians, association créée à l’initiative de la FNSEA.')).toEqual(['mobilians']);
    expect(cites('Cet amendement est déposé à l’initiative de la FNSEA.')).toEqual(['fnsea']);
  });

  it('SMA : les musiques actuelles, sauf outre-mer', () => {
    expect(cites('Cet amendement a été travaillé avec le SMA.')).toEqual(['sma-musiques-actuelles']);
    expect(cites('Cet amendement est soutenu par le SMA et LADOM.')).toEqual([]);
  });
});

describe('antennes locales', () => {
  it.each([
    ['la CAPEB Mayotte.', 'capeb', 'CAPEB Mayotte'],
    ['la CAPEB d’Indre-et-Loire, vise à', 'capeb', 'CAPEB d’Indre-et-Loire'],
    ['UNICEM Grand Est.', 'unicem', 'UNICEM Grand Est'],
    ['l’Union nationale des industries de carrières (UNICEM) Occitanie.', 'unicem', 'UNICEM Occitanie'],
    ['l’UNEA 32.', 'unea', 'UNEA 32'],
    ['l’antenne Bretagne de la CAPEB.', 'capeb', 'antenne Bretagne de la CAPEB'],
    ['la section départementale de la CAPEB, vise à', 'capeb', 'section départementale de la CAPEB'],
  ])('%s garde son nom, sans être l’organisation nationale', (suite, acteurId, antenne) => {
    expect(lue(`Cet amendement a été travaillé avec ${suite}`)).toEqual([{ acteurId, relation: 'source', antenne }]);
  });

  it('l’organisation citée après une antenne reste nationale', () => {
    expect(lue('Cet amendement a été travaillé avec l’antenne Bretagne de la CAPEB et la FNSEA.').map((c) => c.antenne)).toEqual(['antenne Bretagne de la CAPEB', null]);
  });

  it('FNSEA 45 a sa propre fiche', () => {
    expect(lue('Cet amendement a été travaillé avec la FNSEA 45.')).toEqual([{ acteurId: 'fnsea-45', relation: 'source', antenne: null }]);
  });

  it('un nom qui contient un lieu n’est pas une antenne', () => {
    expect(lue('Cet amendement a été travaillé avec Prom’Haies Nouvelle-Aquitaine.')).toEqual([{ acteurId: 'prom-haies-nouvelle-aquitaine', relation: 'source', antenne: null }]);
  });
});

describe('le nom et la relation', () => {
  it('va au bout de « Fondation pour le Logement »', () => {
    expect(cites('Cet amendement a été travaillé avec la Fondation pour le Logement des Défavorisés.')).toEqual(['fondation-pour-le-logement-des-defavorises-ex-fondation-abbe-pierre']);
  });

  it('ne coupe pas un nom du dictionnaire à « sur la », « dans le »…', () => {
    const avecSla = new Lecteur([...acteurs, { id: 'arsla', nom: 'ARSLA', ecritures: ['Association pour la recherche sur la SLA'] }], []);
    const lus = (phrase: string) => avecSla.lire(phrase).citations.map((c) => c.acteurId);
    expect(lus('Cet amendement est issu d’un travail mené avec l’Association pour la recherche sur la SLA.')).toEqual(['arsla']);
    expect(lus('Cet amendement a été travaillé avec l’Association pour la recherche sur la SLA et la FNSEA sur la base de leurs travaux avec EDF.')).toEqual(['arsla', 'fnsea']);
  });

  it('décode &amp;', () => {
    const nom = acteurs.flatMap((a) => a.ecritures).find((e) => /&/.test(e))!;
    expect(cites(`Cet amendement a été travaillé avec ${nom.replace('&', '&amp;')}.`)).toHaveLength(1);
  });

  it.each([
    ['Cet amendement a été travaillé avec la FNSEA.', 'source'],
    ['Cet amendement est soutenu par la FNSEA.', 'soutenu'],
    ['Cet amendement répond à une demande de la FNSEA.', 'demande'],
    ['Cet amendement est rédigé et soutenu par la FNSEA.', 'source'],
  ])('%s → %s', (phrase, relation) => {
    expect(lue(phrase)).toEqual([{ acteurId: 'fnsea', relation, antenne: null }]);
  });

  it('s’arrête au verbe : ce qui suit n’est pas la source', () => {
    expect(cites('Cet amendement, travaillé avec la FNSEA, vise à soutenir EDF.')).toEqual(['fnsea']);
  });
});

describe('noms inconnus', () => {
  const inconnus = (suite: string) => lecteur.lire(`Cet amendement a été travaillé avec ${suite}`).inconnus;

  it('rend chaque nom, à côté des noms connus', () => {
    expect(inconnus('la FNSEA, le collectif Vacataires et les Amis de Trifouilly.')).toEqual(['collectif Vacataires', 'Amis de Trifouilly']);
    expect(inconnus('la Ligue du Bidule (LDB).')).toEqual(['Ligue du Bidule (LDB)']);
  });

  it('laisse institutions, élus, groupes et débris', () => {
    for (const s of ['le Gouvernement.', 'mes collègues du groupe Horizons.', 'les services de l’État.', 'M. Dupont.', 'la Fédération.', 'des acteurs de terrain.']) expect(inconnus(s)).toEqual([]);
  });
});

it('refuse un dictionnaire où un nom désigne deux organisations', () => {
  const acteur = (id: string, ecriture: string) => ({ id, nom: id, ecritures: [ecriture] });
  expect(() => new Lecteur([acteur('a', 'Terre de Liens'), acteur('b', 'terre de liens')], [])).toThrow(/deux acteurs/);
});
