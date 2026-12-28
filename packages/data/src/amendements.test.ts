import { describe, expect, it } from "vitest";
import { libelleAlinea } from "./amendements.ts";

describe("libelleAlinea", () => {
  it("reprend le libellé de l'Assemblée, à lire après l'article", () => {
    expect(libelleAlinea({ alinea: "Après l'alinéa 9", alineaNumero: 9 })).toBe("après l'alinéa 9");
  });

  it("nomme l'alinéa donné en numéro seul", () => {
    expect(libelleAlinea({ alinea: " 2 " })).toBe("alinéa 2");
    expect(libelleAlinea({ alinea: null, alineaNumero: 0 })).toBe("alinéa 0");
    expect(libelleAlinea({ alinea: "", alineaNumero: 4 })).toBe("alinéa 4");
  });

  it("ne dit rien sans alinéa", () => {
    expect(libelleAlinea({ alineaNumero: null })).toBeNull();
    expect(libelleAlinea({})).toBeNull();
  });
});
