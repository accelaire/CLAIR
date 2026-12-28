import { ApiError } from "@clair/api-client";
import { fireEvent, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { applicationGouvernementExemple } from "../shared/application-lois/fixtures.ts";
import { questionsDuGouvernement } from "../shared/questions/fixtures.ts";
import { renderScreen } from "../test-utils.tsx";
import { gouvernementAncienFictif, reponseFictive } from "./fixtures.ts";
import { GouvernementFicheScreen } from "./GouvernementFicheScreen.tsx";

const SLUG = "fictif-ii";
const BASE = `/gouvernements/${SLUG}`;
const MAINTENANT = Date.parse("2026-11-01T11:00:00Z");

const rendre = (params: Record<string, string> = {}, reponse = reponseFictive()) =>
  renderScreen(
    <GouvernementFicheScreen
      slug={reponse.data.slug}
      params={params}
      initialData={reponse}
      maintenant={MAINTENANT}
    />,
    { routes: { [`/gouvernements/${reponse.data.slug}`]: reponse }, pathname: BASE },
  );

describe("GouvernementFicheScreen", () => {
  it("nomme ses sources et mène à la méthodologie", () => {
    const { getByRole } = rendre();
    expect(getByRole("link", { name: /^data\.assemblee-nationale\.fr/ })).toHaveAttribute(
      "href",
      "https://example.org/amo",
    );
    expect(getByRole("link", { name: /^data\.senat\.fr/ })).toBeInTheDocument();
    expect(getByRole("link", { name: "Méthodologie" })).toHaveAttribute(
      "href",
      "/methodologie#gouvernements",
    );
    expect(getByRole("link", { name: "Tous les gouvernements" })).toHaveAttribute(
      "href",
      "/gouvernements",
    );
  });

  it("affiche l'en-tête, la colonne de faits et la composition actuelle", () => {
    const { getByRole, getByText, getByLabelText } = rendre();
    expect(getByRole("heading", { level: 1 })).toHaveTextContent("Gouvernement Fictif II");
    expect(getByText("En fonction")).toBeInTheDocument();
    expect(getByText(/présidence d’Ariane Exemple/)).toBeInTheDocument();
    const faits = getByLabelText("Faits du gouvernement Fictif II");
    expect(within(faits).getByRole("link", { name: /Camille Fictif/ })).toHaveAttribute(
      "href",
      "/deputes/camille-fictif",
    );
    expect(within(faits).getByText("Bilan")).toBeInTheDocument();
    expect(within(faits).getByText("Changements de composition").nextSibling).toHaveTextContent(
      "1",
    );
    expect(within(faits).getByRole("link", { name: /précédent : Fictif I/ })).toHaveAttribute(
      "href",
      "/gouvernements/fictif-i",
    );
    expect(getByRole("heading", { name: "Composition actuelle" })).toBeInTheDocument();
    expect(getByRole("tab", { name: /Textes portés/ })).toBeInTheDocument();
  });

  it("marque les changements de la dernière étape, et garde l'étape choisie dans l'URL", () => {
    const actuelle = rendre();
    expect(actuelle.getByText("Entrée")).toBeInTheDocument();
    expect(actuelle.getByText("Quittent le gouvernement")).toBeInTheDocument();
    actuelle.unmount();

    const { getByRole, queryByText, visited } = rendre({ etape: "2025-09-20" });
    expect(getByRole("heading", { name: "Composition à la nomination" })).toBeInTheDocument();
    expect(getByRole("button", { name: /Nomination/ })).toHaveAttribute("aria-pressed", "true");
    expect(queryByText("Quittent le gouvernement")).toBeNull();
    fireEvent.click(getByRole("button", { name: /Revenir à la composition actuelle/ }));
    expect(visited).toContain(BASE);
  });

  it("ouvre l'onglet de l'URL : textes portés, puis 49.3 et censure", () => {
    const textes = rendre({ onglet: "textes" });
    expect(textes.getByRole("tab", { name: /Textes portés/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(textes.getByText("promulgué")).toBeInTheDocument();
    expect(
      textes.getByRole("link", { name: "loi n° 2026-1 (nouvelle fenêtre)" }),
    ).toBeInTheDocument();
    textes.unmount();

    const censure = rendre({ onglet: "censure" });
    const ongletCensure = censure.getByRole("tab", { name: /49\.3 et censure/ });
    expect(ongletCensure).toHaveTextContent("1 · 1");
    expect(ongletCensure).toHaveTextContent("(1 recours au 49.3, 1 motion de censure)");
    expect(censure.getByText(/250 voix pour, 289 requises/)).toBeInTheDocument();
    expect(censure.getByRole("link", { name: /scrutin du 15 janvier 2026/ })).toHaveAttribute(
      "href",
      "/scrutins/1234?chambre=assemblee&session=17",
    );
  });

  it("change d'onglet par l'URL", () => {
    const { getByRole, visited } = rendre();
    fireEvent.click(getByRole("tab", { name: /Tous les postes/ }));
    expect(visited).toContain(`${BASE}?onglet=postes`);
  });

  it("n'a ni textes ni censure sans bilan, et le dit", () => {
    const { queryByRole, getByText, getByRole } = rendre(
      { onglet: "textes" },
      reponseFictive(gouvernementAncienFictif),
    );
    expect(queryByRole("tab", { name: /Textes portés/ })).toBeNull();
    expect(getByRole("tab", { name: /Composition/ })).toHaveAttribute("aria-selected", "true");
    expect(getByText("Pas de données de bilan pour ce gouvernement.")).toBeInTheDocument();
  });

  it("n'ouvre que l'onglet de la censure quand les projets de loi manquent (avant 1977)", () => {
    const { queryByRole, getByRole, getByText } = rendre(
      {},
      reponseFictive({
        ...gouvernementAncienFictif,
        bilan: {
          textes: null,
          engagements: [],
          motions: { total: 0, alinea2: 0, alinea3: 0, adoptees: 0, liste: [] },
        },
      }),
    );
    expect(queryByRole("tab", { name: /Textes portés/ })).toBeNull();
    expect(getByRole("tab", { name: /49\.3 et censure/ })).toBeInTheDocument();
    expect(getByText("Projets de loi : pas de données pour ce gouvernement.")).toBeInTheDocument();
  });

  it("dit qu'un gouvernement est introuvable", async () => {
    const { findByText } = renderScreen(<GouvernementFicheScreen slug="inconnu" />, {
      routes: {
        "/gouvernements/inconnu": () => Promise.reject(new ApiError(404, "/gouvernements/inconnu")),
      },
    });
    expect(await findByText("Gouvernement introuvable")).toBeInTheDocument();
  });

  it("compte les questions reçues et l'application des lois, et ouvre leurs onglets", () => {
    const { getByRole, getByLabelText, getByText } = renderScreen(
      <GouvernementFicheScreen
        slug={SLUG}
        params={{ onglet: "application" }}
        initialData={reponseFictive()}
        questions={questionsDuGouvernement}
        application={applicationGouvernementExemple}
        maintenant={MAINTENANT}
      />,
      { pathname: BASE },
    );
    const faits = within(getByLabelText("Faits du gouvernement Fictif II"));
    expect(faits.getByText("Questions reçues").nextSibling?.firstChild).toHaveAttribute(
      "href",
      `${BASE}?onglet=questions`,
    );
    expect(faits.getByText("Lois promulguées").nextSibling).toHaveTextContent("12");
    expect(faits.getByText("Mesures en retard").nextSibling).toHaveTextContent("18");
    expect(getByRole("link", { name: /^LexImpact/ })).toBeInTheDocument();
    expect(getByRole("tab", { name: /Questions reçues/ })).toBeInTheDocument();
    expect(getByRole("tab", { name: /Application des lois/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(getByText(/^Les lois promulguées sous ce gouvernement/)).toBeInTheDocument();
  });

  it("charge la liste des questions à l'ouverture de l'onglet", async () => {
    const { getByRole } = renderScreen(
      <GouvernementFicheScreen
        slug={SLUG}
        params={{ onglet: "questions" }}
        initialData={reponseFictive()}
        questions={questionsDuGouvernement}
        maintenant={MAINTENANT}
      />,
      { pathname: BASE },
    );
    expect(getByRole("tab", { name: /Questions reçues/ })).toHaveAttribute("aria-selected", "true");
    expect(getByRole("tabpanel")).toHaveTextContent("Camille Exemple");
  });

  it("n'ouvre pas d'onglet pour un gouvernement sans loi promulguée", () => {
    const { data } = applicationGouvernementExemple;
    const { queryByRole } = renderScreen(
      <GouvernementFicheScreen
        slug={SLUG}
        initialData={reponseFictive()}
        application={{
          ...applicationGouvernementExemple,
          data: { ...data, application: { ...data.application, lois: 0 }, lois: [] },
        }}
        maintenant={MAINTENANT}
      />,
      { pathname: BASE },
    );
    expect(queryByRole("tab", { name: /Application des lois/ })).toBeNull();
    expect(queryByRole("link", { name: /^LexImpact/ })).toBeNull();
  });

  it("lie la présidence à la page de la personne quand elle en a une", () => {
    const presidence = {
      uid: "PO-PRES-A",
      slug: "ariane-exemple",
      civilite: "Mme",
      prenom: "Ariane",
      nom: "Exemple",
    };
    const { getByRole } = rendre({}, reponseFictive({ ...reponseFictive().data, presidence }));
    expect(getByRole("link", { name: "Ariane Exemple" })).toHaveAttribute(
      "href",
      "/gouvernements/membres/ariane-exemple",
    );
  });

  it("propose de comparer ce gouvernement", () => {
    const { getByRole } = rendre();
    expect(getByRole("link", { name: /Comparer avec un autre gouvernement/ })).toHaveAttribute(
      "href",
      "/gouvernements?compare=fictif-ii",
    );
  });
});
