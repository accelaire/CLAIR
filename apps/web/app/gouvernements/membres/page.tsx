import { Suspense } from 'react';
import type { Metadata } from 'next';
import { fetchRessource } from '@/lib/api-server';
import { BreadcrumbJsonLd } from '@/components/seo/JsonLd';
import { ListeMinistres, type MinistreListe } from '@/components/gouvernements/liste-ministres';
import type { GouvernementResume, SourceGouvernements } from '@/lib/gouvernements';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://clair.vote';
const CHEMIN = '/gouvernements/membres';

// Rendu à la demande, comme la liste des députés : les filtres sont dans l'URL
// (`?portefeuille=justice`), et le HTML servi porte la liste filtrée, pas un
// squelette de chargement. Les réponses de l'API restent en cache une heure.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Ministres : tous les membres du Gouvernement depuis 2007',
  description:
    'Les ministres, ministres délégués et secrétaires d’État de chaque gouvernement depuis 2007, par portefeuille et par ' +
    'gouvernement : leurs postes, leurs projets de loi, les questions des parlementaires. Comparez-les deux à quatre.',
  alternates: { canonical: `${BASE_URL}${CHEMIN}` },
};

interface ReponseMembres {
  data: MinistreListe[];
  domaines: Array<{ cle: string; libelle: string }>;
  source: SourceGouvernements;
}

export default async function MinistresPage() {
  // `fetchRessource` lève sur une panne de l'API : on ne sert pas une liste vide.
  const [membres, gouvernements] = await Promise.all([
    fetchRessource<ReponseMembres>('/gouvernements/membres'),
    fetchRessource<{ data: GouvernementResume[] }>('/gouvernements'),
  ]);
  const liste = gouvernements?.data ?? [];

  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: 'Accueil', url: BASE_URL },
          { name: 'Gouvernements', url: `${BASE_URL}/gouvernements` },
          { name: 'Ministres', url: `${BASE_URL}${CHEMIN}` },
        ]}
      />
      {/* useSearchParams (filtres) sous Suspense ; la page étant dynamique, le HTML porte la liste. */}
      <Suspense>
        <ListeMinistres
          membres={(membres?.data ?? []).map((m) => ({
            // Ce que la carte et les filtres lisent, sans le reste de la réponse.
            slug: m.slug,
            acteurUid: m.acteurUid,
            civilite: m.civilite,
            prenom: m.prenom,
            nom: m.nom,
            parlementaire: m.parlementaire,
            photo: m.photo ?? null,
            enFonction: m.enFonction,
            postes: m.postes,
          }))}
          domaines={membres?.domaines ?? []}
          gouvernements={liste.map((g) => ({ slug: g.slug, nom: g.nom }))}
          depuis={liste.at(-1)?.dateDebut.slice(0, 4) ?? ''}
          source={membres?.source.url ?? 'https://data.assemblee-nationale.fr'}
        />
      </Suspense>
    </>
  );
}
