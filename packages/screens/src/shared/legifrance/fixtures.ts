import type { RenvoiTitre } from "@clair/data";

/** Renvois FICTIFS (adresses d'exemple), repérés dans un titre inventé. */
export const renvoiExemple = (
  titre: string,
  passage: string,
  champs: Partial<RenvoiTitre> = {},
): RenvoiTitre => {
  const debut = titre.indexOf(passage);
  return {
    debut,
    fin: debut + passage.length,
    type: "article",
    article: "LEGIARTI000000000049",
    texte: "JORFTEXT000000000058",
    nature: "CONSTITUTION",
    url: "https://example.org/legifrance/49",
    numero: "49",
    alinea: 3,
    intitule: "Constitution du 4 octobre 1958",
    ...champs,
  };
};

export const titreMotionExemple =
  "la motion d'exemple déposée en application de l'article 49, alinéa 3, de la Constitution, contre la loi n° 9999-1 fictive";

export const renvoisMotionExemple: RenvoiTitre[] = [
  renvoiExemple(titreMotionExemple, "article 49, alinéa 3, de la Constitution"),
  renvoiExemple(titreMotionExemple, "loi n° 9999-1 fictive", {
    type: "texte",
    article: null,
    texte: "JORFTEXT000000009999",
    nature: "LOI",
    url: "https://example.org/legifrance/9999-1",
    numero: null,
    alinea: null,
    intitule: "Loi n° 9999-1 fictive relative aux jardins",
  }),
];
