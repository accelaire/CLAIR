// =============================================================================
// Worker — Textes de l'Assemblée devenus caducs
// =============================================================================
//
// Deux règles, celles de l'ingestion (dossiers-client.ts) :
// - `caducEnFinDeLegislature` : texte resté devant l'Assemblée à la fin d'une
//   législature close ;
// - `caducAuSenat` : texte qui attend au Sénat, que le Sénat dit caduc.
//
// L'ingestion les applique aux dossiers qu'elle relit, mais les archives des
// législatures closes ne sont plus relues chaque nuit, et l'état du Sénat change
// sans que le dossier de l'Assemblée bouge : sans cette passe, ces textes
// resteraient « en cours ».
//
// Idempotent : ne lit que les dossiers encore « en cours ».
// =============================================================================

import { PrismaClient } from '@prisma/client';
import {
  PROCEDURES_CADUQUES_EN_FIN_DE_LEGISLATURE,
  caducAuSenat,
  caducEnFinDeLegislature,
  dernierActeDuDossier,
  signetSenat,
} from '../sources/assemblee-nationale/dossiers-client';
import { logger } from '../utils/logger';

export interface DossiersCaducsResult {
  examines: number;
  finDeLegislature: number;
  auSenat: number;
  uids: string[];
}

/** UID des dossiers du Sénat (`SENAT-<signet>`) que le Sénat dit caducs. */
export async function dossiersSenatCaducs(prisma: PrismaClient): Promise<Set<string>> {
  const lignes = await prisma.dossierLegislatif.findMany({ where: { legislature: 0, etat: 'caduc' }, select: { uid: true } });
  return new Set(lignes.map((l) => l.uid));
}

export function senatLeDitCaduc(urlSenat: string | null, senatCaducs: ReadonlySet<string>): boolean {
  const signet = signetSenat(urlSenat);
  return signet !== null && senatCaducs.has(`SENAT-${signet}`);
}

export async function marquerDossiersCaducs(
  options: { dryRun?: boolean; prisma?: PrismaClient } = {},
): Promise<DossiersCaducsResult> {
  const prisma = options.prisma ?? new PrismaClient();
  try {
    const senatCaducs = await dossiersSenatCaducs(prisma);
    const lignes = await prisma.$queryRawUnsafe<
      { id: string; uid: string; procedure_code: string | null; etat: string | null; url_senat: string | null; actes: unknown }[]
    >(
      `SELECT id, uid, procedure_code, etat, url_senat, source_data->'actesLegislatifs'->'acteLegislatif' AS actes
         FROM dossiers_legislatifs
        WHERE etat = 'en_cours' AND legislature > 0 AND procedure_code = ANY($1)`,
      [...PROCEDURES_CADUQUES_EN_FIN_DE_LEGISLATURE],
    );
    const fin: typeof lignes = [];
    const senat: typeof lignes = [];
    for (const l of lignes) {
      const dernier = dernierActeDuDossier(l.actes as Parameters<typeof dernierActeDuDossier>[0]);
      if (caducEnFinDeLegislature(l.etat, l.procedure_code, dernier)) fin.push(l);
      else if (caducAuSenat(l.etat, l.procedure_code, dernier, senatLeDitCaduc(l.url_senat, senatCaducs))) senat.push(l);
    }
    const caducs = [...fin, ...senat];
    if (!options.dryRun) {
      for (let i = 0; i < caducs.length; i += 1000) {
        await prisma.$executeRawUnsafe(
          `UPDATE dossiers_legislatifs SET etat = 'caduc' WHERE id = ANY($1) AND etat = 'en_cours'`,
          caducs.slice(i, i + 1000).map((l) => l.id),
        );
      }
    }
    const result = {
      examines: lignes.length,
      finDeLegislature: fin.length,
      auSenat: senat.length,
      uids: caducs.map((l) => l.uid).sort(),
    };
    logger.info(
      { examines: result.examines, finDeLegislature: result.finDeLegislature, auSenat: result.auSenat, dryRun: Boolean(options.dryRun) },
      'Textes de l’Assemblée devenus caducs',
    );
    return result;
  } finally {
    if (!options.prisma) await prisma.$disconnect();
  }
}
