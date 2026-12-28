import type { AuditionsDuMembre } from "@clair/data";

/** Données FICTIVES : personne, commissions et ordres du jour inventés. */
export const auditionsFixture: AuditionsDuMembre = {
  data: {
    membre: {
      slug: "camille-exemple",
      acteurUid: "PA-FICTIF-1",
      civilite: "Mme",
      prenom: "Camille",
      nom: "Exemple",
      parlementaire: null,
    },
    total: 3,
    auditions: [
      {
        reunion: {
          uid: "RUFICTIF1",
          type: "commission",
          dateDebut: "2026-03-03T23:30:00.000Z",
          dateFin: null,
          etat: "confirme",
          odjResume:
            "Audition de Dominique Modèle, présidence d'un organisme fictif | - audition de Camille Éxemple, ministre des jardins (données fictives)",
          chambre: "senat",
          organe: {
            slug: "commission-fictive-jardins",
            nom: "Commission fictive des jardins",
            nomCourt: "Jardins",
            chambre: "senat",
            type: "permanente",
          },
        },
        poste: { qualite: "Ministre", intitule: "Jardins partagés", intituleCourt: "Jardins" },
      },
      {
        reunion: {
          uid: "RUFICTIF2",
          type: "commission",
          dateDebut: "2026-02-10T09:00:00.000Z",
          dateFin: null,
          etat: "annule",
          odjResume: "Budget fictif des jardins",
          chambre: "assemblee",
          organe: null,
        },
        poste: { qualite: "Ministre", intitule: "Jardins partagés", intituleCourt: null },
      },
      {
        reunion: {
          uid: "RUFICTIF3",
          type: "commission",
          dateDebut: "2026-01-13T09:00:00.000Z",
          dateFin: null,
          etat: "confirme",
          odjResume: null,
          chambre: "assemblee",
          organe: null,
        },
        poste: { qualite: "Ministre", intitule: "Jardins partagés", intituleCourt: "Jardins" },
      },
    ],
  },
  depuis: "2025-01-07",
};
