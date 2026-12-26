import type { PrismaClient } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const envoyerDiscord = vi.hoisted(() => vi.fn(async () => true));
const runDataQualityChecks = vi.hoisted(() => vi.fn());
const runIAQualityChecks = vi.hoisted(() => vi.fn());
vi.mock('../utils/discord', async (original) => ({ ...(await original<object>()), envoyerDiscord }));
vi.mock('../checks/data-quality.js', () => ({ runDataQualityChecks, printReport: vi.fn() }));
vi.mock('../checks/ia-quality.js', () => ({ runIAQualityChecks, printIAQualityReport: vi.fn() }));

import { chercherUneAnomalie, composerBilan, conclureLaNuit, controlerLaQualite, nuitsDEchec, ouvrirLaNuit, signalerLEchec, surveillerLaNuit, webhookDuBilan } from './suivi';

interface Ligne {
  id: string;
  source: string;
  dataType: string;
  statut: string;
  startedAt: Date;
  completedAt: Date | null;
  error: string | null;
  metadata: unknown;
}
type Filtre = Record<string, unknown>;

/** sync_logs en mémoire, avec les seuls opérateurs que le suivi emploie. */
function fausseBase(lignes: Ligne[] = []) {
  const va = (l: Ligne, where: Filtre = {}) =>
    Object.entries(where).every(([k, v]) => {
      const x = l[k as keyof Ligne];
      if (typeof v !== 'object' || v === null) return x === v;
      const { gte, lte, in: dans } = v as { gte?: Date; lte?: Date; in?: unknown[] };
      return (!gte || (x as Date) >= gte) && (!lte || (x as Date) <= lte) && (!dans || dans.includes(x));
    });
  const chercher = ({ where, orderBy }: { where?: Filtre; orderBy?: Array<{ startedAt?: string }> }) => {
    const sens = orderBy?.[0]?.startedAt === 'desc' ? -1 : 1;
    return lignes.filter((l) => va(l, where)).sort((a, b) => sens * (a.startedAt.getTime() - b.startedAt.getTime()));
  };
  const syncLog = {
    findMany: async (a: object) => chercher(a),
    findFirst: async (a: object) => chercher(a)[0] ?? null,
    create: async ({ data }: { data: Partial<Ligne> }) => {
      const l = { id: `n${lignes.length}`, completedAt: null, error: null, metadata: null, ...data } as Ligne;
      lignes.push(l);
      return l;
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<Ligne> }) => Object.assign(lignes.find((l) => l.id === where.id)!, data),
    updateMany: async ({ where, data }: { where: Filtre; data: Partial<Ligne> }) => chercher({ where }).forEach((l) => Object.assign(l, data)),
  };
  const enBase: Record<string, number> = { publiees: 100, a_verifier: 5, a_relire: 2 };
  const amendementSource = {
    count: async ({ where }: { where: { motifRetrait?: string } }) => enBase[where.motifRetrait ?? 'publiees'],
    findFirst: async () => ({ createdAt: new Date('2026-12-24T04:00:00Z') }),
  };
  return { prisma: { syncLog, amendementSource } as unknown as PrismaClient, lignes };
}

const t = (iso: string) => new Date(`2026-12-27T${iso}:00Z`);
const ligne = (cle: string, statut: string, debut: Date, x: Partial<Ligne> = {}): Ligne => {
  const [source, dataType] = cle.split(':') as [string, string];
  return { id: `${cle}-${debut.toISOString()}`, source, dataType, statut, startedAt: debut, completedAt: statut === 'started' ? null : new Date(debut.getTime() + 60_000), error: null, metadata: null, ...x };
};
const message = (appel = 0) => (envoyerDiscord.mock.calls as unknown[][])[appel]![1] as { alerte: boolean; embeds: Array<{ title: string }> };

const RAPPORT = { multiAmendment: { total: 50, correct: 50, incorrect: 0 }, sujetLiens: { deadLinks: { sampled: 40, checked: 38, dead: 0 } }, photos: null, orateursContredits: [] };
const RAPPORT_IA = { fichesParlementaires: { total: 1_027, avecDefauts: [] }, predictionsMesure: [], referencesNonConfirmees: [], referencesLues: 2_305 };

beforeEach(() => {
  envoyerDiscord.mockClear().mockResolvedValue(true);
  runDataQualityChecks.mockReset().mockResolvedValue({ ...RAPPORT, results: [{ key: 'a', label: 'a', actual: 0, expected: '= 0', passed: true }] });
  runIAQualityChecks.mockReset().mockResolvedValue({ ...RAPPORT_IA, seuils: [{ label: 'b', nombre: 3, maximum: 35 }] });
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('CLAIR_NUIT_DISCORD_WEBHOOK_URL', 'https://discord.com/api/webhooks/1/x');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('webhookDuBilan', () => {
  it('se tait hors production et sans variable', () => {
    expect(webhookDuBilan()).not.toBeNull();
    vi.stubEnv('NODE_ENV', 'development');
    expect(webhookDuBilan()).toBeNull();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CLAIR_NUIT_DISCORD_WEBHOOK_URL', ' ');
    expect(webhookDuBilan()).toBeNull();
  });
});

describe('ouvrirLaNuit', () => {
  it('ouvre une ligne et reconnaît un passage interrompu le même jour, pas celui de la veille', async () => {
    const veille = ligne('clair:bilan_nuit', 'started', new Date('2026-12-26T04:00:00Z'));
    const { prisma, lignes } = fausseBase([veille, ligne('clair:bilan_nuit', 'started', t('04:00'))]);
    const nuit = await ouvrirLaNuit(prisma, t('04:40'));
    expect(nuit.interrompu).toEqual(t('04:00'));
    expect(lignes.map((l) => l.statut)).toEqual(['started', 'failed', 'started']);
  });

  it('laisse partir la synchronisation si la base ne répond pas', async () => {
    const prisma = { syncLog: { findMany: async () => { throw new Error('injoignable'); } } } as unknown as PrismaClient;
    expect(await ouvrirLaNuit(prisma, t('04:00'))).toEqual({ id: null, debut: t('04:00'), interrompu: null });
  });
});

describe('nuitsDEchec', () => {
  const j = (jour: number, statut: string, heure = '04') => ({ statut, startedAt: new Date(`2026-12-${jour}T${heure}:00:00Z`) });
  it.each([
    ['deux nuits', [j(24, 'completed'), j(25, 'failed'), j(26, 'failed')], 2],
    ['une source inchangée arrête la série', [j(24, 'failed'), j(25, 'skipped'), j(26, 'failed')], 1],
    ['deux passages d’une même nuit', [j(26, 'failed'), j(26, 'failed', '05')], 1],
    ['aucun échec', [j(26, 'completed')], 0],
  ])('%s', (_, passages, n) => expect(nuitsDEchec(passages)).toBe(n));
});

describe('composerBilan', () => {
  it('ne lit que le passage, compte les nuits d’échec et reprend le lobbying', async () => {
    const { prisma } = fausseBase([
      ligne('senat:fonctions', 'failed', new Date('2026-12-26T04:06:00Z')),
      ligne('clair:bilan_nuit', 'started', t('04:00')),
      ligne('senat:senateurs', 'completed', t('04:01')),
      ligne('senat:fonctions', 'failed', t('04:06'), { error: 'Table vide' }),
      ligne('hatvp:declarations', 'skipped', t('04:20')),
      ligne('clair:citations', 'completed', t('04:50'), { metadata: { sources: { crees: 12, retires: 3, misesEnAttente: 5 } } }),
      ligne('clair:garde_fou_citations', 'completed', t('04:51'), { metadata: { publiees: 4, misesDeCote: 1, reportees: 0, detail: [] } }),
    ]);
    const b = await composerBilan(prisma, { debut: t('04:00'), fin: t('05:30'), interrompu: null, erreurs: [], qualite: { erreur: '-' }, resumes: { erreur: '-' }, aLaUne: null });
    expect(b.sources).toEqual({ synchronisees: 3, inchangees: 1, enEchec: [{ source: 'senat:fonctions', erreur: 'Table vide', nuits: 2 }] });
    expect(b.lobbying).toEqual({
      ajoutees: 7, retirees: 3, publiees: 100, aVerifier: 5, aRelire: 2, aRelireDepuis: new Date('2026-12-24T04:00:00Z'),
      gardeFou: { publiees: 4, misesDeCote: 1, reportees: 0, detail: [] },
    });
    expect(b.apresSourcesMs).toBe(38 * 60_000);
  });
});

describe('conclureLaNuit', () => {
  it('envoie le bilan puis clôt la ligne', async () => {
    const { prisma, lignes } = fausseBase([ligne('clair:bilan_nuit', 'started', t('04:00'), { id: 'n' }), ligne('senat:senateurs', 'completed', t('04:01'))]);
    await conclureLaNuit(prisma, { id: 'n', debut: t('04:00'), interrompu: null }, { fin: t('05:30'), aLaUne: ['PLF 2027'] });
    expect(message().embeds[0]!.title).toContain('27 décembre');
    expect(lignes[0]).toMatchObject({ statut: 'completed', metadata: { envoye: true, qualite: { total: 1, rates: [] }, resumes: { regles: [{ nombre: 3 }] } } });
  });

  it('hors production, clôt la ligne sans contrôle ni message', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const { prisma, lignes } = fausseBase([ligne('clair:bilan_nuit', 'started', t('04:00'), { id: 'n' })]);
    await conclureLaNuit(prisma, { id: 'n', debut: t('04:00'), interrompu: null }, { fin: t('05:30'), aLaUne: ['PLF 2027'] });
    expect(lignes[0]!.statut).toBe('completed');
    expect(runDataQualityChecks).not.toHaveBeenCalled();
    expect(envoyerDiscord).not.toHaveBeenCalled();
  });

  it('en production sans adresse de salon, contrôle quand même et n’envoie rien', async () => {
    vi.stubEnv('CLAIR_NUIT_DISCORD_WEBHOOK_URL', '');
    const { prisma, lignes } = fausseBase([ligne('clair:bilan_nuit', 'started', t('04:00'), { id: 'n' })]);
    await conclureLaNuit(prisma, { id: 'n', debut: t('04:00'), interrompu: null }, { fin: t('05:30'), aLaUne: null });
    expect(runDataQualityChecks).toHaveBeenCalled();
    expect(envoyerDiscord).not.toHaveBeenCalled();
    expect(lignes[0]).toMatchObject({ statut: 'completed', metadata: { envoye: false, qualite: { total: 1 } } });
  });

  it('joint les cas d’un contrôle raté et les chiffres indicatifs', async () => {
    runDataQualityChecks.mockResolvedValueOnce({
      multiAmendment: { total: 50, correct: 47, incorrect: 3 },
      sujetLiens: { deadLinks: { sampled: 40, checked: 38, dead: 2 } },
      photos: { mortes: [{ statut: 404, url: 'https://exemple.fr/a.jpg' }] },
      orateursContredits: [{ orateurPrenom: 'Anne', orateurNom: 'Durand', fichePrenom: 'Paul', ficheNom: 'Durand', interventions: 4 }],
      results: ['photos_adresses_mortes', 'interventions_orateur_contredit', 'autre'].map((key) => ({ key, label: key, actual: 1, expected: '= 0', passed: false })),
    });
    expect(await controlerLaQualite({} as PrismaClient)).toMatchObject({
      rates: [
        { exemples: ['404 https://exemple.fr/a.jpg'] },
        { exemples: ['Anne Durand → fiche de Paul Durand (4)'], correction: 'corriger-orateurs-an' },
        { label: 'autre' },
      ],
      indicatif: ['Scrutins sur plusieurs amendements incomplets : 3 sur 50', 'Liens de sujets morts : 2 sur 38 tirés au sort'],
    });
  });

  it('un contrôle qualité en panne ou muet n’empêche pas le message', async () => {
    runDataQualityChecks.mockRejectedValueOnce(new Error('requête coupée'));
    expect(await controlerLaQualite({} as PrismaClient)).toEqual({ erreur: 'requête coupée' });
    runDataQualityChecks.mockReturnValueOnce(new Promise(() => {}));
    expect(await controlerLaQualite({} as PrismaClient, 5)).toHaveProperty('erreur');
  });
});

describe('signalerLEchec', () => {
  it('prévient même si la base ne répond plus', async () => {
    const prisma = { syncLog: { update: async () => { throw new Error('injoignable'); } } } as unknown as PrismaClient;
    await signalerLEchec(prisma, { id: 'n', debut: t('04:00'), interrompu: null }, 'boum');
    expect(message().alerte).toBe(true);
  });
});

describe('chercherUneAnomalie', () => {
  const cas: Array<[string, Ligne[], Date, string | null]> = [
    ['nuit finie', [ligne('clair:bilan_nuit', 'completed', t('04:00'))], t('10:00'), null],
    ['encore en cours à 8 h', [ligne('clair:bilan_nuit', 'started', t('04:00'))], t('08:00'), null],
    ['encore ouverte à 10 h', [ligne('clair:bilan_nuit', 'started', t('04:00'))], t('10:00'), 'pas_finie'],
    ['déjà signalée', [ligne('clair:bilan_nuit', 'started', t('04:00'), { metadata: { alerte: true } })], t('12:00'), null],
    ['échec déjà annoncé par le passage lui-même', [ligne('clair:bilan_nuit', 'failed', t('04:00'))], t('10:00'), null],
    ['rien depuis la veille', [ligne('clair:bilan_nuit', 'completed', new Date('2026-12-26T04:00:00Z'))], t('06:00'), 'pas_partie'],
    ['trop tôt pour le dire', [], t('05:00'), null],
    ['nuit partie avec une version sans bilan', [ligne('senat:senateurs', 'completed', t('04:01'))], t('14:00'), null],
  ];
  it.each(cas)('%s', async (_, lignes, quand, type) => {
    const r = await chercherUneAnomalie(fausseBase(lignes).prisma, quand);
    expect(r?.anomalie.type ?? null).toBe(type);
  });
});

describe('surveillerLaNuit', () => {
  it.each<[string, Ligne[]]>([
    ['pas finie', [ligne('clair:bilan_nuit', 'started', t('04:00'))]],
    ['pas partie', []],
  ])('%s : un seul message dans la journée', async (_, lignes) => {
    const { prisma } = fausseBase(lignes);
    for (const h of ['10:00', '12:00', '14:00']) await surveillerLaNuit(prisma, t(h));
    expect(envoyerDiscord).toHaveBeenCalledTimes(1);
  });

  it('réessaie au passage suivant si Discord n’a pas répondu', async () => {
    const { prisma } = fausseBase([]);
    envoyerDiscord.mockResolvedValueOnce(false);
    await surveillerLaNuit(prisma, t('10:00'));
    await surveillerLaNuit(prisma, t('12:00'));
    expect(envoyerDiscord).toHaveBeenCalledTimes(2);
  });

  it('dit que la base ne répond pas', async () => {
    const prisma = { syncLog: { findFirst: async () => { throw new Error('injoignable'); } } } as unknown as PrismaClient;
    await surveillerLaNuit(prisma, t('10:00'));
    expect(message().embeds[0]!.title).toContain('base de données');
  });
});
