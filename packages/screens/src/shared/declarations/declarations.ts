import type { CleSectionInterets, DeclarationHatvp } from "@clair/data";
import { dateLongue } from "../gouvernements/gouvernements.ts";

/** Libellés des déclarations HATVP (reprise de `lib/declarations-hatvp.ts`, apps/web). */

export const METHODOLOGIE_DECLARATIONS = "/methodologie#declarations-hatvp";

/** Marque des champs que la HATVP ne publie pas (adresses, noms des proches…). */
export const MARQUE_NON_PUBLIE = "[Données non publiées]";

/** Les sections d'une déclaration d'intérêts, dans l'ordre du formulaire. */
export const SECTIONS_INTERETS: readonly CleSectionInterets[] = [
  "activitesProfessionnelles",
  "activitesConsultant",
  "organesDirigeants",
  "participationsFinancieres",
  "activitesConjoint",
  "fonctionsBenevoles",
  "mandatsElectifs",
  "collaborateurs",
  "observations",
];

/** Les champs d'une section : le premier fait le titre d'un élément. */
export type ChampsSection = readonly [
  readonly [string, string],
  ...ReadonlyArray<readonly [string, string]>,
];

/** Titre de chaque section, comme le formulaire de la HATVP les nomme, et les champs dans l'ordre d'affichage. */
export const SECTIONS: Record<
  CleSectionInterets,
  { titre: string; titreGouvernement?: string; champs: ChampsSection }
> = {
  activitesProfessionnelles: {
    titre: "Activités professionnelles des cinq dernières années",
    champs: [
      ["description", "Activité"],
      ["employeur", "Employeur"],
      ["debut", "Début"],
      ["fin", "Fin"],
    ],
  },
  activitesConsultant: {
    titre: "Activités de consultant des cinq dernières années",
    champs: [
      ["description", "Activité"],
      ["employeur", "Client ou employeur"],
      ["debut", "Début"],
      ["fin", "Fin"],
    ],
  },
  organesDirigeants: {
    titre: "Participations aux organes dirigeants d’un organisme public ou privé ou d’une société",
    champs: [
      ["societe", "Organisme ou société"],
      ["activite", "Fonction"],
      ["debut", "Début"],
      ["fin", "Fin"],
    ],
  },
  participationsFinancieres: {
    titre: "Participations financières directes dans le capital d’une société",
    champs: [
      ["societe", "Société"],
      ["evaluation", "Évaluation"],
      ["capitalDetenu", "Capital détenu"],
      ["nombreParts", "Nombre de parts"],
      ["conseil", "Fonction de conseil"],
      ["organisationConseil", "Organisme conseillé"],
    ],
  },
  activitesConjoint: {
    titre: "Activités professionnelles du conjoint, partenaire de Pacs ou concubin",
    champs: [
      ["activite", "Activité"],
      ["employeur", "Employeur"],
    ],
  },
  fonctionsBenevoles: {
    titre: "Fonctions bénévoles susceptibles de faire naître un conflit d’intérêts",
    champs: [
      ["structure", "Structure"],
      ["activite", "Activité"],
    ],
  },
  mandatsElectifs: {
    titre: "Fonctions et mandats électifs",
    champs: [
      ["mandat", "Mandat"],
      ["debut", "Début"],
      ["fin", "Fin"],
    ],
  },
  collaborateurs: {
    titre: "Collaborateurs parlementaires et leurs autres activités",
    titreGouvernement: "Collaborateurs et leurs autres activités",
    champs: [
      ["nom", "Collaborateur"],
      ["employeur", "Autre employeur"],
      ["activite", "Activité"],
    ],
  },
  observations: {
    titre: "Observations",
    champs: [["contenu", "Observation"]],
  },
};

/** Où en est la déclaration, en une phrase. */
export function etatDeclaration(
  d: Pick<DeclarationHatvp, "publication" | "dateDepot" | "datePublication" | "statut">,
): string {
  const depot = d.dateDepot ? dateLongue(d.dateDepot) : null;
  const deposee = depot ? `Déposée le ${depot}` : "Déposée";
  switch (d.publication) {
    case "publiee":
      return d.datePublication ? `Publiée le ${dateLongue(d.datePublication)}` : "Publiée";
    case "prefecture":
      return `${deposee} · consultable en préfecture`;
    case "prefecture_a_venir":
      return `${deposee} · bientôt consultable en préfecture`;
    case "a_venir":
      return `${deposee} · publication à venir`;
    case "en_cours":
      return "En cours d’examen par la HATVP";
    default:
      return d.statut || deposee;
  }
}

/** Une déclaration modificative (`diam`, `dim`, `dspm`) : complète, elle remplace la précédente. */
export const estModification = (typeDocument: string): boolean =>
  ["diam", "dim", "dspm"].includes(typeDocument);

/** Le lieu de la fonction, sans genre, pour distinguer les versions d'une personne qui en déclare plusieurs. */
export const LIEU_FONCTION: Record<string, string> = {
  depute: "Assemblée",
  senateur: "Sénat",
  gouvernement: "Gouvernement",
};

export const LIBELLE_FONCTION: Record<string, string> = {
  depute: "Député",
  senateur: "Sénateur",
  gouvernement: "Membre du Gouvernement",
};
