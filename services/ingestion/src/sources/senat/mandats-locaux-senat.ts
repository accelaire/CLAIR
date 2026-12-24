// =============================================================================
// Mandats locaux des sénateurs, tels que le Sénat les tient à jour (#198)
// =============================================================================
//
// `ODSEN_MANDAT_LOCAL.csv` dit de chaque mandat local d'un sénateur s'il est
// encore en cours. Sans dates, il ne remplace pas le Répertoire national des
// élus, mais il corrige son retard : le 20/11/2026, le répertoire donnait encore
// maires Serge Bérard (Brignais) et Jacques Breillat (Castillon-la-Bataille), et
// Pascal Coste président de la Corrèze. Le Sénat disait ces mandats terminés.
//
// Il ne vaut que pour les sénateurs EN EXERCICE : pour les anciens, l'état reste
// celui du jour où ils ont quitté le Sénat.
// =============================================================================

import { fetchCsvRows } from './senat-histo-client';
import { normaliserIdentite } from '../senatoriales/rattachement';
import { estFonctionExecutive, lireRole, type ExerciceMandat, type FamilleMandat, type RoleMandat } from '../repertoire-elus/rne';

export const FICHIER_MANDATS_LOCAUX_SENAT = 'ODSEN_MANDAT_LOCAL.csv';

/** 5 381 lignes le 23/12/2026, anciens sénateurs compris. En dessous, le fichier est tronqué. */
const LIGNES_MIN = 3000;

const FAMILLES: Record<string, FamilleMandat> = {
  Municipales: 'commune',
  "Municipales d'arrondissement": 'arrondissement',
  Cantonales: 'departement',
  Départementales: 'departement',
  Régionales: 'region',
  'Inter-communales': 'intercommunalite',
  Métropoles: 'intercommunalite',
  'Assemblée Territoriale': 'collectivite',
};

/**
 * Familles du Sénat à consulter pour un mandat du répertoire. Elles ne se
 * recouvrent pas exactement : la Métropole de Lyon est une collectivité pour
 * l'un, une métropole pour l'autre ; un conseiller d'Alsace siège au département
 * pour l'un, dans une assemblée territoriale pour l'autre.
 */
const COMPARABLES: Partial<Record<FamilleMandat, FamilleMandat[]>> = {
  departement: ['departement', 'collectivite'],
  collectivite: ['collectivite', 'intercommunalite', 'departement'],
};

export interface MandatLocalSenat {
  famille: FamilleMandat;
  role: RoleMandat;
  lieu: string;
  enCours: boolean;
}

/** Mandats locaux par matricule. Les « autres fonctions » (associations, syndicats) n'en sont pas. */
export function lireMandatsLocauxSenat(lignes: readonly Record<string, string>[]): Map<string, MandatLocalSenat[]> {
  const parMatricule = new Map<string, MandatLocalSenat[]>();
  for (const l of lignes) {
    const famille = FAMILLES[(l['Type de mandat'] ?? '').trim()];
    const matricule = (l['Matricule'] ?? '').trim();
    if (!famille || !matricule) continue;
    const mandat: MandatLocalSenat = {
      famille,
      role: lireRole(l['Fonction'] ?? ''),
      lieu: (l['Organisme'] ?? '').trim(),
      enCours: /^oui$/i.test((l['Mandat en cours'] ?? '').trim()),
    };
    const liste = parMatricule.get(matricule);
    if (liste) liste.push(mandat);
    else parMatricule.set(matricule, [mandat]);
  }
  return parMatricule;
}

/** Télécharge et lit le fichier du jour ; échoue s'il est tronqué ou s'il a changé de forme. */
export async function chargerMandatsLocauxSenat(): Promise<Map<string, MandatLocalSenat[]>> {
  const lignes = await fetchCsvRows(FICHIER_MANDATS_LOCAUX_SENAT);
  const enCours = lignes.filter((l) => /^oui$/i.test((l['Mandat en cours'] ?? '').trim())).length;
  if (lignes.length < LIGNES_MIN || enCours === 0) {
    throw new Error(`${FICHIER_MANDATS_LOCAUX_SENAT} : ${lignes.length} lignes, ${enCours} mandats en cours, fichier tronqué ou de forme inconnue`);
  }
  return lireMandatsLocauxSenat(lignes);
}

/** 'termine_senat' : le Sénat dit ce mandat fini. 'non_confirme_senat' : fonction exécutive que le Sénat ne connaît pas. */
export type EcartSenat = 'termine_senat' | 'non_confirme_senat';

/**
 * Ce que le Sénat oppose à un mandat du répertoire, pour un sénateur en
 * exercice. `null` : rien, le mandat peut être publié.
 *
 * Une fonction exécutive locale est interdite de cumul avec un siège au Sénat :
 * elle doit être confirmée par lui. Un simple siège dans un conseil est permis :
 * il suffit que le Sénat ne le dise pas terminé.
 */
export function ecartAvecSenat(
  mandat: Pick<ExerciceMandat, 'famille' | 'role' | 'lieu'>,
  duSenat: readonly MandatLocalSenat[]
): EcartSenat | null {
  if (mandat.famille === 'europe' || mandat.famille === 'francais_etranger') return null;
  const familles = COMPARABLES[mandat.famille] ?? [mandat.famille];
  // Le nom n'est comparable que pour une commune : « CC Castillon/Pujols » est
  // la « communauté de communes Castillon-Pujols » du Sénat.
  const memeLieu = (m: MandatLocalSenat) =>
    mandat.famille !== 'commune' || normaliserIdentite(m.lieu) === normaliserIdentite(mandat.lieu ?? '');
  const siens = duSenat.filter((m) => familles.includes(m.famille) && memeLieu(m));

  if (estFonctionExecutive(mandat)) {
    const memeRole = siens.filter((m) => m.role === mandat.role);
    if (memeRole.some((m) => m.enCours)) return null;
    return memeRole.length > 0 ? 'termine_senat' : 'non_confirme_senat';
  }
  if (siens.length === 0 || siens.some((m) => m.enCours)) return null;
  return siens.some((m) => m.role === 'membre') ? 'termine_senat' : null;
}
