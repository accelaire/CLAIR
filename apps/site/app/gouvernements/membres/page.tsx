import type { GouvernementsReponse, MembresReponse } from "@clair/data";
import {
  filArianeJsonLd,
  MinistresListeScreen,
  ministresDe,
  optionsGouvernements,
} from "@clair/screens";
import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd.tsx";
import { fetchListe } from "@/lib/api-server.ts";
import { SITE_URL } from "@/lib/env.ts";

export const revalidate = 3600;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export const metadata: Metadata = {
  title: "Ministres : tous les membres du Gouvernement depuis 1959",
  description:
    "Les ministres, ministres délégués et secrétaires d’État de chaque gouvernement depuis 1959, par portefeuille et par gouvernement : leurs postes, leurs projets de loi, les questions des parlementaires. Comparez-les deux à quatre.",
  alternates: { canonical: "/gouvernements/membres" },
};

/** Liste filtrée rendue côté serveur ; API injoignable : chargement dans le navigateur. */
const Page = async ({ searchParams }: Props) => {
  const [membres, gouvernements] = await Promise.all([
    fetchListe<MembresReponse>("/gouvernements/membres"),
    fetchListe<GouvernementsReponse>("/gouvernements"),
  ]);
  return (
    <>
      <JsonLd
        data={[
          filArianeJsonLd(SITE_URL, [
            { nom: "Gouvernements", chemin: "/gouvernements" },
            { nom: "Ministres", chemin: "/gouvernements/membres" },
          ]),
        ]}
      />
      <MinistresListeScreen
        params={await searchParams}
        initialData={{
          ministres: membres ? ministresDe(membres) : undefined,
          gouvernements: gouvernements ? optionsGouvernements(gouvernements) : undefined,
        }}
      />
    </>
  );
};

export default Page;
