import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('axios', () => ({ default: { create: () => ({ get }) } }));
// `pdftotext` n'est pas requis ici : on en simule la sortie.
vi.mock('child_process', async () => {
  const fs = await import('fs');
  return {
    execFile: (_cmd: string, args: string[], _opt: object, fini: (e: Error | null) => void) => {
      fs.writeFileSync(args.at(-1)!, 'texte du compte rendu');
      fini(null);
    },
  };
});

import { ComptesRendusCommissionClient, lireParCompteRendu } from './comptes-rendus-commission-client';

const NOTICE = '<a href="/dyn/17/comptes-rendus/cion_lois/l17cion_lois2627001_compte-rendu.pdf">PDF</a>';
const publie = async (url: string) => ({ data: url.endsWith('.pdf') ? new ArrayBuffer(4) : NOTICE });

beforeEach(() => {
  get.mockReset();
});

describe('ComptesRendusCommissionClient', () => {
  it('ne lit qu’une fois un compte rendu quand il garde les textes', async () => {
    get.mockImplementation(publie);
    const client = new ComptesRendusCommissionClient({ garderTextes: true });
    const premier = await client.texteDuCompteRendu('CRCAN1');
    expect(premier?.texte).toBe('texte du compte rendu');
    expect(await client.texteDuCompteRendu('CRCAN1')).toEqual(premier);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('laisse une seconde chance à une coupure, pas à un refus net', async () => {
    get.mockRejectedValueOnce(new Error('aborted')).mockImplementation(publie);
    expect(await new ComptesRendusCommissionClient().texteDuCompteRendu('CRCAN1')).not.toBeNull();
    expect(get).toHaveBeenCalledTimes(3);

    get.mockReset();
    get.mockRejectedValue(Object.assign(new Error('404'), { isAxiosError: true, response: { status: 404 } }));
    expect(await new ComptesRendusCommissionClient().texteDuCompteRendu('CRCAN1')).toBeNull();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('redemande un compte rendu qui manquait à la première lecture', async () => {
    get.mockResolvedValueOnce({ data: 'pas encore de PDF' }).mockImplementation(publie);
    const client = new ComptesRendusCommissionClient({ garderTextes: true });
    expect(await client.texteDuCompteRendu('CRCAN1')).toBeNull();
    expect(await client.texteDuCompteRendu('CRCAN1')).not.toBeNull();
  });

  it('relit à chaque appel par défaut', async () => {
    get.mockImplementation(publie);
    const client = new ComptesRendusCommissionClient();
    await client.texteDuCompteRendu('CRCAN1');
    await client.texteDuCompteRendu('CRCAN1');
    expect(get).toHaveBeenCalledTimes(4);
  });
});

describe('lireParCompteRendu', () => {
  it('lit tout, quatre à la fois au plus, et garde l’ordre d’un compte rendu partagé', async () => {
    const reunions = [
      { id: 'annulée', compteRenduRef: 'A' },
      { id: 'confirmée', compteRenduRef: 'A' },
      ...Array.from({ length: 9 }, (_, i) => ({ id: `r${i}`, compteRenduRef: `R${i}` })),
    ];
    let enCours = 0;
    let max = 0;
    const finies: string[] = [];
    await lireParCompteRendu(reunions, async ({ id }) => {
      max = Math.max(max, ++enCours);
      // La première du couple est la plus lente de toutes.
      await new Promise((r) => setTimeout(r, id === 'annulée' ? 40 : 5));
      enCours--;
      finies.push(id);
    });
    expect(max).toBe(4);
    expect([...finies].sort()).toEqual(reunions.map((r) => r.id).sort());
    expect(finies.indexOf('annulée')).toBeLessThan(finies.indexOf('confirmée'));
  });
});
