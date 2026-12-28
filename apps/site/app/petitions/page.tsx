import type { PetitionsResponse } from "@clair/data";
import { PetitionsListeScreen, parsePetitionsListeParams, petitionsQueryOf } from "@clair/screens";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchListe } from "@/lib/api-server.ts";

export const revalidate = 3600;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const DESCRIPTION =
  "Les pétitions déposées à l'Assemblée nationale et au Sénat, et ce qu'elles deviennent : rapporteur nommé, décision de la commission, rapport. Signatures et parcours sur CLAIR.vote.";

export const generateMetadata = async ({ searchParams }: Props): Promise<Metadata> => {
  const { page } = parsePetitionsListeParams(await searchParams);
  const suffixe = page > 1 ? ` — page ${page}` : "";
  return {
    title: `Pétitions citoyennes${suffixe}`,
    description: DESCRIPTION,
    alternates: { canonical: page > 1 ? `/petitions?page=${page}` : "/petitions" },
    openGraph: {
      title: "Pétitions citoyennes — Assemblée nationale & Sénat",
      description: "Suivez les pétitions qui arrivent en commission et ce qu'elles deviennent.",
    },
  };
};

/** Paramètres de requête en chaînes, valeurs vides omises. */
const enChaines = (query: Record<string, string | number | null>) =>
  Object.fromEntries(
    Object.entries(query)
      .filter(([, value]) => value !== null && value !== "")
      .map(([key, value]) => [key, String(value)]),
  );

const Page = async ({ searchParams }: Props) => {
  const raw = await searchParams;
  const params = parsePetitionsListeParams(raw);
  const initialData = await fetchListe<PetitionsResponse>(
    "/petitions",
    enChaines(petitionsQueryOf(params)),
  );
  // Au-delà de la dernière page, l'API répond une liste vide : pas de pages explorables sans fin.
  if (params.page > 1 && initialData?.data.length === 0) notFound();
  return (
    <PetitionsListeScreen
      params={raw}
      initialData={initialData ?? undefined}
      maintenant={Date.now()}
    />
  );
};

export default Page;
