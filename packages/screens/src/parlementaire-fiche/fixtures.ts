import type {
  ApiData,
  FonctionGouvernementale,
  MandatsLocauxElu,
  PageMeta,
  PageVotes,
  PageVotesParDossier,
  ParlementaireDetail,
} from "@clair/data";
import { statsQuestions } from "../shared/questions/fixtures.ts";

/** Données FICTIVES (« Camille Exemple ») : jamais présentées comme réelles. */

export const ficheExemple: ParlementaireDetail = {
  id: "id-camille-exemple",
  slug: "camille-exemple",
  chambre: "assemblee",
  nom: "Exemple",
  prenom: "Camille",
  sexe: "F",
  photoUrl: null,
  actif: true,
  profession: "Profession exemple",
  groupe: {
    id: "groupe-exemple",
    slug: "exemple",
    chambre: "assemblee",
    nom: "EXE",
    nomComplet: "Groupe Exemple",
    nomCourt: null,
    couleur: null,
    position: null,
    logoUrl: null,
    ordre: 0,
    actif: true,
    legislature: 17,
    statsMembresActifs: null,
    statsPresenceMoyenne: null,
    statsLoyauteMoyenne: null,
    statsCohesion: null,
    statsParticipation: null,
    statsCalculatedAt: null,
  },
  circonscription: {
    id: "circo-exemple",
    departement: "99",
    numero: 2,
    nom: "99 - Circonscription 2",
    type: "legislative",
  },
  serie: null,
  dateNaissance: "1980-01-01T00:00:00.000Z",
  lieuNaissance: "Exemple-sur-Mer",
  email: "camille.exemple@example.org",
  twitter: null,
  facebook: null,
  siteWeb: null,
  commissionPermanente: null,
  statsPresence: 50,
  statsPresenceSolennel: 90,
  statsLoyaute: 95,
  statsParticipation: 120,
  statsInterventions: 4,
  statsAmendements: 3,
  statsAmendementsAdoptes: 1,
  statsQuestions: 2,
  statsCalculatedAt: "2026-10-26T00:00:00.000Z",
  resumeIA: "Résumé fictif de l'activité de Camille Exemple.",
  parcoursIA: null,
  positionsClesIA: null,
  faitsNotablesIA: null,
  iaGeneratedAt: "2026-10-20T00:00:00.000Z",
  mandatsParlementaires: [
    {
      id: "mandat-17",
      chambre: "assemblee",
      legislature: 17,
      mandature: null,
      serie: null,
      dateDebut: "2024-07-08T00:00:00.000Z",
      dateFin: null,
      commissionPermanente: null,
      groupe: { slug: "exemple", nom: "EXE", couleur: null, legislature: 17 },
      circonscription: { nom: "99 - Circonscription 2", departement: "99", numero: 2 },
    },
  ],
  mandats: [
    {
      id: "fonction-1",
      typeOrgane: "COMPER",
      institution: null,
      qualite: "Membre",
      dateDebut: "2024-07-20T00:00:00.000Z",
      dateFin: null,
      commission: {
        slug: "commission-exemple",
        nom: "Commission des exemples",
        chambre: "assemblee",
      },
    },
  ],
  declarations: [
    {
      id: "declaration-1",
      typeDocument: "dia",
      libelle: "Déclaration d'intérêts et d'activités",
      typeMandat: "depute",
      qualite: null,
      datePublication: "2024-10-01T00:00:00.000Z",
      dateDepot: null,
      publication: "publiee",
      document: null,
      statut: "Livrée",
      contenuDisponible: false,
      urlDossier: "https://www.hatvp.fr/exemple",
    },
  ],
  stats: {
    presence: 50,
    presenceSolennel: 90,
    loyaute: 95,
    participation: 120,
    interventions: 4,
    amendements: { proposes: 3, adoptes: 1 },
    questions: 2,
  },
};

/** Mandats locaux d'une commune et d'une région inventées. */
export const mandatsLocauxExemple: MandatsLocauxElu = {
  source: {
    nom: "Répertoire fictif",
    url: "https://example.org/repertoire",
    licence: "Licence Ouverte",
  },
  mandats: [
    {
      id: "local-1",
      famille: "commune",
      role: "maire",
      libelle: "Maire d'Exemple-sur-Mer",
      lieu: "Exemple-sur-Mer",
      codeInsee: null,
      debutMandat: "2026-03-27",
      sourceDate: "2026-11-20",
    },
    {
      id: "local-2",
      famille: "region",
      role: "membre",
      libelle: "Conseillère régionale (Région Exemple)",
      lieu: "Région Exemple",
      codeInsee: null,
      debutMandat: "2025-07-02",
      sourceDate: "2026-12-16",
    },
  ],
};

/** Poste de ministre de la même élue, avec son bilan et ses questions reçues. */
export const posteExemple: FonctionGouvernementale = {
  type: "poste_ministeriel",
  uid: "PM-EXEMPLE",
  qualite: "Ministre",
  intitule: "Ministère des exemples",
  intituleCourt: "Exemples",
  domaine: "exemples",
  rangProtocolaire: 20,
  dateDebut: "2025-10-05",
  dateFin: null,
  gouvernement: { uid: "GOUV-EXEMPLE", slug: "exemple", nom: "Exemple" },
  membreSlug: "camille-exemple",
  bilan: {
    textes: {
      chefDeFile: {
        total: 3,
        portes: 2,
        parNature: {
          ordinaire: 2,
          ratification_ordonnance: 1,
          convention: 0,
          finances: 0,
          constitutionnelle: 0,
          organique: 0,
        },
        parStadePortes: { promulgue: 1, adopte: 0, examine: 1, depose: 0 },
      },
      cosignataire: 4,
    },
    reponses: { assemblee: 10, senat: 2 },
    premierMinistre: null,
  },
  questions: statsQuestions(),
};

/** La même élue, ministre et maire. */
export const ficheMinistre: ParlementaireDetail = {
  ...ficheExemple,
  mandatsLocaux: mandatsLocauxExemple,
  fonctionsGouvernementales: [posteExemple],
};

export const ficheReponse: ApiData<ParlementaireDetail> = { data: ficheExemple };

export const page = <T>(items: T[], totalPages = 1): PageMeta<T> => ({
  data: items,
  meta: { total: items.length, page: 1, limit: 20, totalPages, hasNext: totalPages > 1 },
});

export const votesExemple: PageVotes = page(
  [
    {
      id: "vote-1",
      position: "contre",
      groupePosition: "pour",
      scrutin: {
        id: "scrutin-1",
        numero: 42,
        chambre: "assemblee",
        session: "17",
        date: "2026-10-01T00:00:00.000Z",
        titre: "l'ensemble du projet de loi exemple",
        sort: "adopte",
        typeVote: "ordinaire",
        tags: ["santé", "budget"],
        importance: 1,
        nombrePour: 10,
        nombreContre: 5,
        nombreAbstention: 0,
      },
    },
  ],
  3,
);

const [voteExemple] = votesExemple.data;

/** Les mêmes votes, rangés par dossier (vue par défaut de l'onglet). */
export const votesParDossierExemple: PageVotesParDossier = {
  data: [
    {
      dossier: {
        uid: "dossier-exemple",
        titre: "Projet de loi exemple",
        titreCourt: "Loi exemple",
      },
      nbVotes: 1,
      positions: { pour: 0, contre: 1, abstention: 0, absent: 0 },
      dissidents: 1,
      parNature: { ensemble: 1, article: 0, amendement: 0, motion: 0, autre: 0 },
      dernierVote: "2026-10-01T00:00:00.000Z",
      ensemble: voteExemple ? [voteExemple] : [],
    },
  ],
  meta: {
    total: 1,
    totalVotes: 1,
    totalDossiers: 1,
    page: 1,
    limit: 20,
    totalPages: 1,
    hasNext: false,
  },
};
