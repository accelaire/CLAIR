import type { ActivitesPage, LobbyisteDetail } from "@clair/data";
import {
  activitesLobbyisteQueryOf,
  categorieEnLettres,
  etatDInscription,
  filArianeJsonLd,
  LobbyisteFicheScreen,
  lobbyisteJsonLd,
  parseLobbyisteFicheParams,
} from "@clair/screens";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { JsonLd } from "@/components/JsonLd.tsx";
import { fetchListe, fetchResource } from "@/lib/api-server.ts";
import { SITE_URL } from "@/lib/env.ts";

export const revalidate = 3600;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** L'API n'accepte qu'un UUID (400 sinon) : toute autre adresse est une page inexistante. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Un seul appel par rendu pour les métadonnées et la page. */
const loadLobbyiste = cache(async (id: string) =>
  UUID.test(id) ? fetchResource<{ data: LobbyisteDetail }>(`/lobbying/${id}`) : null,
);

export const generateMetadata = async ({ params }: Props): Promise<Metadata> => {
  const { id } = await params;
  const lobbyiste = (await loadLobbyiste(id))?.data;
  if (!lobbyiste) return {};
  const title = `${lobbyiste.nom} — Lobbying`;
  const nb = lobbyiste.actionsCount ?? 0;
  const description = [
    lobbyiste.nomUsage ? `${lobbyiste.nom} (${lobbyiste.nomUsage})` : lobbyiste.nom,
    categorieEnLettres(lobbyiste),
    lobbyiste.secteur ? `Secteur : ${lobbyiste.secteur}` : null,
    nb > 0
      ? `${nb.toLocaleString("fr-FR")} ${nb > 1 ? "activités déclarées" : "activité déclarée"}`
      : null,
    etatDInscription(lobbyiste),
    "Données HATVP sur CLAIR.vote.",
  ]
    .filter(Boolean)
    .join(". ");
  const url = `/lobbying/${lobbyiste.id}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "article" },
    twitter: { card: "summary_large_image", title, description },
  };
};

const Page = async ({ params, searchParams }: Props) => {
  const { id } = await params;
  const lobbyiste = await loadLobbyiste(id);
  if (!lobbyiste) notFound();
  const raw = await searchParams;
  const { dateFrom, dateTo, page, limit } = activitesLobbyisteQueryOf(
    parseLobbyisteFicheParams(raw),
  );
  // Une organisation sortie du répertoire n'a plus d'activité publiée.
  const activites = lobbyiste.data.sortiDuRegistreLe
    ? null
    : await fetchListe<ActivitesPage>(`/lobbying/${id}/activites`, {
        page: String(page),
        limit: String(limit),
        ...(dateFrom ? { dateFrom } : {}),
        ...(dateTo ? { dateTo } : {}),
      });
  return (
    <>
      <JsonLd
        data={[
          lobbyisteJsonLd(SITE_URL, lobbyiste.data),
          filArianeJsonLd(SITE_URL, [
            { nom: "Lobbying", chemin: "/lobbying" },
            { nom: lobbyiste.data.nom, chemin: `/lobbying/${lobbyiste.data.id}` },
          ]),
        ]}
      />
      <LobbyisteFicheScreen
        id={id}
        params={raw}
        initialData={lobbyiste}
        initialActivites={activites ?? undefined}
      />
    </>
  );
};

export default Page;
