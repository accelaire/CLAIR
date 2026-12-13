import { describe, it, expect, beforeAll } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import {
  alineaCite,
  cadrerPassage,
  CANDIDAT_RESUME,
  cleArticle,
  confirmeParLaSource,
  premieresMentions,
  sansDernierePartielle,
  sourceVide,
  creerResolveur,
  detecterRenvois,
  enVigueur,
  positionDOrigine,
  preparerTitre,
  renvoisDuTitre,
  sansChevauchement,
  texteCourant,
  type RenvoiLegi,
  type ResolveurLegi,
} from './renvois-legi';

type Tisseuse = typeof import('@tricoteuses/tisseuse');

const CONSOMMATION = 'LEGITEXT000006069565';
const LME = 'JORFTEXT000019283050';
const CONSTITUTION = 'JORFTEXT000000571356';
const ORDONNANCE = 'JORFTEXT000044464590';

const TEXTES = [
  {
    id: CONSOMMATION, cid: CONSOMMATION, nature: 'CODE', num: null, dateTexte: null,
    dateDebut: '2016-07-01', dateFin: '2999-01-01', titre: 'Code de la consommation',
  },
  {
    id: 'LEGITEXT000019285163', cid: LME, nature: 'LOI', num: '2008-776', dateTexte: '2008-08-04',
    dateDebut: '2008-08-06', dateFin: '2999-01-01', titre: "LOI n° 2008-776 du 4 août 2008 de modernisation de l'économie (1)",
  },
  {
    id: 'LEGITEXT000006071194', cid: CONSTITUTION, nature: 'CONSTITUTION', num: null, dateTexte: '1958-10-04',
    dateDebut: '1958-10-05', dateFin: '2999-01-01', titre: 'Constitution du 4 octobre 1958',
  },
  {
    id: 'LEGITEXT000044464612', cid: ORDONNANCE, nature: 'ORDONNANCE', num: '2021-1605', dateTexte: '2021-12-08',
    dateDebut: '2021-12-10', dateFin: '2999-01-01',
    titre: 'Ordonnance n° 2021-1605 du 8 décembre 2021 étendant et adaptant à la fonction publique des communes de '
      + 'Polynésie française certaines dispositions statutaires relatives à la fonction publique territoriale',
  },
];

const ARTICLES = [
  // Deux versions de L. 121-1 : la date de dépôt choisit.
  { cid: CONSOMMATION, id: 'LEGIARTI000032227301', num: 'L121-1', dateDebut: '2016-07-01', dateFin: '2021-10-01' },
  { cid: CONSOMMATION, id: 'LEGIARTI000044142344', num: 'L121-1', dateDebut: '2021-10-01', dateFin: '2999-01-01' },
  { cid: CONSOMMATION, id: 'LEGIARTI000032227288', num: 'L111-1', dateDebut: '2016-07-01', dateFin: '2999-01-01' },
  { cid: LME, id: 'LEGIARTI000019284384', num: '51', dateDebut: '2008-08-06', dateFin: '2999-01-01' },
  { cid: CONSTITUTION, id: 'LEGIARTI000019241062', num: '49', dateDebut: '2009-03-01', dateFin: '2999-01-01' },
  { cid: CONSTITUTION, id: 'LEGIARTI000019241020', num: '34-1', dateDebut: '2009-03-01', dateFin: '2999-01-01' },
  { cid: CONSTITUTION, id: 'LEGIARTI000019241099', num: '73', dateDebut: '2009-03-01', dateFin: '2999-01-01' },
  { cid: CONSTITUTION, id: 'LEGIARTI000006527587', num: '74', dateDebut: '2003-03-29', dateFin: '2999-01-01' },
];

/** Base factice : répond aux deux requêtes du résolveur d'après leur texte. */
const db = {
  $queryRaw: async (sql: TemplateStringsArray, ...valeurs: unknown[]) => {
    const requete = sql.join('?');
    if (requete.includes('FROM legi_textes')) return TEXTES;
    const cid = valeurs.find((v) => typeof v === 'string' && /TEXT\d+$/.test(v));
    return ARTICLES.filter((a) => a.cid === cid).map(({ cid: _, ...a }) => a);
  },
} as unknown as PrismaClient;

let t: Tisseuse;
let resolveur: ResolveurLegi;

beforeAll(async () => {
  t = await import('@tricoteuses/tisseuse');
  resolveur = creerResolveur(t, db);
  await resolveur.preloadTextTitlesInfos();
});

const extraits = (texte: string, renvois: RenvoiLegi[]) => renvois.map((r) => texte.slice(r.debut, r.fin));

describe('renvois au droit en vigueur', () => {
  it("relie l'article d'un code à sa version en vigueur à la date de dépôt", async () => {
    const texte = "L'article L. 121‑1 du code de la consommation est ainsi modifié :";
    const avant = await detecterRenvois(t, resolveur, { texte, date: '2019-03-01' });
    const apres = await detecterRenvois(t, resolveur, { texte, date: '2024-03-01' });
    expect(avant).toHaveLength(1);
    expect(avant[0]).toMatchObject({ type: 'article', article: 'LEGIARTI000032227301', cid: CONSOMMATION, nature: 'CODE' });
    expect(apres[0]?.article).toBe('LEGIARTI000044142344');
    // Positions dans le texte d'origine, trait d'union insécable compris.
    expect(extraits(texte, avant)[0]).toContain('L. 121‑1');
  });

  it("relie l'article d'une loi citée par son numéro et sa date", async () => {
    const texte = "au sens de l'article 51 de la loi n° 2008‑776 du 4 août 2008 de modernisation de l'économie";
    const renvois = await detecterRenvois(t, resolveur, { texte, date: '2025-04-04' });
    expect(renvois).toHaveLength(1);
    expect(renvois[0]).toMatchObject({ type: 'article', article: 'LEGIARTI000019284384', cid: LME, nature: 'LOI' });
  });

  it("relie un code cité sans article à son texte", async () => {
    const texte = 'Le code de la consommation est ainsi modifié :';
    const renvois = await detecterRenvois(t, resolveur, { texte, date: '2024-03-01' });
    expect(renvois).toEqual([expect.objectContaining({ type: 'texte', cid: CONSOMMATION, nature: 'CODE' })]);
    expect(extraits(texte, renvois)[0]).toContain('code de la consommation');
  });

  it("ne devine pas le texte d'un article cité seul", async () => {
    const texte = "À l'article L. 121‑1, les mots : « ou » sont supprimés.";
    expect(await detecterRenvois(t, resolveur, { texte, date: '2024-03-01' })).toEqual([]);
  });

  it("lit le texte cité seul dans le code que modifie l'article amendé", async () => {
    const article = 'Le code de la consommation est ainsi modifié :\n1° Au premier alinéa de l’article L. 111‑1, …';
    const contexte = await texteCourant(t, resolveur, article, '2024-03-01');
    expect(contexte?.cid).toBe(CONSOMMATION);
    const texte = "À l'article L. 121‑1, les mots : « ou » sont supprimés.";
    const renvois = await detecterRenvois(t, resolveur, { texte, date: '2024-03-01', contexte });
    expect(renvois).toEqual([expect.objectContaining({ type: 'article', article: 'LEGIARTI000044142344' })]);
  });

  it("lit un exposé sommaire comme un dispositif : les articles cités dans l'argumentaire", async () => {
    const texte = 'Cet amendement vise à revenir sur la rédaction actuelle. En effet, les pratiques '
      + "commerciales définies à l'article L. 121‑1 du code de la consommation et l'article 51 de la "
      + "loi n° 2008‑776 du 4 août 2008 de modernisation de l'économie ne couvrent pas ce cas. "
      + "L'article 3 de la présente proposition de loi y remédie.";
    const renvois = await detecterRenvois(t, resolveur, { texte, date: '2024-03-01' });
    expect(renvois.map((r) => r.article)).toEqual(['LEGIARTI000044142344', 'LEGIARTI000019284384']);
    // « L'article 3 de la présente proposition de loi » : le texte en discussion, pas de lien.
    expect(extraits(texte, renvois).join(' | ')).not.toContain('article 3');
  });

  it("ne relie pas un article absent de l'index à la date de dépôt", async () => {
    const texte = "L'article L. 121‑1 du code de la consommation est abrogé.";
    expect(await detecterRenvois(t, resolveur, { texte, date: '2010-01-01' })).toEqual([]);
  });
});

describe('sansChevauchement', () => {
  const r = (debut: number, fin: number, type: RenvoiLegi['type']): RenvoiLegi => ({ debut, fin, type, cid: 'C', nature: null });

  it("garde l'article plutôt que le texte qui le recouvre, et trie par position", () => {
    expect(sansChevauchement([r(30, 40, 'texte'), r(10, 20, 'texte'), r(0, 35, 'article')])).toEqual([
      r(0, 35, 'article'),
    ]);
    expect(sansChevauchement([r(20, 30, 'texte'), r(0, 10, 'article')])).toEqual([r(0, 10, 'article'), r(20, 30, 'texte')]);
  });

  it('accepte deux liens qui se touchent', () => {
    expect(sansChevauchement([r(0, 10, 'article'), r(10, 20, 'article')])).toHaveLength(2);
  });
});

describe('enVigueur', () => {
  it('compte le début et exclut la fin, comme la DILA', () => {
    const v = { dateDebut: '2021-10-01', dateFin: '2024-01-01' };
    expect(enVigueur(v, '2021-10-01')).toBe(true);
    expect(enVigueur(v, '2023-12-31')).toBe(true);
    expect(enVigueur(v, '2024-01-01')).toBe(false);
    expect(enVigueur(v, '2021-09-30')).toBe(false);
  });
});

describe('titres des scrutins', () => {
  const lire = async (titre: string, date = '2024-03-01') => {
    const renvois = await renvoisDuTitre(t, resolveur, titre, date);
    return renvois.map((r) => ({ passage: titre.slice(r.debut, r.fin), num: r.num, alinea: r.alinea, nature: r.nature }));
  };

  it("relie l'article de la Constitution, numéro et alinéa compris, mot « article » souligné", async () => {
    expect(await lire("la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par Mme X."))
      .toEqual([{ passage: 'article 49, alinéa 3, de la Constitution', num: '49', alinea: 3, nature: 'CONSTITUTION' }]);
  });

  it("lit « (art. 34-1 de la Constitution) », sans déterminant, et l'alinéa sans virgule", async () => {
    expect(await lire('la proposition de résolution sur les abeilles (art. 34-1 de la Constitution).'))
      .toEqual([{ passage: 'art. 34-1 de la Constitution', num: '34-1', alinea: undefined, nature: 'CONSTITUTION' }]);
    expect(await lire("considéré comme adopté en application de l'article 49, alinéa 3 de la Constitution, pour 2023"))
      .toEqual([{ passage: 'article 49, alinéa 3 de la Constitution', num: '49', alinea: 3, nature: 'CONSTITUTION' }]);
  });

  it("relie chaque article d'une énumération", async () => {
    expect((await lire('les collectivités régies par les articles 73 et 74 de la Constitution.')).map((r) => r.num))
      .toEqual(['73', '74']);
  });

  it("souligne un texte numéroté jusqu'à sa date, sans déterminant ni la suite de son titre", async () => {
    expect(await lire("l'ensemble du projet de loi ratifiant l'ordonnance n° 2021-1605 du 8 décembre 2021 étendant et "
      + 'adaptant à la fonction publique des communes de Polynésie française certaines dispositions statutaires '
      + 'relatives à la fonction publique territoriale (première lecture).'))
      .toEqual([{ passage: 'ordonnance n° 2021-1605 du 8 décembre 2021', num: undefined, alinea: undefined, nature: 'ORDONNANCE' }]);
  });

  it("ne relie ni l'article du texte en discussion, ni un code cité en entier", async () => {
    expect(await lire("l'amendement n° 12 à l'article 3 du projet de loi (première lecture).")).toEqual([]);
    expect(await lire('le projet de loi modifiant le code de la consommation (première lecture).')).toEqual([]);
  });

  it("ne relie pas un texte publié après le vote", async () => {
    expect(await lire("ratifiant l'ordonnance n° 2021-1605 du 8 décembre 2021", '2021-11-01')).toEqual([]);
  });
});

describe('résumés IA (#149)', () => {
  const avecNum = (r: RenvoiLegi) => ({
    ...r, num: ARTICLES.find((a) => a.id === r.article)?.num ?? null,
  });

  it('ne lie une référence du résumé que si sa source la cite aussi', async () => {
    const resume = "Cette résolution s'appuie sur l'article 34-1 de la Constitution. Elle demande de modifier "
      + "l'article L. 121-1 du code de la consommation et de supprimer l'article 3 du projet de loi.";
    const trouves = await detecterRenvois(t, resolveur, { texte: resume, date: '2024-03-01', texteNomme: true });
    // L'article 3 du texte en discussion n'est même pas lu.
    expect(extraits(resume, trouves)).toEqual(['article 34-1 de la Constitution', 'article L. 121-1 du code de la consommation']);
    const source = sourceVide();
    source.cids.add(CONSTITUTION);
    source.articles.add(cleArticle(CONSTITUTION, '34-1'));
    // Le code est cité par la source, pas cet article : non lié.
    source.cids.add(CONSOMMATION);
    expect(trouves.map(avecNum).map((r) => confirmeParLaSource(r, source))).toEqual([true, false]);
  });

  it('compare un article par son texte et son numéro, pas par sa version', () => {
    const source = sourceVide();
    source.articles.add(cleArticle(CONSOMMATION, 'L121-1'));
    const r = { type: 'article' as const, cid: CONSOMMATION, nature: 'CODE', num: 'L121-1' };
    expect(confirmeParLaSource(r, source)).toBe(true);
    expect(confirmeParLaSource({ ...r, num: 'L121-2' }, source)).toBe(false);
    expect(confirmeParLaSource({ ...r, num: null }, source)).toBe(false);
    expect(confirmeParLaSource({ ...r, cid: LME }, source)).toBe(false);
  });

  it("lie un code ou la Constitution nommés en entier, pas une loi reconnue par son titre hors de la source", () => {
    const vide = sourceVide();
    expect(confirmeParLaSource({ type: 'texte', cid: CONSOMMATION, nature: 'CODE', num: null }, vide)).toBe(true);
    expect(confirmeParLaSource({ type: 'texte', cid: CONSTITUTION, nature: 'CONSTITUTION', num: null }, vide)).toBe(true);
    // « le décret de nationalisation » d'ArcelorMittal, reconnu comme la loi de nationalisation de 1982.
    expect(confirmeParLaSource({ type: 'texte', cid: LME, nature: 'LOI', num: null }, vide)).toBe(false);
    const source = sourceVide();
    source.cids.add(LME);
    expect(confirmeParLaSource({ type: 'texte', cid: LME, nature: 'LOI', num: null }, source)).toBe(true);
    // Un article de la Constitution, lui, doit être dans la source.
    expect(confirmeParLaSource({ type: 'article', cid: CONSTITUTION, nature: 'CONSTITUTION', num: '49' }, vide)).toBe(false);
  });

  it("n'appelle tisseuse que sur un résumé qui peut citer du droit", () => {
    expect(CANDIDAT_RESUME.test('Les députés ont adopté le texte sur la fin de vie.')).toBe(false);
    for (const t of ["l'article 49", 'la Constitution', 'le code pénal', 'la loi du 9 décembre 1905', 'la loi n° 2024-42',
      "l'ordonnance n° 2021-1605", 'la loi organique du 1er août 2001']) {
      expect(CANDIDAT_RESUME.test(t)).toBe(true);
    }
  });

  it('ne lie que la première mention de chaque article ou texte', () => {
    const r = (debut: number, type: 'article' | 'texte', cid: string, article?: string): RenvoiLegi =>
      ({ debut, fin: debut + 5, type, cid, nature: null, ...(article ? { article } : {}) });
    const renvois = [r(40, 'texte', CONSTITUTION), r(0, 'texte', CONSTITUTION), r(10, 'article', CONSTITUTION, 'A1'),
      r(20, 'article', CONSTITUTION, 'A2'), r(30, 'article', CONSTITUTION, 'A1')];
    expect(premieresMentions(renvois).map((x) => x.debut)).toEqual([0, 10, 20]);
  });

  it("ne coupe pas un sujet entre son résumé et ses enjeux d'un lot à l'autre", () => {
    const lot = [{ id: 'a' }, { id: 'a' }, { id: 'b' }];
    expect(sansDernierePartielle(lot, 3)).toEqual([{ id: 'a' }, { id: 'a' }]);
    expect(sansDernierePartielle(lot, 4)).toEqual(lot);
    expect(sansDernierePartielle([{ id: 'a' }, { id: 'a' }], 2)).toEqual([{ id: 'a' }, { id: 'a' }]);
  });
});

describe('preparerTitre et positionDOrigine', () => {
  it("écrit « l'article » et les virgules d'alinéa, et ramène les positions dans le titre d'origine", () => {
    const titre = "(art. 34-1 de la Constitution) ; l'article 49 alinéa 3 de la Constitution";
    const { texte, reecritures } = preparerTitre(titre);
    expect(texte).toBe("(l'article 34-1 de la Constitution) ; l'article 49, alinéa 3, de la Constitution");
    const debut = texte.indexOf('article 34-1');
    const fin = texte.indexOf(')');
    expect(titre.slice(positionDOrigine(debut, reecritures, 'debut'), positionDOrigine(fin, reecritures, 'fin')))
      .toBe('art. 34-1 de la Constitution');
    const debut49 = texte.indexOf('49');
    const fin49 = texte.length;
    expect(titre.slice(positionDOrigine(debut49, reecritures, 'debut'), positionDOrigine(fin49, reecritures, 'fin')))
      .toBe('49 alinéa 3 de la Constitution');
  });

  it("ne touche pas un article déjà précédé d'un déterminant", () => {
    const titre = "en application de l'article 34-1 de la Constitution";
    expect(preparerTitre(titre)).toEqual({ texte: titre, reecritures: [] });
  });
});

describe('cadrerPassage', () => {
  it('étend au mot « article » qui précède le numéro', () => {
    const titre = "de l'article 49, alinéa 3, de la Constitution";
    const { debut, fin } = cadrerPassage(titre, titre.indexOf('49'), titre.length);
    expect(titre.slice(debut, fin)).toBe('article 49, alinéa 3, de la Constitution');
  });

  it("retire le déterminant et coupe un texte numéroté après sa date", () => {
    const titre = 'abrogeant la loi n° 2010-1127 du 28 septembre 2010 visant à lutter contre l’absentéisme scolaire';
    const { debut, fin } = cadrerPassage(titre, titre.indexOf('la loi'), titre.length);
    expect(titre.slice(debut, fin)).toBe('loi n° 2010-1127 du 28 septembre 2010');
  });
});

describe('alineaCite', () => {
  it("trouve l'alinéa unique sous l'article, rien s'il y en a plusieurs", () => {
    const alinea = (index: number) => ({ type: 'alinéa', index });
    expect(alineaCite({ child: { child: alinea(3), parent: { num: '49', type: 'article' } } })).toBe(3);
    expect(alineaCite({ child: { num: '49', type: 'article' } })).toBeUndefined();
    expect(alineaCite({ children: [alinea(2), alinea(3)] })).toBeUndefined();
  });
});
