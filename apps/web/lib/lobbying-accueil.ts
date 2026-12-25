import type { ActeurCite, AmendementCite, PassageEnContexte, RelationSource, SourceCitee } from './origine-texte';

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

/** Une organisation que des amendements citent, inscrite au répertoire ou non. */
export interface OrganisationLaPlusCitee {
  slug: string;
  nom: string;
  lobbyisteId: string | null;
  amendements: number;
  /** Du plus fréquent au moins fréquent. */
  groupes: string[];
}

/** D'où viennent les amendements d'un dossier, ou des dossiers d'un sujet. */
export interface OrigineDesTextes {
  amendementsCitants: number;
  adoptes: number;
  amendementsConcordants: number;
  organisationsCount: number;
  organisations: OrganisationLaPlusCitee[];
  passagesCount: number;
  passages: PassageCommun[];
}

/** Le texte dont on lit la liste : un dossier, ou un sujet et tous ses dossiers. */
export interface TexteDemande {
  dossier?: DossierCite;
  sujet?: { slug: string; label: string };
}

export interface AccueilLobbying {
  organisations: OrganisationLaPlusCitee[];
  passages: PassageCommun[];
  citations: CitationRecente[];
  dossiers: Array<DossierCite & { chambre: string; amendements: number; organisations: number }>;
}

/** Une organisation citée, telle que la sert `/lobbying/acteurs/{slug}`. */
export interface ActeurNonInscrit {
  slug: string;
  nom: string;
  /** Sa fiche, si elle est au répertoire. */
  lobbyisteId: string | null;
  amendementsCount: number;
  groupes: Array<{ groupe: string; chambre: string; amendements: number }>;
  repertoireLuLe: string | null;
}

export interface AmendementEtSources {
  amendement: AmendementCite;
  sources: SourceCitee[];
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
