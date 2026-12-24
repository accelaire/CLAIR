import type { PrismaClient } from '@prisma/client';

// =============================================================================
// Mandats locaux d'un parlementaire, en exercice ou ancien (#198)
// =============================================================================
//
// Lus dans le Répertoire national des élus (ministère de l'Intérieur) par
// `sync-mandats-locaux-parlementaires`. Ne sont servis que les mandats en cours
// d'après sa dernière version, et que rien ne contredit : `reserve` marque ceux
// qu'on présume finis (le répertoire a des mois de retard sur les démissions).
// =============================================================================

export const SOURCE_MANDATS_LOCAUX = {
  nom: 'Répertoire national des élus, ministère de l’Intérieur',
  url: 'https://www.data.gouv.fr/datasets/5c34c4d1634f4173183a64f1',
  licence: 'Licence Ouverte 2.0',
} as const;

/** La définition, telle que les routes la donnent dans leur description OpenAPI. */
export const DEFINITION_MANDATS_LOCAUX =
  '`mandatsLocaux` : ses mandats locaux en cours (maire, conseiller municipal, départemental, régional…) d’après le ' +
  'Répertoire national des élus, mis à jour chaque trimestre ; `sourceDate` est la date du fichier lu. `debutMandat` ' +
  'est le début du mandat en cours, pas une ancienneté : un maire réélu y « commence » à chaque élection.';

/** Les exécutifs d'abord, la commune avant les autres, les simples sièges ensuite. */
const ROLES = ['maire', 'president', 'executif', 'vice_president', 'maire_delegue', 'adjoint', 'membre'];
const FAMILLES = ['commune', 'region', 'departement', 'collectivite', 'intercommunalite', 'arrondissement', 'europe', 'francais_etranger'];
const rang = (liste: string[], valeur: string) => {
  const i = liste.indexOf(valeur);
  return i === -1 ? liste.length : i;
};

const jour = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);

export interface MandatLocalServi {
  id: string;
  /** 'commune' | 'arrondissement' | 'intercommunalite' | 'departement' | 'region' | 'collectivite' | 'europe' | 'francais_etranger' */
  famille: string;
  /** 'maire' | 'maire_delegue' | 'adjoint' | 'president' | 'vice_president' | 'executif' | 'membre' */
  role: string;
  /** « Maire de Nice » */
  libelle: string;
  lieu: string | null;
  /** Commune seulement */
  codeInsee: string | null;
  debutMandat: string | null;
  sourceDate: string;
}

export async function mandatsLocauxDuParlementaire(
  prisma: Pick<PrismaClient, 'mandatLocal'>,
  parlementaireId: string,
): Promise<{ source: typeof SOURCE_MANDATS_LOCAUX; mandats: MandatLocalServi[] }> {
  const lignes = await prisma.mandatLocal.findMany({
    where: { parlementaireId, disparuLe: null, reserve: null },
    select: { id: true, famille: true, role: true, libelle: true, lieu: true, codeCollectivite: true, dateDebut: true, sourceDate: true },
  });
  const mandats = lignes
    .sort((a, b) =>
      rang(ROLES, a.role) - rang(ROLES, b.role)
      || rang(FAMILLES, a.famille) - rang(FAMILLES, b.famille)
      || a.libelle.localeCompare(b.libelle, 'fr')
      || a.id.localeCompare(b.id))
    .map((m) => ({
      id: m.id,
      famille: m.famille,
      role: m.role,
      libelle: m.libelle,
      lieu: m.lieu,
      codeInsee: m.famille === 'commune' ? m.codeCollectivite : null,
      debutMandat: jour(m.dateDebut),
      sourceDate: jour(m.sourceDate)!,
    }));
  return { source: SOURCE_MANDATS_LOCAUX, mandats };
}
