import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { fetchRessource, fetchFromApi } from '@/lib/api-server';
import { membreAvecQuestions, type QuestionsDuMembre } from '@/lib/questions';
import type { ApplicationDuMembre } from '@/lib/application-lois';
import type { AuditionsDuMembre } from '@/components/gouvernements/auditions-membre';
import type { ReponseDeclarations } from '@/lib/declarations-hatvp';
import { chambreDeLaFiche } from '@/lib/chambre-de-la-fiche';
import { REVALIDATE_LISTE_S } from '@/lib/liste-ssr';
import { PersonJsonLd, BreadcrumbJsonLd } from '@/components/seo/JsonLd';
import { descriptionParlementaire, fonctionParlementaire } from '@/lib/meta-parlementaire';
import { fonctionEnCours } from '@/lib/gouvernements';
import { fonctionAvecMandatLocal } from '@/lib/mandats-locaux';
import PageClient from './PageClient';
import type { DeputeDetail, PageVotes } from './PageClient';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://clair.vote';

// Cette page NE PEUT PAS être générée statiquement, malgré l'absence de
// paramètre d'URL dans son propre code : elle rend `interventions-list`, qui appelle `useUrlFilters`.
// Un `useSearchParams` non enveloppé d'une `<Suspense>` fait sortir tout le
// rendu statique en « deopted into client-side rendering », ce qui répond 500.
//
// L'enrober d'une `<Suspense>` lèverait le 500 mais servirait le squelette à la
// place du contenu — précisément la panne SEO décrite dans `lib/liste-ssr`. Le
// rendu à la demande est donc le bon régime ici ; le cache edge de `vercel.json`
// est ce qui l'amortit.

async function getDepute(slug: string) {
  const res = await fetchRessource<{ data: DeputeDetail }>(
    `/deputes/${slug}?include=stats`,
  );
  return res?.data ?? null;
}

/**
 * Première page de la vue par dossier des votes, rendue côté serveur.
 *
 * `fetchFromApi` et non `fetchRessource` : une panne de l'API ne doit pas faire
 * échouer la fiche entière. La liste repart alors sur un chargement client,
 * comme avant.
 */
async function getDeputeVotes(slug: string) {
  return fetchFromApi<PageVotes>(
    `/deputes/${slug}/votes/dossiers?page=1&limit=20`,
    REVALIDATE_LISTE_S,
  );
}

/**
 * Les questions reçues au Gouvernement, pour un parlementaire qui est ou a été
 * ministre depuis juin 2017 (le bloc de sa page de membre, qui redirige vers
 * la fiche). `fetchFromApi` : une panne retire le bloc, pas la fiche.
 */
async function getQuestionsRecues(fonctions: Parameters<typeof membreAvecQuestions>[0]) {
  const membre = membreAvecQuestions(fonctions);
  if (!membre) return null;
  return fetchFromApi<QuestionsDuMembre>(`/gouvernements/membres/${encodeURIComponent(membre)}/questions`);
}

/**
 * L'application des lois issues de ses projets de ministre (depuis juin 2017,
 * comme les questions reçues). Une panne retire le bloc, pas la fiche.
 */
/**
 * Ses déclarations HATVP (G4), avec le contenu de la plus récente déclaration
 * d'intérêts ; les versions précédentes se chargent à la demande. Seulement si
 * la fiche en liste. Une panne retire le contenu, pas la liste.
 */
async function getDeclarationsHatvp(slug: string, nombre: number) {
  if (nombre === 0) return null;
  return fetchFromApi<ReponseDeclarations>(`/deputes/${encodeURIComponent(slug)}/declarations?contenu=dernier`);
}

/**
 * Ses auditions au Parlement comme membre du Gouvernement (agenda), quelle
 * que soit la date de ses postes : la liste dit elle-même depuis quand
 * l'agenda est connu. Une panne retire l'onglet, pas la fiche.
 */
async function getAuditions(fonctions: Parameters<typeof membreAvecQuestions>[0]) {
  const membre = fonctions?.find((f) => f.membreSlug)?.membreSlug;
  if (!membre) return null;
  return fetchFromApi<AuditionsDuMembre>(`/gouvernements/membres/${encodeURIComponent(membre)}/auditions`);
}

async function getApplicationLois(fonctions: Parameters<typeof membreAvecQuestions>[0]) {
  const membre = membreAvecQuestions(fonctions);
  if (!membre) return null;
  return fetchFromApi<ApplicationDuMembre>(`/gouvernements/membres/${encodeURIComponent(membre)}/application-lois`);
}

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const data = await getDepute(params.slug);
  if (!data) return {};

  const fullName = `${data.prenom} ${data.nom}`;
  const fonction = fonctionParlementaire({
    chambre: 'assemblee',
    sexe: data.sexe,
    actif: data.actif,
    mandats: data.mandatsParlementaires,
  });
  // Une fonction au Gouvernement en cours passe avant le mandat : le lecteur
  // qui cherche le Premier ministre doit le reconnaître dans le résultat.
  const gouvernement = fonctionEnCours(data.fonctionsGouvernementales, data.sexe);
  const libelle = gouvernement ? `${gouvernement.dansUnTitre}, ${fonction.libelle}` : fonctionAvecMandatLocal(fonction, data.mandatsLocaux?.mandats);
  const title = `${fullName}, ${libelle} — votes et activité`;

  const description = descriptionParlementaire({
    fullName,
    fonction: libelle,
    groupe: data.groupe?.nom,
    stats: data.stats,
    enCours: fonction.enCours,
    plusieursMandats: fonction.plusieursMandats,
  });
  const url = `${BASE_URL}/deputes/${data.slug}`;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: 'profile',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default async function DeputeDetailPage({
  params,
}: {
  params: { slug: string };
}) {
  const [data, votes] = await Promise.all([
    getDepute(params.slug),
    getDeputeVotes(params.slug),
  ]);

  // Sans ça, un slug inconnu rendait la coquille du client en HTTP 200 : un
  // soft 404 que Google indexe puis garde. `fetchRessource` ne renvoie `null`
  // que sur un vrai 404 de l'API, jamais sur une panne.
  if (!data) {
    // Député devenu sénateur : sa fiche est passée au Sénat, sous le même slug.
    // Le départ est définitif, d'où la redirection permanente.
    if ((await chambreDeLaFiche(params.slug)) === 'senat') permanentRedirect(`/senateurs/${params.slug}`);
    notFound();
  }

  const [questionsRecues, applicationLois, auditions, declarationsHatvp] = await Promise.all([
    getQuestionsRecues(data.fonctionsGouvernementales),
    getApplicationLois(data.fonctionsGouvernementales),
    getAuditions(data.fonctionsGouvernementales),
    getDeclarationsHatvp(data.slug, data.declarations?.length ?? 0),
  ]);

  // Pour un ancien parlementaire, pas de `jobTitle` ni de `worksFor` : dans
  // schema.org ils décrivent l'emploi actuel, et le groupe d'un mandat terminé
  // n'emploie plus personne. Le mandat passé reste dit dans `description`.
  const fonction = data
    ? fonctionParlementaire({
        chambre: 'assemblee',
        sexe: data.sexe,
        actif: data.actif,
      })
    : null;
  const enExercice = fonction?.enCours ?? true;
  const libelleLd = fonction
    ? fonction.libelle.charAt(0).toUpperCase() + fonction.libelle.slice(1)
    : '';

  const sameAs: string[] = [];
  if (data?.twitter)
    sameAs.push(`https://x.com/${data.twitter.replace('@', '')}`);
  if (data?.siteWeb) sameAs.push(data.siteWeb);

  return (
    <>
      {data && (
        <>
          <PersonJsonLd
            name={`${data.prenom} ${data.nom}`}
            givenName={data.prenom}
            familyName={data.nom}
            jobTitle={enExercice ? (data.sexe === 'F' ? 'Députée' : 'Député') : undefined}
            image={data.photoUrl || undefined}
            url={`${BASE_URL}/deputes/${data.slug}`}
            worksFor={
              enExercice && data.groupe
                ? { name: data.groupe.nomComplet || data.groupe.nom }
                : undefined
            }
            description={
              data.circonscription
                ? `${libelleLd} de ${data.circonscription.nom} (${data.circonscription.departement})`
                : undefined
            }
            birthDate={data.dateNaissance || undefined}
            email={data.email || undefined}
            sameAs={sameAs.length > 0 ? sameAs : undefined}
          />
          <BreadcrumbJsonLd
            items={[
              { name: 'Accueil', url: BASE_URL },
              { name: 'Députés', url: `${BASE_URL}/deputes` },
              {
                name: `${data.prenom} ${data.nom}`,
                url: `${BASE_URL}/deputes/${data.slug}`,
              },
            ]}
          />
        </>
      )}
      <PageClient
        initialData={data ?? undefined}
        initialVotes={votes ?? undefined}
        questionsRecues={questionsRecues ?? undefined}
        applicationLois={applicationLois ?? undefined}
        auditions={auditions ?? undefined}
        declarationsHatvp={declarationsHatvp ?? undefined}
      />
    </>
  );
}
