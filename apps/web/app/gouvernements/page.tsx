import type { Metadata } from 'next';
import { Landmark } from 'lucide-react';
import { fetchRessource } from '@/lib/api-server';
import { BreadcrumbJsonLd } from '@/components/seo/JsonLd';
import { LigneSources, SOURCE_AN, SOURCE_HISTORIQUE } from '@/components/ui/ligne-sources';
import { GouvernementsParPresidence, type GroupePresidence } from '@/components/gouvernements/liste-gouvernements';
import { aujourdhui, de, duree, joursDuGouvernement as jours, nomComplet, type GouvernementResume, type SourceGouvernements } from '@/lib/gouvernements';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://clair.vote';

// Rendu côté serveur, sans paramètre d'URL : la page est servie complète aux
// moteurs. Les données ne changent qu'avec l'ingestion de la nuit.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Gouvernements de la Ve République depuis 1959',
  description:
    'Tous les gouvernements de la Ve République, de Debré à aujourd’hui : Premier ministre, président de la République, ' +
    'dates et composition, d’après les décrets de composition et l’open data de l’Assemblée nationale.',
  alternates: { canonical: `${BASE_URL}/gouvernements` },
};

/**
 * Les gouvernements regroupés par la présidence pendant laquelle ils ont
 * commencé, dans l'ordre reçu (le plus récent d'abord). Les durées se comparent
 * au sein d'une présidence : à l'échelle du plus long gouvernement depuis 1959,
 * les gouvernements d'un quinquennat agité paraîtraient tous minuscules.
 */
function parPresidence(gouvernements: GouvernementResume[], jour: string): GroupePresidence[] {
  const groupes: Omit<GroupePresidence, 'plusLong' | 'legende'>[] = [];
  for (const g of gouvernements) {
    const cle = g.presidence?.uid ?? 'sans';
    let groupe = groupes.find((x) => x.cle === cle);
    if (!groupe) {
      groupe = {
        cle,
        titre: g.presidence ? `Présidence ${de(nomComplet(g.presidence))}` : 'Présidence non renseignée',
        presidence: g.presidence,
        gouvernements: [],
      };
      groupes.push(groupe);
    }
    groupe.gouvernements.push(g);
  }
  return groupes.map((groupe) => {
    const plusLong = Math.max(1, ...groupe.gouvernements.map((g) => jours(g, jour)));
    const reference = groupe.gouvernements.find((g) => jours(g, jour) === plusLong);
    return {
      ...groupe,
      plusLong,
      legende:
        reference && groupe.gouvernements.length > 1
          ? `Durée de chaque gouvernement, comparée au plus long de cette présidence : ${reference.nom} (${duree(reference.dateDebut, reference.dateFin ?? jour)}).`
          : null,
    };
  });
}

export default async function GouvernementsPage() {
  // `fetchRessource` lève sur une panne de l'API : la page garde alors sa
  // version précédente au lieu d'être remplacée par une page vide.
  const reponse = await fetchRessource<{ data: GouvernementResume[]; source: SourceGouvernements; sourceHistorique?: SourceGouvernements }>(
    '/gouvernements',
  );
  const gouvernements = reponse?.data ?? [];
  const jour = aujourdhui();

  return (
    <div className="container mx-auto px-4 py-8">
      <BreadcrumbJsonLd
        items={[
          { name: 'Accueil', url: BASE_URL },
          { name: 'Gouvernements', url: `${BASE_URL}/gouvernements` },
        ]}
      />

      <GouvernementsParPresidence
        jour={jour}
        groupes={parPresidence(gouvernements, jour)}
        entete={
          <>
            <div className="flex items-center gap-3">
              <Landmark className="h-8 w-8 text-primary" />
              <div>
                <h1 className="text-3xl font-bold">Gouvernements</h1>
                <p className="mt-1 text-muted-foreground">
                  {/* L'année du plus ancien gouvernement servi : l'historique s'étend (G6, #171) sans toucher la page. */}
                  {gouvernements.length} gouvernements depuis {gouvernements.at(-1)?.dateDebut.slice(0, 4)}, du plus récent au plus ancien.
                </p>
              </div>
            </div>
            {/* Comme l'en-tête d'une fiche : la source, la méthodologie explique le reste. */}
            {reponse?.source && (
              <LigneSources
                className="mt-3 text-xs text-muted-foreground"
                sources={[
                  { ...SOURCE_AN, url: reponse.source.url },
                  ...(reponse.sourceHistorique ? [{ ...SOURCE_HISTORIQUE, url: reponse.sourceHistorique.url }] : []),
                ]}
                methodologie="/methodologie#gouvernements"
                liens={[{ libelle: 'Tous les ministres', href: '/gouvernements/membres' }]}
              />
            )}
          </>
        }
      />
    </div>
  );
}
