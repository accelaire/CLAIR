import { ApiError } from "@clair/api-client";
import { fireEvent, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { motionAdopteeExemple } from "../shared/contexte-gouvernemental/fixtures.ts";
import { renderScreen } from "../test-utils.tsx";
import { interventionsExemple, scrutinDetailExemple } from "./fixtures.ts";
import { ScrutinFicheScreen } from "./ScrutinFicheScreen.tsx";

const PATH = "/scrutins/101";

describe("ScrutinFicheScreen", () => {
  it("annonce le chargement", () => {
    const { getByRole } = renderScreen(<ScrutinFicheScreen numero={101} />, {
      routes: { [PATH]: () => new Promise(() => undefined) },
      pathname: PATH,
    });
    expect(getByRole("status")).toHaveTextContent("Chargement du scrutin");
  });

  it("transmet la chambre et la session à l'API", async () => {
    const requetes: unknown[] = [];
    renderScreen(
      <ScrutinFicheScreen numero={101} params={{ chambre: "senat", session: "2025" }} />,
      {
        routes: {
          [PATH]: (query: unknown) => {
            requetes.push(query);
            return { data: scrutinDetailExemple({ chambre: "senat", session: "2025" }) };
          },
        },
        pathname: PATH,
      },
    );
    await waitFor(() => expect(requetes).toEqual([{ chambre: "senat", session: "2025" }]));
  });

  it("présente le scrutin, le dossier, le résumé IA signalé et les amendements", async () => {
    const { findByRole, getByRole, getByText } = renderScreen(
      <ScrutinFicheScreen numero={101} params={{ chambre: "assemblee", session: "17" }} />,
      { routes: { [PATH]: { data: scrutinDetailExemple() } }, pathname: PATH },
    );
    expect(await findByRole("heading", { level: 1 })).toHaveTextContent(
      "l'amendement d'exemple n° 7",
    );
    expect(getByText("Résumé généré par IA")).toBeInTheDocument();
    expect(getByRole("link", { name: /Proposition de loi d'exemple/ })).toHaveAttribute(
      "href",
      "/dossiers/DOSSIER-EXEMPLE",
    );
    // Onglet par défaut : les amendements, quand il y en a.
    expect(getByRole("tab", { name: /Amendements/ })).toHaveAttribute("aria-selected", "true");
    expect(getByRole("heading", { name: "Amendement n°7" })).toBeInTheDocument();
    expect(getByText("Défendu en séance")).toBeInTheDocument();
  });

  it("annonce une motion de censure avant le dossier", async () => {
    const { findByRole, getByText } = renderScreen(
      <ScrutinFicheScreen numero={101} params={{ chambre: "assemblee", session: "17" }} />,
      {
        routes: { [PATH]: { data: scrutinDetailExemple({ motionCensure: motionAdopteeExemple }) } },
        pathname: PATH,
      },
    );
    expect(
      await findByRole("heading", { name: /Motion de censure · article 49, alinéa 3/ }),
    ).toBeInTheDocument();
    expect(getByText("adoptée, le gouvernement est renversé")).toBeInTheDocument();
  });

  it("change d'onglet dans l'URL en gardant la chambre et la session", async () => {
    const { findByRole, visited } = renderScreen(
      <ScrutinFicheScreen numero={101} params={{ chambre: "assemblee", session: "17" }} />,
      { routes: { [PATH]: { data: scrutinDetailExemple() } }, pathname: PATH },
    );
    fireEvent.click(await findByRole("tab", { name: /Vote/ }));
    expect(visited).toEqual([`${PATH}?chambre=assemblee&session=17&onglet=vote`]);
  });

  it("montre les votes par groupe et par élu, filtrables dans l'URL", async () => {
    const { findByRole, getByRole, queryByRole, visited } = renderScreen(
      <ScrutinFicheScreen
        numero={101}
        params={{ chambre: "assemblee", session: "17", onglet: "vote", groupe: "GPB" }}
      />,
      { routes: { [PATH]: { data: scrutinDetailExemple() } }, pathname: PATH },
    );
    const groupes = await findByRole("region", { name: "Par groupe politique" });
    expect(within(groupes).getAllByRole("listitem")).toHaveLength(2);
    expect(getByRole("link", { name: /Dominique Modèle/ })).toHaveAttribute(
      "href",
      "/deputes/dominique-modèle",
    );
    expect(queryByRole("link", { name: /Camille Exemple/ })).toBeNull();
    const positions = getByRole("group", { name: "Position" });
    fireEvent.click(within(positions).getByRole("button", { name: /Contre/ }));
    expect(visited).toEqual([
      `${PATH}?chambre=assemblee&session=17&onglet=vote&groupe=GPB&position=contre`,
    ]);
  });

  it("mène du résultat à l'onglet des votes", async () => {
    const { findByRole, visited } = renderScreen(
      <ScrutinFicheScreen numero={101} params={{ chambre: "assemblee", session: "17" }} />,
      { routes: { [PATH]: { data: scrutinDetailExemple() } }, pathname: PATH },
    );
    fireEvent.click(await findByRole("button", { name: "Voir qui a voté" }));
    expect(visited).toEqual([`${PATH}?chambre=assemblee&session=17&onglet=vote`]);
  });

  it("charge les débats du vote", async () => {
    const { findByText } = renderScreen(
      <ScrutinFicheScreen
        numero={101}
        params={{ chambre: "assemblee", session: "17", onglet: "debats" }}
      />,
      {
        routes: {
          [PATH]: { data: scrutinDetailExemple() },
          [`${PATH}/interventions`]: interventionsExemple,
        },
        pathname: PATH,
      },
    );
    expect(await findByText(/cette prise de parole est inventée/)).toBeInTheDocument();
    expect(await findByText("Défense de l'amendement n°7")).toBeInTheDocument();
  });

  it("signale un scrutin introuvable", async () => {
    const { findByText } = renderScreen(<ScrutinFicheScreen numero={9999} />, {
      routes: {},
      pathname: "/scrutins/9999",
    });
    expect(await findByText("Scrutin introuvable")).toBeInTheDocument();
  });

  it("affiche une erreur récupérable", async () => {
    const { findByRole } = renderScreen(<ScrutinFicheScreen numero={101} />, {
      routes: { [PATH]: () => Promise.reject(new ApiError(500, PATH)) },
      pathname: PATH,
    });
    expect(await findByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });
});
