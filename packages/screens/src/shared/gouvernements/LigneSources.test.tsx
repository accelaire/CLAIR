import { describe, expect, it } from "vitest";
import { renderScreen } from "../../test-utils.tsx";
import {
  LigneSources,
  SOURCE_ASSEMBLEE,
  SOURCE_SENAT,
  sourceComposition,
  sourceLexImpact,
} from "./LigneSources.tsx";

describe("LigneSources", () => {
  it("cite chaque source une fois, puis la méthodologie et les liens", () => {
    const { container, getByRole } = renderScreen(
      <LigneSources
        sources={[SOURCE_ASSEMBLEE, SOURCE_SENAT, SOURCE_ASSEMBLEE]}
        methodologie="/methodologie#gouvernements"
        liens={[{ libelle: "Tous les ministres", href: "/gouvernements/membres" }]}
      />,
    );
    expect(container.querySelectorAll("a[target='_blank']")).toHaveLength(2);
    expect(container.querySelector("p")).toHaveTextContent(/^Sources :/);
    expect(getByRole("link", { name: "Tous les ministres" })).toHaveAttribute(
      "href",
      "/gouvernements/membres",
    );
  });

  it("s'accorde au singulier", () => {
    const { container } = renderScreen(
      <LigneSources sources={[sourceLexImpact("https://example.org/l")]} methodologie="/m" />,
    );
    expect(container.querySelector("p")).toHaveTextContent(/^Source : LexImpact/);
  });

  it("nomme la source d'une composition d'après son adresse", () => {
    expect(sourceComposition("https://www.data.gouv.fr/x").libelle).toBe("data.gouv.fr");
    expect(sourceComposition("https://example.org/an").libelle).toBe("data.assemblee-nationale.fr");
  });
});
