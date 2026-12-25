import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../test-utils.tsx";
import {
  locauxExemple,
  mandatsExemple,
  mandatUnique,
  postesExemple,
} from "../timeline-fixtures.ts";
import { MandatsTimeline } from "./MandatsTimeline.tsx";

describe("MandatsTimeline", () => {
  it("liste les mandats du plus récent au plus ancien et nomme la fonction quand les chambres changent", () => {
    const { getByRole } = renderWithProviders(
      <MandatsTimeline mandats={mandatsExemple} sexe="F" />,
    );
    const liste = getByRole("list", { name: "Mandats" });
    const mandats = liste.querySelectorAll(":scope > li");
    expect(mandats).toHaveLength(2);
    expect(mandats[0]).toHaveTextContent("Sénatrice · Mandature 2023");
    expect(mandats[0]).toHaveTextContent("en cours");
    expect(mandats[1]).toHaveTextContent("Députée · XVIe législature");
    expect(mandats[1]).toHaveTextContent("juin 2022 →à sept. 2023");
  });

  it("donne le groupe d'époque en texte, avec son sigle", () => {
    const { getByRole, getByText } = renderWithProviders(
      <MandatsTimeline mandats={mandatsExemple} />,
    );
    expect(getByRole("link", { name: /UC \(Union centriste\)/ })).toHaveAttribute(
      "href",
      "#groupe",
    );
    expect(getByText(/\(Démocrate \(MoDem et indépendants\)\)/)).toBeInTheDocument();
  });

  it("montre les fonctions en cours et replie les anciennes", async () => {
    const { getByRole, queryByText } = renderWithProviders(
      <MandatsTimeline mandats={mandatsExemple} />,
    );
    expect(getByRole("list", { name: "Fonctions en cours" })).toHaveTextContent(
      "Commission des affaires sociales",
    );
    expect(queryByText("Mission d'information sur les mobilités")).not.toBeVisible();
    const bouton = getByRole("button", { name: "Anciennes fonctions (1)" });
    await userEvent.click(bouton);
    expect(bouton).toHaveAttribute("aria-expanded", "true");
    expect(queryByText("Mission d'information sur les mobilités")).toBeVisible();
  });

  it("montre quatre fonctions en cours, puis les autres à la demande", async () => {
    const [mandat] = mandatUnique;
    if (!mandat) throw new Error("fixture sans mandat");
    const fonctions = Array.from({ length: 6 }, (_, rang) => ({
      id: `f${rang}`,
      organe: `Organe fictif ${rang}`,
      dateDebut: "2024-07-08",
    }));
    const { getByRole, queryByText } = renderWithProviders(
      <MandatsTimeline mandats={[{ ...mandat, dateFin: null, fonctions }]} />,
    );
    expect(queryByText("Organe fictif 3")).toBeInTheDocument();
    expect(queryByText("Organe fictif 4")).toBeNull();
    await userEvent.click(getByRole("button", { name: "Voir 2 de plus" }));
    expect(queryByText("Organe fictif 5")).toBeInTheDocument();
    expect(getByRole("button", { name: "Réduire" })).toHaveAttribute("aria-expanded", "true");
  });

  it("n'indique pas la fonction pour une seule chambre", () => {
    const { getByRole } = renderWithProviders(<MandatsTimeline mandats={mandatUnique} />);
    expect(getByRole("list", { name: "Mandats" })).not.toHaveTextContent("Député ·");
  });

  it("insère les postes au Gouvernement à leur date, avec leur nature en texte", () => {
    const { getByRole } = renderWithProviders(
      <MandatsTimeline mandats={mandatsExemple} postes={postesExemple} sexe="F" />,
    );
    const entrees = getByRole("list", { name: "Mandats" }).querySelectorAll(":scope > li");
    expect(entrees).toHaveLength(4);
    expect(entrees[0]).toHaveTextContent("Sénatrice · Mandature 2023");
    expect(entrees[1]).toHaveTextContent("Députée · XVIe législature");
    expect(entrees[2]).toHaveTextContent("Ministre déléguée · Exemples numériques");
    expect(entrees[2]).toHaveTextContent("Gouvernement");
    expect(entrees[2]).toHaveTextContent("juil. 2020 →à mai 2022");
    expect(entrees[2]).toHaveTextContent("2 textes portés, dont 1 promulgué");
    expect(entrees[2]).toHaveAttribute("data-poste", "gouvernement");
    expect(entrees[3]).toHaveTextContent("Secrétaire d'État · Modèles");
    expect(entrees[3]).toHaveTextContent("Gouvernement Exemple I");
    expect(getByRole("link", { name: "Gouvernement Exemple II" })).toHaveAttribute(
      "href",
      "#gouvernement",
    );
  });

  it("dit la présidence de la République et un poste en cours", () => {
    const { getByRole } = renderWithProviders(
      <MandatsTimeline
        mandats={[]}
        postes={[
          {
            id: "pr",
            nature: "presidence",
            libelle: "Président de la République",
            dateDebut: "2030-05-14",
          },
        ]}
      />,
    );
    const entree = getByRole("listitem");
    expect(entree).toHaveTextContent("Présidence de la République");
    expect(entree).toHaveTextContent("en cours");
    expect(entree).toHaveTextContent("mai 2030 →à en cours");
  });

  it("lie chaque gouvernement d'un poste reconduit", () => {
    const { getByRole, queryByRole } = renderWithProviders(
      <MandatsTimeline
        mandats={[]}
        postes={[
          {
            id: "pm",
            libelle: "Ministre · Exemples",
            dateDebut: "2030-05-14",
            gouvernements: [{ nom: "A", href: "#a" }, { nom: "B" }, { nom: "C", href: "#c" }],
          },
        ]}
      />,
    );
    expect(getByRole("listitem")).toHaveTextContent("Gouvernements A, B et C");
    expect(getByRole("link", { name: "A" })).toHaveAttribute("href", "#a");
    expect(getByRole("link", { name: "C" })).toHaveAttribute("href", "#c");
    expect(queryByRole("link", { name: "B" })).toBeNull();
  });

  it("insère les mandats locaux à leur date et nomme alors la fonction parlementaire", () => {
    const { getByRole } = renderWithProviders(
      <MandatsTimeline mandats={mandatUnique} locaux={locauxExemple} sexe="F" />,
    );
    const entrees = getByRole("list", { name: "Mandats" }).querySelectorAll(":scope > li");
    expect(entrees).toHaveLength(3);
    // Sans date connue : en tête, sans période.
    expect(entrees[0]).toHaveTextContent("Conseillère régionaleen coursRégion Exemple");
    expect(entrees[1]).toHaveTextContent("Maire d'Exemple-sur-Mermars 2026 →à en cours");
    expect(entrees[2]).toHaveTextContent(/^(Députée|Sénatrice) · /);
  });

  it("garde sous la frise les fonctions sans mandat", () => {
    const { getByRole, queryByText } = renderWithProviders(
      <MandatsTimeline
        mandats={[]}
        fonctions={[{ id: "f", qualite: null, organe: "Mission exemple", dateDebut: "2025-01-10" }]}
      />,
    );
    expect(getByRole("list", { name: "Fonctions en cours" })).toHaveTextContent("Mission exemple");
    expect(queryByText("Aucun mandat connu")).toBeNull();
  });

  it("affiche un état vide sans mandat", () => {
    const { getByText } = renderWithProviders(<MandatsTimeline mandats={[]} />);
    expect(getByText("Aucun mandat connu")).toBeInTheDocument();
  });

  it("colore le groupe d'époque comme GroupeBadge, même au format « r,g,b » de l'API", () => {
    const [premier] = mandatsExemple;
    if (!premier?.groupe) throw new Error("fixture sans groupe");
    const { getByRole } = renderWithProviders(
      <MandatsTimeline
        mandats={[{ ...premier, groupe: { ...premier.groupe, couleur: "204,36,67" } }]}
      />,
    );
    const item = getByRole("list", { name: "Mandats" }).querySelector("li");
    expect(item?.getAttribute("style")).toContain("--groupe-couleur: rgb(204, 36, 67)");
  });
});
