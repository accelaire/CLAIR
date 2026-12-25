import type { EntreeDuSommaire } from "@clair/data";
import { fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { seanceExemple } from "./fixtures.ts";
import { SommaireDeSeance } from "./SommaireDeSeance.tsx";

const [scrutin] = seanceExemple.scrutins ?? [];
if (!scrutin) throw new Error("fixture sans scrutin");

/** Entrées FICTIVES reconstituées texte par texte (sans annonce de la présidence). */
const entrees: EntreeDuSommaire[] = [
  {
    cle: "d1",
    source: "dossier",
    titre: "Titre d'origine",
    ordre: null,
    dossiers: [
      { id: "d1", uid: "DLEX 1", titre: "Texte d'exemple sur les jardins", procedureLibelle: null },
    ],
    nbPrises: 3,
    scrutins: [scrutin],
  },
  {
    cle: "autres",
    source: "autres",
    titre: "Autres votes d'exemple",
    ordre: null,
    dossiers: [],
    nbPrises: 0,
    scrutins: [],
  },
];

describe("SommaireDeSeance", () => {
  it("ne montre rien sans entrée", () => {
    const { queryByRole } = renderScreen(
      <SommaireDeSeance entrees={[]} votesDuJour={false} hrefDuRang={(r) => `#${r}`} />,
    );
    expect(queryByRole("heading")).toBeNull();
  });

  it("liste les textes examinés et prévient que les votes sont ceux de la journée", () => {
    const { getByRole, getByText } = renderScreen(
      <SommaireDeSeance entrees={entrees} votesDuJour hrefDuRang={(r) => `#${r}`} />,
    );
    expect(getByRole("heading", { name: "Textes examinés" })).toBeInTheDocument();
    expect(getByText(/ceux-ci sont les votes de la journée/)).toBeInTheDocument();
    expect(getByText("3 prises de parole")).toBeInTheDocument();
    expect(getByText("1 vote")).toBeInTheDocument();
    expect(getByText("Autres votes d'exemple")).toBeInTheDocument();
    const bouton = getByRole("button", { name: /Texte d'exemple sur les jardins/ });
    // Jusqu'à douze votes, les points qui en ont sont ouverts d'office.
    expect(bouton).toHaveAttribute("aria-expanded", "true");
    expect(getByRole("link", { name: "Voir le dossier législatif" })).toHaveAttribute(
      "href",
      "/dossiers/DLEX%201",
    );
    expect(getByRole("link", { name: /amendement n° 7.*79 pour · 84 contre/ })).toBeInTheDocument();
    fireEvent.click(bouton);
    expect(bouton).toHaveAttribute("aria-expanded", "false");
  });

  it("ne compte que les voix pour d'une motion de censure, sous un point annoncé et déjà ouvert", () => {
    const [point] = entrees;
    if (!point) throw new Error("fixture incomplète");
    const censure = { ...scrutin, titre: "la motion de censure fictive", nombrePour: 120 };
    const { getByRole, getByText, queryByText } = renderScreen(
      <SommaireDeSeance
        entrees={[{ ...point, source: "annonce", scrutins: [censure] }]}
        votesDuJour={false}
        hrefDuRang={null}
      />,
    );
    expect(getByRole("link", { name: /motion de censure.*120 voix pour/i })).toBeInTheDocument();
    expect(queryByText(/ contre$/)).toBeNull();
    // Tout est déjà déplié : la page n'invite pas à le faire.
    expect(getByText("Les points tels que la présidence les a appelés en séance.")).toBeVisible();
  });

  it("liste les votes d'un point qui ne se rattache à aucun texte", () => {
    const [, autres] = entrees;
    if (!autres) throw new Error("fixture incomplète");
    const { getByRole, queryByRole } = renderScreen(
      <SommaireDeSeance
        entrees={[{ ...autres, scrutins: [scrutin] }]}
        votesDuJour={false}
        hrefDuRang={null}
      />,
    );
    expect(getByRole("button", { name: "Autres votes d'exemple" })).toBeInTheDocument();
    expect(getByRole("link", { name: /79 pour · 84 contre/ })).toBeInTheDocument();
    expect(queryByRole("link", { name: /dossier/i })).toBeNull();
  });

  it("au-delà de douze votes, replie les textes examinés et invite à les déplier", () => {
    const [point] = entrees;
    if (!point) throw new Error("fixture incomplète");
    const scrutins = Array.from({ length: 13 }, (_, i) => ({ ...scrutin, id: `s${i}`, numero: i }));
    const { getByRole, getByText } = renderScreen(
      <SommaireDeSeance entrees={[{ ...point, scrutins }]} votesDuJour={false} hrefDuRang={null} />,
    );
    expect(getByText(/Dépliez-en un pour voir ses votes/)).toBeInTheDocument();
    expect(getByRole("button", { name: /Texte d'exemple/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });
});
