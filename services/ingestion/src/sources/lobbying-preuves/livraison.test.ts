import { cp, mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import corrections from './corrections.json';
import { corriger, lireLivraison, memeNom, morceauPrincipal, nomDeLAntenne, type Livraison } from './livraison';

// Les vrais fichiers : une livraison corrompue ne passe pas la CI.
const DOSSIER = path.join(__dirname, 'livraison-2026-12-24');

describe('livraison du 24 décembre 2026', () => {
  let l: Livraison;
  beforeAll(async () => {
    l = await lireLivraison(DOSSIER);
  });

  it('a le compte du manifeste, sans doublon de clé', () => {
    expect([l.acteurs, l.sources, l.jumeaux, l.concordances].map((x) => x.length)).toEqual([689, 14553, 12270, 1440]);
    const uniques = (cles: string[]) => expect(new Set(cles).size).toBe(cles.length);
    uniques(l.acteurs.map((a) => a.slug));
    uniques(l.acteurs.flatMap((a) => a.ecritures));
    uniques(l.sources.map((s) => `${s.uid}|${s.acteur}`));
    uniques(l.jumeaux.map((j) => `${j.uid}|${j.uidSource}`));
    uniques(l.concordances.map((c) => `${c.fiche}|${c.uid}`));
  });

  it('ne publie que des concordances relues comme la même mesure', () => {
    expect(l.concordances.filter((c) => c.publiable !== (c.sens === 'meme'))).toEqual([]);
  });

  it('ne donne que des jumeaux qui citent une source, et qui ne se citent pas eux-mêmes', () => {
    const citants = new Set(l.sources.map((s) => s.uid));
    expect(l.jumeaux.filter((j) => !citants.has(j.uidSource) || citants.has(j.uid))).toEqual([]);
  });

  it('a un nom relu pour chaque antenne locale, et pas de nom qui ne serve pas', () => {
    expect(corriger(l, corrections).antennesSansNom).toEqual([]);
    const noms = [
      ...Object.entries(corrections.antennes).flatMap(([acteur, liste]) => liste.map((nom) => ({ acteur, nom }))),
      ...corrections.antennesInscrites.flatMap((a) => a.ecritures.map((nom) => ({ acteur: a.antenneDe, nom }))),
    ];
    expect(noms.filter(({ acteur, nom }) => !l.sources.some((s) => s.acteur === acteur && nomDeLAntenne(s.phrase, [nom])))).toEqual([]);
  });

  it('corrigée, relie 41 citations d’antennes à leur fiche et n’en laisse aucune au national', () => {
    const { acteurs, sources } = corriger(l, corrections);
    const inscrites = new Set(corrections.antennesInscrites.map((a) => a.slug));
    expect(sources).toHaveLength(l.sources.length);
    expect(sources.filter((s) => inscrites.has(s.acteur) && !l.sources.some((x) => x.uid === s.uid && x.acteur === s.acteur))).toHaveLength(41);
    expect(sources.filter((s) => s.nomTelQuel)).toHaveLength(48);
    // Une clé par amendement et acteur, un acteur par identifiant et par écriture.
    for (const cles of [sources.map((s) => `${s.uid}|${s.acteur}`), acteurs.flatMap((a) => a.identifiantNational ?? []), acteurs.flatMap((a) => a.ecritures)]) {
      expect(new Set(cles).size).toBe(cles.length);
    }
  });

  it('ne corrige que des acteurs livrés comme non inscrits, preuve à l’appui', () => {
    for (const [slug, { identifiantNational, preuve }] of Object.entries(corrections.inscriptions)) {
      expect(l.acteurs.find((a) => a.slug === slug), slug).toMatchObject({ identifiantNational: null });
      expect([identifiantNational.length > 8, preuve.length > 5], slug).toEqual([true, true]);
    }
  });

  it('distingue la FNSEA nationale de son homonyme par son identifiant', () => {
    expect(l.acteurs.find((a) => a.slug === 'fnsea')?.identifiantNational).toBe('784854937');
  });
});

describe('lireLivraison', () => {
  let copie: string;
  beforeAll(async () => {
    copie = await mkdtemp(path.join(os.tmpdir(), 'livraison-'));
    await cp(DOSSIER, copie, { recursive: true });
    await writeFile(path.join(copie, 'acteurs.json'), '[]');
  });
  afterAll(() => rm(copie, { recursive: true }));

  it("refuse un fichier dont l'empreinte n'est pas celle du manifeste", async () => {
    await expect(lireLivraison(copie)).rejects.toThrow(/acteurs\.json : empreinte/);
  });
});

describe('noms et passages', () => {
  it("garde le nom d'antenne le plus long", () => {
    expect(nomDeLAntenne('travaillé avec la CAPEB Mayotte.', ['CAPEB', 'CAPEB Mayotte'])).toBe('CAPEB Mayotte');
    expect(nomDeLAntenne('travaillé avec la CAPEB.', ['CAPEB Mayotte'])).toBeNull();
  });

  it("reconnaît un acteur sous son propre nom", () => {
    expect(memeNom('Prom’Haies Nouvelle-Aquitaine', "Prom'Haies Nouvelle-Aquitaine")).toBe(true);
  });

  it('ne garde que le plus long morceau d’un passage à cheval sur deux champs', () => {
    expect(morceauPrincipal('000 places ¦ Le projet annuel de performance')).toBe('Le projet annuel de performance');
    expect(morceauPrincipal('un seul morceau')).toBe('un seul morceau');
  });
});
