import type { EtapePetition, PetitionDetail } from "@clair/data";
import { petitionExemple } from "../shared/petitions/fixtures.ts";

/** Pétitions FICTIVES de la fiche, pour les tests et les stories. */

const commission = { slug: "commission-exemple", nom: "Commission d'exemple" };

const etapes: EtapePetition[] = [
  {
    type: "examen",
    date: "2026-11-05T00:00:00.000Z",
    source: "agenda_an",
    rattachement: "numero",
    libelle: "Examen de la pétition n° 9001 (exemple).",
    reunion: {
      uid: "REUNIONEX1",
      dateDebut: "2026-11-05T09:00:00.000Z",
      etat: "confirme",
      commission,
    },
    dossier: null,
  },
  {
    type: "rapporteur",
    date: "2026-09-10T00:00:00.000Z",
    source: "agenda_an",
    rattachement: "titre_exact",
    libelle: "Nomination de Mme Camille Exemple, rapporteure (exemple).",
    reunion: {
      uid: "REUNIONEX2",
      dateDebut: "2026-09-10T09:00:00.000Z",
      etat: "confirme",
      commission,
    },
    dossier: null,
  },
  {
    type: "decision",
    date: "2026-07-02T00:00:00.000Z",
    source: "dossier_an",
    rattachement: "numero",
    libelle: "Décision d'examen (exemple).\n\nVoir https://example.org/decision",
    reunion: null,
    dossier: { uid: "DLEXEMPLE1", titre: "Pétition n° 9001 (exemple)" },
  },
  {
    type: "seuil_atteint",
    date: null,
    source: "plateforme",
    rattachement: "plateforme",
    libelle: "Seuil de 10 000 signatures atteint (exemple).",
    reunion: null,
    dossier: null,
  },
];

const releves = [
  ["2026-03-09", 120],
  ["2026-04-06", 3_400],
  ["2026-06-01", 9_800],
  ["2026-09-07", 11_200],
  ["2026-10-12", 12_345],
] as const;

export const petitionDetailExemple = (champs: Partial<PetitionDetail> = {}): PetitionDetail => ({
  ...petitionExemple(),
  texte: "Texte fictif : des bancs à l'ombre.\n\nIl ne reprend aucun propos réel.",
  texteIncomplet: false,
  legislature: 17,
  commissionSource: null,
  decision: null,
  decisionDate: null,
  updatedAt: "2026-10-19T06:00:00.000Z",
  etapes,
  releves: releves.map(([date, signatures]) => ({ date, signatures })),
  fichiers: { premierFichier: "2026-01-05", dernierFichier: "2026-10-19", sansCompteur: null },
  renvois: [{ type: "nom", cle: "Mme Camille Exemple", chemin: "/deputes/camille-exemple" }],
  textes: [
    {
      dossier: { uid: "DLEXEMPLE2", titre: "Projet de loi sur les jardins (exemple)" },
      sujet: { slug: "jardins-exemple", label: "Réforme des jardins (exemple)" },
      cite: null,
      designe: { extrait: "nous visons le projet de loi sur les jardins", provenance: "citation" },
    },
    {
      dossier: { uid: "DLEXEMPLE3", titre: "Proposition de loi sur les bancs (exemple)" },
      sujet: null,
      cite: "PPL n° 12 (exemple)",
      designe: null,
    },
  ],
  ...champs,
});

/** Sans compteur, sans étape ni texte visé ; champs récents de l'API absents. */
export const petitionMinimaleExemple = (champs: Partial<PetitionDetail> = {}): PetitionDetail => ({
  ...petitionDetailExemple(),
  chambre: "senat",
  numero: 902,
  titre: "Des jardins ouverts le soir (exemple)",
  signatures: null,
  collecte: "close",
  dateLimite: null,
  etape: null,
  etapeDate: null,
  typeSource: "Demande de mission de contrôle",
  legislature: null,
  commission: null,
  etapes: [],
  releves: [],
  fichiers: undefined,
  renvois: undefined,
  textes: undefined,
  ...champs,
});
