import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { CeQueCiteLAuteur } from '@/components/lobbying';
import { Pagination } from '@/components/Pagination';
import { fetchRessource } from '@/lib/api-server';
import { jourLocal } from '@/lib/lobbying';
import type { ActeurNonInscrit, AmendementEtSources } from '@/lib/lobbying-accueil';
import { REVALIDATE_PREUVES_S, statsSiOuvert } from '@/lib/lobbying-serveur';
import { EnTete } from '../../[id]/Preuves';

export const dynamic = 'force-dynamic';

const PAR_PAGE = 20;
const cheminDe = (slug: string): string => `/lobbying/acteurs/${encodeURIComponent(slug)}`;

/** `null` : inconnue, ou preuves pas encore ouvertes au public. */
async function lireActeur(slug: string): Promise<ActeurNonInscrit | null> {
  if (!(await statsSiOuvert())) return null;
  return (await fetchRessource<{ data: ActeurNonInscrit }>(cheminDe(slug), REVALIDATE_PREUVES_S))?.data ?? null;
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const acteur = await lireActeur(params.slug);
  if (!acteur) return {};
  return {
    title: `${acteur.nom} dans les amendements`,
    description: `Les amendements dont l’auteur nomme ${acteur.nom} dans l’exposé, avec la phrase exacte et leur sort, sur CLAIR.vote.`,
    alternates: { canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://clair.vote'}${cheminDe(acteur.slug)}` },
  };
}

/** Une organisation citée par des auteurs d'amendements, et absente du répertoire de la HATVP. Inscrite, elle a sa fiche. */
export default async function ActeurPage({ params, searchParams }: { params: { slug: string }; searchParams: { page?: string } }) {
  const acteur = await lireActeur(params.slug);
  if (!acteur) notFound();
  if (acteur.lobbyisteId) permanentRedirect(`/lobbying/${acteur.lobbyisteId}`);

  const page = Number(searchParams.page ?? 1);
  if (!Number.isInteger(page) || page < 1) notFound();
  const reponse = await fetchRessource<{ data: AmendementEtSources[]; meta: { totalPages: number } }>(
    `/lobbying/citations?acteur=${encodeURIComponent(acteur.slug)}&page=${page}&limit=${PAR_PAGE}`,
    REVALIDATE_PREUVES_S,
  );
  if (!reponse || reponse.data.length === 0) notFound();
  const nb = acteur.amendementsCount;

  return (
    <div className="container mx-auto max-w-4xl px-4 py-8">
      <Link href="/lobbying" className="text-sm text-primary hover:underline">
        ← Lobbying
      </Link>
      <h1 className="mt-2 text-balance break-words text-3xl font-bold tracking-tight">{acteur.nom}</h1>
      <p className="mt-3 text-lg">
        <strong>{nb.toLocaleString('fr-FR')}</strong> {nb > 1 ? 'amendements la citent' : 'amendement la cite'}
      </p>

      {acteur.groupes.length > 0 && (
        <section className="mt-4">
          <h2 className="mb-2 text-sm font-semibold">Groupes des auteurs</h2>
          <ul className="flex flex-wrap gap-1.5 text-sm">
            {acteur.groupes.map((g) => (
              <li key={`${g.chambre}${g.groupe}`} className="rounded-md border px-2 py-1">
                {g.groupe} <strong>{g.amendements.toLocaleString('fr-FR')}</strong>
                <span className="sr-only"> amendements, {g.chambre === 'senat' ? 'Sénat' : 'Assemblée nationale'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-6 rounded-lg border bg-muted/30 p-4 text-sm">
        <p>
          CLAIR ne l&apos;a pas trouvée au répertoire des représentants d&apos;intérêts de la HATVP
          {acteur.repertoireLuLe && `, lu le ${jourLocal(acteur.repertoireLuLe)}`}. Ce n&apos;est pas forcément une anomalie. La loi dispense d&apos;inscription les
          associations représentatives d&apos;élus dans leurs missions statutaires, les partis, les syndicats de fonctionnaires et les associations cultuelles. Un collectif
          sans personnalité juridique, ou une organisation qui contacte rarement les responsables publics, n&apos;a pas non plus à s&apos;inscrire.
        </p>
        <p className="mt-2 text-muted-foreground">
          CLAIR ne reconnaît pas toutes les formulations : la liste des amendements peut être incomplète. Une erreur ?{' '}
          <a href="mailto:contact@clair.vote" className="text-primary hover:underline">
            contact@clair.vote
          </a>
        </p>
      </div>

      <h2 className="mt-8 text-xl font-bold tracking-tight">Les amendements qui la citent</h2>
      <ul className="mt-4 space-y-4">
        {reponse.data.map(({ amendement, sources }) => (
          <li key={amendement.uid} className="space-y-3 rounded-lg border bg-card p-4">
            <EnTete amendement={amendement} />
            <div className="space-y-2 text-sm">
              <CeQueCiteLAuteur sources={sources} />
            </div>
          </li>
        ))}
      </ul>
      <Pagination basePath={cheminDe(acteur.slug)} currentPage={page} totalPages={reponse.meta.totalPages} />
    </div>
  );
}
