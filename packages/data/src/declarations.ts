/**
 * Déclarations à la Haute Autorité pour la transparence de la vie publique (HATVP), écrites d'après
 * le module `declarations-hatvp` de l'API : la liste accompagne la fiche d'un élu ou d'un membre du
 * Gouvernement, le contenu vient de `/:slug/declarations?contenu=dernier|tous`.
 */

export type PublicationDeclaration =
  "publiee" | "prefecture" | "a_venir" | "prefecture_a_venir" | "en_cours" | "autre";

export type RemunerationDeclaree = {
  brutNet: string | null;
  montants: Array<{ annee: string; montant: string | null }>;
  texte: string | null;
};

export type ElementDeclare = {
  /** Champs du formulaire, tels que saisis ; une date en `MM/AAAA`. */
  champs: Record<string, string | null>;
  remuneration: RemunerationDeclaree | null;
  /** L'activité est-elle conservée pendant le mandat ? Null si non dit. */
  conservee: boolean | null;
  commentaire: string | null;
};

export type SectionDeclaree = { neant: boolean; elements: ElementDeclare[] };

export type CleSectionInterets =
  | "activitesProfessionnelles"
  | "activitesConsultant"
  | "organesDirigeants"
  | "participationsFinancieres"
  | "activitesConjoint"
  | "fonctionsBenevoles"
  | "mandatsElectifs"
  | "collaborateurs"
  | "observations";

export type ContenuInterets = {
  version: 1;
  sections: Partial<Record<CleSectionInterets, SectionDeclaree>>;
};

export type DeclarationHatvp = {
  id: string;
  /** `di`, `dia`, `dim`, `diam`, `dsp`, `dspm`, `dspfm`. */
  typeDocument: string;
  libelle: string;
  /** Fonction déclarée : `depute`, `senateur`, `gouvernement`. */
  typeMandat: string;
  /** Fonction telle que la HATVP l'écrit. */
  qualite: string | null;
  dateDepot: string | null;
  datePublication: string | null;
  publication: PublicationDeclaration;
  statut: string;
  /** Document officiel ; null s'il n'est pas publié. */
  document: string | null;
  /** Page de la personne sur hatvp.fr. */
  urlDossier: string;
  contenuDisponible: boolean;
  /** Présent dans les réponses de `/declarations` ; null : non chargé ou sans contenu. */
  contenu?: ContenuInterets | null;
};

export type ReponseDeclarations = {
  data: { declarations: DeclarationHatvp[] };
  source: { nom: string; url: string; licence: string; miseAJour: string | null };
};
