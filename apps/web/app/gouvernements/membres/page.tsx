import { Suspense } from 'react';
import type { Metadata } from 'next';
import { fetchRessource } from '@/lib/api-server';
import { BreadcrumbJsonLd } from '@/components/seo/JsonLd';
import { ListeMinistres } from '@/components/gouvernements/liste-ministres';
import {
  creditPhoto,
  libellePoste,
  lienPersonne,
  photoDe,
  type GouvernementResume,
  type PersonneGouvernement,
  type SourceGouvernements,
} from '@/lib/gouvernements';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://clair.vote';
const CHEMIN = '/gouvernements/membres';

// Rendu à la demande, comme la liste des députés : les filtres sont dans l'URL
// (`?portefeuille=justice`), et le HTML servi porte la liste filtrée, pas un
// squelette de chargement. Les réponses de l'API restent en cache une heure, et
// la page une heure au CDN (`vercel.json`), comme les listes du site.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Ministres : tous les membres du Gouvernement depuis 1959',
  description:
    'Les ministres, ministres délégués et secrétaires d’État de chaque gouvernement depuis 1959, par portefeuille et par ' +
    'gouvernement : leurs postes, leurs projets de loi, les questions des parlementaires. Comparez-les deux à quatre.',
  alternates: { canonical: `${BASE_URL}${CHEMIN}` },
};

interface ReponseMembres {
  data: Array<
    PersonneGouvernement & {
      slug: string;
      postes: Array<{
        qualite: string;
        intitule: string;
        intituleCourt: string | null;
        domaine: string | null;
        gouvernement: { slug: string; nom: string } | null;
        dateDebut: string;
        dateFin: string | null;
      }>;
    }
  >;
  domaines: Array<{ cle: string; libelle: string }>;
  source: SourceGouvernements;
  sourceHistorique?: SourceGouvernements;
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
            // Ce que la carte et les filtres lisent, sans le reste de la réponse :
            // la liste entière part avec la page, elle doit rester légère.
            slug: m.slug,
            prenom: m.prenom,
            nom: m.nom,
            photo: photoDe(m),
            // Le crédit d'une photo de Commons, comme `Portrait` : jamais pour la photo d'une fiche.
            ...(!m.parlementaire?.photoUrl && m.photo ? { credit: creditPhoto(m.photo) } : {}),
            lien: lienPersonne(m),
            postes: m.postes.map((p) => ({
              libelle: libellePoste(p.qualite, p.intituleCourt, p.intitule),
              domaine: p.domaine,
              gouvernement: p.gouvernement?.slug ?? null,
              debut: p.dateDebut.slice(0, 4),
              fin: p.dateFin ? p.dateFin.slice(0, 4) : null,
            })),
          }))}
          domaines={membres?.domaines ?? []}
          gouvernements={liste.map((g) => ({ slug: g.slug, nom: g.nom }))}
          depuis={liste.at(-1)?.dateDebut.slice(0, 4) ?? ''}
          source={membres?.source.url ?? 'https://data.assemblee-nationale.fr'}
          sourceHistorique={membres?.sourceHistorique?.url ?? null}
        />
      </Suspense>
    </>
  );
}
