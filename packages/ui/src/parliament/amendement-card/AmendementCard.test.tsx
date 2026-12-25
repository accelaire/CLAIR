import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../test-utils.tsx";
import { amendementAdopte, amendementAvecRenvoi, sousAmendement } from "../fixtures.ts";
import { AmendementCard } from "./AmendementCard.tsx";
import { SortAmendement } from "./SortAmendement.tsx";
import { TexteAmendement } from "./TexteAmendement.tsx";

describe("AmendementCard", () => {
  it("affiche le numéro, le sort, l'article visé, l'auteur et son groupe", () => {
    const { getByRole, getByText } = renderWithProviders(
      <AmendementCard amendement={amendementAdopte} groupe={{ sigle: "ECO" }} />,
    );
    expect(getByRole("heading", { name: /^Amendement n°\s?42$/ })).toBeInTheDocument();
    expect(getByText("Adopté")).toHaveAttribute("data-tone", "succes");
    expect(getByText("Article 3, alinéa 2")).toBeInTheDocument();
    expect(getByText("Mme Camille Exemple")).toBeInTheDocument();
    expect(getByText("ECO")).toBeInTheDocument();
  });

  it("déplie le texte et l'exposé sommaire avec un seul bouton aria-expanded", async () => {
    const { getByRole } = renderWithProviders(<AmendementCard amendement={amendementAdopte} />);
    const bouton = getByRole("button", { name: "Lire en entier" });
    expect(bouton).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(bouton);
    expect(bouton).toHaveAttribute("aria-expanded", "true");
    expect(bouton).toHaveAccessibleName("Réduire");
  });

  it("place l'origine du texte entre le contenu et les liens", () => {
    const { getByText, getByRole } = renderWithProviders(
      <AmendementCard
        amendement={amendementAdopte}
        origine={<p>Origine d'exemple</p>}
        scrutins={[{ numero: 12, href: "#12" }]}
      />,
    );
    const origine = getByText("Origine d'exemple");
    const suit = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(getByText(/Exposé sommaire/).compareDocumentPosition(origine) & suit).toBeTruthy();
    expect(origine.compareDocumentPosition(getByRole("link")) & suit).toBeTruthy();
  });

  it("retire le HTML de la source", () => {
    const { container } = renderWithProviders(<AmendementCard amendement={amendementAdopte} />);
    expect(container.textContent).not.toContain("<p>");
  });

  it("lie à Légifrance les articles cités par le dispositif, en texte", () => {
    const { getByRole, container } = renderWithProviders(
      <AmendementCard amendement={amendementAvecRenvoi} />,
    );
    const lien = getByRole("link", { name: /l'article L\. 123-4 du code de l'exemple/ });
    expect(lien).toHaveAttribute(
      "href",
      "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000000000001/2026-01-12",
    );
    expect(lien).toHaveAttribute("target", "_blank");
    expect(lien).toHaveAccessibleName(/Légifrance, nouvel onglet/);
    expect(container.textContent).toContain("À l'article L. 123-4");
    expect(container.textContent).not.toContain("<p>");
  });

  it("coupe une longue liste d'auteurs à une ligne, et la montre entière une fois dépliée", async () => {
    const { getByRole, getByText } = renderWithProviders(
      <AmendementCard
        amendement={{
          ...amendementAdopte,
          auteurLibelle:
            "Mme Camille Exemple, M. Alex Fictif, Mme Claude Modèle et M. Dominique Test",
        }}
      />,
    );
    const auteurs = getByText(/Mme Camille Exemple.*M\. Dominique Test/);
    expect(auteurs).not.toHaveAttribute("data-ouvert");
    await userEvent.click(getByRole("button", { name: "Lire en entier" }));
    expect(auteurs).toHaveAttribute("data-ouvert");
  });

  it("mène à l'amendement parent d'un sous-amendement", () => {
    const { getByRole, getByText } = renderWithProviders(
      <AmendementCard amendement={sousAmendement} parentHref="/amendement-42" />,
    );
    expect(getByText(/^Sous-amendement à/)).toBeInTheDocument();
    expect(
      getByRole("link", { name: "l'amendement n° 42 de Mme Camille Exemple" }),
    ).toHaveAttribute("href", "/amendement-42");
    expect(getByText("Rejeté")).toBeInTheDocument();
  });

  it("mène aux scrutins et au dossier", () => {
    const { getByRole } = renderWithProviders(
      <AmendementCard
        amendement={amendementAdopte}
        scrutins={[{ numero: 1234, href: "/scrutin" }]}
        dossier={{ label: "Projet de loi d'exemple", href: "/dossier" }}
      />,
    );
    expect(getByRole("link", { name: "Voir le vote n°1234" })).toHaveAttribute("href", "/scrutin");
    expect(getByRole("link", { name: "Dossier : Projet de loi d'exemple" })).toHaveAttribute(
      "href",
      "/dossier",
    );
  });

  it("dans une liste, est lui-même l'élément de liste", () => {
    const { container } = renderWithProviders(
      <ul>
        <AmendementCard amendement={amendementAdopte} as="li" />
      </ul>,
    );
    const liste = container.querySelector("ul");
    expect(liste?.children).toHaveLength(1);
    expect(liste?.firstElementChild?.tagName).toBe("LI");
    expect(container.querySelectorAll("li li")).toHaveLength(0);
  });

  it("lie aussi les textes cités par l'exposé sommaire", () => {
    const exposeSommaire = "<p>Il applique l'article 4 du code de l'exemple.</p>";
    const cite = "article 4 du code de l'exemple";
    const debut = exposeSommaire.indexOf(cite);
    const { getByRole, container } = renderWithProviders(
      <AmendementCard
        amendement={{
          ...amendementAdopte,
          exposeSommaire,
          renvoisExpose: [
            {
              debut,
              fin: debut + cite.length,
              type: "article",
              article: "LEGIARTI000000000004",
              texte: "LEGITEXT000000000001",
              nature: "CODE",
              url: "https://example.org/legifrance/4",
            },
          ],
        }}
      />,
    );
    expect(getByRole("link", { name: /article 4 du code de l'exemple/ })).toHaveAttribute(
      "href",
      "https://example.org/legifrance/4",
    );
    expect(container.textContent).not.toContain("<p>");
  });

  it("nomme l'alinéa donné en numéro", () => {
    const { getByText } = renderWithProviders(
      <AmendementCard amendement={{ ...amendementAdopte, alinea: null, alineaNumero: 9 }} />,
    );
    expect(getByText("Article 3, alinéa 9")).toBeInTheDocument();
  });

  it("place la séance en bas de carte, après les liens", () => {
    const { getByText, getByRole } = renderWithProviders(
      <AmendementCard
        amendement={amendementAdopte}
        scrutins={[{ numero: 12, href: "#12" }]}
        seance={<p>Séance d'exemple</p>}
      />,
    );
    expect(
      getByRole("link").compareDocumentPosition(getByText("Séance d'exemple")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("SortAmendement", () => {
  it("garde le libellé de la source s'il se lit, sinon celui du site", () => {
    const { getByText } = renderWithProviders(
      <>
        <SortAmendement sort="Retiré avant séance (exemple)" />
        <SortAmendement sort="adopte" />
      </>,
    );
    expect(getByText("Retiré avant séance (exemple)")).toBeInTheDocument();
    expect(getByText("Adopté")).toHaveAttribute("data-tone", "succes");
  });

  it("ne montre rien sans sort", () => {
    const { container } = renderWithProviders(<SortAmendement sort="  " />);
    expect(container.querySelector("span")).toBeNull();
  });
});

describe("TexteAmendement", () => {
  it("brut : garde le texte sans en retirer de balise, et date la version liée", () => {
    const texte = "Si a < b et b > c, voir la loi fictive.";
    const debut = texte.indexOf("loi fictive");
    const { getByRole, container } = renderWithProviders(
      <TexteAmendement
        texte={texte}
        brut
        titreLien="Version d'exemple"
        renvois={[
          {
            debut,
            fin: debut + 11,
            type: "texte",
            article: null,
            texte: "JORFTEXT000000000001",
            nature: "LOI",
            url: "https://example.org/legifrance/1",
          },
        ]}
      />,
    );
    expect(container.textContent).toContain("Si a < b et b > c, voir la loi fictive");
    expect(getByRole("link", { name: /loi fictive/ })).toHaveAttribute(
      "title",
      "Version d'exemple",
    );
  });
});
