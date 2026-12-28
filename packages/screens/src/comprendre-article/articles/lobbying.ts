/** Fiche « Le lobbying en France » (reprise de apps/web/app/comprendre/lobbying/page.tsx). */
import { Briefcase, Building2, TrendingUp, Users } from "lucide-react";
import { paragraph, strong } from "../../shared/rich-text/rich-text.ts";
import type { ComprendreArticle } from "../types.ts";
import { textCard } from "./helpers.ts";

export const lobbying: ComprendreArticle = {
  slug: "lobbying",
  title: "Le lobbying en France",
  shortTitle: "Le lobbying",
  icon: Briefcase,
  summary: "HATVP, déclarations, secteurs d'activité",
  sections: [
    {
      title: "Cadre légal",
      blocks: [
        paragraph([
          "Depuis la ",
          strong("loi Sapin II (2016)"),
          ", les représentants d'intérêts (lobbyistes) doivent s'inscrire sur un registre tenu par la ",
          strong("HATVP"),
          " (Haute Autorité pour la Transparence de la Vie Publique).",
        ]),
        paragraph(
          "Cette obligation de transparence concerne toute personne morale ou physique qui entre en contact avec un décideur public (parlementaire, ministre, haut fonctionnaire) pour influencer une décision publique.",
        ),
      ],
    },
    {
      title: "Ce qui est déclaré",
      blocks: [
        {
          type: "cards",
          columns: 2,
          cards: [
            textCard(
              "Activités de lobbying",
              "Une fiche par activité et par exercice : son objet, les responsables publics et les décisions visés, les actions menées. La date de l'action n'est pas publiée.",
            ),
            textCard(
              "Responsables publics visés",
              "Un ou plusieurs types de responsables : parlementaires, ministres, conseillers, administration. Le répertoire ne demande pas le nom de la personne contactée. Certaines organisations le citent dans l'objet ou l'observation, qu'elles rédigent librement.",
            ),
            textCard(
              "Dépenses",
              "Les dépenses de lobbying de chaque exercice, déclarées par tranches.",
            ),
            textCard(
              "Identité",
              "Nom, type d'organisation (entreprise, association, syndicat...), secteur d'activité, effectif consacré au lobbying.",
            ),
          ],
        },
      ],
    },
    {
      title: "Les statistiques sur CLAIR",
      blocks: [
        paragraph("Sur la page Lobbying, CLAIR affiche des indicateurs tirés du registre HATVP."),
        {
          type: "cards",
          columns: 2,
          cards: [
            {
              ...textCard(
                "Dépenses déclarées",
                "Sur chaque fiche, la tranche de dépenses du dernier exercice déclaré (ex : entre 100 000 € et 200 000 €). La HATVP ne publie pas de montant exact : CLAIR n’en calcule donc aucun total.",
              ),
              icon: TrendingUp,
            },
            {
              ...textCard(
                "Organisations inscrites",
                "Nombre de représentants d’intérêts inscrits au répertoire de la HATVP : entreprises, associations, cabinets de conseil, syndicats, organisations professionnelles.",
              ),
              icon: Building2,
            },
            {
              ...textCard(
                "Activités déclarées",
                "Les fiches d’activité publiées par la HATVP. Une organisation en remplit une par activité et par exercice.",
              ),
              icon: Briefcase,
            },
            {
              ...textCard(
                "Secteurs",
                "Les domaines d’activité déclarés par les représentants d’intérêts : énergie, santé, numérique, agriculture, etc.",
              ),
              icon: Users,
            },
          ],
        },
      ],
    },
  ],
  actions: [{ label: "Explorer le lobbying", href: "/lobbying" }],
};
