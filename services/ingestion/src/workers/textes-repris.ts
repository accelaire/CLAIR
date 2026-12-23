// =============================================================================
// Worker — Textes repris (#165)
// =============================================================================
//
// Relie chaque texte déposé à l'Assemblée aux textes déposés avant lui qu'il
// reprend en tout ou en partie (`dossiers_reprises`). Recalcul complet à chaque
// passage, écrit par différence : la règle (`textes-repris-regle.ts`) dépend
// de tout le corpus (une suite de mots présente dans plus de 25 textes cesse de
// compter), et un lien doit disparaître quand un texte change.
//
// Lit `textes_articles` (alimentée par `syncTextesDeposes`) et les titres de
// l'index LEGI (`legi_textes`), pour reconnaître les citations de lois. Une
// minute environ pour 5 600 textes, sans réseau.
// =============================================================================

import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';
import { differencier } from '../utils/synchro-differentielle';
import { listerTextesDeposes } from './textes-articles';
import {
  METHODE,
  dispositif,
  preparerTitres,
  rapprocher,
  type BilanRapprochement,
  type Lien,
} from './textes-repris-regle';

const prisma = new PrismaClient();

/** Natures de l'index LEGI dont le titre se cite dans un dispositif. */
const NATURES_CITEES = ['LOI', 'LOI_ORGANIQUE', 'LOI_CONSTIT', 'ORDONNANCE', 'CODE', 'DECRET_LOI'];

export interface BilanTextesRepris extends BilanRapprochement {
  crees: number;
  modifies: number;
  supprimes: number;
  dureeMs: number;
}

/** Calcule les liens sans rien écrire. */
export async function calculerTextesRepris(): Promise<{ liens: Lien[]; bilan: BilanRapprochement }> {
  const depots = await listerTextesDeposes();
  const articles = await prisma.texteArticle.findMany({
    where: { texteRef: { in: depots.map((d) => d.texteRef) } },
    select: { texteRef: true, libelle: true, contenu: true, ordre: true },
    orderBy: [{ texteRef: 'asc' }, { ordre: 'asc' }],
  });
  const parTexte = new Map<string, Array<{ libelle: string; contenu: string }>>();
  for (const a of articles) {
    const l = parTexte.get(a.texteRef);
    if (l) l.push(a);
    else parTexte.set(a.texteRef, [a]);
  }
  // Un texte sans article (couverture seule, pas encore téléchargé) ne se
  // compare à rien : il n'entre pas dans le corpus.
  const textes = depots
    .filter((d) => parTexte.has(d.texteRef))
    .map((d) => ({ ...d, dispositif: dispositif(parTexte.get(d.texteRef)!) }));

  const titres = await prisma.$queryRaw<Array<{ titre: string }>>`
    SELECT DISTINCT titre FROM legi_textes
    WHERE nature = ANY(${NATURES_CITEES}) OR (nature = 'DECRET' AND titre ILIKE 'décret n°%')`;
  return rapprocher(textes, preparerTitres(titres.map((t) => t.titre)));
}

export async function rapprocherTextesRepris(options: { dryRun?: boolean } = {}): Promise<BilanTextesRepris> {
  const debut = Date.now();
  const { liens, bilan } = await calculerTextesRepris();
  const resultat: BilanTextesRepris = { ...bilan, crees: 0, modifies: 0, supprimes: 0, dureeMs: 0 };

  const voulus = liens.map((l) => ({ ...l, methode: METHODE }));
  const existants = await prisma.dossierReprise.findMany();
  const d = differencier(
    existants,
    voulus,
    {
      existant: (e) => `${e.texteRef}|${e.texteReprisRef}`,
      voulu: (v) => `${v.texteRef}|${v.texteReprisRef}`,
    },
    ['dossierId', 'dossierReprisId', 'relation', 'partRetrouvee', 'partReprise', 'motsCommuns', 'methode'],
  );
  resultat.crees = d.aCreer.length;
  resultat.modifies = d.aModifier.length;
  resultat.supprimes = d.aSupprimer.length;

  if (!options.dryRun) {
    await prisma.$transaction(
      async (tx) => {
        if (d.aSupprimer.length > 0) {
          await tx.dossierReprise.deleteMany({ where: { id: { in: d.aSupprimer.map((e) => e.id) } } });
        }
        for (const { existant, voulu } of d.aModifier) {
          await tx.dossierReprise.update({ where: { id: existant.id }, data: voulu });
        }
        if (d.aCreer.length > 0) {
          await tx.dossierReprise.createMany({ data: d.aCreer });
        }
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
  }
  resultat.dureeMs = Date.now() - debut;
  logger.info({ ...resultat, dryRun: options.dryRun ?? false }, 'Textes repris : liens à jour');
  return resultat;
}
