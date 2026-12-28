import type { ComparaisonMembres, MembresReponse } from "@clair/data";
import { filArianeJsonLd, MinistresComparateurScreen, ministresCompares } from "@clair/screens";
import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd.tsx";
import { fetchListe } from "@/lib/api-server.ts";
import { SITE_URL } from "@/lib/env.ts";

export const revalidate = 3600;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Une seule adresse canonique, sans paramètre, et hors du plan du site. */
export const metadata: Metadata = {
  title: "Comparer des ministres : textes portés, questions, réponses en séance",
  description:
    "Deux à quatre membres du Gouvernement côte à côte, sur leurs postes ministériels : projets de loi portés, questions des parlementaires reçues et réponses, réponses en séance, application des lois issues de leurs projets.",
  alternates: { canonical: "/gouvernements/membres/comparer" },
};

const Page = async ({ searchParams }: Props) => {
  const params = await searchParams;
  const membres = await fetchListe<MembresReponse>("/gouvernements/membres");
  const connus = membres?.data.map(({ slug }) => slug);
  const choisis = ministresCompares(params, connus ?? []);
  const comparaison =
    choisis.length > 1
      ? await fetchListe<ComparaisonMembres>("/gouvernements/membres/comparer", {
          slugs: choisis.join(","),
        })
      : null;
  return (
    <>
      <JsonLd
        data={[
          filArianeJsonLd(SITE_URL, [
            { nom: "Gouvernements", chemin: "/gouvernements" },
            { nom: "Ministres", chemin: "/gouvernements/membres" },
            { nom: "Comparer", chemin: "/gouvernements/membres/comparer" },
          ]),
        ]}
      />
      <MinistresComparateurScreen
        params={params}
        initialData={{ connus, comparaison: comparaison ?? undefined }}
        maintenant={Date.now()}
      />
    </>
  );
};

export default Page;
