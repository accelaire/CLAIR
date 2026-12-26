import { beforeEach, describe, expect, it, vi } from 'vitest';

const { base } = vi.hoisted(() => ({
  base: { amendementSource: { findMany: vi.fn(), updateMany: vi.fn() }, acteurCite: { findMany: vi.fn() }, llmAppel: { createMany: vi.fn() } },
}));
vi.mock('@prisma/client', () => ({ PrismaClient: vi.fn(() => base), Prisma: { sql: vi.fn() } }));

import { verifierCitations, type Interroger } from './garde-fou-citations';
import { ReponseVideMistral } from '../llm/mistral-client';
import { CONSIGNE_DEPARTAGE, CONSIGNE_SIGLE } from './garde-fou-regle';
import { A_RELIRE, A_VERIFIER } from './preuves-lobbying';

const ligne = (id: string, acteurId: string, phrase: string, expose = phrase) => ({
  id, acteurId, relation: 'source', phrase, nomTelQuel: null, amendement: { uid: `AM-${id}`, exposeSommaire: expose, dossier: null },
});
const repond = (sigle: object, phrase: object = {}, departage: object = { meme: 'non', designee: 'b' }): Interroger => async (consigne) => ({
  texte: JSON.stringify(consigne === CONSIGNE_SIGLE
    ? { sujet: 's', possibles: [], certitude: 'haute', ...sigle }
    : consigne === CONSIGNE_DEPARTAGE
    ? departage
    : { qui: 'q', meme_organisation: 'oui', objet: 'Cet amendement', cet_amendement: 'oui', role: 'oui', antenne: 'non', ...phrase }),
  modele: 'mistral-large-4-0', jetonsEntree: 1_000, jetonsSortie: 1_000, latenceMs: 5,
});
const ecrit = () => base.amendementSource.updateMany.mock.calls.map(([q]) => [q.where.id.in, q.data]);

beforeEach(() => {
  for (const t of Object.values(base)) for (const f of Object.values(t)) f.mockReset();
  base.acteurCite.findMany.mockResolvedValue([{ id: 'fas', nom: 'Fédération des acteurs de la solidarité', ecritures: [{ texte: 'FAS' }], lobbyiste: null }]);
});

describe('verifierCitations', () => {
  it('publie ce que Mistral confirme, met de côté le reste, et ne lit qu’une fois un texte déposé plusieurs fois', async () => {
    base.amendementSource.findMany.mockResolvedValue([
      ligne('s1', 'fas', 'Cet amendement a été travaillé avec la FAS.', 'Hébergement. Cet amendement a été travaillé avec la FAS.'),
      ligne('s2', 'fas', 'Cet amendement a été travaillé avec la FAS.', 'Hébergement.  Cet amendement a été travaillé avec la FAS.'),
      ligne('s3', 'fas', 'Cet amendement a été travaillé avec la FAS.', 'Ascenseurs. Cet amendement a été travaillé avec la FAS.'),
    ]);
    const interroger = vi.fn<Parameters<Interroger>, ReturnType<Interroger>>((consigne, question) =>
      repond({ retenue: question.includes('Ascenseurs') ? 'Fédération des ascenseurs' : 'Fédération des acteurs de la solidarité' })(consigne, question));
    const bilan = await verifierCitations({ interroger });
    // Deux textes, et un départage pour le nom qui diffère.
    expect(interroger).toHaveBeenCalledTimes(3);
    expect(ecrit()).toEqual([[['s1', 's2'], { retireLe: null, motifRetrait: null }], [['s3'], { motifRetrait: A_RELIRE }]]);
    expect(base.amendementSource.updateMany.mock.calls.every(([q]) => q.where.motifRetrait === A_VERIFIER)).toBe(true);
    expect(bilan).toMatchObject({ verifiees: 3, publiees: 2, misesDeCote: 1, reportees: 0, appels: 3, coutUsd: 0.0084 });
    expect(bilan.detail).toEqual([{ organisation: 'Fédération des acteurs de la solidarité', amendement: 'AM-s3', raison: 'le sigle désignerait « Fédération des ascenseurs »' }]);
    expect(base.llmAppel.createMany.mock.calls[0]![0].data).toHaveLength(3);
  });

  it('publie quand l’autre nom n’est qu’un mauvais développement du sigle', async () => {
    base.amendementSource.findMany.mockResolvedValue([ligne('s1', 'fas', 'Cet amendement a été travaillé avec la FAS.')]);
    const interroger = repond({ retenue: 'Fédération des associations solidaires' }, {}, { meme: 'oui', designee: 'les deux' });
    expect(await verifierCitations({ interroger })).toMatchObject({ publiees: 1, misesDeCote: 0, appels: 2 });
  });

  it('met de côté ce sur quoi Mistral s’épuise ou répond de travers, au lieu de le redemander sans fin', async () => {
    base.amendementSource.findMany.mockResolvedValue([ligne('s1', 'fas', 'Cet amendement a été travaillé avec la FAS.')]);
    expect(await verifierCitations({ interroger: async () => { throw new ReponseVideMistral('length', 900, 6_000); } })).toMatchObject({ misesDeCote: 1, reportees: 0 });
    expect(await verifierCitations({ interroger: async () => ({ texte: '{"retenue":', modele: 'm', jetonsEntree: 1, jetonsSortie: 1, latenceMs: 1 }) })).toMatchObject({ misesDeCote: 1 });
  });

  it('une panne laisse la citation à vérifier', async () => {
    base.amendementSource.findMany.mockResolvedValue([
      ligne('s1', 'fas', 'Cet amendement a été travaillé avec la FAS.', 'Un. Cet amendement a été travaillé avec la FAS.'),
      ligne('s2', 'fas', 'Cet amendement a été travaillé avec la FAS.', 'Deux. Cet amendement a été travaillé avec la FAS.'),
    ]);
    const interroger: Interroger = async (consigne, question) => {
      if (question.includes('Deux.')) throw new Error('HTTP 500');
      return repond({ retenue: 'Fédération des acteurs de la solidarité' })(consigne, question);
    };
    expect(await verifierCitations({ interroger })).toMatchObject({ verifiees: 1, reportees: 1 });
    expect(ecrit()).toEqual([[['s1'], { retireLe: null, motifRetrait: null }]]);
  });

  it('échoue si Mistral ne répond à rien, après avoir journalisé la dépense', async () => {
    base.amendementSource.findMany.mockResolvedValue([ligne('s1', 'fas', 'Cet amendement a été travaillé avec la FAS.')]);
    await expect(verifierCitations({ interroger: async () => { throw new Error('coupé'); } })).rejects.toThrow(/aucune des 1/);
    expect(base.llmAppel.createMany).toHaveBeenCalled();
    expect(base.amendementSource.updateMany).not.toHaveBeenCalled();
  });

  it('n’appelle personne quand rien n’attend, n’écrit rien à blanc', async () => {
    const interroger = vi.fn();
    base.amendementSource.findMany.mockResolvedValue([]);
    expect(await verifierCitations({ interroger })).toMatchObject({ verifiees: 0, appels: 0 });
    expect(interroger).not.toHaveBeenCalled();
    base.amendementSource.findMany.mockResolvedValue([ligne('s1', 'fas', 'Cet amendement a été travaillé avec la FAS.')]);
    expect(await verifierCitations({ dryRun: true, interroger: repond({ retenue: 'Fédération des acteurs de la solidarité' }) })).toMatchObject({ publiees: 1 });
    expect(base.amendementSource.updateMany).not.toHaveBeenCalled();
  });
});
