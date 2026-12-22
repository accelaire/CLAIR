import { describe, expect, it } from 'vitest';
import { libelleCourtDuVote, titreDansLeDossier } from './titre-scrutin-dossier';

describe('titreDansLeDossier', () => {
  it("retire l'intitulé du texte et garde la lecture (Assemblée)", () => {
    expect(
      titreDansLeDossier(
        "l'amendement n° 1146 (rect.) de M. Balanant à l'article 30 (examen prioritaire) de la proposition de loi apportant une réponse intégrale au phénomène des violences sexuelles (première lecture).",
      ),
    ).toBe("L'amendement n° 1146 (rect.) de M. Balanant à l'article 30 (examen prioritaire) · première lecture");
    expect(titreDansLeDossier("l'article 13 du projet de loi de finances pour 2027 (première lecture).")).toBe(
      "L'article 13 · première lecture",
    );
  });

  it('retire le « sur » et l’intitulé du Sénat', () => {
    expect(
      titreDansLeDossier(
        "sur l'amendement n° 304 rectifié quater, repris par Mme Colombe Brossel, à l'article 5 quater du projet de loi relatif à la protection des enfants",
      ),
    ).toBe("L'amendement n° 304 rectifié quater, repris par Mme Colombe Brossel, à l'article 5 quater");
    expect(titreDansLeDossier("sur l'ensemble du projet de loi relatif à la réparation des dommages")).toBe(
      "L'ensemble du texte",
    );
  });

  it("rend tel quel un titre sans renvoi au texte", () => {
    expect(titreDansLeDossier('la proposition de loi apportant une réponse intégrale (première lecture).')).toBe(
      'La proposition de loi apportant une réponse intégrale (première lecture)',
    );
    expect(titreDansLeDossier('la motion de censure déposée par M. Vallaud.')).toBe('La motion de censure déposée par M. Vallaud');
  });
});

describe('libelleCourtDuVote', () => {
  it.each<[string, string]>([
    // Amendement seul — Sénat
    [
      "sur l'amendement n° 108, présenté par le Gouvernement, à l'article 5 du projet de loi de cohésion républicaine par la lutte contre le racisme et l'antisémitisme",
      'Amendement 108 · Gouvernement · art. 5',
    ],
    [
      "sur l'amendement n° 11, présenté par M. Marc Péré et les membres du groupe Écologiste - Solidarité et Territoires, à l'article 1er de la proposition de loi visant à garantir la gratuité des parkings des hôpitaux publics pour les patients, les visiteurs et les personnels sur leur temps de travail",
      'Amendement 11 · M. Marc Péré · art. 1er',
    ],
    [
      "sur l'amendement n° 12, présenté par M. Frank Giletti et les membres du groupe Union Nationale pour les Territoires, à l'article unique du projet de loi constitutionnelle pour une Corse autonome au sein de la République",
      'Amendement 12 · M. Frank Giletti · art. unique',
    ],
    [
      "sur l'amendement n° 13 rectifié bis, présenté par M. Cédric Chevalier et plusieurs de ses collègues, à l'article 1er A de la proposition de loi visant à valoriser la réserve communale de sécurité civile",
      'Amendement 13 rect. bis · M. Cédric Chevalier · art. 1er A',
    ],
    [
      "sur l'amendement n° 14 rectifié, présenté par M. Guillaume Gontard et les membres du groupe Écologiste - Solidarité et Territoires, à l'article 1er de la proposition de loi visant à moderniser et rééquilibrer le fonctionnement du titre-restaurant",
      'Amendement 14 rect. · M. Guillaume Gontard · art. 1er',
    ],
    [
      "sur l'amendement n° 1511 rectifié, présenté par M. François Bonhomme et plusieurs de ses collègues, tendant à insérer un article additionnel après l'article 7 du projet de loi de financement de la sécurité sociale pour 2027",
      "Amendement 1511 rect. · M. François Bonhomme · article additionnel après l'art. 7",
    ],
    [
      "sur l'amendement n° 1749, présenté par M. Olivier Henno au nom de la commission des affaires sociales, à l'article 7 du projet de loi de financement de la sécurité sociale pour 2027",
      'Amendement 1749 · commission des affaires sociales · art. 7',
    ],
    [
      "sur l'amendement n° 1753 rectifié, repris par M. Vincent Louault, tendant à insérer un article additionnel après l'article 35 du projet de loi de financement de la sécurité sociale pour 2027",
      "Amendement 1753 rect. · M. Vincent Louault · article additionnel après l'art. 35",
    ],
    [
      "sur l'amendement n° 1760, présenté par M. Olivier Henno au nom de la commission des affaires sociales, à l'article 7 du projet de loi de financement de la sécurité sociale pour 2027",
      'Amendement 1760 · commission des affaires sociales · art. 7',
    ],
    [
      "sur l'amendement n° 65, présenté par M. Gabriel Amard, à l'intitulé du projet de loi de cohésion républicaine par la lutte contre le racisme et l'antisémitisme",
      'Amendement 65 · M. Gabriel Amard · intitulé du texte',
    ],
    [
      "sur l'amendement n° I-2269 rectifié bis, présenté par Mme Sophie Primas et plusieurs de ses collègues, tendant à insérer un article additionnel après l'article 7 du projet de loi de finances pour 2027",
      "Amendement I-2269 rect. bis · Mme Sophie Primas · article additionnel après l'art. 7",
    ],

    // Amendement seul — Assemblée
    [
      "l'amendement n° 112 de Mme Le Meur à l'article 7 du projet de loi visant la relance et la décentralisation du logement (nouvelle lecture).",
      'Amendement 112 · Mme Le Meur · art. 7',
    ],
    [
      "l'amendement n° 121 de Mme Bentorki de suppression de l'article 2 bis du projet de loi visant la relance et la décentralisation du logement (nouvelle lecture).",
      "Amendement 121 · Mme Bentorki · suppression de l'art. 2 bis",
    ],
    [
      "l'amendement n° 127 de Mme Bentorki à l'article 4 du projet de loi visant la relance et la décentralisation du logement (nouvelle lecture).",
      'Amendement 127 · Mme Bentorki · art. 4',
    ],
    [
      "l'amendement n° 12 de Mme Erodi à l'article 2 bis de la proposition de loi visant à renforcer la protection et l'accompagnement des dirigeants d'entreprise confrontés à la maladie (première lecture).",
      'Amendement 12 · Mme Erodi · art. 2 bis',
    ],
    [
      "l'amendement n° 149 de M. Tavernier à l'article premier du projet de loi visant la relance et la décentralisation du logement (nouvelle lecture).",
      'Amendement 149 · M. Tavernier · art. 1er',
    ],
    [
      "l'amendement n° 16 de Mme Erodi à l'article 3 de la proposition de loi visant à renforcer la protection et l'accompagnement des dirigeants d'entreprise confrontés à la maladie (première lecture).",
      'Amendement 16 · Mme Erodi · art. 3',
    ],
    [
      "l'amendement n° 278 (rect.) de M. Echaniz à l'article 7 du projet de loi visant la relance et la décentralisation du logement (nouvelle lecture).",
      'Amendement 278 rect. · M. Echaniz · art. 7',
    ],
    [
      "l'amendement n° 9 de Mme Hamdane après l'article premier de la proposition de loi instaurant une négociation obligatoire sur la situation des parents isolés (première lecture).",
      "Amendement 9 · Mme Hamdane · après l'art. 1er",
    ],

    // Amendements identiques — Assemblée
    [
      "l'amendement n° 108 de M. Echaniz et les amendements identiques suivants à l'article 4 du projet de loi visant la relance et la décentralisation du logement (nouvelle lecture).",
      'Amendement 108 et ses identiques · M. Echaniz · art. 4',
    ],
    [
      "l'amendement n° 119 de M. Piquemal et l'amendement identique suivant de suppression de l'article 2 du projet de loi visant la relance et la décentralisation du logement (nouvelle lecture).",
      "Amendement 119 et son identique · M. Piquemal · suppression de l'art. 2",
    ],
    [
      "l'amendement n° 120 de M. Piquemal et l'amendement identique suivant de suppression de l'article 2 bis C du projet de loi visant la relance et la décentralisation du logement (nouvelle lecture).",
      "Amendement 120 et son identique · M. Piquemal · suppression de l'art. 2 bis C",
    ],
    [
      "l'amendement n° 151 de M. Tavernier et l'amendement identique suivant à l'article premier du projet de loi visant la relance et la décentralisation du logement (nouvelle lecture).",
      'Amendement 151 et son identique · M. Tavernier · art. 1er',
    ],
    [
      "l'amendement n° 170 de M. Tavernier et les amendements identiques suivants à l'article 2 du projet de loi visant la relance et la décentralisation du logement (nouvelle lecture).",
      'Amendement 170 et ses identiques · M. Tavernier · art. 2',
    ],
    [
      "l'amendement n° 180 de M. Peu et les amendements identiques suivants de suppression de l'article 6 du projet de loi visant la relance et la décentralisation du logement (nouvelle lecture).",
      "Amendement 180 et ses identiques · M. Peu · suppression de l'art. 6",
    ],
    [
      "l'amendement n° 187 de M. Peu et les amendements identiques suivants à l'article 6 du projet de loi visant la relance et la décentralisation du logement (nouvelle lecture).",
      'Amendement 187 et ses identiques · M. Peu · art. 6',
    ],

    // Amendements identiques — Sénat
    [
      "sur les amendements identiques n° 936, présenté par Mme Cathy Apourceau-Poly et les membres du groupe Communiste Républicain Citoyen et Écologiste – Kanaky, et n° 1245, présenté par Mme Annie Le Houerou et les membres du groupe Socialiste, Écologiste et Républicain, tendant à supprimer l'article 15 du projet de loi de financement de la sécurité sociale pour 2027",
      "Amendements identiques 936 et 1245 · suppression de l'art. 15",
    ],
    [
      "sur les amendements identiques n° 9 rectifié bis, présenté par Mme Nathalie Delattre et plusieurs de ses collègues, et n° 79 rectifié bis, présenté par M. Benjamin Huin et les membres du groupe Rassemblement des démocrates, progressistes et indépendants, tendant à rétablir l'article 7 du projet de loi de cohésion républicaine par la lutte contre le racisme et l'antisémitisme",
      "Amendements identiques 9 rect. bis et 79 rect. bis · rétablissement de l'art. 7",
    ],
    [
      "sur les amendements identiques n° I-1282 rectifié bis, présenté par Mme Julie Frêche et les membres du groupe Socialiste, Écologiste et Républicain, n° I-2336 rectifié, présenté par M. Bernard Delcros et plusieurs de ses collègues, et n° I-2568, présenté par Mme Cécile Cukierman et les membres du groupe Communiste Républicain Citoyen et Écologiste - Kanaky, tendant à insérer un article additionnel après l'article 26 du projet de loi de finances pour 2027",
      "Amendements identiques I-1282 rect. bis, I-2336 rect. et I-2568 · article additionnel après l'art. 26",
    ],
    [
      "sur les amendements identiques n° I-200, présenté par M. Pierre Barros et les membres du groupe Communiste Républicain Citoyen et Écologiste – Kanaky, n° I-664, présenté par M. Aymeric Durox et les membres du groupe Union Nationale pour les Territoires, n° I-1159, présenté par Mme Florence Blatrix Contat et les membres du groupe Socialiste, Écologiste et Républicain, et n° I-2741, présenté par M. Gabriel Amard, tendant à supprimer l'article 3 du projet de loi de finances pour 2027",
      "Amendements identiques I-200, I-664, I-1159 et I-2741 · suppression de l'art. 3",
    ],
    [
      "sur les amendements identiques n° I-205, présenté par Mme Cécile Cukierman et les membres du groupe Communiste Républicain Citoyen et Écologiste - Kanaky, n° I-235, présenté par M. Jean-Baptiste Lemoyne et les membres du groupe Rassemblement des démocrates, progressistes et indépendants, n° I-830 rectifié, présenté par M. Thomas Dossus et les membres du groupe Écologiste - Solidarité et Territoires, n° I-1124, présenté par M. Frédéric Duché, n° I-1329, présenté par Mme Florence Blatrix Contat et les membres du groupe Socialiste, Écologiste et Républicain, et n° I-2813 rectifié, présenté par Mme Marie-Do Aeschlimann et plusieurs de ses collègues, tendant à supprimer l'article 36 du projet de loi de finances pour 2027",
      "Amendements identiques I-205, I-235, I-830 rect. et 3 autres · suppression de l'art. 36",
    ],

    // Sous-amendements
    [
      "sur le sous-amendement n° 41 rectifié, présenté par Mme Anne Souyris et plusieurs de ses collègues, à l'amendement n° 3 rectifié, présenté par M. Michel Canévet et M. François Bonneau, à l'article 1er de la proposition de loi visant à moderniser et rééquilibrer le fonctionnement du titre-restaurant",
      "Sous-amendement 41 rect. à l'amendement 3 rect. · Mme Anne Souyris · art. 1er",
    ],
    [
      "sur le sous-amendement n° I-3080, présenté par Mme Anne Souyris et les membres du groupe Écologiste - Solidarité et Territoires, à l'amendement n° I-5, présenté par Mme Christine Lavarde au nom de la commission des finances, tendant à insérer un article additionnel après l'article 2 du projet de loi de finances pour 2027",
      "Sous-amendement I-3080 à l'amendement I-5 · Mme Anne Souyris · article additionnel après l'art. 2",
    ],
    [
      "sur le sous-amendement n° I-3124, présenté par MM. Jean-François Husson et Michel Canévet, à l'amendement n° I-212, présenté par M. Martin Lévrier et les membres du groupe Rassemblement des démocrates, progressistes et indépendants, à l'article 3 du projet de loi de finances pour 2027",
      "Sous-amendement I-3124 à l'amendement I-212 · MM. Jean-François Husson et Michel Canévet · art. 3",
    ],
    [
      "sur les sous-amendements identiques n° II-2885 rectifié bis, présenté par Mme Isabelle Florennes et plusieurs de ses collègues, et n° II-2886, présenté par M. Cédric Perrin, à l'amendement n° II-25, présenté par Mme Christine Lavarde au nom de la commission des finances, sur les crédits de la mission « Action extérieure de l'État » figurant à l'état B du projet de loi de finances pour 2027",
      "Sous-amendements identiques II-2885 rect. bis et II-2886 à l'amendement II-25 · crédits « Action extérieure de l'État »",
    ],

    // Motions
    [
      "sur la motion n° 4, présentée par Mme Mélanie Vogel et les membres du groupe Écologiste - Solidarité et Territoires, tendant à opposer la question préalable à la proposition de loi visant à reconnaître une présomption de légitime défense pour les forces de l'ordre dans l'exercice de leurs fonctions",
      'Question préalable · Mme Mélanie Vogel',
    ],
    [
      'sur la motion n° 57 rectifiée, présentée par Mme Silvana Silvani et les membres du groupe Communiste Républicain Citoyen et Écologiste - Kanaky, tendant à opposer la question préalable au projet de loi de financement de la sécurité sociale pour 2027',
      'Question préalable · Mme Silvana Silvani',
    ],
    [
      "sur la motion n° 1, présentée par M. Fabien Gay et les membres du groupe Communiste Républicain Citoyen et Écologiste - Kanaky, tendant à opposer l'exception d'irrecevabilité à la proposition de loi visant à reconnaître une présomption de légitime défense pour les forces de l'ordre dans l'exercice de leurs fonctions",
      "Exception d'irrecevabilité · M. Fabien Gay",
    ],
    [
      'sur la motion n° 57, présentée par Mme Marianne Margaté et les membres du groupe Communiste Républicain Citoyen et Écologiste - Kanaky, tendant au renvoi en commission du projet de loi visant la relance et la décentralisation du logement',
      'Renvoi en commission · Mme Marianne Margaté',
    ],

    // Motions de censure
    [
      "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par Mme Mathilde Panot, Mme Cyrielle Chatelain, M. Stéphane Peu et 113 députés.",
      'Motion de censure (art. 49.3) · Mme Mathilde Panot, Mme Cyrielle Chatelain, M. Stéphane Peu et 113 députés',
    ],
    [
      "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par M. Stéphane Peu, Mme Mathilde Panot, Mme Cyrielle Chatelain et 115 députés.",
      'Motion de censure (art. 49.3) · M. Stéphane Peu, Mme Mathilde Panot, Mme Cyrielle Chatelain et 115 députés',
    ],

    // Repli et texte CMP
    [
      "sur l'ensemble du texte élaboré par la commission mixte paritaire sur le projet de loi relatif à la résilience des infrastructures critiques et au renforcement de la cybersécurité",
      'Ensemble du texte de la commission mixte paritaire',
    ],
    [
      "l'article premier du projet de loi visant la relance et la décentralisation du logement (nouvelle lecture).",
      "L'article premier · nouvelle lecture",
    ],
    [
      "sur les crédits de la mission « Justice » figurant à l'état B du projet de loi de finances pour 2027",
      "Les crédits de la mission « Justice » figurant à l'état B",
    ],
  ])('abrège : %s', (titre, attendu) => {
    expect(libelleCourtDuVote(titre)).toBe(attendu);
  });

  it('se replie sur titreDansLeDossier pour un titre sans renvoi au texte', () => {
    const titre = 'la déclaration du Gouvernement';
    expect(libelleCourtDuVote(titre)).toBe(titreDansLeDossier(titre));
  });

  it('tolère les espaces multiples dans le titre', () => {
    expect(
      libelleCourtDuVote(
        "sur  l'amendement n° I-865,  présenté par Mme Sophie Primas et plusieurs de ses collègues,  à l'article 7 du projet de loi de finances pour 2027",
      ),
    ).toBe('Amendement I-865 · Mme Sophie Primas · art. 7');
  });
});
