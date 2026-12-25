import type { FonctionGouvernementale, StatsNatureQuestions, StatsQuestions } from "@clair/data";
import { describe, expect, it } from "vitest";
import {
  cumulerStatsQuestions,
  delaiEnJours,
  detailParNature,
  membreAvecQuestions,
  pourcentage,
  referenceQuestion,
  tauxAffiche,
  totalRecues,
} from "./questions.ts";

/** fr-FR sépare les milliers d'une espace fine insécable : lue ici comme une espace. */
const espaces = (s: string | null) => s?.replace(/[\u202f\u00a0]/g, " ") ?? null;

const nature = (n: Partial<StatsNatureQuestions>): StatsNatureQuestions => ({
  recues: 0,
  parChambre: { assemblee: 0, senat: 0 },
  repondues: 0,
  tauxReponse: null,
  tauxReponseCaduquesComprises: null,
  caduques: 0,
  enAttente: 0,
  enAttenteHorsDelai: 0,
  closesSansReponse: { retirees: 0, transformees: 0, finMandat: 0, annulees: 0 },
  delaiMedianJours: null,
  reponduesDansLesDelais: 0,
  partDansLesDelais: null,
  signalement: { signalees: 0, repondues: 0, reponduesDansLesDixJours: 0, delaiMedianJours: null },
  ...n,
});

const stats = (ecrites: Partial<StatsNatureQuestions>, qg = 0): StatsQuestions => ({
  ecrites: nature(ecrites),
  orales: nature({}),
  gouvernement: { recues: qg, parChambre: { assemblee: qg, senat: 0 } },
});

describe("tauxAffiche (D3, D3 bis)", () => {
  // Borne, questions écrites (mesure locale du 28/11/2026).
  const borne = nature({
    repondues: 16_090,
    caduques: 16_440,
    tauxReponse: 100,
    tauxReponseCaduquesComprises: 49.5,
  });

  it("poste ou gouvernement terminé : le taux caduques comprises, pas 100 %", () => {
    const t = tauxAffiche(borne, true);
    expect(t.valeur).toBe(49.5);
    expect(t.libelle).toBe("Taux de réponse, caduques comprises");
    expect(espaces(t.caduques)).toBe("16 440 caduques sans réponse");
  });

  it("en fonction : le taux hors caduques, le nombre de caduques toujours à côté", () => {
    const t = tauxAffiche(
      nature({ tauxReponse: 61.6, tauxReponseCaduquesComprises: 61.5, caduques: 1 }),
      false,
    );
    expect(t.valeur).toBe(61.6);
    expect(t.libelle).toBe("Taux de réponse");
    expect(t.caduques).toBe("1 caduque sans réponse");
  });
});

describe("cumulerStatsQuestions", () => {
  it("additionne les comptes, recalcule les taux, ne somme pas les médianes", () => {
    const c = cumulerStatsQuestions([
      stats(
        {
          recues: 10,
          repondues: 6,
          enAttenteHorsDelai: 2,
          caduques: 2,
          delaiMedianJours: 40,
          reponduesDansLesDelais: 3,
        },
        4,
      ),
      null,
      stats(
        {
          recues: 5,
          repondues: 3,
          enAttenteHorsDelai: 1,
          caduques: 0,
          delaiMedianJours: 90,
          reponduesDansLesDelais: 0,
        },
        1,
      ),
    ]);
    if (!c) throw new Error("cumul vide");
    expect(c.ecrites.recues).toBe(15);
    expect(c.ecrites.tauxReponse).toBe(75); // 9 / 12
    expect(c.ecrites.tauxReponseCaduquesComprises).toBe(64.3); // 9 / 14
    expect(c.ecrites.partDansLesDelais).toBe(33.3);
    expect(c.ecrites.delaiMedianJours).toBeNull();
    expect(c.gouvernement.recues).toBe(5);
    expect(totalRecues(c)).toBe(20);
  });

  it("un seul poste : ses statistiques telles quelles, médiane comprise", () => {
    const s = stats({ recues: 3, delaiMedianJours: 12 });
    expect(cumulerStatsQuestions([null, s])).toBe(s);
  });

  it("aucun poste avec des données : null, pas des zéros", () => {
    expect(cumulerStatsQuestions([null, undefined])).toBeNull();
    expect(totalRecues(null)).toBe(0);
  });
});

describe("formats", () => {
  it("pourcentage à une décimale, à la française", () => {
    expect(espaces(pourcentage(61.6))).toBe("61,6 %");
    expect(espaces(pourcentage(100))).toBe("100 %");
    expect(pourcentage(null)).toBe("—");
  });

  it("délai en jours", () => {
    expect(delaiEnJours(0)).toBe("le jour même");
    expect(delaiEnJours(1)).toBe("1 jour");
    expect(espaces(delaiEnJours(1260))).toBe("1 260 jours");
    expect(delaiEnJours(null)).toBeNull();
  });

  it("référence publiée par la chambre, sans les zéros du Sénat", () => {
    expect(
      referenceQuestion({
        nature: "ecrite",
        numero: "4224",
        legislature: 17,
        chambre: "assemblee",
      }),
    ).toBe("QE n° 4224 (17e législature)");
    expect(
      referenceQuestion({ nature: "orale", numero: "00842", legislature: 17, chambre: "senat" }),
    ).toBe("QOSD n° 842");
  });

  it("détail par nature dans l’infobulle de la carte", () => {
    // Faucillon : 7 QG et 5 QOSD, aucune écrite (mesure de la spec, D4).
    expect(detailParNature({ ecrite: 0, orale: 5, gouvernement: 7 })).toBe(
      "Dont 5 orales sans débat et 7 posées en séance.",
    );
    expect(detailParNature({ ecrite: 81, orale: 2, gouvernement: 1 })).toBe(
      "Dont 81 écrites, 2 orales sans débat et 1 posée en séance.",
    );
    // Une seule nature : le compte se suffit.
    expect(detailParNature({ ecrite: 30, orale: 0, gouvernement: 0 })).toBeUndefined();
    expect(detailParNature(undefined)).toBeUndefined();
  });
});

describe("membreAvecQuestions", () => {
  const f = (membreSlug: string | null, questions: StatsQuestions | null) =>
    ({ type: "poste_ministeriel", membreSlug, questions }) as FonctionGouvernementale;

  it("le membre d’un poste couvert depuis juin 2017", () => {
    expect(membreAvecQuestions([f("m", null), f("gerald-darmanin", stats({ recues: 3 }))])).toBe(
      "gerald-darmanin",
    );
  });

  it("postes d’avant 2017 ou présidence seule : aucun", () => {
    expect(membreAvecQuestions([f("m", null), f(null, null)])).toBeNull();
    expect(membreAvecQuestions(undefined)).toBeNull();
  });
});
