// =============================================================================
// Tests — dérivation des mandats (multi-législatures AN / multi-mandatures Sénat)
// Voir SPEC-MULTI-LEGISLATURES.md (ticket #13).
//
// Le cœur du sujet : le renouvellement sénatorial du 27 sept. 2026 (série 2) ne
// doit JAMAIS écraser le mandat 2020 d'un sénateur réélu.
// =============================================================================

import { describe, it, expect } from 'vitest';
import {
  deriveMandatContextAN,
  deriveMandatContextSenat,
  deriveMandatContextSenatOdsen,
  dateDerivationAnnuaireSenat,
  deriveMandatureSenat,
  inferSerieSenatDepuisDate,
  mandatContextANDepuisSource,
  senatMandatFinTheorique,
  senatMandatureDebut,
  renouvellementSenatAvant,
  normaliseFinRenouvellementSenat,
  sessionSenatCourante,
  senatSessionQuotidienDepuis,
  SENAT_SESSION_MIN,
  isLegislatureCourante,
  deriveLegislatureCourante,
  LEGISLATURE_AN_COURANTE,
  LEGISLATURE_FIN,
  upsertMandatParlementaire,
  choisirMandatAN,
  type MandatContext,
} from './mandats';

// =============================================================================
// Mock Prisma minimal — table `mandatParlementaire` en mémoire.
//
// L'upsert n'utilise que findFirst / findMany / update / create ; le mock couvre
// exactement les clauses `where` employées (égalité de champs, `dateFin: null`,
// `dateFin: { not: null }`, `mandature: { lt }`, `dateDebut: Date`).
// =============================================================================

interface MandatRow {
  id: string;
  personneId: string;
  chambre: string;
  legislature: number | null;
  mandature: number | null;
  serie: string | null;
  dateDebut: Date;
  dateFin: Date | null;
  groupeId: string | null;
  circonscriptionId: string | null;
  commissionPermanente: string | null;
  mandatUid: string | null;
}

function matchWhere(row: MandatRow, where: Record<string, unknown>): boolean {
  for (const [key, cond] of Object.entries(where)) {
    const value = (row as unknown as Record<string, unknown>)[key];
    if (key === 'dateFin') {
      if (cond === null) {
        if (value !== null) return false;
      } else if (cond && typeof cond === 'object' && 'not' in cond) {
        if (value === null) return false; // { not: null }
      }
    } else if (key === 'dateDebut' && cond && typeof cond === 'object' && 'gt' in cond) {
      const gt = (cond as { gt: Date }).gt;
      if (!(value instanceof Date && value.getTime() > gt.getTime())) return false;
    } else if (key === 'mandature' && cond && typeof cond === 'object' && 'lt' in cond) {
      const lt = (cond as { lt: number }).lt;
      if (!(row.mandature !== null && row.mandature < lt)) return false;
    } else if (cond instanceof Date) {
      if (!(value instanceof Date) || value.getTime() !== cond.getTime()) return false;
    } else if (value !== cond) {
      return false;
    }
  }
  return true;
}

function makeMockPrisma(seed: Partial<MandatRow>[] = []) {
  let seq = 0;
  const rows: MandatRow[] = seed.map((r) => ({
    id: r.id ?? `seed-${seq++}`,
    personneId: r.personneId ?? 'P',
    chambre: r.chambre ?? 'senat',
    legislature: r.legislature ?? null,
    mandature: r.mandature ?? null,
    serie: r.serie ?? null,
    dateDebut: r.dateDebut ?? new Date('2020-10-01T00:00:00Z'),
    dateFin: r.dateFin ?? null,
    groupeId: r.groupeId ?? null,
    circonscriptionId: r.circonscriptionId ?? null,
    commissionPermanente: r.commissionPermanente ?? null,
    mandatUid: r.mandatUid ?? null,
  }));

  const prisma = {
    mandatParlementaire: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) =>
        rows.find((r) => matchWhere(r, where)) ?? null,
      findMany: async ({ where }: { where: Record<string, unknown> }) =>
        rows.filter((r) => matchWhere(r, where)),
      findUnique: async ({ where }: { where: { mandatUid: string } }) =>
        rows.find((r) => r.mandatUid === where.mandatUid) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = rows.find((r) => r.id === where.id)!;
        // Comme Prisma : un champ `undefined` n'est pas écrit.
        for (const [k, v] of Object.entries(data)) {
          if (v !== undefined) (row as unknown as Record<string, unknown>)[k] = v;
        }
        return row;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row: MandatRow = { ...(data as unknown as MandatRow), id: `new-${seq++}` };
        rows.push(row);
        return row;
      },
    },
  };

  return { prisma: prisma as never, rows };
}

const senatInput = (ctx: MandatContext, extra: Partial<{ groupeId: string }> = {}) => ({
  personneId: 'P',
  chambre: 'senat',
  ctx,
  groupeId: extra.groupeId ?? null,
  circonscriptionId: null,
  commissionPermanente: null,
});

const ctxSenatCourant = (mandature: number | null, dateDebut: string): MandatContext => ({
  legislature: null,
  mandature,
  serie: '2',
  dateDebut: new Date(dateDebut),
  dateFin: null,
});

const ctxSenatClos = (
  mandature: number | null,
  dateDebut: string,
  dateFin: string,
): MandatContext => ({
  legislature: null,
  mandature,
  serie: '2',
  dateDebut: new Date(dateDebut),
  dateFin: new Date(dateFin),
});

describe('Sénat — calendrier des renouvellements', () => {
  it('place la prise de fonction au 1er octobre', () => {
    expect(senatMandatureDebut(2026).toISOString()).toBe('2026-10-01T00:00:00.000Z');
  });

  it('clôt un mandat à la veille du renouvellement suivant de sa série (6 ans)', () => {
    // Mandat ouvert en 2020 → fin de droit le 30 sept. 2026 (veille du 1er oct. 2026).
    expect(senatMandatFinTheorique(2020).toISOString()).toBe('2026-09-30T00:00:00.000Z');
    expect(senatMandatFinTheorique(2023).toISOString()).toBe('2029-09-30T00:00:00.000Z');
  });

  // L'ère des TIERS (avant 2011) n'a pas de pas régulier : la réforme de 2003 a
  // décalé le renouvellement de 2007 à 2008. Un modulo 3 fabriquerait des
  // mandatures 2002/2005 inexistantes.
  it('lit le calendrier réel des tiers avant 2011 (pas de modulo)', () => {
    expect(renouvellementSenatAvant(new Date('2006-05-01'))).toBe(2004);
    expect(renouvellementSenatAvant(new Date('2003-01-01'))).toBe(2001);
    expect(renouvellementSenatAvant(new Date('2007-12-31'))).toBe(2004); // pas de renouvellement en 2007
    expect(renouvellementSenatAvant(new Date('2008-10-02'))).toBe(2008);
    expect(renouvellementSenatAvant(new Date('2010-06-01'))).toBe(2008);
  });

  it('ne fabrique jamais une mandature 2002 / 2005 / 2007', () => {
    const inexistantes = [2002, 2005, 2007];
    for (let annee = 2001; annee <= 2012; annee++) {
      for (const mois of [0, 5, 9, 11]) {
        const m = renouvellementSenatAvant(new Date(Date.UTC(annee, mois, 15)));
        expect(inexistantes).not.toContain(m);
      }
    }
  });

  it('bascule des tiers aux moitiés au 1er octobre 2011', () => {
    expect(renouvellementSenatAvant(new Date('2011-09-30'))).toBe(2008);
    expect(renouvellementSenatAvant(new Date('2011-10-01'))).toBe(2011);
  });

  it('clôt les mandats de l\'ère des tiers sur le calendrier réel', () => {
    // Faits : la série élue en 2001 est renouvelée en 2011, celle de 2004 en 2014,
    // celle de 2008 en 2017. Un « +9 ans » mécanique se tromperait sur 2001 et 2004.
    expect(senatMandatFinTheorique(2001).toISOString()).toBe('2011-09-30T00:00:00.000Z');
    expect(senatMandatFinTheorique(2004).toISOString()).toBe('2014-09-30T00:00:00.000Z');
    expect(senatMandatFinTheorique(2008).toISOString()).toBe('2017-09-30T00:00:00.000Z');
  });

  it('normalise une fin tombant sur un renouvellement de l\'ère des tiers', () => {
    // 1er oct. 2008 = prise de fonction du successeur → ramené au 30 sept.
    expect(normaliseFinRenouvellementSenat(new Date('2008-10-01')).toISOString())
      .toBe('2008-09-30T00:00:00.000Z');
    // 1er oct. 2007 n'est PAS un renouvellement : inchangé.
    expect(normaliseFinRenouvellementSenat(new Date('2007-10-01')).toISOString())
      .toBe('2007-10-01T00:00:00.000Z');
  });
});

describe('fenêtre du sync quotidien vs plancher historique', () => {
  it('situe la session courante sur la bascule du 1er octobre', () => {
    expect(sessionSenatCourante(new Date('2026-09-30T00:00:00Z'))).toBe(2025);
    expect(sessionSenatCourante(new Date('2026-10-01T00:00:00Z'))).toBe(2026);
  });

  it('borne le quotidien à la session courante + la précédente', () => {
    expect(senatSessionQuotidienDepuis(new Date('2026-07-21T00:00:00Z'))).toBe(2024);
    expect(senatSessionQuotidienDepuis(new Date('2026-11-01T00:00:00Z'))).toBe(2025);
  });

  it("ne fait JAMAIS descendre le quotidien jusqu'au plancher historique", () => {
    // Le batch de 5h ne doit pas réingérer ~4 700 scrutins chaque nuit : seul le
    // one-shot (`--depuis`, `--sessions`) descend jusqu'à SENAT_SESSION_MIN.
    expect(senatSessionQuotidienDepuis(new Date('2026-07-21T00:00:00Z')))
      .toBeGreaterThan(SENAT_SESSION_MIN);
  });
});

describe('deriveMandatureSenat', () => {
  it("dérive la mandature courante de chaque série à aujourd'hui", () => {
    const aujourdhui = new Date('2026-07-14T00:00:00Z');
    expect(deriveMandatureSenat('1', aujourdhui)).toBe(2023);
    expect(deriveMandatureSenat('2', aujourdhui)).toBe(2020);
  });

  it('ne bascule PAS la série 2 avant la prise de fonction du 1er oct. 2026', () => {
    expect(deriveMandatureSenat('2', new Date('2026-09-30T23:59:59Z'))).toBe(2020);
  });

  it('bascule la série 2 sur la mandature 2026 dès la prise de fonction', () => {
    expect(deriveMandatureSenat('2', new Date('2026-10-01T00:00:00Z'))).toBe(2026);
    expect(deriveMandatureSenat('2', new Date('2026-10-02T00:00:00Z'))).toBe(2026);
  });

  it("laisse la série 1 intacte au renouvellement de la série 2 (renouvellement par moitiés)", () => {
    expect(deriveMandatureSenat('1', new Date('2026-10-02T00:00:00Z'))).toBe(2023);
  });

  it('gère le renouvellement suivant de la série 1 (2029)', () => {
    expect(deriveMandatureSenat('1', new Date('2029-10-02T00:00:00Z'))).toBe(2029);
    expect(deriveMandatureSenat('2', new Date('2029-10-02T00:00:00Z'))).toBe(2026);
  });

  it('recule correctement sur une date antérieure à l’ancre', () => {
    expect(deriveMandatureSenat('1', new Date('2018-01-01T00:00:00Z'))).toBe(2017);
    expect(deriveMandatureSenat('2', new Date('2018-01-01T00:00:00Z'))).toBe(2014);
  });

  it('renvoie null pour la série 3 (héritage pré-2011) et pour une série absente', () => {
    expect(deriveMandatureSenat('3', new Date('2026-07-14T00:00:00Z'))).toBeNull();
    expect(deriveMandatureSenat(null)).toBeNull();
  });
});

describe('dateDerivationAnnuaireSenat (annuaire en retard sur le calendrier)', () => {
  const premierOctobre = new Date('2026-10-01T03:00:00Z');

  it('annuaire pas encore renouvelé : la série sortante reste sur sa mandature', () => {
    const at = dateDerivationAnnuaireSenat(premierOctobre, false);
    expect(at.toISOString()).toBe('2026-09-30T00:00:00.000Z');
    expect(deriveMandatContextSenat('2', at).mandature).toBe(2020);
    expect(deriveMandatContextSenat('1', at).mandature).toBe(2023);
  });

  it('annuaire renouvelé : la série élue passe à la nouvelle mandature', () => {
    const at = dateDerivationAnnuaireSenat(premierOctobre, true);
    expect(at).toBe(premierOctobre);
    expect(deriveMandatContextSenat('2', at).mandature).toBe(2026);
  });

  it('sans effet avant le renouvellement et hors année de renouvellement', () => {
    const veille = new Date('2026-09-30T03:00:00Z');
    expect(dateDerivationAnnuaireSenat(veille, false)).toBe(veille);
    const horsAnnee = new Date('2027-10-02T03:00:00Z');
    expect(dateDerivationAnnuaireSenat(horsAnnee, false)).toBe(horsAnnee);
  });
});

describe('deriveMandatContextSenat', () => {
  it('ouvre le mandat courant (dateFin null) et le date au 1er octobre de la mandature', () => {
    const ctx = deriveMandatContextSenat('2', new Date('2026-07-14T00:00:00Z'));
    expect(ctx).toMatchObject({ legislature: null, mandature: 2020, serie: '2', dateFin: null });
    expect(ctx.dateDebut.toISOString()).toBe('2020-10-01T00:00:00.000Z');
  });

  it('produit une mandature DIFFÉRENTE après le renouvellement 2026 → nouveau mandat, pas un écrasement', () => {
    const avant = deriveMandatContextSenat('2', new Date('2026-09-01T00:00:00Z'));
    const apres = deriveMandatContextSenat('2', new Date('2026-10-02T00:00:00Z'));

    // Clé naturelle du mandat = [personne, chambre, legislature, mandature].
    // La mandature change → l'upsert créera une NOUVELLE ligne au lieu d'écraser.
    expect(avant.mandature).toBe(2020);
    expect(apres.mandature).toBe(2026);
    expect(apres.mandature).not.toBe(avant.mandature);
    expect(apres.dateDebut.toISOString()).toBe('2026-10-01T00:00:00.000Z');
  });
});

describe('inferSerieSenatDepuisDate (anciens sénateurs, série absente de la source)', () => {
  it('infère la série d’un mandat plein (prise de fonction 1er-3 octobre d’un renouvellement)', () => {
    expect(inferSerieSenatDepuisDate(new Date('2017-10-01T00:00:00Z'))).toBe('1');
    expect(inferSerieSenatDepuisDate(new Date('2017-10-02T00:00:00Z'))).toBe('1'); // 1re séance le 2 oct.
    expect(inferSerieSenatDepuisDate(new Date('2023-10-01T00:00:00Z'))).toBe('1');
    expect(inferSerieSenatDepuisDate(new Date('2020-10-01T00:00:00Z'))).toBe('2');
    expect(inferSerieSenatDepuisDate(new Date('2014-10-01T00:00:00Z'))).toBe('2');
  });

  it('renvoie null pour un début qui n’est pas une prise de fonction de renouvellement', () => {
    expect(inferSerieSenatDepuisDate(new Date('2019-03-15T00:00:00Z'))).toBeNull(); // remplacement
    expect(inferSerieSenatDepuisDate(new Date('2017-10-20T00:00:00Z'))).toBeNull(); // trop tard en oct.
    expect(inferSerieSenatDepuisDate(new Date('2018-10-01T00:00:00Z'))).toBeNull(); // pas une année de renouvellement
  });
});

describe('deriveMandatContextSenatOdsen (dates réelles ODSEN + correction fraîcheur ELUSEN)', () => {
  const maintenant = new Date('2026-07-14T00:00:00Z');

  it('conserve une date de fin réelle telle quelle', () => {
    const ctx = deriveMandatContextSenatOdsen(
      { dateDebut: new Date('2014-10-01T00:00:00Z'), dateFin: new Date('2020-09-30T00:00:00Z'), serie: '2' },
      maintenant,
    );
    expect(ctx).toMatchObject({ legislature: null, mandature: 2014, serie: '2' });
    expect(ctx.dateFin?.toISOString()).toBe('2020-09-30T00:00:00.000Z');
  });

  it('normalise une fin tombant sur un renouvellement (1er oct.) à la veille (30 sept.)', () => {
    // Convention Sénat : la fin réelle du sortant = la prise de fonction de l'entrant.
    const ctx = deriveMandatContextSenatOdsen(
      { dateDebut: new Date('2017-10-01T00:00:00Z'), dateFin: new Date('2023-10-01T00:00:00Z'), serie: '1' },
      maintenant,
    );
    expect(ctx.dateFin?.toISOString()).toBe('2023-09-30T00:00:00.000Z');
  });

  it('CLÔT un mandat série 1 « ouvert » périmé (export figé avant sept. 2023) à sa fin de droit', () => {
    // ELUSEN montre le mandat 2017 encore ouvert ; il s'est en réalité terminé le 30 sept. 2023.
    const ctx = deriveMandatContextSenatOdsen(
      { dateDebut: new Date('2017-10-01T00:00:00Z'), dateFin: null, serie: '1' },
      maintenant,
    );
    expect(ctx.mandature).toBe(2017);
    expect(ctx.dateFin?.toISOString()).toBe('2023-09-30T00:00:00.000Z');
  });

  it('laisse ouvert le mandat de la mandature COURANTE (série 2, 2020)', () => {
    const ctx = deriveMandatContextSenatOdsen(
      { dateDebut: new Date('2020-10-01T00:00:00Z'), dateFin: null, serie: '2' },
      maintenant,
    );
    expect(ctx.mandature).toBe(2020);
    expect(ctx.dateFin).toBeNull();
  });

  it('traite comme courant un mandat dont la fin publiée est encore à venir', () => {
    // ELUSEN au 28/09/2026 : les mandats de la série 2 finissent « le 1er octobre ».
    const avant = deriveMandatContextSenatOdsen(
      { dateDebut: new Date('2020-10-01T00:00:00Z'), dateFin: new Date('2026-10-01T00:00:00Z'), serie: '2' },
      new Date('2026-09-28T03:00:00Z'),
    );
    expect(avant.dateFin).toBeNull();

    const apres = deriveMandatContextSenatOdsen(
      { dateDebut: new Date('2020-10-01T00:00:00Z'), dateFin: new Date('2026-10-01T00:00:00Z'), serie: '2' },
      new Date('2026-10-02T03:00:00Z'),
    );
    expect(apres.dateFin?.toISOString()).toBe('2026-09-30T00:00:00.000Z');
  });

  it('série inconnue : mandature stable via le renouvellement série-indépendant (pas l’année brute)', () => {
    // Remplacement au 1er oct. 2021 (hors année de renouvellement) → cohorte 2020, PAS 2021.
    const ctx = deriveMandatContextSenatOdsen(
      { dateDebut: new Date('2021-10-01T00:00:00Z'), dateFin: new Date('2024-08-16T00:00:00Z'), serie: null },
      maintenant,
    );
    expect(ctx.mandature).toBe(2020);
  });

  it('rattache un remplacement en cours de mandat à sa cohorte (renouvellement précédent)', () => {
    // Remplacement démarré le 15 mars 2019 → cohorte (mandature) 2017, date réelle conservée.
    const ctx = deriveMandatContextSenatOdsen(
      { dateDebut: new Date('2019-03-15T00:00:00Z'), dateFin: new Date('2023-09-30T00:00:00Z'), serie: '1' },
      maintenant,
    );
    expect(ctx.mandature).toBe(2017);
    expect(ctx.dateDebut.toISOString()).toBe('2019-03-15T00:00:00.000Z'); // date RÉELLE conservée
  });

  it('série inconnue : mandature = année de début et mandat ouvert clos à sa fin de droit', () => {
    const ctx = deriveMandatContextSenatOdsen(
      { dateDebut: new Date('2017-10-01T00:00:00Z'), dateFin: null, serie: null },
      maintenant,
    );
    expect(ctx.mandature).toBe(2017);
    expect(ctx.dateFin?.toISOString()).toBe('2023-09-30T00:00:00.000Z');
  });
});

describe('AN — législatures (non-régression)', () => {
  it('dérive les bornes des législatures', () => {
    expect(deriveMandatContextAN(17)).toMatchObject({ legislature: 17, mandature: null, dateFin: null });
    expect(deriveMandatContextAN(16).dateFin?.toISOString()).toBe('2024-06-09T00:00:00.000Z');
  });

  it('identifie la législature courante', () => {
    expect(isLegislatureCourante(17)).toBe(true);
    expect(isLegislatureCourante(16)).toBe(false);
  });
});

describe('deriveLegislatureCourante (dérivée du calendrier, jamais figée)', () => {
  it('retient la législature ouverte au moment donné', () => {
    expect(deriveLegislatureCourante(new Date('2018-01-01'))).toBe(15);
    expect(deriveLegislatureCourante(new Date('2023-01-01'))).toBe(16);
    expect(deriveLegislatureCourante(new Date('2026-07-21'))).toBe(17);
  });

  it('retient la dernière ayant siégé entre dissolution et 1re séance', () => {
    // 16e dissoute le 2024-06-09, 17e ouverte le 2024-07-18 : aucune n'est ouverte.
    expect(deriveLegislatureCourante(new Date('2024-06-20'))).toBe(16);
  });

  it('bascule au premier jour de la nouvelle législature', () => {
    expect(deriveLegislatureCourante(new Date('2024-07-17'))).toBe(16);
    expect(deriveLegislatureCourante(new Date('2024-07-18'))).toBe(17);
  });

  it('ignore une législature dont le début est encore à venir', () => {
    expect(deriveLegislatureCourante(new Date('2017-01-01'))).toBe(14);
    expect(deriveLegislatureCourante(new Date('2017-06-20'))).toBe(14);
    expect(deriveLegislatureCourante(new Date('2017-06-21'))).toBe(15);
  });

  it('avant toute législature connue : la plus ancienne', () => {
    expect(deriveLegislatureCourante(new Date('2010-01-01'))).toBe(14);
  });

  it('vaut la constante exportée (pas de dérive entre les deux)', () => {
    expect(LEGISLATURE_AN_COURANTE).toBe(deriveLegislatureCourante());
  });
});

describe('mandatContextANDepuisSource (dates réelles du mandat AN vs bornes de législature)', () => {
  const at = new Date('2026-07-14T00:00:00Z');

  it('surcharge les bornes de législature par les vraies dates du mandat source', () => {
    // Député 15e parti le 1er oct. 2019 : dateFin réelle, pas la fin de législature.
    const ctx = mandatContextANDepuisSource(
      deriveMandatContextAN(15),
      new Date('2017-06-21T00:00:00Z'),
      new Date('2019-10-01T00:00:00Z'),
      at,
    );
    expect(ctx.dateDebut.toISOString()).toBe('2017-06-21T00:00:00.000Z');
    expect(ctx.dateFin?.toISOString()).toBe('2019-10-01T00:00:00.000Z');
  });

  it('retombe sur les bornes de législature quand la source ne fournit pas de dates', () => {
    const ctx = mandatContextANDepuisSource(deriveMandatContextAN(15), null, null, at);
    expect(ctx.dateDebut.toISOString()).toBe('2017-06-21T00:00:00.000Z');
    expect(ctx.dateFin?.toISOString()).toBe('2022-06-21T00:00:00.000Z'); // fin 15e
  });

  it('garde la fin de législature quand le mandat historique n’a pas de dateFin source', () => {
    const ctx = mandatContextANDepuisSource(
      deriveMandatContextAN(16),
      new Date('2022-06-22T00:00:00Z'),
      null,
      at,
    );
    expect(ctx.dateFin?.toISOString()).toBe('2024-06-09T00:00:00.000Z'); // dissolution 16e
  });

  it('laisse le mandat courant ouvert (dateFin null) tout en datant l’entrée réelle', () => {
    const ctx = mandatContextANDepuisSource(
      deriveMandatContextAN(17),
      new Date('2024-09-01T00:00:00Z'), // entrée en cours de législature (remplaçant)
      null,
      at,
    );
    expect(ctx.dateDebut.toISOString()).toBe('2024-09-01T00:00:00.000Z');
    expect(ctx.dateFin).toBeNull();
  });

  it('ignore une date source aberrante (avant 1958 ou trop loin dans le futur) au profit du fallback', () => {
    const ctx = mandatContextANDepuisSource(
      deriveMandatContextAN(15),
      new Date('1900-01-01T00:00:00Z'), // aberrante → fallback début 15e
      new Date('2999-01-01T00:00:00Z'), // aberrante → fallback fin 15e
      at,
    );
    expect(ctx.dateDebut.toISOString()).toBe('2017-06-21T00:00:00.000Z');
    expect(ctx.dateFin?.toISOString()).toBe('2022-06-21T00:00:00.000Z');
  });
});

describe('upsertMandatParlementaire — AN (match par personne+législature)', () => {
  it('réécrit les dates du mandat existant (idempotent depuis la source), mandature ignorée', async () => {
    const { prisma, rows } = makeMockPrisma([
      {
        personneId: 'P',
        chambre: 'assemblee',
        legislature: 15,
        dateDebut: new Date('2017-06-21T00:00:00Z'),
        dateFin: new Date('2022-06-21T00:00:00Z'),
      },
    ]);
    const ctx: MandatContext = {
      legislature: 15,
      mandature: null,
      serie: null,
      dateDebut: new Date('2017-06-21T00:00:00Z'),
      dateFin: new Date('2019-10-01T00:00:00Z'), // vraie fin (départ anticipé)
    };
    const { created } = await upsertMandatParlementaire(prisma, {
      personneId: 'P',
      chambre: 'assemblee',
      ctx,
      groupeId: 'g',
      circonscriptionId: null,
      commissionPermanente: null,
    });
    expect(created).toBe(false);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.dateFin?.toISOString()).toBe('2019-10-01T00:00:00.000Z');
  });
});

describe('choisirMandatAN (une ligne par période de député)', () => {
  const d = (j: string) => new Date(`${j}T00:00:00Z`);
  const ligne = (id: string, debut: string, fin: string | null, mandatUid: string | null = null) => ({
    id,
    mandatUid,
    dateDebut: d(debut),
    dateFin: fin ? d(fin) : null,
  });

  it('prend la ligne qui porte déjà l’uid, même si une autre la recouvre mieux', () => {
    const existants = [ligne('a', '2024-07-08', null), ligne('b', '2025-01-24', null, 'PM2')];
    expect(choisirMandatAN(existants, { mandatUid: 'PM2', dateDebut: d('2025-01-24'), dateFin: null })!.id).toBe('b');
  });

  it('adopte la ligne sans uid qui recouvre la période (même période, statistiques gardées)', () => {
    // Jean-Louis Thiériot : la ligne unique portait la seconde période.
    const existants = [ligne('a', '2025-01-24', null)];
    expect(choisirMandatAN(existants, { mandatUid: 'PM2', dateDebut: d('2025-01-24'), dateFin: null })!.id).toBe('a');
    expect(choisirMandatAN(existants, { mandatUid: 'PM1', dateDebut: d('2024-07-08'), dateFin: d('2024-10-27') })).toBeNull();
  });

  it('une ligne sans uid qui ne recouvre pas la période en décrit une autre', () => {
    // Adrien Morenas : la ligne 2021-2022 ne devient pas 2017-2020.
    const existants = [ligne('a', '2021-04-06', '2022-06-21')];
    expect(choisirMandatAN(existants, { mandatUid: 'PM1', dateDebut: d('2017-07-22'), dateFin: d('2020-08-03') })).toBeNull();
  });

  it('ligne à cheval sur deux périodes : la plus recouverte l’emporte', () => {
    // Stéphanie Rist : une ligne 2024-07-18 → 2026-07-22 pour deux périodes.
    const existants = [ligne('a', '2024-07-18', '2026-07-22')];
    expect(choisirMandatAN(existants, { mandatUid: 'PM1', dateDebut: d('2024-07-08'), dateFin: d('2025-11-12') })!.id).toBe('a');
  });

  it('ne prend jamais une ligne portant un autre uid', () => {
    const existants = [ligne('a', '2024-07-08', null, 'PM1')];
    expect(choisirMandatAN(existants, { mandatUid: 'PM2', dateDebut: d('2024-07-08'), dateFin: null })).toBeNull();
  });
});

describe('upsertMandatParlementaire — AN, plusieurs périodes dans une législature', () => {
  const ctx = (debut: string, fin: string | null): MandatContext => ({
    legislature: 17,
    mandature: null,
    serie: null,
    dateDebut: new Date(`${debut}T00:00:00Z`),
    dateFin: fin ? new Date(`${fin}T00:00:00Z`) : null,
  });
  const input = (mandatUid: string, debut: string, fin: string | null) => ({
    personneId: 'P',
    chambre: 'assemblee',
    ctx: ctx(debut, fin),
    groupeId: 'g',
    circonscriptionId: null,
    commissionPermanente: null,
    mandatUid,
  });

  it('écrit une ligne par période, idempotent', async () => {
    const { prisma, rows } = makeMockPrisma([
      { id: 'ancienne', personneId: 'P', chambre: 'assemblee', legislature: 17, dateDebut: new Date('2025-01-24T00:00:00Z') },
    ]);
    // La passe courante (AMO10) adopte la ligne existante pour la période en cours…
    expect((await upsertMandatParlementaire(prisma, input('PM2', '2025-01-24', null))).created).toBe(false);
    // … la passe historique (AMO30) crée la période close.
    expect((await upsertMandatParlementaire(prisma, input('PM1', '2024-07-08', '2024-10-27'))).created).toBe(true);
    // Rejouées, elles ne créent plus rien.
    expect((await upsertMandatParlementaire(prisma, input('PM1', '2024-07-08', '2024-10-27'))).created).toBe(false);
    expect((await upsertMandatParlementaire(prisma, input('PM2', '2025-01-24', null))).created).toBe(false);

    const an = rows.filter((r) => r.chambre === 'assemblee').sort((a, b) => a.dateDebut.getTime() - b.dateDebut.getTime());
    expect(an.map((r) => [r.mandatUid, r.dateDebut.toISOString().slice(0, 10), r.dateFin?.toISOString().slice(0, 10) ?? null])).toEqual([
      ['PM1', '2024-07-08', '2024-10-27'],
      ['PM2', '2025-01-24', null],
    ]);
    expect(an[1]!.id).toBe('ancienne');
  });

  it('un uid porté par une autre fiche n’est ni déplacé ni recréé', async () => {
    const { prisma, rows } = makeMockPrisma([
      { id: 'autre', personneId: 'Q', chambre: 'assemblee', legislature: 17, mandatUid: 'PM1', dateDebut: new Date('2024-07-08T00:00:00Z') },
    ]);
    const { created } = await upsertMandatParlementaire(prisma, input('PM1', '2024-07-08', null));
    expect(created).toBe(false);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.personneId).toBe('Q');
  });
});

describe('upsertMandatParlementaire — AN, député élu sénateur', () => {
  const ctx17EnCours: MandatContext = {
    legislature: 17,
    mandature: null,
    serie: null,
    dateDebut: new Date('2024-07-07T00:00:00Z'),
    dateFin: null, // l'Assemblée le liste encore le lendemain de son élection
  };
  const inputAN = {
    personneId: 'P',
    chambre: 'assemblee',
    ctx: ctx17EnCours,
    groupeId: 'g',
    circonscriptionId: null,
    commissionPermanente: null,
  };

  it("ne rouvre pas le mandat de député clos à la veille de l'entrée au Sénat", async () => {
    const { prisma, rows } = makeMockPrisma([
      {
        personneId: 'P',
        chambre: 'assemblee',
        legislature: 17,
        dateDebut: new Date('2024-07-07T00:00:00Z'),
        dateFin: new Date('2026-09-30T00:00:00Z'),
      },
      { personneId: 'P', chambre: 'senat', mandature: 2026, dateDebut: new Date('2026-10-01T00:00:00Z') },
    ]);
    await upsertMandatParlementaire(prisma, inputAN);
    const an = rows.find((r) => r.chambre === 'assemblee')!;
    expect(an.dateFin?.toISOString()).toBe('2026-09-30T00:00:00.000Z');
  });

  it('borne aussi un mandat créé alors que le Sénat a déjà commencé', async () => {
    const { prisma, rows } = makeMockPrisma([
      { personneId: 'P', chambre: 'senat', mandature: 2026, dateDebut: new Date('2026-10-01T00:00:00Z') },
    ]);
    const { created } = await upsertMandatParlementaire(prisma, inputAN);
    expect(created).toBe(true);
    expect(rows.find((r) => r.chambre === 'assemblee')!.dateFin?.toISOString()).toBe(
      '2026-09-30T00:00:00.000Z',
    );
  });

  it('garde une fin publiée antérieure à la veille', async () => {
    const { prisma, rows } = makeMockPrisma([
      { personneId: 'P', chambre: 'senat', mandature: 2026, dateDebut: new Date('2026-10-01T00:00:00Z') },
    ]);
    await upsertMandatParlementaire(prisma, {
      ...inputAN,
      ctx: { ...ctx17EnCours, dateFin: new Date('2026-06-15T00:00:00Z') },
    });
    expect(rows.find((r) => r.chambre === 'assemblee')!.dateFin?.toISOString()).toBe(
      '2026-06-15T00:00:00.000Z',
    );
  });

  it('une fin publiée postérieure à l’entrée au Sénat fait foi (homonyme fusionné)', async () => {
    const { prisma, rows } = makeMockPrisma([
      { personneId: 'P', chambre: 'senat', mandature: 2017, dateDebut: new Date('2017-10-02T00:00:00Z') },
    ]);
    await upsertMandatParlementaire(prisma, {
      ...inputAN,
      ctx: {
        legislature: 15,
        mandature: null,
        serie: null,
        dateDebut: new Date('2017-06-21T00:00:00Z'),
        dateFin: new Date('2020-08-02T00:00:00Z'),
      },
    });
    expect(rows.find((r) => r.chambre === 'assemblee')!.dateFin?.toISOString()).toBe('2020-08-02T00:00:00.000Z');
  });

  it('borne la fin de législature posée par défaut', async () => {
    const { prisma, rows } = makeMockPrisma([
      { personneId: 'P', chambre: 'senat', mandature: 2020, dateDebut: new Date('2020-10-01T00:00:00Z') },
    ]);
    await upsertMandatParlementaire(prisma, {
      ...inputAN,
      ctx: { legislature: 15, mandature: null, serie: null, dateDebut: new Date('2017-06-21T00:00:00Z'), dateFin: LEGISLATURE_FIN[15]! },
    });
    expect(rows.find((r) => r.chambre === 'assemblee')!.dateFin?.toISOString()).toBe('2020-09-30T00:00:00.000Z');
  });

  it("un mandat de sénateur antérieur (sénateur devenu député) ne borne rien", async () => {
    const { prisma, rows } = makeMockPrisma([
      {
        personneId: 'P',
        chambre: 'senat',
        mandature: 2020,
        dateDebut: new Date('2020-10-01T00:00:00Z'),
        dateFin: new Date('2024-07-06T00:00:00Z'),
      },
    ]);
    await upsertMandatParlementaire(prisma, inputAN);
    expect(rows.find((r) => r.chambre === 'assemblee')!.dateFin).toBeNull();
  });
});

describe('upsertMandatParlementaire — Sénat chemin SYNC (mandat courant, dateFin null)', () => {
  it('retour de ministre : crée une NOUVELLE ligne ouverte sans toucher la close, débutant le lendemain', async () => {
    // Sénateur élu 2020, parti au gouvernement (mandat CLOS le 16 août 2024), de retour.
    const { prisma, rows } = makeMockPrisma([
      {
        id: 'clos',
        mandature: 2020,
        dateDebut: new Date('2020-10-01T00:00:00Z'),
        dateFin: new Date('2024-08-16T00:00:00Z'),
        groupeId: 'g-epoque',
      },
    ]);
    const { created } = await upsertMandatParlementaire(
      prisma,
      senatInput(ctxSenatCourant(2020, '2020-10-01T00:00:00Z'), { groupeId: 'g-actuel' }),
    );
    expect(created).toBe(true);
    expect(rows).toHaveLength(2);

    const clos = rows.find((r) => r.id === 'clos')!;
    expect(clos.dateFin?.toISOString()).toBe('2024-08-16T00:00:00.000Z'); // close intacte
    expect(clos.groupeId).toBe('g-epoque');

    const ouvert = rows.find((r) => r.id !== 'clos')!;
    expect(ouvert.dateFin).toBeNull();
    expect(ouvert.dateDebut.toISOString()).toBe('2024-08-17T00:00:00.000Z'); // lendemain de la fin close
    expect(ouvert.groupeId).toBe('g-actuel');
  });

  it('mandat ouvert existant : rafraîchit groupe/mandature SANS écraser dateDebut/dateFin', async () => {
    // dateDebut raffinée par ODSEN (remplaçant entré en cours de mandature).
    const { prisma, rows } = makeMockPrisma([
      {
        id: 'ouvert',
        mandature: 2020,
        dateDebut: new Date('2020-11-05T00:00:00Z'),
        dateFin: null,
        groupeId: 'g-old',
      },
    ]);
    const { created } = await upsertMandatParlementaire(
      prisma,
      senatInput(ctxSenatCourant(2020, '2020-10-01T00:00:00Z'), { groupeId: 'g-new' }),
    );
    expect(created).toBe(false);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.dateDebut.toISOString()).toBe('2020-11-05T00:00:00.000Z'); // inchangée
    expect(rows[0]!.dateFin).toBeNull();
    expect(rows[0]!.groupeId).toBe('g-new');
  });

  it('renouvellement : clôt l’ancien mandat à sa fin de droit et ouvre le nouveau', async () => {
    const { prisma, rows } = makeMockPrisma([
      {
        id: 'ouvert-2020',
        mandature: 2020,
        dateDebut: new Date('2020-10-01T00:00:00Z'),
        dateFin: null,
      },
    ]);
    const { created } = await upsertMandatParlementaire(
      prisma,
      senatInput(ctxSenatCourant(2026, '2026-10-01T00:00:00Z')),
    );
    expect(created).toBe(true);
    expect(rows).toHaveLength(2);

    const ancien = rows.find((r) => r.id === 'ouvert-2020')!;
    expect(ancien.dateFin?.toISOString()).toBe('2026-09-30T00:00:00.000Z'); // fin de droit 2020

    const nouveau = rows.find((r) => r.id !== 'ouvert-2020')!;
    expect(nouveau.mandature).toBe(2026);
    expect(nouveau.dateFin).toBeNull();
    expect(nouveau.dateDebut.toISOString()).toBe('2026-10-01T00:00:00.000Z');
  });
});

describe('upsertMandatParlementaire — Sénat chemin ODSEN (mandat clos, dateFin non null)', () => {
  it('laisse au sync la même période encore ouverte : ni doublon, ni clôture (28/09/2026)', async () => {
    const { prisma, rows } = makeMockPrisma([
      { id: 'ouvert', mandature: 2020, dateDebut: new Date('2020-10-01T00:00:00Z'), dateFin: null },
    ]);
    const { created } = await upsertMandatParlementaire(
      prisma,
      senatInput(ctxSenatClos(2020, '2020-10-01T00:00:00Z', '2026-09-30T00:00:00Z')),
    );
    expect(created).toBe(false);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.dateFin).toBeNull(); // ligne ouverte intacte
  });

  it('crée la période close d’un retour de ministre, distincte de sa période ouverte', async () => {
    const { prisma, rows } = makeMockPrisma([
      { id: 'ouvert', mandature: 2020, dateDebut: new Date('2022-08-05T00:00:00Z'), dateFin: null },
    ]);
    const { created } = await upsertMandatParlementaire(
      prisma,
      senatInput(ctxSenatClos(2020, '2020-10-01T00:00:00Z', '2022-07-04T00:00:00Z')),
    );
    expect(created).toBe(true);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.id === 'ouvert')!.dateFin).toBeNull();
  });

  it('ne vide pas la circonscription, le groupe ni la commission que la source ignore (04/10/2026)', async () => {
    const { prisma, rows } = makeMockPrisma([
      {
        id: 'clos',
        mandature: 2020,
        dateDebut: new Date('2021-10-01T00:00:00Z'),
        dateFin: new Date('2026-09-30T00:00:00Z'),
        groupeId: 'uc',
        circonscriptionId: 'circo-997',
        commissionPermanente: 'affaires etrangeres',
      },
    ]);
    await upsertMandatParlementaire(prisma, {
      ...senatInput(ctxSenatClos(2020, '2021-10-01T00:00:00Z', '2026-09-30T00:00:00Z')),
      circonscriptionId: null,
    });
    expect(rows[0]).toMatchObject({
      groupeId: 'uc',
      circonscriptionId: 'circo-997',
      commissionPermanente: 'affaires etrangeres',
    });
  });

  describe('ligne datée du renouvellement faute de vraie entrée (Marc Séné, 24/12/2026)', () => {
    const j = (d: string) => new Date(`${d}T00:00:00Z`);
    const parDefaut = { id: 'defaut', personneId: 'P', chambre: 'senat', mandature: 2020, dateDebut: j('2020-10-01'), dateFin: j('2026-09-30'), commissionPermanente: 'eco' };
    const envoyer = (prisma: never, debut: string, fin: string, debutsSource: Date[]) =>
      upsertMandatParlementaire(prisma, { ...senatInput(ctxSenatClos(2023, `${debut}T00:00:00Z`, `${fin}T00:00:00Z`)), debutsSource });

    it('la corrige à la vraie entrée au lieu de créer une seconde ligne, et garde la commission', async () => {
      const { prisma, rows } = makeMockPrisma([{ ...parDefaut }]);
      expect((await envoyer(prisma, '2025-10-01', '2026-09-30', [j('2025-10-01'), j('2026-10-01')])).created).toBe(false);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ id: 'defaut', mandature: 2023, dateDebut: j('2025-10-01'), commissionPermanente: 'eco' });
      // Rejouée, elle ne change plus rien.
      expect((await envoyer(prisma, '2025-10-01', '2026-09-30', [j('2025-10-01'), j('2026-10-01')])).created).toBe(false);
      expect(rows).toHaveLength(1);
    });

    it('ne touche pas une ligne du renouvellement que la source connaît (Agnès Canayer, revenue du gouvernement)', async () => {
      const { prisma, rows } = makeMockPrisma([{ ...parDefaut, dateFin: j('2024-10-21') }]);
      expect((await envoyer(prisma, '2025-01-24', '2026-09-30', [j('2020-10-01'), j('2025-01-24')])).created).toBe(true);
      expect(rows).toHaveLength(2);
      expect(rows[0]!.dateDebut).toEqual(j('2020-10-01'));
    });

    it('ne touche pas une ligne qui ne recouvre pas la période', async () => {
      const { prisma, rows } = makeMockPrisma([{ ...parDefaut, dateDebut: j('2014-10-01'), dateFin: j('2020-09-30') }]);
      expect((await envoyer(prisma, '2025-10-01', '2026-09-30', [j('2025-10-01')])).created).toBe(true);
      expect(rows).toHaveLength(2);
    });
  });

  it('matche une ligne close par sa date de début et met à jour son contexte', async () => {
    const { prisma, rows } = makeMockPrisma([
      {
        id: 'clos',
        mandature: 2017,
        dateDebut: new Date('2017-10-01T00:00:00Z'),
        dateFin: new Date('2023-09-30T00:00:00Z'),
        groupeId: 'g1',
      },
    ]);
    const ctx = ctxSenatClos(2017, '2017-10-01T00:00:00Z', '2023-09-30T00:00:00Z');
    const { created } = await upsertMandatParlementaire(
      prisma,
      senatInput(ctx, { groupeId: 'g2' }),
    );
    expect(created).toBe(false);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.groupeId).toBe('g2');
  });
});
