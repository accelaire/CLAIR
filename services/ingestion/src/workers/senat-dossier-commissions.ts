// =============================================================================
// Worker — Commissions saisies des dossiers législatifs Sénat
// =============================================================================
//
// POURQUOI DU SCRAPING. Les 10 472 dossiers d'origine Sénat n'ont aucun lien
// commission : `dossier_commissions` n'est alimentée que par l'open data AN,
// qui ne couvre que les dossiers suivis par l'Assemblée.
//
// L'open data Sénat ne comble pas ce trou. La chaîne DOSLEG
// (`loi → lecture → texte.orgcod → org.senorgcod`) fonctionne mais ne couvre
// que 22 % des textes, et de façon très déséquilibrée : 1 163 dossiers pour la
// commission des lois contre 14 pour l'aménagement du territoire et 8 pour les
// affaires européennes. `texte.orgcod` n'est pas la saisine, c'est le « texte
// de la commission », qui n'existe que depuis 2009 et pour certaines
// procédures. Publier ça laisserait croire que deux commissions ne travaillent
// pas.
//
// La page HTML du dossier, elle, porte la saisine explicitement — « Commission
// des lois, saisie au fond ». Mesuré sur un tirage aléatoire de 45 dossiers :
// 56 % en portent une, avec une répartition conforme entre commissions.
//
// L'URL est déjà en base (`urlSenat`), il n'y a donc aucune découverte à faire.
// =============================================================================

import { PrismaClient } from '@prisma/client';
import pLimit from 'p-limit';
import { SenatDossierCommissionsClient } from '../sources/senat/dossier-commissions-client';
import { logger } from '../utils/logger';
import { errorMessage } from '../utils/errors';

const prisma = new PrismaClient();

/**
 * Pages lues en même temps. Chacune garde sa pause de 400 ms (cf.
 * SenatDossierCommissionsClient), qui faisait l'essentiel des 9 min de cette
 * étape. Mesuré le 25/12/2026 sur 90 pages : même temps de réponse (0,15 s)
 * qu'une par une, aucun refus.
 */
export const PAGES_SIMULTANEES = 3;

export interface SenatDossierCommissionsResult {
  dossiersScanned: number;
  dossiersWithSaisine: number;
  linksCreated: number;
  /** Libellés rencontrés qu'aucun organe_ref ne couvre (commissions spéciales…). */
  libellesUnmapped: number;
  pagesUnreachable: number;
}

export interface SenatDossierCommissionsOptions {
  /** Nombre maximum de dossiers traités (utile pour un essai). */
  limit?: number;
  /**
   * Retraiter les dossiers qui ont déjà au moins un lien. Par défaut on les
   * saute : un run complet lit ~10 000 pages, une demi-heure environ, et une
   * saisine ne change plus une fois la lecture engagée.
   */
  force?: boolean;
  /**
   * Ne lire que les dossiers dont l'état est « en cours ». Un dossier caduc,
   * promulgué, retiré ou rejeté ne recevra plus de saisine : sur les 6 002
   * pages relues chaque nuit, 4 739 l'étaient pour rien. Le batch de 5 h le
   * fixe ; la commande manuelle reprend tout, pour un rattrapage.
   */
  seulementEnCours?: boolean;
}

export async function syncSenatDossierCommissions(
  options: SenatDossierCommissionsOptions = {}
): Promise<SenatDossierCommissionsResult> {
  const result: SenatDossierCommissionsResult = {
    dossiersScanned: 0,
    dossiersWithSaisine: 0,
    linksCreated: 0,
    libellesUnmapped: 0,
    pagesUnreachable: 0,
  };

  const dossiers = await prisma.dossierLegislatif.findMany({
    where: {
      uid: { startsWith: 'SENAT-' },
      urlSenat: { not: null },
      ...(options.force ? {} : { dossierCommissions: { none: {} } }),
      // Un état NULL — `etaloicod` vide dans la source — n'est pas un dossier
      // clos : l'écarter ici le privait de saisine pour toujours, le batch de
      // 5 h étant le seul à passer.
      ...(options.seulementEnCours ? { OR: [{ etat: 'en_cours' }, { etat: null }] } : {}),
    },
    select: { id: true, uid: true, urlSenat: true },
    // Les dossiers récents d'abord : ce sont eux qui sont consultés, et un run
    // interrompu aura au moins traité ce qui compte.
    orderBy: { dateDepot: 'desc' },
    ...(options.limit ? { take: options.limit } : {}),
  });

  logger.info(
    { dossiers: dossiers.length, force: options.force ?? false, seulementEnCours: options.seulementEnCours ?? false },
    'Starting Sénat dossier commissions scraping...'
  );

  // Le rattachement se fait sur `organe_ref`, jamais sur le slug : les slugs des
  // commissions Sénat ont déjà été renommés une fois, ce qui avait orphelin
  // 141 réunions.
  const commissions = await prisma.commission.findMany({
    where: { chambre: 'senat' },
    select: { id: true, organeRef: true },
  });
  const commissionByOrganeRef = new Map(
    commissions.filter((c) => c.organeRef).map((c) => [c.organeRef!, c.id])
  );

  const client = new SenatDossierCommissionsClient();

  const lireDossier = async (dossier: (typeof dossiers)[number]): Promise<void> => {
    try {
      const saisines = await client.fetchSaisines(dossier.urlSenat!);

      if (saisines === null) {
        result.pagesUnreachable++;
        return;
      }
      if (saisines.length === 0) return;

      result.dossiersWithSaisine++;

      for (const saisine of saisines) {
        const commissionId = commissionByOrganeRef.get(saisine.organeRef);
        if (!commissionId) {
          result.libellesUnmapped++;
          logger.debug(
            { organeRef: saisine.organeRef, uid: dossier.uid },
            'No commission for organeRef — saisine skipped'
          );
          continue;
        }

        await prisma.dossierCommission.upsert({
          where: {
            dossierId_commissionId_role: {
              dossierId: dossier.id,
              commissionId,
              role: saisine.role,
            },
          },
          create: { dossierId: dossier.id, commissionId, role: saisine.role },
          update: {},
        });
        result.linksCreated++;
      }
    } catch (err) {
      logger.warn(
        { uid: dossier.uid, error: errorMessage(err) },
        'Failed to scrape dossier commissions'
      );
      result.pagesUnreachable++;
    } finally {
      result.dossiersScanned++;
      if (result.dossiersScanned % 250 === 0) {
        logger.info(result, 'Sénat dossier commissions progress');
      }
    }
  };

  // La file garde l'ordre de la requête : les plus récents partent d'abord.
  const file = pLimit(PAGES_SIMULTANEES);
  await Promise.all(dossiers.map((dossier) => file(() => lireDossier(dossier))));

  logger.info(result, 'Sénat dossier commissions sync completed');
  return result;
}

export default syncSenatDossierCommissions;
