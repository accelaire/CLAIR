/** Parcours « Comprendre le lobbying » (repris de apps/web/app/guide/comprendre-le-lobbying/page.tsx). */
import { Briefcase } from "lucide-react";
import type { GuideArticle } from "../types.ts";

export const comprendreLeLobbying: GuideArticle = {
  slug: "comprendre-le-lobbying",
  title: "Comprendre le lobbying",
  icon: Briefcase,
  summary: "Explorer les représentants d'intérêts et leurs actions",
  intro:
    "En 5 étapes, apprenez à explorer les représentants d'intérêts et leurs activités de lobbying sur CLAIR.",
  steps: [
    {
      title: "Accéder à la page Lobbying",
      description:
        "Rendez-vous sur la page Lobbying pour voir l’ensemble des représentants d’intérêts enregistrés auprès de la HATVP.",
    },
    {
      title: "Lire les statistiques générales",
      description:
        "En haut de page, trois indicateurs : nombre d’organisations inscrites, nombre d’activités déclarées, et nombre de secteurs d’activité représentés.",
    },
    {
      title: "Filtrer par secteur ou type",
      description:
        "Utilisez les filtres pour explorer par secteur d’activité (énergie, santé, numérique...) ou par type d’organisation (entreprise, association, syndicat...).",
    },
    {
      title: "Consulter une fiche lobbyiste",
      description:
        "Cliquez sur une organisation pour voir sa dernière déclaration : tranche de dépenses, effectif, activités déclarées avec tous les responsables publics visés, et clients pour un cabinet.",
    },
    {
      title: "Lire les dates et les responsables visés",
      description:
        "La HATVP publie les types de responsables publics visés (un parlementaire, un membre du Gouvernement...), sans demander leur nom. Un nom cité dans l’objet ou l’observation l’est par l’organisation elle-même. La date affichée est celle de la publication de la déclaration : la date de l’action n’est pas publiée.",
    },
  ],
  start: { label: "Explorer le lobbying", href: "/lobbying" },
};
