import { describe, it, expect } from 'vitest';
import { articlesParMedia, chambreDuPoint, cleDuTexte, comparerSujets, seancesDepassees, titreDuDossier } from './a-la-une.service';

describe('titreDuDossier', () => {
  it('rend sa nature au titre DOSLEG d’un dossier du Sénat', () => {
    expect(titreDuDossier({ titre: 'pour 2027', procedureLibelle: 'Projet de loi de finances' })).toBe('Projet de loi de finances pour 2027');
    expect(titreDuDossier({ titre: 'Projet de loi de finances pour 2027', procedureLibelle: 'Projet de loi de finances de l’année' }))
      .toBe('Projet de loi de finances pour 2027');
    expect(titreDuDossier({ titre: 'visant à protéger les enfants', procedureLibelle: null })).toBe('visant à protéger les enfants');
  });
});

describe('cleDuTexte', () => {
  it("confond les titres d'un même texte à l'Assemblée et au Sénat", () => {
    expect(cleDuTexte('Projet de loi de cohésion républicaine par la lutte contre le racisme et l’antisémitisme')).toBe(
      cleDuTexte("Projet de loi de cohésion républicaine  par la lutte contre le racisme et l'antisémitisme"),
    );
    expect(cleDuTexte('Projet de loi de finances pour 2027')).not.toBe(cleDuTexte('Projet de loi de finances pour 2026'));
  });
});

describe('seancesDepassees', () => {
  const ensemble = { chambre: 'senat', date: new Date('2026-12-15T00:00:00Z'), titre: "sur l'ensemble du projet de loi de cohésion républicaine" };
  const point = (cle: string, date: string, libelle: string) => ({ cle, date: new Date(date), libelle });

  it("écarte la « Suite » d'un texte que la chambre a déjà voté en entier", () => {
    const p = point('SENAT_AGENDA_20261216_1630:a', '2026-12-16T15:30:00Z', 'Suite PJL Cohésion républicaine');
    expect([...seancesDepassees([p], [ensemble])]).toEqual([p.cle]);
  });

  it("garde une nouvelle étape, l'autre chambre et la suite d'un vote sur une partie", () => {
    const points = [
      point('SENAT_AGENDA_20261216_1630:b', '2026-12-16T15:30:00Z', 'Conclusions de la CMP sur le PJL Cohésion républicaine'),
      point('RUANR5L17S2026IDS1:c', '2026-12-16T15:30:00Z', 'Suite de la discussion du projet de loi de cohésion républicaine'),
    ];
    const partie = { chambre: 'assemblee', date: new Date('2026-12-15T00:00:00Z'), titre: "l'ensemble de la première partie du projet de loi de finances pour 2027" };
    expect(seancesDepassees(points, [ensemble, partie]).size).toBe(0);
  });
});

describe('comparerSujets', () => {
  it('trie par chaleur, puis entrée à la une, puis clé : un ordre total', () => {
    const a = { cle: 'b', chaleur: 5, entreeUne: new Date('2026-12-13T10:00:00Z') };
    const b = { cle: 'a', chaleur: 5, entreeUne: new Date('2026-12-13T10:00:00Z') };
    const c = { cle: 'c', chaleur: 5, entreeUne: new Date('2026-12-12T10:00:00Z') };
    const d = { cle: 'd', chaleur: 7, entreeUne: null };
    expect([a, b, c, d].sort(comparerSujets).map((x) => x.cle)).toEqual(['d', 'c', 'a', 'b']);
  });
});

describe('chambreDuPoint', () => {
  it('reconnaît un point de l’ordre du jour du Sénat à la clé de sa réunion', () => {
    expect(chambreDuPoint('SENAT_AGENDA_20261214_1600:2723707892111185')).toBe('senat');
    expect(chambreDuPoint('RUANR5L17S2027IDS30123:abc')).toBe('assemblee');
  });
});

describe('articlesParMedia', () => {
  const art = (cle: string, media: string | null, jour: number, url: string | null = `https://x/${cle}`) => ({
    cle, media, url, libelle: `Titre ${cle}`, date: new Date(Date.UTC(2026, 11, jour, 10)),
  });

  it('garde le plus récent article de chaque média, sans lien vide, et s’arrête au maximum', () => {
    const r = articlesParMedia([art('1', 'Le Monde', 12), art('2', 'le monde', 13), art('3', 'BFM', 11), art('4', 'Brut', 13, null), art('5', null, 10)], 5);
    expect(r.map((a) => a.titre)).toEqual(['Titre 2', 'Titre 3', 'Titre 5']);
    expect(articlesParMedia([art('1', 'A', 12), art('2', 'B', 12), art('3', 'C', 12)], 2).map((a) => a.titre)).toEqual(['Titre 1', 'Titre 2']);
  });
});
