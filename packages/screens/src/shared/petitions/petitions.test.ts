import type { EtapePetition } from "@clair/data";
import { describe, expect, it } from "vitest";
import {
  adressePetitionValide,
  aujourdhuiParis,
  courbeSignatures,
  dateLongue,
  estAVenir,
  graduationsSignatures,
  graduationsTemps,
  libelleEtape,
  morceauxDeTexte,
  type PointsCourbe,
  signaturesEnClair,
  sourceEtape,
} from "./petitions.ts";

/** La courbe, qui doit exister. */
const courbe = (p: Parameters<typeof courbeSignatures>[0]) => {
  const c = courbeSignatures(p);
  if (!c) throw new Error("aucune courbe");
  return c;
};

describe("étapes à venir", () => {
  it("annonce une réunion inscrite à l’agenda, sans la donner pour faite", () => {
    // n° 5174 : examen inscrit le 02/12/2026.
    expect(estAVenir("2026-12-02T00:00:00.000Z", "2026-11-22")).toBe(true);
    expect(libelleEtape("examen", "2026-12-02T00:00:00.000Z", "2026-11-22")).toBe(
      "Examen en commission prévu",
    );
    expect(libelleEtape("examen", "2025-11-05T00:00:00.000Z", "2026-11-22")).toBe(
      "Examen en commission",
    );
  });

  it("le jour même, l’étape n’est plus à venir", () => {
    expect(estAVenir("2026-11-22T00:00:00.000Z", "2026-11-22")).toBe(false);
  });

  it("une étape sans date n’est jamais à venir", () => {
    expect(libelleEtape("seuil_atteint", null, "2026-11-22")).toBe(
      "Seuil de 100 000 signatures atteint",
    );
  });

  it("prend la date de Paris, pas celle d’UTC", () => {
    expect(aujourdhuiParis(new Date("2026-11-21T23:30:00Z"))).toBe("2026-11-22");
  });
});

describe("adresse d'une fiche", () => {
  it.each([
    ["assemblee", "9001", true],
    ["senat", "1", true],
    ["congres", "9001", false],
    ["senat", "01", false],
    ["senat", "12345678", false],
  ])("%s/%s : %s", (chambre, numero, attendu) => {
    expect(adressePetitionValide(chambre, numero)).toBe(attendu);
  });
});

describe("formats", () => {
  it("lit une date civile sans décalage de fuseau", () => {
    expect(dateLongue("2026-04-15T00:00:00.000Z")).toBe("15 avril 2026");
  });

  it("compte les signatures, et dit quand la source ne les donne pas", () => {
    expect(signaturesEnClair(2131368)).toBe("2 131 368 signatures");
    expect(signaturesEnClair(1)).toBe("1 signature");
    expect(signaturesEnClair(null)).toBe("compteur non publié");
  });
});

describe("sourceEtape", () => {
  const base: EtapePetition = {
    type: "examen",
    date: null,
    source: "plateforme",
    rattachement: "plateforme",
    libelle: "",
    reunion: null,
    dossier: null,
  };

  it("mène à la réunion, au dossier ou à la page officielle", () => {
    expect(
      sourceEtape(
        {
          ...base,
          source: "agenda_an",
          reunion: {
            uid: "RUANR5L17S2026IDC457795",
            dateDebut: "",
            etat: "confirme",
            commission: null,
          },
        },
        "u",
      ).href,
    ).toBe("/reunions/RUANR5L17S2026IDC457795");
    expect(
      sourceEtape(
        { ...base, source: "dossier_an", dossier: { uid: "DLR5L17N53136", titre: "" } },
        "u",
      ).href,
    ).toBe("/dossiers/DLR5L17N53136");
    expect(sourceEtape(base, "https://petitions.senat.fr/initiatives/i-742")).toMatchObject({
      externe: true,
      href: "https://petitions.senat.fr/initiatives/i-742",
    });
  });
});

describe("morceauxDeTexte", () => {
  it("rend les liens Markdown et les adresses nues", () => {
    expect(
      morceauxDeTexte(
        "Voir [le rapport](https://www.senat.fr/r.html) ou https://videos.assemblee-nationale.fr/v.1.",
      ),
    ).toEqual([
      { texte: "Voir " },
      { texte: "le rapport", href: "https://www.senat.fr/r.html" },
      { texte: " ou " },
      {
        texte: "https://videos.assemblee-nationale.fr/v.1",
        href: "https://videos.assemblee-nationale.fr/v.1",
      },
      { texte: "." },
    ]);
  });

  it("laisse un lien non http en texte", () => {
    expect(morceauxDeTexte("[clic](javascript:alert(1))")).toEqual([
      { texte: "[clic](javascript:alert(1))" },
    ]);
  });
});

describe("morceauxDeTexte et renvois", () => {
  it("mène les personnes résolues à leur fiche CLAIR", () => {
    const renvois = [
      {
        type: "lien" as const,
        cle: "http://www.senat.fr/senateur/carrere_maryse19629c.html",
        chemin: "/senateurs/maryse-carrere",
      },
      { type: "nom" as const, cle: "Hélène Laporte", chemin: "/deputes/helene-laporte" },
    ];
    expect(
      morceauxDeTexte(
        "de Mme [Maryse CARRÈRE](http://www.senat.fr/senateur/carrere_maryse19629c.html) et Mme Hélène Laporte, rapporteure",
        renvois,
      ),
    ).toEqual([
      { texte: "de Mme " },
      { texte: "Maryse CARRÈRE", href: "/senateurs/maryse-carrere", interne: true },
      { texte: " et Mme " },
      { texte: "Hélène Laporte", href: "/deputes/helene-laporte", interne: true },
      { texte: ", rapporteure" },
    ]);
  });
});

describe("courbe des signatures", () => {
  const fichiers = {
    premierFichier: "2025-07-30",
    dernierFichier: "2026-11-30",
    sansCompteur: null,
  };
  const releves = [
    { date: "2026-11-18T00:00:00.000Z", signatures: 87_075 },
    { date: "2026-11-23T00:00:00.000Z", signatures: 96_345 },
  ];
  // Ouverte jusqu'en 2029 (n° 7121).
  const ouverte = {
    datePublication: "2026-11-03",
    dateLimite: "2029-06-19",
    collecte: "ouverte" as const,
    fichiers,
  };

  it("ne trace rien sous deux relevés", () => {
    expect(
      courbeSignatures({ ...ouverte, releves: releves.slice(0, 1), signatures: 87_075 }),
    ).toBeNull();
  });

  it("prolonge la dernière marche d’une collecte ouverte jusqu’au dernier fichier", () => {
    const c = courbe({ ...ouverte, releves, signatures: 96_345 });
    expect(c.points.map((p) => [p.date, p.signatures, p.type, p.ecart])).toEqual([
      ["2026-11-18", 87_075, "releve", null],
      ["2026-11-23", 96_345, "releve", 9_270],
      ["2026-11-30", 96_345, "inchange", 0],
    ]);
    expect(c.finCollecte).toBeNull();
  });

  it("ne prolonge pas une pétition dont le compteur a disparu du fichier", () => {
    const c = courbe({ ...ouverte, releves, signatures: null });
    expect(c.points).toHaveLength(2);
    expect(c.compteurAbsent).toBe(true);
    expect(courbe({ ...ouverte, releves, signatures: 96_345 }).compteurAbsent).toBe(false);
  });

  describe("collecte close", () => {
    // Close le 22 juillet 2026, compteur final au fichier du 27 (n° 6334).
    const close = {
      datePublication: "2026-06-26",
      dateLimite: "2026-07-22",
      collecte: "close" as const,
      fichiers,
    };
    const pendant = [
      { date: "2026-07-03T00:00:00.000Z", signatures: 97_711 },
      { date: "2026-07-20T00:00:00.000Z", signatures: 714_000 },
    ];

    it("s’arrête au fichier qui suit la clôture, sans s’étirer jusqu’au dernier fichier lu", () => {
      const c = courbe({
        ...close,
        releves: [...pendant, { date: "2026-07-27T00:00:00.000Z", signatures: 732_086 }],
        signatures: 732_086,
      });
      expect(c.points.map((p) => [p.date, p.type])).toEqual([
        ["2026-07-03", "releve"],
        ["2026-07-20", "releve"],
        ["2026-07-27", "releve"],
      ]);
      expect(c.finCollecte).toBe("2026-07-22");
      expect(c.corrections).toBeNull();
    });

    it("prolonge jusqu’à la date limite quand le compteur n’a plus bougé", () => {
      const c = courbe({ ...close, releves: pendant, signatures: 714_000 });
      expect(c.points[c.points.length - 1]).toMatchObject({
        date: "2026-07-22",
        type: "fin_collecte",
        signatures: 714_000,
        ecart: 0,
      });
    });

    it("signale à part les corrections tardives, hors de la courbe", () => {
      const c = courbe({
        ...close,
        releves: [...pendant, { date: "2026-12-22T00:00:00.000Z", signatures: 713_980 }],
        signatures: 713_980,
      });
      expect(c.points.map((p) => p.date)).toEqual(["2026-07-03", "2026-07-20", "2026-07-22"]);
      expect(c.corrections).toEqual({ nombre: 1, ecart: -20, derniere: "2026-12-22" });
      expect(c.baisses).toBe(0);
    });

    it("ne trace rien pour une pétition close avant les archives (n° 92)", () => {
      expect(
        courbeSignatures({
          ...close,
          datePublication: "2021-08-09",
          dateLimite: "2022-02-09",
          releves: [
            { date: "2025-07-30T00:00:00.000Z", signatures: 11_092 },
            { date: "2025-12-22T00:00:00.000Z", signatures: 11_086 },
          ],
          signatures: 11_086,
        }),
      ).toBeNull();
    });

    it("garde la date limite pas encore atteinte au dernier fichier", () => {
      const c = courbe({
        ...close,
        dateLimite: "2026-12-12",
        releves,
        signatures: 96_345,
      });
      expect(c.finCollecte).toBeNull();
      expect(c.points[c.points.length - 1]?.type).toBe("inchange");
    });
  });

  describe("rythme récent", () => {
    // « Non c'est Non, Monsieur Duplomb ! » (n° 5103), ouverte, en plateau.
    const longue = [
      { date: "2026-04-29T00:00:00.000Z", signatures: 100_000 },
      { date: "2026-05-25T00:00:00.000Z", signatures: 410_000 },
      { date: "2026-08-17T00:00:00.000Z", signatures: 432_498 },
      { date: "2026-11-23T00:00:00.000Z", signatures: 448_613 },
    ];

    it("chiffre l’écart des trois derniers mois d’une collecte ouverte", () => {
      const c = courbe({
        ...ouverte,
        datePublication: "2026-04-20",
        releves: longue,
        signatures: 448_613,
      });
      // Le 30 novembre moins 91 jours : la marche du 17 août est en cours.
      expect(c.rythme).toEqual({ type: "gain", gain: 448_613 - 432_498 });
    });

    it("dit depuis quand le compteur n’a pas bougé", () => {
      const c = courbe({
        ...ouverte,
        datePublication: "2026-04-20",
        releves: longue.slice(0, 2),
        signatures: 410_000,
      });
      expect(c.rythme).toEqual({ type: "inchange", depuis: "2026-05-25" });
    });

    it("se tait sur une courbe plus courte que la fenêtre, ou une collecte close", () => {
      expect(courbe({ ...ouverte, releves, signatures: 96_345 }).rythme).toBeNull();
      const close = {
        ...ouverte,
        collecte: "close" as const,
        dateLimite: "2026-11-25",
        datePublication: "2026-04-20",
      };
      expect(courbe({ ...close, releves: longue, signatures: 448_613 }).rythme).toBeNull();
    });
  });

  it("dit pourquoi la courbe commence tard", () => {
    // Plus ancienne que les archives (loi Duplomb, n° 3014).
    expect(
      courbe({ ...ouverte, releves, signatures: 96_345, datePublication: "2025-07-10" })?.debut,
    ).toEqual({ archives: "2025-07-30", sansCompteur: null });
    // Absente des fichiers un temps (n° 5820).
    const sansCompteur = { du: "2026-06-15", au: "2026-11-16", fichiers: 23 };
    expect(
      courbe({
        ...ouverte,
        releves,
        signatures: 96_345,
        datePublication: "2026-06-10",
        fichiers: { ...fichiers, sansCompteur },
      }).debut,
    ).toEqual({ archives: null, sansCompteur });
  });

  it("compte les baisses du compteur sans les corriger", () => {
    const c = courbe({
      ...ouverte,
      releves: [...releves, { date: "2026-11-30T00:00:00.000Z", signatures: 96_300 }],
      signatures: 96_300,
    });
    expect(c.baisses).toBe(1);
    expect(c.points[2]).toMatchObject({ signatures: 96_300, ecart: -45, type: "releve" });
  });
});

describe("graduations de l’axe des temps", () => {
  const pt = (date: string) => ({
    date,
    t: Date.parse(`${date}T00:00:00Z`),
    signatures: 0,
    type: "releve" as const,
    ecart: null,
  });

  it("gradue au 1er du mois sur une longue période, six au plus", () => {
    const g = graduationsTemps([pt("2025-07-30"), pt("2026-11-30")]);
    expect(g.length).toBeLessThanOrEqual(6);
    expect(g.map((t) => new Date(t).toISOString().slice(0, 10))).toEqual([
      "2025-08-01",
      "2025-11-01",
      "2026-02-01",
      "2026-05-01",
      "2026-08-01",
      "2026-11-01",
    ]);
  });

  it("reprend les dates des relevés sur une courte période", () => {
    const points: PointsCourbe = [pt("2026-11-18"), pt("2026-11-23"), pt("2026-11-30")];
    expect(graduationsTemps(points)).toEqual(points.map((p) => p.t));
  });
});

describe("graduations de l’axe des signatures", () => {
  it("prend des pas ronds, du zéro au-dessus du maximum", () => {
    expect(graduationsSignatures(2_131_368)).toEqual([
      0, 500_000, 1_000_000, 1_500_000, 2_000_000, 2_500_000,
    ]);
    expect(graduationsSignatures(96_345)).toEqual([0, 20_000, 40_000, 60_000, 80_000, 100_000]);
    expect(graduationsSignatures(732_086)).toEqual([0, 200_000, 400_000, 600_000, 800_000]);
    expect(graduationsSignatures(100_000)).toEqual([0, 20_000, 40_000, 60_000, 80_000, 100_000]);
    expect(graduationsSignatures(14)).toEqual([0, 5, 10, 15]);
  });
});
