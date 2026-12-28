import { describe, expect, it } from "vitest";
import {
  chambreDeLaFonction,
  type FonctionRattachable,
  type MandatRattachable,
  mandatDeLaFonction,
} from "./fonctions-par-mandat.ts";

const an16: MandatRattachable = {
  chambre: "assemblee",
  dateDebut: "2022-06-22",
  dateFin: "2024-06-09",
};
const an17: MandatRattachable = {
  chambre: "assemblee",
  dateDebut: "2024-07-08",
  dateFin: "2026-09-30",
};
const senat: MandatRattachable = { chambre: "senat", dateDebut: "2026-10-01", dateFin: null };
const mandats = [an16, senat, an17];
const fonction = (
  dateDebut: string,
  dateFin: string | null,
  reste: Partial<FonctionRattachable> = {},
): FonctionRattachable => ({ dateDebut, dateFin, ...reste });

describe("chambreDeLaFonction", () => {
  it("lit la chambre dans l'identifiant de la source, sinon prend celle de la fiche", () => {
    expect(chambreDeLaFonction(fonction("", null, { sourceUid: "PM1" }), "senat")).toBe(
      "assemblee",
    );
    expect(chambreDeLaFonction(fonction("", null, { organeRef: "PO1" }), "senat")).toBe(
      "assemblee",
    );
    expect(chambreDeLaFonction(fonction("", null, { organeRef: "COM-1" }), "assemblee")).toBe(
      "senat",
    );
    expect(chambreDeLaFonction(fonction("", null), "assemblee")).toBe("assemblee");
  });
});

describe("mandatDeLaFonction", () => {
  it("prend, dans la chambre de la fonction, le mandat le plus récent qui la recouvre", () => {
    const longue = fonction("2023-01-01", null, { organeRef: "PO1" });
    expect(mandatDeLaFonction(mandats, longue, "senat")).toBe(an17);
    // L'organe commence le jour de l'élection, le mandat le lendemain.
    const veille = fonction("2024-07-07", "2024-12-01", { organeRef: "PO1" });
    expect(mandatDeLaFonction(mandats, veille, "senat")).toBe(an17);
    expect(mandatDeLaFonction(mandats, fonction("2026-10-05", null), "senat")).toBe(senat);
  });

  it("sans recouvrement, prend le plus proche de la même chambre", () => {
    const entre = fonction("2024-06-12", "2024-06-20", { organeRef: "PO1" });
    expect(mandatDeLaFonction(mandats, entre, "senat")).toBe(an16);
  });

  it("sans mandat de la chambre, prend le plus récent ; sans mandat, rien", () => {
    const seule = fonction("2020-01-01", null, { organeRef: "COM-1" });
    expect(mandatDeLaFonction([an16, an17], seule, "assemblee")).toBe(an17);
    expect(mandatDeLaFonction([], seule, "assemblee")).toBeNull();
  });
});
