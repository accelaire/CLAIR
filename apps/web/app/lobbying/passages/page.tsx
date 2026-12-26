import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PassageCommun } from '@/components/lobbying';
import { Pagination } from '@/components/Pagination';
import { fetchRessource } from '@/lib/api-server';
import type { PassageCommun as Passage, TexteDemande } from '@/lib/lobbying-accueil';
import { REVALIDATE_PREUVES_S, statsSiOuvert } from '@/lib/lobbying-serveur';
import { RESERVE_CONCORDANCE } from '@/lib/origine-texte';
import { filtreDuTexte, TexteEnTete, type ParametresDuTexte } from '../TexteEnTete';

export const dynamic = 'force-dynamic';

const CHEMIN = '/lobbying/passages';
const PAR_PAGE = 10;

export const metadata: Metadata = {
  title: 'Passages communs aux déclarations de lobbying et aux amendements',
  description: 'Les passages qu’on lit à la fois dans une activité déclarée à la HATVP et dans des amendements, côte à côte, sur CLAIR.vote.',
  alternates: { canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://clair.vote'}${CHEMIN}` },
};

export default async function PassagesPage({ searchParams }: { searchParams: ParametresDuTexte }) {
  const stats = await statsSiOuvert();
  const page = Number(searchParams.page ?? 1);
  if (!stats || !Number.isInteger(page) || page < 1) notFound();
  const filtre = filtreDuTexte(searchParams);
  const reponse = await fetchRessource<{ data: Passage[]; meta: { total: number; totalPages: number; texte: TexteDemande | null } }>(
    `${CHEMIN}?page=${page}&limit=${PAR_PAGE}${filtre && `&${filtre}`}`,
    REVALIDATE_PREUVES_S,
  );
  if (!reponse || reponse.data.length === 0) notFound();

  return (
    <div className="container mx-auto px-4 py-8">
      <Link href="/lobbying" className="text-sm text-primary hover:underline">
        ← Lobbying
      </Link>
      <h1 className="mt-2 text-balance text-3xl font-bold tracking-tight">Les mêmes mots, à la HATVP et dans les amendements</h1>
      <TexteEnTete texte={reponse.meta.texte} chemin={CHEMIN} />
      <p className="mt-3 max-w-3xl text-muted-foreground">
        {reponse.meta.total.toLocaleString('fr-FR')} {reponse.meta.total > 1 ? 'passages, lus chez le plus de groupes politiques d’abord' : 'passage'}. Chaque amendement a été déposé pendant l&apos;exercice
        déclaré. {RESERVE_CONCORDANCE} Une erreur ?{' '}
        <a href="mailto:contact@clair.vote" className="text-primary hover:underline">
          contact@clair.vote
        </a>
      </p>
      <ul className="mt-8 space-y-6">
        {reponse.data.map((p) => (
          <li key={p.fiche} className="rounded-2xl bg-muted/50 p-3">
            {p.theme && <p className="mb-2 px-2 text-sm font-medium text-muted-foreground">{p.theme}</p>}
            <PassageCommun passage={p} />
          </li>
        ))}
      </ul>
      <Pagination basePath={filtre ? `${CHEMIN}?${filtre}` : CHEMIN} currentPage={page} totalPages={reponse.meta.totalPages} />
    </div>
  );
}
