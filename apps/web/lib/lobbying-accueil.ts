import type { ActeurCite, AmendementCite, PassageEnContexte, RelationSource, SourceCitee } from './origine-texte';
import { fetchFromApi } from './api-server';

/** Aussi souvent qu'une rectification doit disparaître du site. */
export const REVALIDATE_PREUVES_S = 300;

interface DossierCite {
  uid: string;
  titre: string | null;
  titreCourt: string | null;
}

export interface StatsLobbying {
  totalLobbyistes: number;
  totalActions: number;
  /** Absents tant que les preuves ne sont pas ouvertes au public. */
  amendementsCitants?: number;
  organisationsCitees?: number;
  amendementsConcordants?: number;
}

export interface AmendementDuPassage {
  uid: string;
  numero: string;
  chambre: string;
  sort: string | null;
  dateDepot: string | null;
  auteurLibelle: string | null;
  groupe: string | null;
  dossier: DossierCite | null;
}

export interface OrganisationCitee {
  id: string;
  nom: string;
  nomUsage: string | null;
}

export interface PassageCommun {
  fiche: string;
  theme: string | null;
  organisation: OrganisationCitee;
  aussi: OrganisationCitee[];
  champHatvp: 'objet' | 'observation';
  passageHatvp: PassageEnContexte;
  champAmendement: 'expose' | 'dispositif';
  passageAmendement: PassageEnContexte;
  datePublication: string;
  exerciceDebut: string;
  exerciceFin: string;
  enPropre: boolean;
  tiers: string[];
  tiersCount: number;
  retireeLe: string | null;
  groupesCount: number;
  amendements: AmendementDuPassage[];
}

export interface CitationRecente extends AmendementDuPassage {
  dossier: DossierCite;
  relation: RelationSource;
  phrase: string;
  acteur: ActeurCite;
}

export interface AccueilLobbying {
  passages: PassageCommun[];
  citations: CitationRecente[];
  dossiers: Array<DossierCite & { chambre: string; amendements: number; organisations: number }>;
}

export interface AmendementEtSources {
  amendement: AmendementCite;
  sources: SourceCitee[];
}

/** Les nombres du lobbying, ou `null` si les preuves ne sont pas ouvertes (ou l'API muette). */
export async function statsSiOuvert(): Promise<(StatsLobbying & { amendementsCitants: number }) | null> {
  const stats = (await fetchFromApi<{ data: StatsLobbying }>('/lobbying/stats', REVALIDATE_PREUVES_S))?.data;
  return stats && stats.amendementsCitants !== undefined ? { ...stats, amendementsCitants: stats.amendementsCitants } : null;
}

/** Ordre d'une énumération de dossiers : le plus présent d'abord. */
export function dossiersDuPassage(amendements: readonly AmendementDuPassage[]): DossierCite[] {
  const compte = new Map<string, { dossier: DossierCite; n: number }>();
  for (const { dossier } of amendements) {
    if (!dossier) continue;
    const vu = compte.get(dossier.uid);
    if (vu) vu.n++;
    else compte.set(dossier.uid, { dossier, n: 1 });
  }
  return [...compte.values()].sort((a, b) => b.n - a.n).map((c) => c.dossier);
}
