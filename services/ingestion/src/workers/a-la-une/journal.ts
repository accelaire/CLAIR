// =============================================================================
// Journal des appels aux modèles d'un passage (`llm_appels`, D10 de
// SPEC-A-LA-UNE) : embeddings et juge de rattachement
// =============================================================================

import type { PrismaClient } from '@prisma/client';

export interface AppelJournalise {
  fonction: string;
  fournisseur: string;
  modele: string;
  jetonsEntree: number;
  jetonsSortie: number;
  latenceMs: number;
  succes: boolean;
  /** Dollars US au tarif public ; null si le modèle n'est pas au barème */
  coutEstime: number | null;
}

export class Journal {
  readonly appels: AppelJournalise[] = [];

  ajouter(appel: AppelJournalise): void {
    this.appels.push(appel);
  }

  /** Jetons d'entrée et de sortie, tous appels confondus */
  get jetons(): number {
    return this.appels.reduce((a, x) => a + x.jetonsEntree + x.jetonsSortie, 0);
  }

  get cout(): number {
    return this.appels.reduce((a, x) => a + (x.coutEstime ?? 0), 0);
  }

  coutDe(fonction: string): number {
    return this.appels.filter((x) => x.fonction === fonction).reduce((a, x) => a + (x.coutEstime ?? 0), 0);
  }

  /** Écrit les appels dans `llm_appels` (même en dry-run : ce sont des dépenses réelles). */
  async ecrire(prisma: PrismaClient): Promise<void> {
    if (this.appels.length === 0) return;
    await prisma.llmAppel.createMany({
      data: this.appels.map((a) => ({
        fonction: a.fonction,
        fournisseur: a.fournisseur,
        modele: a.modele,
        jetonsEntree: a.jetonsEntree,
        jetonsSortie: a.jetonsSortie,
        coutEstime: a.coutEstime,
        latenceMs: a.latenceMs,
        succes: a.succes,
      })),
    });
  }
}
