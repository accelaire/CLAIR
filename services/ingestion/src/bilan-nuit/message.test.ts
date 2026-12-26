import { describe, expect, it } from 'vitest';
import { duree, lignes, messageDAnomalie, messageDEchec, messageDuBilan, niveauDuBilan, type BilanLobbying, type DonneesBilan } from './message';

const LOBBYING: BilanLobbying = { ajoutees: 866, retirees: 4, publiees: 15_880, aVerifier: 0, aRelire: 0, aRelireDepuis: null, gardeFou: null };
const bilan = (x: Partial<DonneesBilan> = {}): DonneesBilan => ({
  debut: new Date('2026-12-27T04:04:00Z'),
  fin: new Date('2026-12-27T05:52:00Z'),
  sources: { synchronisees: 34, inchangees: 6, enEchec: [] },
  etapes: [
    { nom: 'assemblee_nationale:interventions', ms: 33 * 60_000 },
    { nom: 'clair:petitions_parcours', ms: 400 },
  ],
  apresSourcesMs: 20 * 60_000,
  erreurs: [],
  lobbying: LOBBYING,
  qualite: { total: 228, rates: [], dureeMs: 300_000, indicatif: [] },
  aLaUne: null,
  resumes: { regles: [{ label: 'Votes inversés', nombre: 0, maximum: 35 }], indicatif: [] },
  interrompu: null,
  ...x,
});
const enEchec = (nuits: number | null, synchronisees = 33) => ({
  synchronisees,
  inchangees: 6,
  enEchec: [{ source: 'senat:fonctions', erreur: 'Table sen vide', nuits }],
});
const champ = (d: DonneesBilan, nom: string) => messageDuBilan(d).embeds[0]!.fields!.find((f) => f.name === nom)?.value;

describe('niveauDuBilan', () => {
  it.each<[string, Partial<DonneesBilan>, string]>([
    ['tout est passé', {}, 'vert'],
    ['une source en échec, première nuit', { sources: enEchec(1) }, 'orange'],
    ['une source en échec, deuxième nuit', { sources: enEchec(2) }, 'orange'],
    ['une source en échec, troisième nuit', { sources: enEchec(3) }, 'rouge'],
    ['une source en échec, durée inconnue', { sources: enEchec(null) }, 'orange'],
    ['aucune source synchronisée', { sources: enEchec(1, 0) }, 'rouge'],
    ['une étape en erreur après les sources', { erreurs: [{ message: 'Stats', detail: null, fois: 1 }] }, 'orange'],
    ['un contrôle raté', { qualite: { total: 228, rates: [{ label: 'x', actual: 1, expected: '= 0' }], dureeMs: 1, indicatif: [] } }, 'rouge'],
    ['contrôle qualité non fait', { qualite: { erreur: 'délai' } }, 'orange'],
    ['résumés IA sous le seuil', { resumes: { regles: [{ label: 'x', nombre: 35, maximum: 35 }], indicatif: [] } }, 'vert'],
    ['résumés IA au-dessus du seuil', { resumes: { regles: [{ label: 'x', nombre: 36, maximum: 35 }], indicatif: [] } }, 'orange'],
    ['résumés IA non contrôlés', { resumes: { erreur: 'délai' } }, 'orange'],
    ['citations à relire depuis moins d’une semaine', { lobbying: { ...LOBBYING, aRelire: 3, aRelireDepuis: new Date('2026-12-22T05:00:00Z') } }, 'vert'],
    ['citations à relire depuis une semaine', { lobbying: { ...LOBBYING, aRelire: 3, aRelireDepuis: new Date('2026-12-20T05:00:00Z') } }, 'orange'],
    ['passage interrompu', { interrompu: new Date('2026-12-27T04:00:00Z') }, 'rouge'],
  ])('%s', (_, x, niveau) => {
    expect(niveauDuBilan(bilan(x))).toBe(niveau);
    expect(messageDuBilan(bilan(x)).alerte).toBe(niveau === 'rouge');
  });
});

describe('messageDuBilan', () => {
  it('nuit sans souci, à l’heure de Paris', () => {
    const [encadre] = messageDuBilan(bilan()).embeds;
    expect(encadre!.title).toBe('🟢 Nuit du 27 décembre : tout est passé');
    expect(encadre!.description).toBe('Synchronisation en 1 h 48, de 5 h 04 à 6 h 52. 34 sources synchronisées, 6 inchangées.');
    expect(champ(bilan(), 'Qualité des données')).toBe('228 contrôles réussis sur 228 (5 min)');
    expect(champ(bilan(), 'Lobbying')).toBe('866 citations ajoutées, 4 retirées · 15 880 en ligne');
    expect(champ(bilan(), 'Le plus long')).toBe('`assemblee_nationale:interventions` 33 min\nRattachements, statistiques et IA 20 min');
  });

  it('dit la source, la nuit et la raison d’un échec, sans le répéter dans les erreurs', () => {
    const d = bilan({ sources: enEchec(2), erreurs: [{ message: 'Error syncing source', detail: 'Table sen vide', fois: 1 }] });
    expect(messageDuBilan(d).embeds[0]!.title).toBe('🟠 Nuit du 27 décembre : 1 source en échec');
    expect(champ(d, 'Sources en échec')).toBe('`senat:fonctions`, 2e nuit de suite : Table sen vide');
    expect(champ(d, 'Erreurs journalisées')).toBeUndefined();
  });

  it('donne le détail des contrôles ratés', () => {
    const d = bilan({ qualite: { total: 228, rates: [{ label: 'Photos mortes', actual: 1_234, expected: '= 0' }], dureeMs: 1_000, indicatif: [] } });
    expect(messageDuBilan(d).embeds[0]!.title).toContain('1 contrôle raté');
    expect(champ(d, 'Qualité des données')).toContain('❌ Photos mortes : 1 234 (attendu = 0)');
  });

  it('donne les soupçons sur les résumés IA même sous le seuil', () => {
    const regles = [
      { label: 'Votes inversés', nombre: 22, maximum: 35 },
      { label: 'Abstentions', nombre: 50, maximum: 45 },
      { label: 'Pétitions', nombre: 1, maximum: 0 },
      { label: 'À la une', nombre: 0, maximum: 0 },
    ];
    const d = bilan({ resumes: { regles, indicatif: [] } });
    expect(messageDuBilan(d).embeds[0]!.title).toBe('🟠 Nuit du 27 décembre : résumés IA à vérifier');
    expect(champ(d, 'Résumés IA')).toBe('✅ Votes inversés : 22 (seuil 35)\n❌ Abstentions : 50 (seuil 45)\n❌ Pétitions : 1 (aucun toléré)');
    expect(champ(bilan(), 'Résumés IA')).toBe('Rien à signaler');
  });

  it('dit ce que Mistral a confirmé ou mis de côté, et ce qui attend', () => {
    const lobbying: BilanLobbying = {
      ...LOBBYING,
      ajoutees: 12,
      aVerifier: 2,
      aRelire: 3,
      aRelireDepuis: new Date('2026-12-24T05:00:00Z'),
      gardeFou: { publiees: 9, misesDeCote: 1, reportees: 2, detail: [{ organisation: 'FAS', raison: 'le sigle désignerait « Fédération des ascenseurs »' }] },
    };
    expect(champ(bilan({ lobbying }), 'Lobbying')).toBe(
      [
        '12 citations ajoutées, 4 retirées · 15 880 en ligne',
        'Mistral : 9 confirmées et publiées, 1 mise de côté, 2 reportées',
        '• FAS : le sigle désignerait « Fédération des ascenseurs »',
        '2 en attente de Mistral',
        '3 à relire, la plus ancienne depuis le 24 décembre',
      ].join('\n'),
    );
  });

  it('donne les premiers cas d’un contrôle raté, la commande qui corrige et les chiffres indicatifs', () => {
    const rates = [{ label: 'Orateurs contredits', actual: 7, expected: '= 0', exemples: Array.from({ length: 7 }, (_, i) => `cas ${i + 1}`), correction: 'corriger-orateurs-an' }];
    const d = bilan({
      qualite: { total: 228, rates, dureeMs: 1_000, indicatif: ['Liens de sujets morts : 2 sur 40 tirés au sort'] },
      resumes: { regles: [], indicatif: ['Fiches d’élus à reprendre : 77 sur 1027'] },
    });
    expect(champ(d, 'Qualité des données')!.split('\n')).toEqual([
      '227 contrôles réussis sur 228 (1 s)',
      '❌ Orateurs contredits : 7 (attendu = 0), à corriger avec `corriger-orateurs-an`',
      '• cas 1', '• cas 2', '• cas 3', '• cas 4', '• cas 5',
      'ℹ️ Liens de sujets morts : 2 sur 40 tirés au sort',
    ]);
    expect(champ(d, 'Résumés IA')).toBe('Rien à signaler\nℹ️ Fiches d’élus à reprendre : 77 sur 1027');
    // Les chiffres indicatifs ne changent pas le niveau.
    expect(niveauDuBilan(bilan({ resumes: { regles: [], indicatif: ['x'] } }))).toBe('vert');
  });

  it('liste les sujets à la une', () => {
    expect(champ(bilan(), 'À la une')).toBeUndefined();
    expect(champ(bilan({ aLaUne: [] }), 'À la une')).toBe('Aucun sujet');
    expect(champ(bilan({ aLaUne: ['PLF 2027', 'PLFSS 2027'] }), 'À la une')).toBe('• PLF 2027\n• PLFSS 2027');
  });

  it('ne laisse sortir aucun secret', () => {
    const d = bilan({ erreurs: [{ message: 'Base', detail: 'postgresql://u:mdp@hote/db', fois: 3 }] });
    expect(champ(d, 'Erreurs journalisées')).toBe('Base : postgresql://\\*\\*\\* (3 fois)');
  });

  it('garde les noms de fichiers entiers', () => {
    const d = bilan({ erreurs: [{ message: 'Fichier absent', detail: '1_infos_generales.csv', fois: 1 }] });
    expect(champ(d, 'Erreurs journalisées')).toBe('Fichier absent : 1\\_infos\\_generales.csv');
  });

  it('reste sous les limites de Discord quand tout va mal', () => {
    const long = 'x'.repeat(5_000);
    const d = bilan({
      interrompu: new Date(),
      sources: { synchronisees: 0, inchangees: 0, enEchec: Array.from({ length: 40 }, (_, i) => ({ source: `source:${i}`, erreur: long, nuits: 9 })) },
      resumes: { regles: Array.from({ length: 40 }, () => ({ label: long, nombre: 9, maximum: 0 })), indicatif: [long] },
      lobbying: { ...LOBBYING, gardeFou: { publiees: 0, misesDeCote: 9, reportees: 0, detail: Array.from({ length: 9 }, () => ({ organisation: long, raison: long })) } },
      aLaUne: Array.from({ length: 30 }, () => long),
      erreurs: Array.from({ length: 200 }, (_, i) => ({ message: `${i} ${long}`, detail: long, fois: 2 })),
      qualite: { total: 228, rates: Array.from({ length: 228 }, () => ({ label: long, actual: 1, expected: '= 0' })), dureeMs: 1, indicatif: [] },
    });
    const e = messageDuBilan(d).embeds[0]!;
    expect(e.fields!.map((f) => f.name)).toContain('Sources en échec');
    expect(e.title.length).toBeLessThanOrEqual(256);
    for (const f of e.fields!) expect(f.value.length).toBeLessThanOrEqual(1_024);
    expect(e.title.length + e.description!.length + e.fields!.reduce((n, f) => n + f.name.length + f.value.length, 0)).toBeLessThanOrEqual(6_000);
  });
});

describe('alertes', () => {
  const midi = new Date('2027-01-01T11:00:00Z');
  it('préviennent toutes le salon', () => {
    for (const m of [
      messageDEchec(midi, 'boum'),
      messageDAnomalie({ type: 'pas_partie' }, midi),
      messageDAnomalie({ type: 'pas_finie', debut: midi }, midi),
      messageDAnomalie({ type: 'base_injoignable', erreur: 'x' }, midi),
    ]) expect(m.alerte).toBe(true);
    expect(messageDAnomalie({ type: 'pas_partie' }, midi).embeds[0]!.title).toBe("🔴 Nuit du 1er janvier : la synchronisation n'est pas partie");
  });
});

describe('mise en forme', () => {
  it.each([[59_000, '59 s'], [90_000, '2 min'], [3_599_000, '1 h 00'], [6_480_000, '1 h 48']])('duree(%i)', (ms, texte) => expect(duree(ms)).toBe(texte));
  it('compte les lignes coupées', () => {
    const texte = lignes(Array.from({ length: 30 }, () => 'y'.repeat(100)));
    expect(texte).toMatch(/… et 21 de plus$/u);
  });
});
