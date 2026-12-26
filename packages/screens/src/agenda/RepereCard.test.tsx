import type { AgendaActe, AgendaEvenement } from "@clair/data";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { acteExemple, evenementExemple } from "./fixtures.ts";
import { ActeCard, RepereCard } from "./RepereCard.tsx";

const repere = (patch: Partial<AgendaEvenement>) =>
  renderScreen(
    <ul>
      <RepereCard evenement={{ ...evenementExemple, ...patch }} />
    </ul>,
  );
const carteDeLActe = (acte: AgendaActe) =>
  renderScreen(
    <ul>
      <ActeCard acte={acte} />
    </ul>,
  );
const { id, date, chambre, gouvernement } = acteExemple;
const base = { id, date, chambre, gouvernement };

describe("RepereCard", () => {
  it("nomme la chambre et prévient qu'une date n'est pas fixée", () => {
    const { getByText, queryByText } = repere({
      chambre: "senat",
      datePrecise: false,
      description: null,
    });
    expect(getByText("Sénat")).toBeInTheDocument();
    expect(getByText(/Courant mars 2026/)).toHaveTextContent("(date non encore fixée)");
    expect(queryByText("Repère fictif pour les tests.")).toBeNull();
  });

  it("cite toutes ses sources, avec un lien quand leur adresse est sûre", () => {
    const { getByText, getAllByRole } = repere({
      sources: [
        { label: "Décret d'exemple", url: "https://source.exemple.test/decret" },
        { label: "Calendrier d'exemple" },
      ],
    });
    expect(getByText(/^Sources/)).toHaveTextContent(/Décret d'exemple.* · Calendrier d'exemple/);
    expect(getAllByRole("link")).toHaveLength(1);
  });

  it("écrit « Source » au singulier", () => {
    const { getByText } = repere({});
    expect(getByText(/^Source :/)).toBeInTheDocument();
  });
});

describe("ActeCard", () => {
  it("mène une nomination à la page du gouvernement", () => {
    const { getByRole } = carteDeLActe({ ...base, type: "nomination" });
    expect(
      getByRole("link", { name: "Voir le gouvernement : Nomination du gouvernement Exemple" }),
    ).toHaveAttribute("href", "/gouvernements/exemple");
  });

  it("n'a pas de lien quand le gouvernement est inconnu", () => {
    const { getByRole, queryByRole } = carteDeLActe({ ...base, type: "fin", gouvernement: null });
    expect(getByRole("heading", { name: "Fin du Gouvernement" })).toBeInTheDocument();
    expect(queryByRole("link")).toBeNull();
  });

  it("mène un engagement de responsabilité au dossier", () => {
    const { getByRole } = carteDeLActe({
      ...base,
      type: "engagement",
      dossier: { uid: "DLREXEMPLE9", titre: "Texte d'exemple", titreCourt: null },
    });
    expect(getByRole("link", { name: /^Voir le dossier/ })).toHaveAttribute(
      "href",
      "/dossiers/DLREXEMPLE9",
    );
  });

  it.each([
    ["adopte", "Motion de censure adoptée", "motion-adoptee"],
    ["rejete", "Motion de censure rejetée", "gouvernement"],
  ])("mène une motion « %s » à son scrutin et écrit son issue", (sort, titre, ton) => {
    const { getByRole } = carteDeLActe({
      ...base,
      type: "motion",
      alinea: 2,
      premierSignataire: null,
      scrutin: { numero: 7, chambre: "assemblee", session: "17", sort, titre: "Motion d'exemple" },
    });
    expect(getByRole("link", { name: `Voir le scrutin : ${titre}` })).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/scrutins\/7\?/),
    );
    expect(getByRole("listitem")).toHaveAttribute("data-ton", ton);
  });
});
