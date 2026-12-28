import type { MembreListe, MembresReponse } from "@clair/data";

/** Données FICTIVES : personnes, portefeuilles et dates inventés. */

const poste = (
  intituleCourt: string,
  domaine: string | null,
  gouvernement: { slug: string; nom: string } | null,
  dateDebut: string,
  dateFin: string | null,
): MembreListe["postes"][number] => ({
  qualite: "Ministre",
  intitule: `Ministre fictif : ${intituleCourt}`,
  intituleCourt,
  domaine,
  gouvernement,
  dateDebut,
  dateFin,
});

export const membreListeExemple = (champs: Partial<MembreListe> = {}): MembreListe => ({
  slug: "camille-exemple",
  acteurUid: "PA-FICTIF-1",
  civilite: "Mme",
  prenom: "Camille",
  nom: "Exemple",
  parlementaire: null,
  nbPostes: 2,
  enFonction: true,
  dateDebut: "2010-05-17",
  dateFin: null,
  postes: [
    poste("Jardins", "ecologie", { slug: "fictif-ii", nom: "Fictif II" }, "2025-09-10", null),
    poste(
      "Fanfares",
      "culture",
      { slug: "imaginaire", nom: "Imaginaire" },
      "2010-05-17",
      "2012-05-10",
    ),
  ],
  ...champs,
});

export const membresFixture: MembresReponse = {
  data: [
    membreListeExemple(),
    membreListeExemple({
      slug: "ines-fictive",
      acteurUid: "PA-FICTIF-2",
      prenom: "Inès",
      nom: "Fictive",
      parlementaire: { slug: "ines-fictive", chambre: "senat", photoUrl: null },
      enFonction: false,
      dateFin: "2025-09-09",
      postes: [
        poste(
          "Culture",
          "culture",
          { slug: "fictif-i", nom: "Fictif I" },
          "2024-01-09",
          "2025-09-09",
        ),
      ],
    }),
    membreListeExemple({
      slug: "dominique-modele",
      acteurUid: "HIST-PA-3",
      civilite: "M.",
      prenom: "Dominique",
      nom: "Modèle",
      enFonction: false,
      dateFin: "2012-05-10",
      postes: [poste("Écluses", null, null, "2010-05-17", "2012-05-10")],
    }),
  ],
  domaines: [
    { cle: "ecologie", libelle: "Écologie" },
    { cle: "culture", libelle: "Culture" },
  ],
  source: { nom: "source fictive", url: "https://example.org/source" },
  sourceHistorique: { nom: "relevé fictif", url: "https://example.org/historique" },
};

/** Assez de membres fictifs pour plusieurs pages de cartes. */
export const beaucoupDeMembres = (nombre: number): MembresReponse => ({
  ...membresFixture,
  data: Array.from({ length: nombre }, (_, i) =>
    membreListeExemple({ slug: `membre-${i + 1}`, nom: `Exemple ${i + 1}` }),
  ),
});
