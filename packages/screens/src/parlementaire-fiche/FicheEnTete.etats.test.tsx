import type { FonctionGouvernementale, ParlementaireDetail } from "@clair/data";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { applicationMembreExemple } from "../shared/application-lois/fixtures.ts";
import { questionsDuMembre } from "../shared/questions/fixtures.ts";
import { renderScreen } from "../test-utils.tsx";
import { FicheEnTete } from "./FicheEnTete.tsx";
import { FicheResumeIA } from "./FicheResumeIA.tsx";
import { ficheExemple, mandatsLocauxExemple } from "./fixtures.ts";
import { TitresFiche } from "./TitresFiche.tsx";

// Variantes FICTIVES de la fiche d'exemple.
const senateur: ParlementaireDetail = {
  ...ficheExemple,
  chambre: "senat",
  sexe: "M",
  actif: false,
  serie: "2",
  circonscription: {
    id: "c",
    departement: "99",
    numero: 0,
    nom: "Exemple-sur-Mer",
    type: "senatoriale",
  },
  profession: "",
  lieuNaissance: null,
  commissionPermanente: "Commission des exemples",
  email: null,
  twitter: "@alexfictif",
  facebook: "https://facebook.example/alex",
  siteWeb: "https://alex.example",
};

/** Poste FICTIF en cours. */
const posteExemple: FonctionGouvernementale = {
  type: "poste_ministeriel",
  uid: "PM-FICTIF",
  qualite: "Ministre",
  intitule: "Ministère des exemples",
  intituleCourt: "Exemples",
  dateDebut: "2025-10-05",
  dateFin: null,
  gouvernement: { uid: "PO-G", slug: "fictif-ii", nom: "Fictif II" },
  membreSlug: "camille-exemple",
  bilan: null,
};

describe("FicheEnTete", () => {
  it("présente un ancien sénateur, son dernier groupe, sa série et ses contacts", () => {
    renderScreen(<FicheEnTete fiche={senateur} chambre="senat" />);
    expect(screen.getByRole("heading", { level: 1, name: "Camille Exemple" })).toBeVisible();
    expect(screen.getByText("Mandat terminé · dernier groupe :")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Groupe Exemple" })).toHaveAttribute(
      "href",
      "/groupes/senat/exemple",
    );
    expect(screen.getByText("Exemple-sur-Mer")).toBeInTheDocument();
    expect(screen.getByText("Série 2")).toBeInTheDocument();
    expect(screen.getByText("1 janvier 1980")).toHaveTextContent("Né le 1 janvier 1980");
    expect(screen.getByText("Commission des exemples")).toBeInTheDocument();
    const contacts = within(screen.getByRole("list", { name: "Contacts" }));
    expect(contacts.queryByRole("link", { name: /Courriel/ })).toBeNull();
    expect(contacts.getByRole("link", { name: /X \(Twitter\)/ })).toHaveAttribute(
      "href",
      "https://x.com/alexfictif",
    );
    expect(contacts.getByRole("link", { name: /Facebook/ })).toBeInTheDocument();
    expect(contacts.getByRole("link", { name: /Site web/ })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Fil d'Ariane" })).toHaveTextContent(
      "Sénateurs/Camille Exemple",
    );
  });

  it("écrit la circonscription et omet détails, contacts et groupe absents", () => {
    renderScreen(
      <FicheEnTete
        fiche={{
          ...ficheExemple,
          circonscription: ficheExemple.circonscription
            ? { ...ficheExemple.circonscription, nom: "Exemple-Nord" }
            : null,
          groupe: null,
          profession: null,
          dateNaissance: null,
          email: null,
        }}
        chambre="assemblee"
      />,
    );
    expect(screen.getByText("Exemple-Nord (99)")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Contacts" })).toBeNull();
    expect(screen.queryByText(/Mandat terminé/)).toBeNull();
  });

  it("présente un membre du Gouvernement qui ne siège plus, sans groupe, avec sa photo", () => {
    const { container } = renderScreen(
      <FicheEnTete
        fiche={{
          ...ficheExemple,
          actif: false,
          groupe: null,
          photoUrl: "https://photos.example/camille.jpg",
          fonctionsGouvernementales: [posteExemple],
        }}
        chambre="assemblee"
      />,
    );
    expect(screen.getByText("Ancienne députée")).toBeInTheDocument();
    expect(screen.queryByText(/dernier groupe/)).toBeNull();
    // Photo décorative : le nom est le titre de la page.
    const photo = container.querySelector("header img");
    expect(photo).toHaveAttribute("src", "https://photos.example/camille.jpg");
    expect(photo).toHaveAttribute("alt", "");
  });

  it("n'a ni détail ni circonscription pour une fiche dépouillée", () => {
    renderScreen(
      <FicheEnTete
        fiche={{
          ...ficheExemple,
          circonscription: null,
          profession: null,
          dateNaissance: null,
          commissionPermanente: null,
          email: null,
        }}
        chambre="assemblee"
      />,
    );
    expect(screen.queryByText(/circonscription/)).toBeNull();
    expect(screen.queryByText(/Née le/)).toBeNull();
  });
});

describe("FicheEnTete, mandats locaux et sources", () => {
  it("nomme la mairie d'un ancien député et dit de quel mandat il est l'ancien", () => {
    renderScreen(
      <FicheEnTete
        fiche={{
          ...ficheExemple,
          actif: false,
          facebook: "camille.exemple",
          mandatsLocaux: mandatsLocauxExemple,
        }}
        chambre="assemblee"
      />,
    );
    expect(screen.getByRole("list", { name: "Fonctions en cours" })).toHaveTextContent(
      /^Maire d'Exemple-sur-Mer$/,
    );
    expect(screen.getByText("Ancienne députée · dernier groupe :")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Facebook/ })).toHaveAttribute(
      "href",
      "https://facebook.com/camille.exemple",
    );
    expect(screen.getByText(/^Sources/)).toHaveTextContent(
      "data.assemblee-nationale.fr (nouvelle fenêtre), Répertoire national des élus au 20 novembre 2026",
    );
    expect(screen.queryByRole("link", { name: "Méthodologie" })).toBeNull();
  });

  it("cite chaque source d'un membre du Gouvernement une fois", () => {
    renderScreen(
      <FicheEnTete
        fiche={{ ...ficheExemple, fonctionsGouvernementales: [posteExemple] }}
        chambre="assemblee"
        questionsRecues={questionsDuMembre}
        applicationLois={applicationMembreExemple}
      />,
    );
    const sources = screen.getByText(/^Sources/);
    expect(
      within(sources)
        .getAllByRole("link")
        .map((lien) => lien.textContent?.replace(" (nouvelle fenêtre)", "")),
    ).toEqual(["data.assemblee-nationale.fr", "data.senat.fr", "LexImpact", "Méthodologie"]);
  });

  it("ne cite pas LexImpact sans loi", () => {
    const { data } = applicationMembreExemple;
    renderScreen(
      <FicheEnTete
        fiche={{ ...ficheExemple, fonctionsGouvernementales: [posteExemple] }}
        chambre="assemblee"
        applicationLois={{
          ...applicationMembreExemple,
          data: { ...data, chefDeFile: null, cosignataire: null },
        }}
      />,
    );
    expect(screen.queryByRole("link", { name: /LexImpact/ })).toBeNull();
  });
});

describe("FicheResumeIA", () => {
  it("ne rend rien sans résumé", () => {
    const { container } = renderScreen(
      <FicheResumeIA
        resumeIA={null}
        parcoursIA="Parcours fictif"
        positionsClesIA={null}
        faitsNotablesIA={null}
        iaGeneratedAt={null}
      />,
    );
    expect(container.querySelector("section")).toBeNull();
  });

  it("présente tous les blocs, sans date de mise à jour", () => {
    renderScreen(
      <FicheResumeIA
        resumeIA="Résumé fictif"
        parcoursIA="Parcours fictif"
        positionsClesIA="Positions fictives"
        faitsNotablesIA="Faits fictifs"
        iaGeneratedAt={null}
      />,
    );
    expect(screen.getByText("Positions clés")).toBeInTheDocument();
    expect(screen.getByText("Faits fictifs")).toBeInTheDocument();
    expect(screen.queryByText(/Mise à jour le/)).toBeNull();
  });
});

describe("TitresFiche", () => {
  it("ne rend rien sans fonction en cours, même sans liste de fonctions", () => {
    const { container } = renderScreen(
      <TitresFiche
        fiche={{
          fonctionsGouvernementales: [],
          sexe: "F",
          mandats: [],
          chambre: "assemblee",
          actif: true,
        }}
      />,
    );
    expect(container.querySelector("ul")).toBeNull();
  });

  it("lie le gouvernement d'un poste en cours et date les fonctions", () => {
    renderScreen(
      <TitresFiche
        fiche={{
          sexe: "F",
          chambre: "assemblee",
          actif: true,
          mandats: [
            {
              id: "f",
              typeOrgane: "GP",
              institution: "Groupe Exemple",
              qualite: "Présidente",
              dateDebut: "2024-07-01T00:00:00.000Z",
              dateFin: null,
              commission: null,
            },
          ],
          fonctionsGouvernementales: [
            {
              type: "poste_ministeriel",
              uid: "p",
              qualite: "Ministre",
              intitule: "Ministère des exemples",
              intituleCourt: "Exemples",
              dateDebut: "2025-01-01",
              dateFin: null,
              gouvernement: { uid: "g", slug: "fictif", nom: "Fictif" },
            },
          ],
        }}
      />,
    );
    const titres = within(screen.getByRole("list", { name: "Fonctions en cours" }));
    expect(titres.getByText("Ministre · Exemples")).toBeInTheDocument();
    expect(titres.getByRole("link", { name: "Gouvernement Fictif" })).toHaveAttribute(
      "href",
      "/gouvernements/fictif",
    );
    expect(titres.getByText("Présidente du groupe Exemple")).toBeInTheDocument();
    expect(titres.getByText("depuis le 1 juillet 2024")).toBeInTheDocument();
  });
});
