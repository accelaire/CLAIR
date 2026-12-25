import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CeQueCiteLAuteur } from '@/components/lobbying';
import { Pagination } from '@/components/Pagination';
import { fetchRessource } from '@/lib/api-server';
import { dossierTitreCourant } from '@/lib/dossiers';
import { REVALIDATE_PREUVES_S, statsSiOuvert, type AmendementEtSources } from '@/lib/lobbying-accueil';
import { EnTete } from '../[id]/Preuves';

export const dynamic = 'force-dynamic';

const CHEMIN = '/lobbying/citations';
const PAR_PAGE = 20;

interface Reponse {
  data: AmendementEtSources[];
  meta: { total: number; totalPages: number; dossier: { uid: string; titre: string | null; titreCourt: string | null } | null };
}

export const metadata: Metadata = {
  title: 'Amendements qui citent leur source',
  description: 'Les amendements dont l’auteur nomme, dans l’exposé, l’organisation à l’origine du texte ou qui le soutient, sur CLAIR.vote.',
  alternates: { canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://clair.vote'}${CHEMIN}` },
};

export default async function CitationsPage({ searchParams }: { searchParams: { page?: string; dossier?: string } }) {
  const stats = await statsSiOuvert();
  const page = Number(searchParams.page ?? 1);
  if (!stats || !Number.isInteger(page) || page < 1) notFound();
  const dossier = searchParams.dossier ? `dossier=${encodeURIComponent(searchParams.dossier)}` : '';
  const reponse = await fetchRessource<Reponse>(`${CHEMIN}?page=${page}&limit=${PAR_PAGE}${dossier && `&${dossier}`}`, REVALIDATE_PREUVES_S);
  if (!reponse || reponse.data.length === 0) notFound();
  const { total, totalPages, dossier: d } = reponse.meta;

  return (
    <div className="container mx-auto max-w-4xl px-4 py-8">
      <Link href="/lobbying" className="text-sm text-primary hover:underline">
        ← Lobbying
      </Link>
      <h1 className="mt-2 text-balance text-3xl font-bold tracking-tight">Les amendements qui citent leur source</h1>
      {d && (
        <p className="mt-3 text-lg">
          <Link href={`/dossiers/${encodeURIComponent(d.uid)}`} className="font-semibold text-primary hover:underline">
            {dossierTitreCourant(d)}
          </Link>
          <Link href={CHEMIN} className="ml-3 text-sm text-muted-foreground hover:text-foreground hover:underline">
            Voir tous les textes
          </Link>
        </p>
      )}
      <p className="mt-3 text-muted-foreground">
        {total.toLocaleString('fr-FR')} amendements dont l&apos;auteur nomme, dans l&apos;exposé, une organisation à l&apos;origine du texte ou qui le soutient. CLAIR ne
        reconnaît pas toutes les formulations : la liste est incomplète. Une erreur ?{' '}
        <a href="mailto:contact@clair.vote" className="text-primary hover:underline">
          contact@clair.vote
        </a>
      </p>
      <ul className="mt-6 space-y-4">
        {reponse.data.map(({ amendement, sources }) => (
          <li key={amendement.uid} className="space-y-3 rounded-lg border bg-card p-4">
            <EnTete amendement={amendement} />
            <div className="space-y-2 text-sm">
              <CeQueCiteLAuteur sources={sources} />
            </div>
          </li>
        ))}
      </ul>
      <Pagination basePath={dossier ? `${CHEMIN}?${dossier}` : CHEMIN} currentPage={page} totalPages={totalPages} />
    </div>
  );
}
