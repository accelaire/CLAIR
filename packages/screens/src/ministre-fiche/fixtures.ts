import type {
  BilanPoste,
  MembreGouvernement,
  MembreGouvernementDetailReponse,
  ProjetLoi,
  QuestionsDuMembre,
  ReponseDeclarations,
} from "@clair/data";
import { applicationMembreExemple } from "../shared/application-lois/fixtures.ts";
import { auditionsFixture } from "../shared/auditions/fixtures.ts";
import { comptesExemple, questionsExemple } from "../shared/comparaison/fixtures.ts";

/** Données FICTIVES : personne, postes, textes et chiffres inventés. */

const projet = (numero: number, role: string): ProjetLoi & { role: string } => ({
  dossier: { uid: `DLR-FICTIF-${numero}`, titre: `Projet de loi fictif n° ${numero}` },
  nature: "ordinaire",
  stade: numero === 1 ? "promulgue" : "examine",
  chambreDepot: "assemblee",
  dateDepot: "2024-03-05",
  loi: null,
  role,
});

export const bilanExemple = (champs: Partial<BilanPoste> = {}): BilanPoste => ({
  textes: {
    chefDeFile: comptesExemple(6, 2),
    cosignataire: 1,
    liste: [projet(1, "chef_de_file"), projet(2, "cosignataire")],
    couverture: { etat: "complete", perimetre: null },
  },
  reponses: { assemblee: 50, senat: 38 },
  premierMinistre: null,
  ...champs,
});

const posteExemple = (
  champs: Partial<MembreGouvernement["postes"][number]>,
): MembreGouvernement["postes"][number] => ({
  uid: "PM-3",
  qualite: "Ministre",
  intitule: "Ministre des jardins partagés",
  intituleCourt: "Jardins",
  dateDebut: "2025-09-10",
  dateFin: null,
  gouvernement: { uid: "PO-G3", slug: "fictif-ii", nom: "Fictif II" },
  rangProtocolaire: 3,
  domaine: "ecologie",
  bilan: bilanExemple(),
  ...champs,
});

/** Ministre en fonction, reconduite d'un gouvernement à l'autre, ancienne Première ministre. */
export const ministreExemple: MembreGouvernement = {
  slug: "camille-exemple",
  acteurUid: "PA-FICTIF-1",
  civilite: "Mme",
  prenom: "Camille",
  nom: "Exemple",
  parlementaire: null,
  dateNaissance: "1960-04-12",
  presidences: [],
  postes: [
    posteExemple({}),
    posteExemple({
      uid: "PM-2",
      dateDebut: "2024-01-09",
      dateFin: "2025-09-09",
      gouvernement: { uid: "PO-G2", slug: "fictif-i", nom: "Fictif I" },
      bilan: bilanExemple({ textes: null }),
    }),
    posteExemple({
      uid: "PM-1",
      qualite: "Première ministre",
      intitule: "Première ministre",
      intituleCourt: "Première ministre",
      rangProtocolaire: 1,
      domaine: null,
      dateDebut: "2010-05-17",
      dateFin: "2012-05-10",
      gouvernement: { uid: "PO-G1", slug: "imaginaire", nom: "Imaginaire" },
      bilan: bilanExemple({
        textes: null,
        premierMinistre: {
          engagements: 1,
          motions: 1,
          motionsAdoptees: 0,
          listeEngagements: [
            {
              date: "2011-02-10",
              dossier: { uid: "DLR-FICTIF-9", titre: "Budget fictif" },
              texte: null,
            },
          ],
          listeMotions: [
            {
              date: "2011-02-14",
              alinea: 3,
              premierSignataire: "Dominique Modèle",
              pour: 210,
              majoriteRequise: 289,
              adoptee: false,
              scrutin: { numero: 12, chambre: "assemblee", session: "2010" },
              engagementDossierUid: "DLR-FICTIF-9",
            },
          ],
        },
      }),
    }),
    posteExemple({
      uid: "PM-0",
      qualite: "Secrétaire d’État",
      intitule: "Secrétaire d’État aux fanfares",
      intituleCourt: "Fanfares",
      domaine: "culture",
      dateDebut: "1974-05-28",
      dateFin: "1976-08-25",
      gouvernement: null,
      bilan: null,
    }),
  ],
};

export const ministreFixture: MembreGouvernementDetailReponse = {
  data: ministreExemple,
  source: { nom: "source fictive", url: "https://example.org/source" },
  sourceHistorique: { nom: "relevé fictif", url: "https://example.org/historique" },
};

export const questionsMinistreFixture: QuestionsDuMembre = {
  data: {
    membre: ministreExemple,
    total: questionsExemple(),
    postes: ministreExemple.postes.map((p) => ({
      ...p,
      gouvernement: p.gouvernement ? { slug: p.gouvernement.slug, nom: p.gouvernement.nom } : null,
      questions: p.uid === "PM-3" ? questionsExemple() : null,
    })),
  },
  dateCalcul: "2026-11-01",
  source: { nom: "source fictive", url: "https://example.org/source" },
};

export const declarationsMinistreFixture: ReponseDeclarations = {
  data: {
    declarations: [
      {
        id: "HATVP-FICTIF-1",
        typeDocument: "diam",
        libelle: "Déclaration d’intérêts fictive",
        typeMandat: "gouvernement",
        qualite: "Ministre des jardins partagés",
        dateDepot: "2025-11-02",
        datePublication: "2025-12-10",
        publication: "publiee",
        statut: "publiee",
        document: "https://example.org/declaration.pdf",
        urlDossier: "https://example.org/dossier",
        contenuDisponible: false,
        contenu: null,
      },
    ],
  },
  source: {
    nom: "HATVP (exemple)",
    url: "https://example.org/hatvp",
    licence: "Licence Ouverte 2.0",
    miseAJour: "2026-11-01",
  },
};

const CHEMIN = "/gouvernements/membres/camille-exemple";

/** Réponses de l'API pour la page entière. */
export const routesMinistre = {
  [CHEMIN]: ministreFixture,
  [`${CHEMIN}/questions`]: questionsMinistreFixture,
  [`${CHEMIN}/application-lois`]: applicationMembreExemple,
  [`${CHEMIN}/declarations`]: declarationsMinistreFixture,
  [`${CHEMIN}/auditions`]: auditionsFixture,
  "/questions": {
    data: [],
    parNature: { ecrite: 0, orale: 0, gouvernement: 0 },
    meta: { total: 0, page: 1, limit: 20, totalPages: 0, hasNext: false, hasPrev: false },
    source: ministreFixture.source,
  },
};
