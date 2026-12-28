import type { Chambre } from "@clair/data";
import { ChartColumn, GitCompareArrows } from "lucide-react";
import { AllerPlusLoin } from "../shared/aller-plus-loin/AllerPlusLoin.tsx";
import { CHAMBRE_CONFIG } from "../shared/parlementaires/chambre.ts";

/**
 * « Aller plus loin », sous les mandats : le rang de l'élu dans le classement, le comparateur et,
 * pour qui a été ministre, celui des ministres (`FicheCompareCallout` d'apps/web).
 */
export const FicheComparer = ({
  chambre,
  slug,
  ministre,
}: {
  chambre: Chambre;
  slug: string;
  /** Slug de membre du Gouvernement d'un élu qui a été ministre. */
  ministre?: string | null;
}) => {
  const { chemin, singulier } = CHAMBRE_CONFIG[chambre];
  return (
    <AllerPlusLoin
      actions={[
        {
          href: `/classements?chambre=${chambre}&highlight=${slug}`,
          icone: ChartColumn,
          titre: "Voir son rang dans le classement",
          description: "Présence, loyauté, interventions, amendements face aux autres élus.",
        },
        {
          href: `${chemin}?compare=${slug}`,
          icone: GitCompareArrows,
          titre: `Comparer avec un autre ${singulier}`,
          description: "Mettez deux parcours côte à côte, indicateur par indicateur.",
        },
        ...(ministre
          ? [
              {
                href: `/gouvernements/membres?compare=${ministre}`,
                icone: GitCompareArrows,
                titre: "Comparer avec un autre ministre",
                description: "Textes portés, questions reçues, réponses en séance, côte à côte.",
              },
            ]
          : []),
      ]}
    />
  );
};
