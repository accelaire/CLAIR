import type { Metadata } from 'next';
import { fetchFromApi } from '@/lib/api-server';
import { REVALIDATE_LISTE_S, pageListe, type ParametresUrl } from '@/lib/liste-ssr';
import PageClient, { type ActivitesResponse } from './PageClient';

// Rendu à la demande, comme les autres listes : voir `lib/liste-ssr`.
export const dynamic = 'force-dynamic';

const CHEMIN = '/lobbying/activites';

/** Clés de filtre que le `PageClient` lit dans l'URL. */
const FILTRES = ['search', 'cible', 'texteVise', 'secteurs', 'sort', 'order', 'dateFrom', 'dateTo'] as const;

export const metadata: Metadata = {
  title: 'Activités déclarées par les représentants d’intérêts',
  description:
    'Ce que les représentants d’intérêts déclarent à la HATVP : objet de chaque activité, responsables publics et décisions visés, exercice concerné, sur CLAIR.vote.',
  alternates: { canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://clair.vote'}${CHEMIN}` },
};

/** Pas de pages numérotées pour les robots : chaque activité se lit déjà sur la fiche de son organisation. */
export default async function ActivitesPage({ searchParams }: { searchParams: ParametresUrl }) {
  const sansFiltre = pageListe(searchParams, FILTRES) !== null;
  const initiales = sansFiltre ? await fetchFromApi<ActivitesResponse>(`${CHEMIN}?page=1&limit=20&sort=datePublication&order=desc`, REVALIDATE_LISTE_S) : null;
  return <PageClient initiales={initiales ?? undefined} />;
}
