import type { ActivitesListeesPage } from "@clair/data";
import {
  activitesQueryOf,
  LobbyingActionsScreen,
  parseLobbyingActionsParams,
} from "@clair/screens";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchListe } from "@/lib/api-server.ts";

export const revalidate = 3600;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export const generateMetadata = async ({ searchParams }: Props): Promise<Metadata> => {
  const { page } = parseLobbyingActionsParams(await searchParams);
  const suffixe = page > 1 ? ` — page ${page}` : "";
  return {
    title: `Activités de lobbying${suffixe}`,
    description:
      "Toutes les activités de lobbying déclarées auprès de la HATVP : responsables et décisions visés, domaines et dates de publication, sur CLAIR.vote.",
    alternates: {
      canonical: page > 1 ? `/lobbying/actions?page=${page}` : "/lobbying/actions",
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
  const params = parseLobbyingActionsParams(raw);
  const initialData = await fetchListe<ActivitesListeesPage>(
    "/lobbying/activites",
    enChaines(activitesQueryOf(params)),
  );
  if (params.page > 1 && initialData?.data.length === 0) notFound();
  return <LobbyingActionsScreen params={raw} initialData={initialData ?? undefined} />;
};

export default Page;
