"use client";

import {
  type InfiniteData,
  QueryClient,
  QueryClientProvider,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useState } from "react";
import { type ApiClient, ApiError, type Query } from "./client.ts";

const ApiContext = createContext<ApiClient | null>(null);

/** Réglages des requêtes : données fraîches une minute, une seule nouvelle tentative, pas sur 404. */
export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) =>
          !(error instanceof ApiError && error.status === 404) && failureCount < 1,
      },
    },
  });

/** Fournit le client d'API et le cache de requêtes à l'application. */
export const ApiProvider = ({
  client,
  queryClient,
  children,
}: {
  client: ApiClient;
  queryClient?: QueryClient;
  children: ReactNode;
}) => {
  const [cache] = useState(() => queryClient ?? createQueryClient());
  return (
    <ApiContext.Provider value={client}>
      <QueryClientProvider client={cache}>{children}</QueryClientProvider>
    </ApiContext.Provider>
  );
};

export const useApiClient = () => {
  const client = useContext(ApiContext);
  if (!client) throw new Error("useApiClient : ApiProvider manquant");
  return client;
};

/**
 * Requête GET mise en cache. `initialData` : données chargées par la route côté serveur
 * (rendu et référencement), reprises sans nouvel appel. `refetchInterval` (ms) : relecture
 * périodique, pour une donnée qui change pendant la visite (les directs de l'agenda).
 */
export const useApiQuery = <T,>(
  path: string,
  query: Query = {},
  {
    initialData,
    enabled = true,
    refetchInterval,
  }: { initialData?: T; enabled?: boolean; refetchInterval?: number } = {},
) => {
  const client = useApiClient();
  return useQuery<T>({
    queryKey: ["clair", path, query],
    queryFn: () => client.get<T>(path, query),
    initialData,
    enabled,
    ...(refetchInterval ? { refetchInterval, staleTime: refetchInterval } : {}),
  });
};

/**
 * Liste paginée lue page après page (défilement continu). `page` : première page demandée, celle
 * de l'URL ; `initialData` : cette page, chargée par la route côté serveur, reprise sans nouvel
 * appel. `suivante` donne le numéro de la page qui suit, ou `null` à la fin. `query` ne porte pas
 * `page` : une autre page de départ ou un autre filtre ouvre une autre liste.
 */
export const useApiPages = <T,>(
  path: string,
  query: Query,
  {
    page = 1,
    suivante,
    initialData,
  }: { page?: number; suivante: (derniere: T) => number | null; initialData?: T },
) => {
  const client = useApiClient();
  return useInfiniteQuery<T, Error, InfiniteData<T, number>, readonly unknown[], number>({
    queryKey: ["clair", "pages", path, query, page],
    queryFn: ({ pageParam }) => client.get<T>(path, { ...query, page: pageParam }),
    initialPageParam: page,
    getNextPageParam: suivante,
    initialData: initialData ? { pages: [initialData], pageParams: [page] } : undefined,
  });
};
