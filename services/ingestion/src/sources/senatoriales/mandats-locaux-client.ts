// =============================================================================
// Ingestion des mandats locaux des candidats (Répertoire national des élus)
// =============================================================================
//
// Le répertoire est republié chaque trimestre sous de nouvelles URL : on les
// lit dans le jeu de données à chaque passage, comme pour les candidatures.
//
// Le fichier des conseillers municipaux pèse 65 Mo et compte un demi-million
// de lignes. Il est lu en flux, et seules sont gardées les lignes dont la date
// de naissance est celle d'un candidat : quelques milliers au total.
//
// L'écriture remplace le scrutin en entier, dans une transaction : un mandat
// qui a disparu du répertoire doit disparaître de nos pages.
// =============================================================================

import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import type { PrismaClient, Prisma } from '@prisma/client';

import { logger } from '../../utils/logger.js';
import { downloadWithRetry } from '../../utils/download.js';
import { differencier } from '../../utils/synchro-differentielle.js';
import { clefDate } from './rattachement.js';
import { FICHIERS_RNE, mandatsDuCandidat, regrouperPersonnes } from '../repertoire-elus/rne.js';
import type { FichierRne, LigneRne } from '../repertoire-elus/rne.js';
import { lireFichierRne, resoudreRessourcesRne } from '../repertoire-elus/rne-client.js';

export interface OptionsMandatsLocaux {
  scrutin: string;
  simulation?: boolean;
  /** Dossier contenant déjà les fichiers (`<fichier>.csv`), sans téléchargement. */
  dossierLocal?: string;
}

export interface RapportMandatsLocaux {
  scrutin: string;
  titulaires: number;
  niveauA: number;
  niveauB: number;
  sansMandat: number;
  lignesLues: Record<string, number>;
  sourceDate: string;
  simulation: boolean;
}

export async function synchroniserMandatsLocaux(
  prisma: PrismaClient,
  options: OptionsMandatsLocaux
): Promise<RapportMandatsLocaux> {
  const candidats = await prisma.candidature.findMany({
    where: { role: 'titulaire', liste: { scrutin: options.scrutin } },
    select: { nom: true, prenom: true, dateNaissance: true },
  });
  if (candidats.length === 0) throw new Error(`Aucun candidat titulaire pour ${options.scrutin}`);

  const dates = new Set(candidats.map((c) => clefDate(c.dateNaissance)).filter((d): d is string => d !== null));

  const ressources: { fichier: FichierRne; chemin: string; modifieeLe: string | null }[] = [];
  const temporaires: string[] = [];
  try {
    if (options.dossierLocal) {
      for (const fichier of FICHIERS_RNE) {
        ressources.push({ fichier, chemin: path.join(options.dossierLocal, `${fichier}.csv`), modifieeLe: null });
      }
    } else {
      for (const ressource of await resoudreRessourcesRne()) {
        const chemin = path.join(os.tmpdir(), `rne-${Date.now()}-${ressource.fichier}.csv`);
        await downloadWithRetry(ressource.url, chemin);
        temporaires.push(chemin);
        ressources.push({ fichier: ressource.fichier, chemin, modifieeLe: ressource.modifieeLe });
      }
    }

    const lignes: LigneRne[] = [];
    const lignesLues: Record<string, number> = {};
    for (const ressource of ressources) {
      const lues = await lireFichierRne(ressource.chemin, ressource.fichier, dates);
      lignesLues[ressource.fichier] = lues.length;
      lignes.push(...lues);
    }

    // La date citée est celle du fichier le plus récent : les fichiers des
    // Français de l'étranger ont un trimestre de retard sur les autres.
    const sourceDate =
      ressources
        .map((r) => r.modifieeLe)
        .filter((d): d is string => d !== null)
        .sort()
        .pop() ?? new Date().toISOString().slice(0, 10);

    const index = regrouperPersonnes(lignes);
    const rapport: RapportMandatsLocaux = {
      scrutin: options.scrutin,
      titulaires: candidats.length,
      niveauA: 0,
      niveauB: 0,
      sansMandat: 0,
      lignesLues,
      sourceDate,
      simulation: options.simulation ?? false,
    };

    const lignesEcrites = new Map<string, Prisma.CandidatMandatsLocauxCreateManyInput>();
    for (const candidat of candidats) {
      const rattaches = mandatsDuCandidat(candidat, index);
      if (!rattaches || rattaches.mandats.length === 0 || !candidat.dateNaissance) {
        rapport.sansMandat += 1;
        continue;
      }
      if (rattaches.confiance === 'A') rapport.niveauA += 1;
      else rapport.niveauB += 1;

      const clef = `${candidat.nom}|${candidat.prenom}|${clefDate(candidat.dateNaissance)}`;
      lignesEcrites.set(clef, {
        id: randomUUID(),
        scrutin: options.scrutin,
        nom: candidat.nom,
        prenom: candidat.prenom,
        dateNaissance: new Date(`${clefDate(candidat.dateNaissance)}T00:00:00Z`),
        mandats: rattaches.mandats as unknown as Prisma.InputJsonValue,
        confiance: rattaches.confiance,
        sourceDate: new Date(`${sourceDate}T00:00:00Z`),
      });
    }

    if (!rapport.simulation) {
      // Par différence, sur la clé unique (scrutin, nom, prénom, date de
      // naissance) : une ligne garde son identifiant d'une lecture à l'autre.
      await prisma.$transaction(async (transaction) => {
        const existants = await transaction.candidatMandatsLocaux.findMany({ where: { scrutin: options.scrutin } });
        const clefLigne = (l: { nom: string; prenom: string; dateNaissance: Date | string }) =>
          `${l.nom}|${l.prenom}|${new Date(l.dateNaissance).toISOString().slice(0, 10)}`;
        const d = differencier(
          existants,
          [...lignesEcrites.values()],
          { existant: clefLigne, voulu: clefLigne },
          ['mandats', 'confiance', 'sourceDate'],
        );
        if (d.aSupprimer.length > 0) {
          await transaction.candidatMandatsLocaux.deleteMany({ where: { id: { in: d.aSupprimer.map((l) => l.id) } } });
        }
        for (const { existant, voulu } of d.aModifier) {
          await transaction.candidatMandatsLocaux.update({
            where: { id: existant.id },
            data: { mandats: voulu.mandats, confiance: voulu.confiance, sourceDate: voulu.sourceDate },
          });
        }
        if (d.aCreer.length > 0) {
          await transaction.candidatMandatsLocaux.createMany({ data: d.aCreer });
        }
      }, { timeout: 60_000, maxWait: 10_000 });
    }

    logger.info({ ...rapport }, 'mandats locaux des candidats');
    return rapport;
  } finally {
    await Promise.all(temporaires.map((chemin) => fs.promises.rm(chemin, { force: true })));
  }
}
