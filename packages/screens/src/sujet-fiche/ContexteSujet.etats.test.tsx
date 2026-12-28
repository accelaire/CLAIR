import type { SujetDossier } from "@clair/data";
import { describe, expect, it } from "vitest";
import { applicationDuDossierExemple } from "../shared/application-lois/fixtures.ts";
import { renderScreen } from "../test-utils.tsx";
import { ContexteSujet } from "./ContexteSujet.tsx";
import { dossiersExemple, sujetExemple } from "./fixtures.ts";

const [an, senat] = dossiersExemple.data;
if (!an || !senat) throw new Error("fixtures incomplètes");

describe("ContexteSujet : états", () => {
  it("enjeux seuls, sans résumé", () => {
    const { getByRole, queryByRole } = renderScreen(
      <ContexteSujet sujet={{ ...sujetExemple, resume: null }} dossiers={[]} />,
    );
    expect(getByRole("heading", { name: "Enjeux" })).toBeInTheDocument();
    expect(queryByRole("heading", { name: "Résumé" })).toBeNull();
  });

  it("résumé seul, sans enjeux", () => {
    const { getByRole, queryByRole } = renderScreen(
      <ContexteSujet sujet={{ ...sujetExemple, enjeux: null }} dossiers={[]} />,
    );
    expect(getByRole("heading", { name: "Résumé" })).toBeInTheDocument();
    expect(queryByRole("heading", { name: "Enjeux" })).toBeNull();
  });

  it("sans texte généré ni dossier : examen sans procédure, un scrutin, sans date", () => {
    const { queryByRole, getByRole, queryByText } = renderScreen(
      <ContexteSujet
        sujet={{
          ...sujetExemple,
          resume: null,
          enjeux: null,
          scrutinCount: 1,
          dateDernierVote: null,
        }}
        dossiers={[]}
      />,
    );
    expect(queryByRole("heading", { name: "Résumé" })).toBeNull();
    const examen = getByRole("heading", { name: "Texte en cours d'examen" }).closest("section");
    expect(examen).toHaveTextContent("1 scrutin enregistré");
    expect(queryByText(/Procédure/)).toBeNull();
    expect(queryByRole("link")).toBeNull();
  });

  it("liens officiels sans doublon : Légifrance, Assemblée, Sénat", () => {
    const dossiers: SujetDossier[] = [
      { ...an, urlLegifrance: "https://example.org/legifrance", procedureLibelle: null },
      { ...an, id: "dossier-exemple-3", urlLegifrance: "https://example.org/legifrance" },
      senat,
    ];
    const { getAllByRole, getByText } = renderScreen(
      <ContexteSujet sujet={sujetExemple} dossiers={dossiers} />,
    );
    const externes = getAllByRole("link").filter((lien) =>
      lien.getAttribute("href")?.startsWith("https://"),
    );
    expect(externes.map((lien) => lien.textContent)).toEqual([
      expect.stringContaining("Consulter sur Légifrance"),
      expect.stringContaining("Dossier Assemblée nationale"),
      expect.stringContaining("Dossier Sénat"),
    ]);
    expect(getByText("Proposition de loi")).toBeInTheDocument();
  });

  it("loi promulguée : carte de la loi, numéro seul à défaut de titre et de lien", () => {
    const { getByText, queryByRole } = renderScreen(
      <ContexteSujet
        sujet={{ ...sujetExemple, status: "promulgue" }}
        dossiers={[{ ...an, etat: "promulgue", loiNumero: "2026-12" }]}
      />,
    );
    expect(getByText("Loi n°2026-12")).toBeInTheDocument();
    expect(queryByRole("heading", { name: "Texte en cours d'examen" })).toBeNull();
  });

  it("loi connue du seul baromètre : son numéro, son lien et ses mesures", () => {
    const { getByRole } = renderScreen(
      <ContexteSujet
        sujet={{ ...sujetExemple, application: applicationDuDossierExemple() }}
        dossiers={[]}
      />,
    );
    expect(getByRole("link", { name: /Loi n°2026-9001/ })).toHaveAttribute(
      "href",
      "https://example.org/legifrance/1",
    );
    expect(getByRole("link", { name: "Voir les mesures" })).toHaveAttribute(
      "href",
      "/dossiers/EXEMPLE-DOSSIER-1#application",
    );
  });

  it.each([
    [{ assemblee: null, senat: "EXEMPLE-SENAT" }, 1],
    [{ assemblee: null, senat: null }, 0],
  ])("ne mène aux mesures que par un dossier connu (%o)", (dossiers, liens) => {
    const { queryAllByRole } = renderScreen(
      <ContexteSujet
        sujet={{ ...sujetExemple, application: applicationDuDossierExemple({ dossiers }) }}
        dossiers={[]}
      />,
    );
    expect(queryAllByRole("link", { name: "Voir les mesures" })).toHaveLength(liens);
  });

  it("loi promulguée avec son titre officiel", () => {
    const { getByText } = renderScreen(
      <ContexteSujet
        sujet={{ ...sujetExemple, status: "promulgue" }}
        dossiers={[
          { ...an, loiNumero: "", loiTitre: "" },
          { ...senat, loiNumero: "2026-12", loiTitre: "Loi d'exemple sur les jardins" },
        ]}
      />,
    );
    expect(getByText("Loi d'exemple sur les jardins")).toBeInTheDocument();
  });

  it("loi promulguée : intitulé de la source, date de publication et liens officiels", () => {
    const { getByRole, getByText } = renderScreen(
      <ContexteSujet
        sujet={{ ...sujetExemple, status: "promulgue" }}
        dossiers={[
          {
            ...an,
            loiNumero: "2026-12",
            loiTitre: "de finances d'exemple pour 2026",
            loiDateJO: "2026-07-02",
            urlLegifrance: "https://example.org/loi",
            urlJournalOfficiel: "https://example.org/jo",
          },
        ]}
      />,
    );
    expect(getByRole("region", { name: "Loi promulguée" })).toHaveTextContent(
      "Publiée au Journal officiel le 2 juillet 2026",
    );
    expect(getByText("de finances d'exemple pour 2026")).toBeInTheDocument();
    expect(getByRole("link", { name: /Loi n°2026-12/ })).toHaveAttribute(
      "href",
      "https://example.org/loi",
    );
    expect(getByRole("link", { name: /Journal officiel/ })).toHaveAttribute(
      "href",
      "https://example.org/jo",
    );
  });
});
