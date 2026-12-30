import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('axios', () => ({ default: { get } }));

import { fetchCsvRows } from './senat-histo-client';

const csv = { data: Buffer.from('% requête\r\nMatricule,Nom usuel\r\n21712R,Breillat\r\n', 'latin1') };
const delai = new Error('timeout of 60000ms exceeded');

describe('fetchCsvRows', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    get.mockReset();
  });

  it('réessaie quand le Sénat ne répond pas', async () => {
    get.mockRejectedValueOnce(delai).mockRejectedValueOnce(delai).mockResolvedValueOnce(csv);
    const lignes = fetchCsvRows('ODSEN_GENERAL.csv');
    await vi.runAllTimersAsync();
    expect(await lignes).toEqual([{ Matricule: '21712R', 'Nom usuel': 'Breillat' }]);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it('abandonne après trois essais, avec la cause', async () => {
    get.mockRejectedValue(delai);
    const echec = expect(fetchCsvRows('ODSEN_GENERAL.csv')).rejects.toThrow('timeout of 60000ms exceeded');
    await vi.runAllTimersAsync();
    await echec;
    expect(get).toHaveBeenCalledTimes(3);
  });

  it("n'insiste pas sur un fichier absent", async () => {
    get.mockRejectedValue(Object.assign(new Error('Not found'), { isAxiosError: true, response: { status: 404 } }));
    await expect(fetchCsvRows('ODSEN_GENERAL.csv')).rejects.toThrow('Not found');
    expect(get).toHaveBeenCalledTimes(1);
  });
});
