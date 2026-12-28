import type { ContenuInterets, DeclarationHatvp, ReponseDeclarations } from "@clair/data";

/** Déclarations FICTIVES : employeurs, montants et sociétés inventés. */

export const contenuInterets: ContenuInterets = {
  version: 1,
  sections: {
    activitesProfessionnelles: {
      neant: false,
      elements: [
        {
          champs: {
            description: "Conseillère en exemples",
            employeur: "Société Fictive [Données non publiées]",
            debut: "01/2019",
            fin: null,
          },
          remuneration: {
            brutNet: "Net",
            montants: [
              { annee: "2023", montant: "44 571" },
              { annee: "2024", montant: "variable" },
              { annee: "2025", montant: null },
            ],
            texte: null,
          },
          conservee: false,
          commentaire: "Commentaire fictif du déclarant.",
        },
        {
          champs: { description: null, debut: null, fin: "03/2018" },
          remuneration: { brutNet: null, montants: [], texte: "Aucune" },
          conservee: true,
          commentaire: null,
        },
      ],
    },
    activitesConsultant: { neant: true, elements: [] },
    collaborateurs: { neant: true, elements: [] },
    observations: {
      neant: false,
      elements: [
        {
          champs: { contenu: "Observation fictive." },
          remuneration: null,
          conservee: null,
          commentaire: null,
        },
      ],
    },
  },
};

export const declaration = (patch: Partial<DeclarationHatvp> = {}): DeclarationHatvp => ({
  id: "declaration-1",
  typeDocument: "dia",
  libelle: "Déclaration d'intérêts et d'activités",
  typeMandat: "depute",
  qualite: null,
  dateDepot: "2024-09-10",
  datePublication: "2024-12-02",
  publication: "publiee",
  statut: "Livrée",
  document: "https://example.org/declaration-1.pdf",
  urlDossier: "https://example.org/fiche",
  contenuDisponible: true,
  contenu: contenuInterets,
  ...patch,
});

export const reponseDeclarations: ReponseDeclarations = {
  data: {
    declarations: [
      declaration(),
      declaration({
        id: "declaration-2",
        typeDocument: "diam",
        libelle: "Modification de la déclaration d'intérêts et d'activités",
        dateDepot: "2023-03-28",
        contenu: null,
      }),
      declaration({
        id: "declaration-3",
        typeDocument: "dsp",
        libelle: "Déclaration de situation patrimoniale",
        publication: "prefecture",
        document: null,
        contenuDisponible: false,
        contenu: null,
      }),
    ],
  },
  source: {
    nom: "HATVP",
    url: "https://example.org/open-data",
    licence: "Licence Ouverte",
    miseAJour: "2026-11-01",
  },
};
