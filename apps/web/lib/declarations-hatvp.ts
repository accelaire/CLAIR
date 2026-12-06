// Déclarations HATVP (G4, #127) : types des réponses de l'API et libellés.
// Cf. apps/api/src/modules/declarations-hatvp et SPEC-DECLARATIONS-HATVP.

import { dateLongue } from './gouvernements';

export const METHODOLOGIE_DECLARATIONS = '/methodologie#declarations-hatvp';

/** Marque des champs que la HATVP ne publie pas (adresses, noms des proches…). */
export const MARQUE_NON_PUBLIE = '[Données non publiées]';

export type PublicationDeclaration = 'publiee' | 'prefecture' | 'a_venir' | 'prefecture_a_venir' | 'en_cours' | 'autre';

export interface Remuneration {
  brutNet: string | null;
  montants: Array<{ annee: string; montant: string | null }>;
  texte: string | null;
}

export interface ElementDeclare {
  champs: Record<string, string | null>;
  remuneration: Remuneration | null;
  conservee: boolean | null;
  commentaire: string | null;
}

export interface SectionDeclaree {
  neant: boolean;
  elements: ElementDeclare[];
}

export const SECTIONS_INTERETS = [
  'activitesProfessionnelles',
  'activitesConsultant',
  'organesDirigeants',
  'participationsFinancieres',
  'activitesConjoint',
  'fonctionsBenevoles',
  'mandatsElectifs',
  'collaborateurs',
  'observations',
] as const;
export type CleSection = (typeof SECTIONS_INTERETS)[number];

export interface ContenuInterets {
  version: 1;
  sections: Partial<Record<CleSection, SectionDeclaree>>;
}

export interface DeclarationHatvp {
  id: string;
  typeDocument: string;
  libelle: string;
  typeMandat: 'depute' | 'senateur' | 'gouvernement' | string;
  qualite: string | null;
  dateDepot: string | null;
  datePublication: string | null;
  publication: PublicationDeclaration;
  statut: string;
  document: string | null;
  urlDossier: string;
  contenuDisponible: boolean;
  /** Présent dans les réponses de `/declarations` (null : non chargé ou pas de contenu) */
  contenu?: ContenuInterets | null;
}

export interface ReponseDeclarations {
  data: { declarations: DeclarationHatvp[] };
  source: { nom: string; url: string; licence: string; miseAJour: string | null };
}

/** Titre de chaque section, comme le formulaire de la HATVP les nomme, et les champs dans l'ordre d'affichage. */
export const SECTIONS: Record<CleSection, { titre: string; titreGouvernement?: string; champs: Array<[string, string]> }> = {
  activitesProfessionnelles: {
    titre: 'Activités professionnelles des cinq dernières années',
    champs: [['description', 'Activité'], ['employeur', 'Employeur'], ['debut', 'Début'], ['fin', 'Fin']],
  },
  activitesConsultant: {
    titre: 'Activités de consultant des cinq dernières années',
    champs: [['description', 'Activité'], ['employeur', 'Client ou employeur'], ['debut', 'Début'], ['fin', 'Fin']],
  },
  organesDirigeants: {
    titre: 'Participations aux organes dirigeants d’un organisme public ou privé ou d’une société',
    champs: [['societe', 'Organisme ou société'], ['activite', 'Fonction'], ['debut', 'Début'], ['fin', 'Fin']],
  },
  participationsFinancieres: {
    titre: 'Participations financières directes dans le capital d’une société',
    champs: [
      ['societe', 'Société'], ['evaluation', 'Évaluation'], ['capitalDetenu', 'Capital détenu'],
      ['nombreParts', 'Nombre de parts'], ['conseil', 'Fonction de conseil'], ['organisationConseil', 'Organisme conseillé'],
    ],
  },
  activitesConjoint: {
    titre: 'Activités professionnelles du conjoint, partenaire de Pacs ou concubin',
    champs: [['activite', 'Activité'], ['employeur', 'Employeur']],
  },
  fonctionsBenevoles: {
    titre: 'Fonctions bénévoles susceptibles de faire naître un conflit d’intérêts',
    champs: [['structure', 'Structure'], ['activite', 'Activité']],
  },
  mandatsElectifs: {
    titre: 'Fonctions et mandats électifs',
    champs: [['mandat', 'Mandat'], ['debut', 'Début'], ['fin', 'Fin']],
  },
  collaborateurs: {
    titre: 'Collaborateurs parlementaires et leurs autres activités',
    titreGouvernement: 'Collaborateurs et leurs autres activités',
    champs: [['nom', 'Collaborateur'], ['employeur', 'Autre employeur'], ['activite', 'Activité']],
  },
  observations: {
    titre: 'Observations',
    champs: [['contenu', 'Observation']],
  },
};

/** Où en est la déclaration, en une phrase. */
export function etatDeclaration(d: Pick<DeclarationHatvp, 'publication' | 'dateDepot' | 'datePublication' | 'statut'>): string {
  const depot = d.dateDepot ? dateLongue(d.dateDepot) : null;
  const deposee = depot ? `Déposée le ${depot}` : 'Déposée';
  switch (d.publication) {
    case 'publiee':
      return d.datePublication ? `Publiée le ${dateLongue(d.datePublication)}` : 'Publiée';
    case 'prefecture':
      return `${deposee} · consultable en préfecture`;
    case 'prefecture_a_venir':
      return `${deposee} · bientôt consultable en préfecture`;
    case 'a_venir':
      return `${deposee} · publication à venir`;
    case 'en_cours':
      return 'En cours d’examen par la HATVP';
    default:
      return d.statut || deposee;
  }
}

export const estInterets = (typeDocument: string): boolean => ['dia', 'diam', 'di', 'dim'].includes(typeDocument);

/** Une déclaration modificative (`diam`, `dim`, `dspm`) : complète, elle remplace la précédente. */
export const estModification = (typeDocument: string): boolean => ['diam', 'dim', 'dspm'].includes(typeDocument);

/** Le lieu de la fonction, sans genre, pour distinguer les versions d'une personne qui en déclare plusieurs. */
export const LIEU_FONCTION: Record<string, string> = {
  depute: 'Assemblée',
  senateur: 'Sénat',
  gouvernement: 'Gouvernement',
};

export const LIBELLE_FONCTION: Record<string, string> = {
  depute: 'Député',
  senateur: 'Sénateur',
  gouvernement: 'Membre du Gouvernement',
};
