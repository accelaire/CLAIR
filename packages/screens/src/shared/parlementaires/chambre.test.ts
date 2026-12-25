import { describe, expect, it } from "vitest";
import { libelleLegislature, positionDeVote, scrutinHref } from "./chambre.ts";

describe("helpers des parlementaires", () => {
  it("écrit la législature en chiffres romains", () => {
    expect(libelleLegislature(17)).toBe("XVIIe législature");
    expect(libelleLegislature(1)).toBe("Ire législature");
    expect(libelleLegislature(14)).toBe("XIVe législature");
  });

  it("reconnaît les positions de vote et identifie un scrutin par chambre et session", () => {
    expect(positionDeVote("pour")).toBe("pour");
    expect(positionDeVote("nonVotant")).toBe("non_votant");
    expect(positionDeVote("inconnue")).toBeNull();
    expect(scrutinHref({ numero: 28, chambre: "senat", session: "2025-2026" })).toBe(
      "/scrutins/28?chambre=senat&session=2025-2026",
    );
  });
});
