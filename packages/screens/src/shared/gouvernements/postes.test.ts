import type { BilanPoste, FonctionGouvernementale, MembreGouvernement } from "@clair/data";
import { describe, expect, it } from "vitest";
import {
  creditPhoto,
  cumulerBilans,
  cumulerCouvertures,
  fonctionEnCours,
  fonctionsDuMembre,
  lienPersonne,
  photoDe,
  rattachementDuMembre,
  regrouperPostes,
} from "./gouvernements.ts";

const poste = (
  uid: string,
  domaine: string | null,
  rang: number,
  dateDebut: string,
  dateFin: string | null,
  gouvernement: string,
  intituleCourt = domaine ?? "Portefeuille",
  bilan: BilanPoste | null = null,
): FonctionGouvernementale => ({
  type: "poste_ministeriel",
  uid,
  qualite: rang === 1 ? "Premier ministre" : "Ministre",
  intitule: intituleCourt,
  intituleCourt,
  rangProtocolaire: rang,
  domaine,
  dateDebut,
  dateFin,
  gouvernement: { uid: `PO-${gouvernement}`, slug: gouvernement.toLowerCase(), nom: gouvernement },
  membreSlug: "camille-exemple",
  bilan,
});

const comptes = (portes: number, promulgues: number) => ({
  total: portes,
  portes,
  parNature: {
    ordinaire: portes,
    ratification_ordonnance: 0,
    convention: 0,
    finances: 0,
    constitutionnelle: 0,
    organique: 0,
  },
  parStadePortes: { promulgue: promulgues, adopte: 0, examine: 0, depose: portes - promulgues },
});

const bilan = (portes: number, promulgues: number, an: number, senat: number): BilanPoste => ({
  textes: { chefDeFile: comptes(portes, promulgues), cosignataire: 1 },
  reponses: { assemblee: an, senat },
  premierMinistre: null,
});

// Personnes, gouvernements et postes FICTIFS : quatre reconductions, puis deux postes de chef.
const parcours = [
  poste(
    "PM-a",
    "defense",
    30,
    "2022-05-21",
    "2024-01-09",
    "Fictif A",
    "Armées",
    bilan(3, 2, 40, 10),
  ),
  poste(
    "PM-b",
    "defense",
    30,
    "2024-01-12",
    "2024-09-05",
    "Fictif B",
    "Armées",
    bilan(1, 0, 12, 3),
  ),
  poste(
    "PM-c",
    "defense",
    30,
    "2024-09-22",
    "2024-12-13",
    "Fictif C",
    "Armées et anciens combattants",
    null,
  ),
  poste(
    "PM-fictif-4",
    "defense",
    30,
    "2024-12-24",
    "2025-09-09",
    "Fictif D",
    "Armées",
    bilan(2, 1, 20, 5),
  ),
  poste("PM-parcours", "premier-ministre", 1, "2025-09-10", "2025-10-10", "Fictif E"),
  poste("PM-fictif-6", "premier-ministre", 1, "2025-10-11", null, "Fictif F"),
].reverse(); // l'API les donne du plus récent au plus ancien

describe("regrouperPostes", () => {
  it("fait une seule entrée des postes reconduits (même domaine, même rang, sans interruption)", () => {
    const entrees = regrouperPostes(parcours);
    expect(entrees.map((e) => e.postes.map((p) => p.uid))).toEqual([
      ["PM-fictif-6", "PM-parcours"],
      ["PM-fictif-4", "PM-c", "PM-b", "PM-a"],
    ]);
    const armees = entrees[1];
    expect(armees?.dateDebut).toBe("2022-05-21");
    expect(armees?.dateFin).toBe("2025-09-09");
    // Gouvernements dans l'ordre du temps, pour « Gouvernements Fictif A, Fictif B… ».
    expect(armees?.gouvernements.map((g) => g.nom)).toEqual([
      "Fictif A",
      "Fictif B",
      "Fictif C",
      "Fictif D",
    ]);
    expect(entrees[0]?.dateFin).toBeNull();
  });

  it("ne regroupe pas un changement de domaine, de rang, ou après une longue interruption", () => {
    const entrees = regrouperPostes([
      poste("c", "defense", 30, "2023-03-01", null, "C"),
      poste("b", "defense", 30, "2022-01-01", "2022-06-01", "B"), // 273 jours d'interruption
      poste("a", "defense", 20, "2021-01-01", "2021-12-31", "A"), // autre rang
      poste("z", "justice", 20, "2020-01-01", "2020-12-31", "Z"), // autre domaine
      poste("y", null, 20, "2019-01-01", "2019-12-31", "Y"),
    ]);
    expect(entrees.map((e) => e.postes.length)).toEqual([1, 1, 1, 1, 1]);
  });

  it("ne regroupe jamais une présidence de la République", () => {
    const presidence: FonctionGouvernementale = {
      ...poste("PRES", null, 0, "2017-05-14", null, "X"),
      type: "presidence",
      rangProtocolaire: null,
      gouvernement: null,
    };
    const entrees = regrouperPostes([
      presidence,
      poste("m", "economie", 30, "2014-08-26", "2016-08-30", "Fictif Z"),
    ]);
    expect(entrees).toHaveLength(2);
    expect(entrees[0]?.gouvernements).toEqual([]);
  });

  it("somme les bilans des postes regroupés, sans compter ceux qui n’en ont pas", () => {
    const armees = regrouperPostes(parcours)[1];
    expect(armees?.bilan?.textes?.chefDeFile.portes).toBe(6);
    expect(armees?.bilan?.textes?.chefDeFile.parStadePortes.promulgue).toBe(3);
    expect(armees?.bilan?.textes?.cosignataire).toBe(3);
    expect(armees?.bilan?.reponses).toEqual({ assemblee: 72, senat: 18 });
    expect(regrouperPostes(parcours)[0]?.bilan).toBeNull();
  });
});

describe("cumulerBilans", () => {
  it("rend null sans aucun bilan (postes d’avant juin 2017)", () => {
    expect(cumulerBilans([null, undefined])).toBeNull();
  });

  it("additionne les comptes de Premier ministre et met les listes bout à bout", () => {
    const pm = (engagements: number, motions: number, adoptees: number): BilanPoste => ({
      textes: null,
      reponses: { assemblee: 1, senat: 0 },
      premierMinistre: {
        engagements,
        motions,
        motionsAdoptees: adoptees,
        listeEngagements: Array.from({ length: engagements }, (_, i) => ({
          date: `2025-0${i + 1}-01`,
          dossier: { uid: `D${engagements}${i}`, titre: "PLF" },
          texte: null,
        })),
      },
    });
    const somme = cumulerBilans([pm(2, 3, 0), pm(1, 2, 1)]);
    expect(somme?.premierMinistre).toMatchObject({
      engagements: 3,
      motions: 5,
      motionsAdoptees: 1,
    });
    expect(somme?.premierMinistre?.listeEngagements).toHaveLength(3);
    expect(somme?.premierMinistre?.listeMotions).toBeUndefined();
    expect(somme?.textes).toBeNull();
    expect(somme?.reponses).toEqual({ assemblee: 2, senat: 0 });
  });
});

describe("cumulerBilans avant juin 2017 (G6, étape 3)", () => {
  it("garde null les réponses en séance d’un poste ancien, et ne les change pas en zéro", () => {
    const ancien: BilanPoste = { textes: null, reponses: null, premierMinistre: null };
    const recent: BilanPoste = {
      textes: null,
      reponses: { assemblee: 4, senat: 1 },
      premierMinistre: null,
    };
    expect(cumulerBilans([ancien, ancien])?.reponses).toBeNull();
    expect(cumulerBilans([ancien, recent])?.reponses).toEqual({ assemblee: 4, senat: 1 });
  });

  it("une couverture partielle l’emporte, chaque morceau de périmètre une fois", () => {
    const complete = { etat: "complete" as const, perimetre: null };
    const avant1997 = {
      etat: "partielle" as const,
      perimetre:
        "projets déposés au Sénat ; ministres nommés pour les seuls projets déposés au Sénat",
    };
    const apres1997 = { etat: "partielle" as const, perimetre: "projets déposés au Sénat" };
    expect(cumulerCouvertures(complete, complete)).toEqual(complete);
    expect(cumulerCouvertures(apres1997, complete)).toEqual(apres1997);
    expect(cumulerCouvertures(avant1997, apres1997)).toEqual(avant1997);
    expect(cumulerCouvertures(undefined, apres1997)).toEqual(apres1997);
  });
});

describe("lienPersonne", () => {
  const p = { acteurUid: "PA1", civilite: "M.", prenom: "Dominique", nom: "Modèle" };
  it("mène à la fiche quand la personne en a une, sinon à sa page de membre", () => {
    expect(
      lienPersonne({
        ...p,
        slug: "dominique-modele",
        parlementaire: { slug: "dominique-modele-1", chambre: "senat", photoUrl: null },
      }),
    ).toBe("/senateurs/dominique-modele-1");
    expect(lienPersonne({ ...p, slug: "dominique-modele", parlementaire: null })).toBe(
      "/gouvernements/membres/dominique-modele",
    );
    // Réponse mise en cache avant la page des membres : pas de lien inventé.
    expect(lienPersonne({ ...p, parlementaire: null })).toBeNull();
  });
});

describe("fonctionsDuMembre", () => {
  const membre: MembreGouvernement = {
    slug: "camille-exemple",
    acteurUid: "PA1",
    civilite: "M.",
    prenom: "Camille",
    nom: "Exemple",
    parlementaire: null,
    presidences: [{ uid: "PO1", dateDebut: "2017-05-14", dateFin: null }],
    postes: [
      {
        uid: "PM1",
        qualite: "Ministre",
        rangProtocolaire: 6,
        intitule: "Économie, industrie et numérique",
        intituleCourt: "Économie",
        domaine: "economie",
        dateDebut: "2014-08-26",
        dateFin: "2016-08-30",
        gouvernement: { uid: "PO2", slug: "fictif-0", nom: "Fictif Z" },
        bilan: null,
      },
    ],
  };

  it("fait des postes et des présidences les fonctions d’une frise, la présidence en cours en avant", () => {
    const fonctions = fonctionsDuMembre(membre);
    expect(fonctions.map((f) => [f.type, f.uid, f.membreSlug])).toEqual([
      ["presidence", "PO1", "camille-exemple"],
      ["poste_ministeriel", "PM1", "camille-exemple"],
    ]);
    expect(regrouperPostes(fonctions)).toHaveLength(2);
    expect(fonctionEnCours(fonctions, null)?.titre).toBe("Président de la République");
  });

  it("accorde la présidence à la civilité", () => {
    expect(fonctionsDuMembre({ ...membre, civilite: "Mme" })[0]?.qualite).toBe(
      "Présidente de la République",
    );
  });
});

describe("photoDe et creditPhoto", () => {
  const photo = {
    url: "https://example.org/x.jpg",
    auteur: "Auteur Fictif",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    source: "https://example.org/commons/x",
  };

  it("prend la photo de la fiche, sinon celle de Wikidata", () => {
    expect(photoDe({ parlementaire: { photoUrl: "https://example.org/a.jpg" }, photo })).toBe(
      "https://example.org/a.jpg",
    );
    expect(photoDe({ parlementaire: null, photo })).toBe(photo.url);
    expect(photoDe({ parlementaire: null })).toBeNull();
  });

  it("crédite l'auteur quand il est connu", () => {
    expect(creditPhoto(photo)).toBe("Photo : Auteur Fictif, CC BY-SA 4.0, Wikimedia Commons");
    expect(creditPhoto({ ...photo, auteur: null, licence: "Public domain" })).toBe(
      "Photo : Public domain, Wikimedia Commons",
    );
  });
});

describe("rattachementDuMembre", () => {
  const poste = (dateDebut: string, slug: string | null): MembreGouvernement["postes"][number] => ({
    uid: `PM-${dateDebut}`,
    qualite: "Ministre",
    intitule: "Exemple",
    intituleCourt: null,
    rangProtocolaire: 3,
    domaine: null,
    dateFin: null,
    bilan: null,
    dateDebut,
    gouvernement: slug ? { uid: slug, slug, nom: slug } : null,
  });
  it("range un ministre sous le gouvernement de son poste le plus récent", () => {
    expect(
      rattachementDuMembre({
        postes: [
          poste("2024-12-23", "fictif-4"),
          poste("2025-10-12", "fictif-6"),
          poste("2025-10-13", null),
        ],
      }),
    ).toEqual({ nom: "Gouvernement fictif-6", href: "/gouvernements/fictif-6" });
    expect(rattachementDuMembre({ postes: [] })).toBeNull();
  });
  it("range un président sous la présidence quand elle est sa fonction la plus récente", () => {
    expect(
      rattachementDuMembre({
        postes: [poste("2014-08-26", "fictif-0")],
        presidences: [{ uid: "PO739", dateDebut: "2017-05-14", dateFin: null }],
      }),
    ).toEqual({ nom: "Présidence de la République", href: "/gouvernements#PO739" });
  });
});

describe("cumulerBilans : listes de motions et rattachement sans poste", () => {
  it("met les motions bout à bout", () => {
    const motion = {
      date: "2025-01-01",
      alinea: 2,
      premierSignataire: null,
      pour: 1,
      majoriteRequise: null,
      adoptee: false,
      scrutin: { numero: 1, chambre: "assemblee", session: "2025" },
      engagementDossierUid: null,
    };
    const pm = (avecListe: boolean): BilanPoste => ({
      textes: null,
      reponses: null,
      premierMinistre: {
        engagements: 0,
        motions: 1,
        motionsAdoptees: 0,
        ...(avecListe ? { listeMotions: [motion] } : {}),
      },
    });
    const somme = cumulerBilans([pm(true), pm(false), pm(true)]);
    expect(somme?.premierMinistre?.listeMotions).toHaveLength(2);
  });
});
