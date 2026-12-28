import type { GouvernementsReponse } from "@clair/data";
import { filArianeJsonLd, GouvernementsListeScreen } from "@clair/screens";
import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd.tsx";
import { fetchListe } from "@/lib/api-server.ts";
import { SITE_URL } from "@/lib/env.ts";

// Les données ne changent qu'avec l'ingestion de la nuit.
export const revalidate = 3600;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export const metadata: Metadata = {
  title: "Gouvernements de la Ve République depuis 1959",
  description:
    "Tous les gouvernements de la Ve République, de Debré à aujourd’hui : Premier ministre, président de la République, dates et composition, d’après les décrets de composition et l’open data de l’Assemblée nationale.",
  alternates: { canonical: "/gouvernements" },
};

/** Liste rendue côté serveur ; API injoignable : chargement dans le navigateur. */
const Page = async ({ searchParams }: Props) => {
  const initialData = await fetchListe<GouvernementsReponse>("/gouvernements");
  return (
    <>
      <JsonLd
        data={[filArianeJsonLd(SITE_URL, [{ nom: "Gouvernements", chemin: "/gouvernements" }])]}
      />
      <GouvernementsListeScreen
        params={await searchParams}
        initialData={initialData ?? undefined}
        maintenant={Date.now()}
      />
    </>
  );
};

export default Page;
