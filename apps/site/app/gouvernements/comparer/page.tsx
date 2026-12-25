import type { ComparaisonGouvernements, GouvernementsReponse } from "@clair/data";
import {
  filArianeJsonLd,
  GouvernementsComparateurScreen,
  gouvernementsCompares,
} from "@clair/screens";
import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd.tsx";
import { fetchListe } from "@/lib/api-server.ts";
import { SITE_URL } from "@/lib/env.ts";

export const revalidate = 3600;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Une seule adresse canonique, sans paramètre : pas une page par combinaison. */
export const metadata: Metadata = {
  title: "Comparer les gouvernements : textes, 49.3, questions, application des lois",
  description:
    "Les chiffres de deux à quatre gouvernements côte à côte : composition, projets de loi portés, recours au 49.3, motions de censure, questions des parlementaires et réponses, application des lois. Rapportés au mois, sources et couverture indiquées case par case.",
  alternates: { canonical: "/gouvernements/comparer" },
};

const Page = async ({ searchParams }: Props) => {
  const params = await searchParams;
  const gouvernements = await fetchListe<GouvernementsReponse>("/gouvernements");
  const choisis = gouvernementsCompares(params, gouvernements?.data ?? []);
  const comparaison =
    choisis.length > 1
      ? await fetchListe<ComparaisonGouvernements>("/gouvernements/comparer", {
          slugs: choisis.join(","),
        })
      : null;
  return (
    <>
      <JsonLd
        data={[
          filArianeJsonLd(SITE_URL, [
            { nom: "Gouvernements", chemin: "/gouvernements" },
            { nom: "Comparer", chemin: "/gouvernements/comparer" },
          ]),
        ]}
      />
      <GouvernementsComparateurScreen
        params={params}
        initialData={{
          gouvernements: gouvernements ?? undefined,
          comparaison: comparaison ?? undefined,
        }}
        maintenant={Date.now()}
      />
    </>
  );
};

export default Page;
