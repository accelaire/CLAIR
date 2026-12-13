// =============================================================================
// Tests — renvois au droit en vigueur dans le dispositif des amendements
// =============================================================================

import { createHash } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { describe, it, expect } from 'vitest';
import { avecRenvois, intituleLisible, renvoisDesResumes, renvoisDuTexte, renvoisDuTitre, urlLegifrance } from './renvois-legi';

const DISPOSITIF = 'L’article L. 242‑1 du code de la sécurité sociale est ainsi modifié :';
const DEPOT = new Date('2024-10-13T00:00:00.000Z');
// Tel que l'ingestion l'écrit (amendement AN 17e, CSS).
const ARTICLE_CSS = {
  debut: 0, fin: 50, type: 'article', article: 'LEGIARTI000051218352',
  cid: 'LEGITEXT000006073189', nature: 'CODE',
};

describe('urlLegifrance', () => {
  it('article de code : chemin des codes, version en vigueur au dépôt', () => {
    // Sans la date, Légifrance montre la version d'aujourd'hui (793 bis CGI : 600 000 € au lieu de 300 000 €).
    expect(urlLegifrance({ type: 'article', article: 'LEGIARTI000046868402', cid: 'LEGITEXT000006069577', nature: 'CODE' }, DEPOT))
      .toBe('https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000046868402/2024-10-13');
  });

  it('article d’une loi, de la Constitution : chemin des textes non codifiés', () => {
    expect(urlLegifrance({ type: 'article', article: 'LEGIARTI000006527594', cid: 'JORFTEXT000000571356', nature: 'CONSTITUTION' }, DEPOT))
      .toBe('https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000006527594/2024-10-13');
    expect(urlLegifrance({ type: 'article', article: 'LEGIARTI000048697305', cid: 'JORFTEXT000000169492', nature: null }, DEPOT))
      .toBe('https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000048697305/2024-10-13');
  });

  it('texte : code par son LEGITEXT, autre texte par son identifiant', () => {
    expect(urlLegifrance({ type: 'texte', cid: 'LEGITEXT000006074096', nature: 'CODE' }, DEPOT))
      .toBe('https://www.legifrance.gouv.fr/codes/texte_lc/LEGITEXT000006074096/2024-10-13');
    expect(urlLegifrance({ type: 'texte', cid: 'JORFTEXT000000877119', nature: 'LOI' }, DEPOT))
      .toBe('https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000877119/2024-10-13');
    expect(urlLegifrance({ type: 'texte', cid: 'LEGITEXT000006070933', nature: 'DECRET' }, DEPOT))
      .toBe('https://www.legifrance.gouv.fr/loda/id/LEGITEXT000006070933/2024-10-13');
  });

  it('sans date de dépôt : version d’aujourd’hui', () => {
    expect(urlLegifrance({ type: 'texte', cid: 'JORFTEXT000000877119', nature: 'LOI' }, null))
      .toBe('https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000877119');
  });

  it('identifiant inattendu : pas de lien', () => {
    expect(urlLegifrance({ type: 'article', cid: 'LEGITEXT000006073189', nature: 'CODE' }, DEPOT)).toBeNull();
    expect(urlLegifrance({ type: 'article', article: 'LEGIARTI0000/../x', cid: 'LEGITEXT000006073189', nature: 'CODE' }, DEPOT)).toBeNull();
    expect(urlLegifrance({ type: 'texte', cid: 'CELEX32016R0679', nature: null }, DEPOT)).toBeNull();
  });
});

describe('renvoisDuTexte', () => {
  it('sert les renvois avec leur adresse, dans l’ordre du texte', () => {
    const texte = { debut: 30, fin: 50, type: 'texte', cid: 'LEGITEXT000006073189', nature: 'CODE' };
    const article = { ...ARTICLE_CSS, fin: 18 };
    const renvois = renvoisDuTexte(DISPOSITIF, DEPOT, [texte, article]);
    expect(renvois).toEqual([
      {
        debut: 0, fin: 18, type: 'article', article: 'LEGIARTI000051218352', texte: 'LEGITEXT000006073189',
        nature: 'CODE', url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000051218352/2024-10-13',
      },
      {
        debut: 30, fin: 50, type: 'texte', article: null, texte: 'LEGITEXT000006073189',
        nature: 'CODE', url: 'https://www.legifrance.gouv.fr/codes/texte_lc/LEGITEXT000006073189/2024-10-13',
      },
    ]);
  });

  it('écarte un renvoi qui dépasse le dispositif (texte raccourci depuis le calcul)', () => {
    expect(renvoisDuTexte(DISPOSITIF, DEPOT, [{ ...ARTICLE_CSS, fin: DISPOSITIF.length + 1 }])).toEqual([]);
    expect(renvoisDuTexte(DISPOSITIF, DEPOT, [{ ...ARTICLE_CSS, fin: DISPOSITIF.length }])).toHaveLength(1);
  });

  it('dispositif effacé depuis le calcul : aucun renvoi', () => {
    expect(renvoisDuTexte(null, DEPOT, [ARTICLE_CSS])).toEqual([]);
  });

  it('écarte les chevauchements, les positions vides et les lignes mal formées', () => {
    const renvois = renvoisDuTexte(DISPOSITIF, DEPOT, [
      ARTICLE_CSS,
      { ...ARTICLE_CSS, debut: 10, fin: 20 },
      { ...ARTICLE_CSS, debut: 55, fin: 55 },
      { ...ARTICLE_CSS, debut: -1 },
      { debut: '0', fin: 3, type: 'article', cid: 'x' },
      null,
    ]);
    expect(renvois.map((r) => [r.debut, r.fin])).toEqual([[0, 50]]);
  });

  it('JSON inattendu : aucun renvoi', () => {
    expect(renvoisDuTexte(DISPOSITIF, DEPOT, { renvois: [] })).toEqual([]);
    expect(renvoisDuTexte(DISPOSITIF, DEPOT, undefined)).toEqual([]);
  });
});

describe('avecRenvois', () => {
  const modifie = new Date('2026-11-11T04:20:00Z');
  const calcule = new Date('2026-11-11T05:10:00Z');

  const EXPOSE = 'Cet amendement précise l’article 40 de la Constitution.';
  const ARTICLE_40 = {
    debut: EXPOSE.indexOf('article 40'), fin: EXPOSE.indexOf('.', EXPOSE.indexOf('Constitution')), type: 'article',
    article: 'LEGIARTI000006527516', cid: 'JORFTEXT000000571356', nature: 'CONSTITUTION',
  };
  const lu = (renvoisLegi: { renvois: unknown; renvoisExpose: unknown; calculeLe: Date } | null, updatedAt = modifie) =>
    avecRenvois({ id: 'a', dispositif: DISPOSITIF, exposeSommaire: EXPOSE, dateDepot: DEPOT, updatedAt, renvoisLegi });

  it('remplace la relation par les renvois servis, sans la date de modification', () => {
    const a = lu({ renvois: [ARTICLE_CSS], renvoisExpose: [ARTICLE_40], calculeLe: calcule });
    expect(a).not.toHaveProperty('renvoisLegi');
    expect(a).not.toHaveProperty('updatedAt');
    expect(a.dateDepot).toBe(DEPOT);
    expect(a.renvois).toHaveLength(1);
    expect(a.renvois[0]!.url).toMatch(/\/2024-10-13$/);
  });

  it('renvois de l’exposé, en positions dans l’exposé', () => {
    const a = lu({ renvois: [], renvoisExpose: [ARTICLE_40], calculeLe: calcule });
    expect(a.renvoisExpose).toHaveLength(1);
    const r = a.renvoisExpose[0]!;
    expect(EXPOSE.slice(r.debut, r.fin)).toBe('article 40 de la Constitution');
    expect(r.url).toBe('https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000006527516/2024-10-13');
  });

  it('les positions de l’un ne valent pas pour l’autre : hors du texte, rien n’est servi', () => {
    // Un renvoi du dispositif (50 caractères) tombe hors d'un exposé plus court.
    const court = avecRenvois({
      id: 'a', dispositif: DISPOSITIF, exposeSommaire: 'Exposé.', dateDepot: DEPOT, updatedAt: modifie,
      renvoisLegi: { renvois: [ARTICLE_CSS], renvoisExpose: [ARTICLE_CSS], calculeLe: calcule },
    });
    expect(court.renvois).toHaveLength(1);
    expect(court.renvoisExpose).toEqual([]);
  });

  it('calcul antérieur à la dernière modification de l’amendement : rien n’est servi', () => {
    const a = lu({ renvois: [ARTICLE_CSS], renvoisExpose: [ARTICLE_40], calculeLe: modifie }, calcule);
    expect(a.renvois).toEqual([]);
    expect(a.renvoisExpose).toEqual([]);
  });

  it('amendement jamais calculé : tableaux vides', () => {
    const a = lu(null);
    expect(a.renvois).toEqual([]);
    expect(a.renvoisExpose).toEqual([]);
  });
});

describe('intituleLisible', () => {
  it('nature en minuscules après la capitale, sans renvoi de note', () => {
    expect(intituleLisible("LOI n° 75-17 du 17 janvier 1975 relative à l'interruption volontaire de la grossesse (1)"))
      .toBe("Loi n° 75-17 du 17 janvier 1975 relative à l'interruption volontaire de la grossesse");
    expect(intituleLisible('LOI ORGANIQUE n° 2010-837 du 23 juillet 2010 relative…')).toBe('Loi organique n° 2010-837 du 23 juillet 2010 relative…');
    expect(intituleLisible('Constitution du 4 octobre 1958')).toBe('Constitution du 4 octobre 1958');
  });
});

describe('renvoisDuTitre', () => {
  const TITRE = "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par M. X.";
  const VOTE = new Date('2024-12-04T19:30:00.000Z');
  const debut = TITRE.indexOf('article 49');
  const fin = TITRE.indexOf(' par M.');
  const RENVOIS = [{
    debut, fin, type: 'article', article: 'LEGIARTI000019241062', cid: 'JORFTEXT000000571356',
    nature: 'CONSTITUTION', num: '49', alinea: 3,
  }];
  const md5 = (t: string) => createHash('md5').update(t, 'utf8').digest('hex');
  const requetes: unknown[][] = [];
  const prisma = {
    $queryRaw: async (_sql: TemplateStringsArray, ...valeurs: unknown[]) => {
      requetes.push(valeurs);
      return [{ cid: 'JORFTEXT000000571356', titre: 'Constitution du 4 octobre 1958' }];
    },
  } as unknown as PrismaClient;

  it('sert numéro, alinéa, intitulé et lien à la date du vote', async () => {
    const renvois = await renvoisDuTitre(prisma, {
      titre: TITRE, date: VOTE, renvoisLegi: { renvois: RENVOIS, empreinteTitre: md5(TITRE) },
    });
    expect(renvois).toEqual([{
      debut, fin, type: 'article', article: 'LEGIARTI000019241062', texte: 'JORFTEXT000000571356',
      nature: 'CONSTITUTION', numero: '49', alinea: 3, intitule: 'Constitution du 4 octobre 1958',
      url: 'https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000019241062/2024-12-04',
    }]);
    expect(TITRE.slice(debut, fin)).toBe('article 49, alinéa 3, de la Constitution');
    expect(requetes.at(-1)).toContainEqual('2024-12-04');
  });

  it('titre changé depuis le calcul, ou jamais lu : rien, sans requête', async () => {
    const avant = requetes.length;
    expect(await renvoisDuTitre(prisma, {
      titre: TITRE, date: VOTE, renvoisLegi: { renvois: RENVOIS, empreinteTitre: md5('un autre titre') },
    })).toEqual([]);
    expect(await renvoisDuTitre(prisma, { titre: TITRE, date: VOTE, renvoisLegi: null })).toEqual([]);
    expect(requetes.length).toBe(avant);
  });
});

describe('renvoisDesResumes', () => {
  const RESUME = "Cette résolution s'appuie sur l'article 34-1 de la Constitution.";
  const ENJEUX = 'Le texte modifie le code pénal.';
  const md5 = (s: string) => createHash('md5').update(s, 'utf8').digest('hex');
  const article = { debut: 32, fin: 63, type: 'article', article: 'LEGIARTI000019241020', cid: 'JORFTEXT000000571356', nature: 'CONSTITUTION' };
  const code = { debut: 17, fin: 30, type: 'texte', cid: 'LEGITEXT000006070719', nature: 'CODE' };
  const lignes = [
    { champ: 'resume', renvois: [article], empreinte: md5(RESUME), dateReference: new Date('2024-03-01') },
    { champ: 'enjeux', renvois: [code], empreinte: md5(ENJEUX), dateReference: new Date('2026-12-01') },
  ];
  let requetes = 0;
  const prisma = {
    resumeRenvois: { findMany: async () => { requetes++; return lignes; } },
  } as unknown as PrismaClient;

  it('sert les liens de chaque champ, datés de la date de référence', async () => {
    const r = await renvoisDesResumes(prisma, 'sujet', 's1', { resume: RESUME, enjeux: ENJEUX });
    expect(RESUME.slice(r.resume[0]!.debut, r.resume[0]!.fin)).toBe('article 34-1 de la Constitution');
    expect(r.resume[0]!.url).toBe('https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000019241020/2024-03-01');
    expect(ENJEUX.slice(r.enjeux[0]!.debut, r.enjeux[0]!.fin)).toBe('le code pénal');
    expect(r.enjeux[0]!.url).toBe('https://www.legifrance.gouv.fr/codes/texte_lc/LEGITEXT000006070719/2026-12-01');
  });

  it("ne sert rien pour un résumé réécrit depuis le calcul", async () => {
    const r = await renvoisDesResumes(prisma, 'sujet', 's1', { resume: `${RESUME} Il a été adopté.`, enjeux: ENJEUX });
    expect(r.resume).toEqual([]);
    expect(r.enjeux).toHaveLength(1);
  });

  it('ne lit pas la base sans résumé', async () => {
    const avant = requetes;
    expect(await renvoisDesResumes(prisma, 'scrutin', 'x', { resume: null })).toEqual({ resume: [] });
    expect(requetes).toBe(avant);
  });
});
