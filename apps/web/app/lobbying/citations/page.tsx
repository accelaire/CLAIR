import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CeQueCiteLAuteur } from '@/components/lobbying';
import { Pagination } from '@/components/Pagination';
import { fetchRessource } from '@/lib/api-server';
import type { AmendementEtSources, TexteDemande } from '@/lib/lobbying-accueil';
import { REVALIDATE_PREUVES_S, statsSiOuvert } from '@/lib/lobbying-serveur';
import { EnTete } from '../[id]/Preuves';
import { filtreDuTexte, TexteEnTete, type ParametresDuTexte } from '../TexteEnTete';

export const dynamic = 'force-dynamic';

const CHEMIN = '/lobbying/citations';
const PAR_PAGE = 20;

interface Reponse {
  data: AmendementEtSources[];
  meta: { total: number; totalPages: number; texte: TexteDemande | null };
}

export const metadata: Metadata = {
  title: 'Amendements qui citent leur source',
  description: 'Les amendements dont l’auteur nomme, dans l’exposé, l’organisation à l’origine du texte ou qui le soutient, sur CLAIR.vote.',
  alternates: { canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://clair.vote'}${CHEMIN}` },
};

export default async function CitationsPage({ searchParams }: { searchParams: ParametresDuTexte & { adoptes?: string } }) {
  const stats = await statsSiOuvert();
  const page = Number(searchParams.page ?? 1);
  if (!stats || !Number.isInteger(page) || page < 1) notFound();
  const adoptes = searchParams.adoptes === 'true';
  const filtre = [filtreDuTexte(searchParams), adoptes && 'adoptes=true'].filter(Boolean).join('&');
  const reponse = await fetchRessource<Reponse>(`${CHEMIN}?page=${page}&limit=${PAR_PAGE}${filtre && `&${filtre}`}`, REVALIDATE_PREUVES_S);
  if (!reponse || reponse.data.length === 0) notFound();
  const { total, totalPages, texte } = reponse.meta;

  return (
    <div className="container mx-auto max-w-4xl px-4 py-8">
      <Link href="/lobbying" className="text-sm text-primary hover:underline">
        ← Lobbying
      </Link>
      <h1 className="mt-2 text-balance text-3xl font-bold tracking-tight">Les amendements {adoptes && 'adoptés '}qui citent leur source</h1>
      <TexteEnTete texte={texte} chemin={CHEMIN} />
      <p className="mt-3 text-muted-foreground">
        {total.toLocaleString('fr-FR')} amendement{total > 1 && 's'} dont l&apos;auteur nomme, dans l&apos;exposé, une organisation à l&apos;origine du texte ou qui le soutient. CLAIR ne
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
      <Pagination basePath={filtre ? `${CHEMIN}?${filtre}` : CHEMIN} currentPage={page} totalPages={totalPages} />
    </div>
  );
}
