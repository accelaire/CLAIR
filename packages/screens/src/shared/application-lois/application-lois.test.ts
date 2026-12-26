import { describe, expect, it } from "vitest";
import {
  enJours,
  libelleSansMesure,
  libelleStatutMesure,
  moisEntre,
  part,
  pourcentage,
} from "./application-lois.ts";

describe("application des lois : affichage", () => {
  it("écrit un pourcentage à la française", () => {
    expect(pourcentage(87.5).replace(/\s/g, " ")).toBe("87,5 %");
    expect(pourcentage(100).replace(/\s/g, " ")).toBe("100 %");
  });

  it("donne les nombres sous le seuil, le taux au-dessus, rien sans mesure (D4)", () => {
    expect(part(2, 3, null)).toBe("2 sur 3");
    expect(part(900, 1028, 87.5).replace(/\s/g, " ")).toBe("87,5 %");
    expect(part(0, 0, null)).toBe("—");
  });

  it("ne dit jamais 0 % ni 100 % d’une loi sans mesure", () => {
    expect(libelleSansMesure("application_directe")).toMatch(/application directe/);
    expect(libelleSansMesure("sans_echeancier")).toMatch(/Pas d’échéancier/);
    expect(libelleSansMesure("mesures")).toBeNull();
  });

  it("compte les mois entiers", () => {
    expect(moisEntre("2026-06-03", "2026-12-05")).toBe(6);
    expect(moisEntre("2026-06-06", "2026-12-05")).toBe(5);
    expect(moisEntre("2026-12-06", "2026-12-05")).toBe(0);
  });

  it("dit « dans le délai » avant six mois et « en retard de N mois » après (D5)", () => {
    expect(libelleStatutMesure({ statut: "dans_le_delai" }, "2027-05-01", "2026-12-05")).toBe(
      "En attente, dans le délai de six mois",
    );
    expect(libelleStatutMesure({ statut: "en_retard" }, "2026-02-04", "2026-12-05")).toBe(
      "En attente, en retard de 10 mois",
    );
    expect(libelleStatutMesure({ statut: "en_retard" }, "2026-11-20", "2026-12-05")).toBe(
      "En attente, délai de six mois dépassé",
    );
    expect(libelleStatutMesure({ statut: "appliquee" }, "2020-01-01", "2026-12-05")).toBe(
      "Appliquée",
    );
  });

  it("écrit un délai en jours", () => {
    expect(enJours(1)).toBe("1 jour");
    expect(enJours(152)).toBe("152 jours");
    expect(enJours(null)).toBeNull();
  });
});
