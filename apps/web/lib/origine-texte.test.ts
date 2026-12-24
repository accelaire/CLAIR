import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { autourDesActeurs, autresDeclarants, nomLisible, parPhrase, premierSignataire, separateur, type Declaration, type SourceCitee } from './origine-texte';

const source = (nom: string, phrase: string, relation: SourceCitee['relation'] = 'source'): SourceCitee => ({
  relation,
  phrase,
  acteur: { slug: nom.toLowerCase(), nom, lobbyisteId: null, antenneLocale: false },
});

describe('formulations', () => {
  it('une par relation', () => {
    const phrase = (r: SourceCitee['relation'], n?: number) => {
      const { avant, apres } = autourDesActeurs(r, n);
      return `L’auteur ${avant}X${apres}`;
    };
    expect(phrase('source')).toBe('L’auteur cite X comme source');
    expect(phrase('source', 2)).toBe('L’auteur cite X comme sources');
    expect(phrase('soutenu')).toBe('L’auteur indique le soutien de X');
    expect(phrase('demande')).toBe('L’auteur dit répondre à une demande de X');
  });

  it('une phrase qui nomme plusieurs acteurs ne se lit qu’une fois', () => {
    const p = 'Travaillé avec la FNSEA et les JA.';
    const groupes = parPhrase([source('FNSEA', p), source('JA', p), source('INTERFEL', p, 'soutenu'), source('CAPEB', 'Autre phrase.')]);
    expect(groupes.map((g) => [g.relation, g.acteurs.map((a) => a.nom)])).toEqual([['source', ['FNSEA', 'JA']], ['soutenu', ['INTERFEL']], ['source', ['CAPEB']]]);
  });

  it('noms et énumérations', () => {
    expect(['A', 'B', 'C'].map((n, i) => separateur(i, 3) + n).join('')).toBe('A, B et C');
    expect(premierSignataire('Mme Vignon, M. Lam et M. Bouyx')).toBe('Mme Vignon');
    expect(premierSignataire(null)).toBeNull();
    expect(nomLisible({ nom: 'FEDE NAT', nomUsage: null })).toBe('FEDE NAT');
  });

  it('chaque autre organisation est nommée une fois', () => {
    const d = (fiche: string, id: string) => ({ fiche, organisation: { id, nom: id, nomUsage: null } }) as Declaration;
    expect(autresDeclarants([d('1', 'A'), d('2', 'A'), d('3', 'B'), d('4', 'B'), d('5', 'C')]).map((x) => x.fiche)).toEqual(['3', '5']);
  });
});

// Un fait rapporté, jamais une accusation : ces mots n'ont rien à faire dans
// ce que lit le visiteur.
describe('mots interdits sur les pages lobbying', () => {
  const RACINE = path.join(__dirname, '..');
  const fichiers = (dossier: string): string[] =>
    readdirSync(path.join(RACINE, dossier), { withFileTypes: true }).flatMap((f) => {
      const chemin = path.join(dossier, f.name);
      return f.isDirectory() ? fichiers(chemin) : /\.tsx?$/.test(f.name) ? [chemin] : [];
    });
  const INTERDITS = /\binfluen[cç]|\bdict[ée]|écrit par|copi[ée]s?[- ]coll|sous la pression|lobby derrière|\bcachée?s?\b|n[’']a pas cité|ne cite personne|taux de réussite|\bscore\b/iu;
  const SEULE_EXCEPTION = 'ni que l’organisation a influencé l’auteur.';

  it.each([...fichiers('app/lobbying'), ...fichiers('components/lobbying'), 'lib/lobbying.ts', 'lib/origine-texte.ts'])('%s', (chemin) => {
    const texte = readFileSync(path.join(RACINE, chemin), 'utf-8')
      .replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu, '')
      .replace(SEULE_EXCEPTION, '');
    expect(texte.match(INTERDITS)?.[0]).toBeUndefined();
  });
});
