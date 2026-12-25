import { describe, expect, it } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import { EnClair } from "./EnClair.tsx";

const resume = "Ce résumé d'exemple cite l'article 1er de la loi fictive.";
const cite = "article 1er de la loi fictive";

describe("EnClair", () => {
  it("lie les textes cités à Légifrance, à la date donnée, et signale l'IA", () => {
    const { getByRole } = renderScreen(
      <EnClair
        resume={resume}
        version="le jour du vote"
        renvois={[
          {
            debut: resume.indexOf(cite),
            fin: resume.indexOf(cite) + cite.length,
            type: "article",
            article: "LEGIARTI000000000001",
            texte: "JORFTEXT000000000001",
            nature: "LOI",
            url: "https://example.org/legifrance/1",
          },
        ]}
      />,
    );
    const lien = getByRole("link", { name: /article 1er de la loi fictive/ });
    expect(lien).toHaveAttribute("href", "https://example.org/legifrance/1");
    expect(lien).toHaveAttribute(
      "title",
      "Sur Légifrance, dans la version en vigueur le jour du vote",
    );
    expect(getByRole("link", { name: "Résumé généré par IA" })).toHaveAttribute(
      "href",
      "/methodologie#enrichissement-ia",
    );
  });

  it("sans renvoi, garde le texte tel quel", () => {
    const { getByText } = renderScreen(<EnClair resume={resume} version="le jour du vote" />);
    expect(getByText(resume)).toBeInTheDocument();
  });
});
