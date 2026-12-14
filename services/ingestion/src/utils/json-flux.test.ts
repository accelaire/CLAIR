import { describe, expect, it } from 'vitest';
import { objetsDuTableau } from './json-flux';

async function lire(blocs: Array<string | Buffer>, niveau: number): Promise<unknown[]> {
  const objets: unknown[] = [];
  for await (const o of objetsDuTableau(blocs, niveau)) objets.push(o);
  return objets;
}

/** Coupe un texte en blocs de `n` octets, pour couper au milieu d'un caractère. */
const enBlocs = (texte: string, n: number): Buffer[] => {
  const b = Buffer.from(texte, 'utf8');
  const blocs: Buffer[] = [];
  for (let i = 0; i < b.length; i += n) blocs.push(b.subarray(i, i + n));
  return blocs;
};

describe('objetsDuTableau', () => {
  const doc = JSON.stringify({
    questionsEcrites: {
      question: [
        { uid: 'Q1', texte: 'accolades } { et [crochets] dans une chaîne', n: [1, { x: 2 }] },
        { uid: 'Q2', texte: 'guillemet " échappé et antislash \\', vide: {} },
        { uid: 'Q3', titre: 'Égalité œuvre — accents' },
      ],
    },
  });

  it('rend chaque élément du tableau, sans ses objets imbriqués', async () => {
    const objets = (await lire([doc], 3)) as Array<{ uid: string }>;
    expect(objets.map((o) => o.uid)).toEqual(['Q1', 'Q2', 'Q3']);
    expect(objets[1]).toEqual({ uid: 'Q2', texte: 'guillemet " échappé et antislash \\', vide: {} });
  });

  it('lit un flux coupé n’importe où, même au milieu d’un caractère accentué', async () => {
    for (const n of [1, 2, 3, 7, 64]) {
      const objets = (await lire(enBlocs(doc, n), 3)) as Array<{ uid: string; titre?: string }>;
      expect(objets.map((o) => o.uid)).toEqual(['Q1', 'Q2', 'Q3']);
      expect(objets[2]!.titre).toBe('Égalité œuvre — accents');
    }
  });

  it('ignore les tableaux d’un autre niveau', async () => {
    expect(await lire([doc], 2)).toEqual([]);
    expect(await lire(['{"a": [{"x": 1}, 2, {"x": 3}]}'], 2)).toEqual([{ x: 1 }, { x: 3 }]);
  });

  it('refuse un document tronqué', async () => {
    await expect(lire([doc.slice(0, doc.length - 40)], 3)).rejects.toThrow(/tronqué/);
    await expect(lire([doc.slice(0, doc.length - 3)], 3)).rejects.toThrow(/tronqué/);
  });
});
