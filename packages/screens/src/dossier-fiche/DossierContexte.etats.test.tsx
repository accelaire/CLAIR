import type { DossierDetail } from "@clair/data";
import { within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderScreen } from "../test-utils.tsx";
import { DossierContexte } from "./DossierContexte.tsx";
import { dossierDetailExemple, dossierLoiExemple } from "./fixtures.ts";

const rapport: DossierDetail = {
  ...dossierDetailExemple,
  commissions: [
    {
      slug: "commission-exemple-2",
      nom: "Commission d'exemple pour avis",
      chambre: "senat",
      type: "permanente",
      role: "avis",
    },
  ],
  resumeIA: null,
  scrutinsCount: 3,
  amendementsCount: 2,
  stats: { totalAdopte: 2, totalRejete: 3 },
  loiNumero: "2026-12",
  loiTitre: null,
  loiAppliquee: {
    uid: "DLLOI1",
    titre: "Loi d'exemple appliquée",
    loiNumero: "2025-1",
    sujetSlug: null,
  },
  travauxApplication: [
    {
      uid: "RAPPORT1",
      titre: "Rapport d'application d'exemple",
      procedureLibelle: "Rapport",
      chambre: "senat",
      urlAN: null,
      urlSenat: null,
    },
    {
      uid: "RAPPORT2",
      titre: "Mission d'exemple",
      procedureLibelle: null,
      chambre: "assemblee",
      urlAN: null,
      urlSenat: null,
    },
  ],
};

describe("DossierContexte : états", () => {
  it("commission pour avis, chiffres au pluriel, loi, loi appliquée et travaux", () => {
    const { getByText, getByRole, queryByRole } = renderScreen(
      <DossierContexte dossier={rapport} />,
    );
    expect(getByText("Avis")).toBeInTheDocument();
    expect(queryByRole("heading", { name: "En clair" })).toBeNull();
    expect(getByText("Scrutins")).toBeInTheDocument();
    expect(getByText("Adoptés")).toBeInTheDocument();
    expect(getByText("Rejetés")).toBeInTheDocument();
    expect(getByText("Amendements")).toBeInTheDocument();
    expect(getByText("Loi n°2026-12")).toBeInTheDocument();
    expect(getByText("Porte sur la loi n°2025-1")).toBeInTheDocument();
    expect(getByRole("link", { name: /Loi d'exemple appliquée/ })).toHaveAttribute(
      "href",
      "/dossiers/DLLOI1",
    );
    expect(getByRole("heading", { name: "Travaux d'application (2)" })).toBeInTheDocument();
    expect(getByText("Rapport")).toBeInTheDocument();
  });

  it("pétitions, application de la loi et textes repris", () => {
    const { getByRole, getByText } = renderScreen(
      <DossierContexte
        dossier={dossierLoiExemple}
        mesuresHref="/dossiers/DLEXEMPLE1#application"
      />,
    );
    expect(getByRole("heading", { name: "Pétition examinée" })).toBeInTheDocument();
    const examinees = getByRole("region", { name: "Pétition examinée" });
    expect(within(examinees).getByRole("link", { name: /^Pétition n° 9001 :/ })).toHaveAttribute(
      "href",
      "/petitions/assemblee/9001",
    );
    expect(getByRole("link", { name: /Des jardins ouverts le soir/ })).toBeInTheDocument();
    expect(getByText(/Publiée au Journal officiel le/)).toBeInTheDocument();
    const mesures = document.querySelector('a[href="/dossiers/DLEXEMPLE1#application"]');
    expect(mesures).toBeInTheDocument();
    expect(getByRole("heading", { name: /Textes déjà déposés ou redéposés/ })).toBeInTheDocument();
  });

  it("plusieurs pétitions, et la loi que le baromètre connaît avant le dossier", () => {
    const { getByRole, getAllByText } = renderScreen(
      <DossierContexte
        dossier={{
          ...dossierLoiExemple,
          loiNumero: null,
          petitions: [
            { chambre: "assemblee", numero: 1, titre: "Première (exemple)", signatures: 10 },
            { chambre: "senat", numero: 2, titre: "Seconde (exemple)", signatures: null },
          ],
        }}
      />,
    );
    expect(getByRole("heading", { name: "Pétitions examinées" })).toBeInTheDocument();
    expect(getAllByText(/Loi n°2026-9001/).length).toBeGreaterThan(0);
  });

  it("sans commission, loi au titre officiel, loi appliquée sans numéro", () => {
    const { getByText, queryByRole } = renderScreen(
      <DossierContexte
        dossier={{
          ...rapport,
          commissions: [],
          loiTitre: "relative aux jardins (exemple)",
          loiAppliquee: {
            uid: "DLLOI1",
            titre: "Loi d'exemple appliquée",
            loiNumero: null,
            sujetSlug: null,
          },
          travauxApplication: [],
          stats: { totalAdopte: 0, totalRejete: 1 },
        }}
      />,
    );
    expect(queryByRole("heading", { name: "Commissions saisies" })).toBeNull();
    expect(getByText("relative aux jardins (exemple)")).toBeInTheDocument();
    expect(getByText("Porte sur la loi")).toBeInTheDocument();
    expect(getByText("Adopté")).toBeInTheDocument();
    expect(queryByRole("heading", { name: /Travaux d'application/ })).toBeNull();
  });
});
