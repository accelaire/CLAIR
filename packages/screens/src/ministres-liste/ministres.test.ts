import { describe, expect, it } from "vitest";
import { gouvernementsFixture } from "../gouvernements-liste/fixtures.ts";
import { membreListeExemple, membresFixture } from "./fixtures.ts";
import { filtrerMinistres, ministresDe, optionsGouvernements, posteAffiche } from "./ministres.ts";
import { ministresParamsOf, parseMinistresParams } from "./params.ts";

const { membres, sourceHistorique } = ministresDe(membresFixture);
const noms = (filtres: Partial<Parameters<typeof filtrerMinistres>[1]>) =>
  filtrerMinistres(membres, {
    recherche: "",
    portefeuille: "",
    gouvernement: "",
    ...filtres,
  }).map((m) => m.slug);

describe("ministres", () => {
  it("ne garde que les champs affichés, et le crédit d'une photo de Commons", () => {
    expect(sourceHistorique).toBe("https://example.org/historique");
    expect(membres.map((m) => m.lien)).toEqual([
      "/gouvernements/membres/camille-exemple",
      "/senateurs/ines-fictive",
      "/gouvernements/membres/dominique-modele",
    ]);
    const photo = {
      url: "https://example.org/p.jpg",
      auteur: null,
      licence: "CC0",
      licenceUrl: null,
      source: "https://example.org/p",
    };
    const { sourceHistorique: _sans, ...reponse } = membresFixture;
    const lus = ministresDe({ ...reponse, data: [membreListeExemple({ photo })] });
    expect(lus.membres[0]).toMatchObject({
      photo: photo.url,
      credit: "Photo : CC0, Wikimedia Commons",
    });
    expect(lus.sourceHistorique).toBeNull();
  });

  it("cherche sans accents ni casse, mot par mot", () => {
    expect(noms({ recherche: "ines" })).toEqual(["ines-fictive"]);
    expect(noms({ recherche: "MODELE dominique" })).toEqual(["dominique-modele"]);
    expect(noms({ recherche: "inconnu" })).toEqual([]);
  });

  it("demande au même poste de répondre aux deux filtres", () => {
    expect(noms({ portefeuille: "culture" })).toEqual(["camille-exemple", "ines-fictive"]);
    expect(noms({ portefeuille: "culture", gouvernement: "fictif-ii" })).toEqual([]);
    expect(noms({ gouvernement: "imaginaire" })).toEqual(["camille-exemple"]);
  });

  it("montre le poste retenu par les filtres, le plus récent sinon", () => {
    const camille = membres[0];
    if (!camille) throw new Error("fixture vide");
    expect(posteAffiche(camille, { portefeuille: "culture", gouvernement: "" })?.debut).toBe(
      "2010",
    );
    expect(posteAffiche(camille, { portefeuille: "inconnu", gouvernement: "" })?.debut).toBe(
      "2025",
    );
  });

  it("réduit les gouvernements au filtre", () => {
    expect(optionsGouvernements(gouvernementsFixture)[0]).toEqual({
      slug: "fictif-ii",
      nom: "Fictif II",
      debut: "2025",
    });
  });

  it("lit et écrit l'état de la liste dans l'URL", () => {
    const params = {
      search: "ines",
      portefeuille: "culture",
      gouvernement: "fictif-i",
      page: "3",
      compare: "a,b",
    };
    expect(ministresParamsOf(parseMinistresParams(params))).toEqual(params);
    expect(ministresParamsOf(parseMinistresParams({ page: "-2" }))).toEqual({});
  });
});
