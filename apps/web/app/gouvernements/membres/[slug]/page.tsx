import type { Metadata } from 'next';
import Link from 'next/link';
import { FicheCompareCallout } from '@/components/FicheCompareCallout';
import { notFound, permanentRedirect } from 'next/navigation';
import { ArrowLeft, Calendar, Landmark, ScrollText } from 'lucide-react';
import { fetchFromApi, fetchRessource } from '@/lib/api-server';
import { BreadcrumbJsonLd, PersonJsonLd } from '@/components/seo/JsonLd';
import { Portrait } from '@/components/gouvernements/portrait';
import { BilanEntreeDeplie, EntreeParcours } from '@/components/gouvernements/parcours';
import { StatsGouvernement } from '@/components/parlementaire/stats-parlementaire';
import { TitresFiche } from '@/components/parlementaire/titres-fiche';
import { titresDeLaFiche } from '@/lib/titres-fiche';
import { QuestionsMembre } from '@/components/questions/questions-membre';
import { ApplicationMembre } from '@/components/application-lois/application-membre';
import { ListeLoisApplication } from '@/components/application-lois/lois-application';
import type { ApplicationDuMembre } from '@/lib/application-lois';
import { ListeAuditions, type AuditionsDuMembre } from '@/components/gouvernements/auditions-membre';
import type { ReponseDeclarations } from '@/lib/declarations-hatvp';
import { DeclarationsHatvp } from '@/components/declarations-hatvp/declarations-hatvp';
import { OngletsMembre } from '@/components/gouvernements/onglets-membre';
import { LigneSources, SOURCE_HISTORIQUE, SOURCE_SENAT, sourceComposition, sourceLexImpact } from '@/components/ui/ligne-sources';
import { cumulerStatsQuestions, totalRecues, type QuestionsDuMembre } from '@/lib/questions';
import { QuestionsRecuesListe } from '@/components/questions/questions-recues';
import {
  dateLongue,
  fonctionEnCours,
  fonctionsDuMembre,
  lienFiche,
  nombre,
  nomComplet,
  rattachementDuMembre,
  regrouperPostes,
  type MembreGouvernement,
  type PhotoCommons,
  type SourceGouvernements,
} from '@/lib/gouvernements';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://clair.vote';

// Rendue à la demande puis conservée, au lieu d'être rejouée à chaque visite :
// sans `generateStaticParams`, `revalidate` ne suffit pas, la page répondait
// `no-store` à chaque passage. Motif et garde-fous dans `lib/liste-ssr` (aucun
// `useSearchParams` dans l'arbre de la page, vérifié import par import).
export const revalidate = 3600;
export function generateStaticParams() {
  return [];
}

type Reponse = {
  data: MembreGouvernement;
  source: SourceGouvernements;
  /** Postes d'avant 2007 : le relevé des décrets ; null sans eux (absent d'une réponse plus ancienne). */
  sourceHistorique?: SourceGouvernements | null;
  sourceBilan?: SourceGouvernements;
};

async function getMembre(slug: string) {
  // `null` sur un vrai 404 seulement : une panne de l'API lève, et la version
  // précédente de la page reste servie.
  return fetchRessource<Reponse>(`/gouvernements/membres/${encodeURIComponent(slug)}`);
}

/** Ses questions reçues ; une panne de ce calcul ne fait pas tomber la page, qui perd seulement le bloc. */
async function getQuestions(slug: string) {
  return fetchFromApi<QuestionsDuMembre>(`/gouvernements/membres/${encodeURIComponent(slug)}/questions`);
}

/**
 * Ses déclarations HATVP (G4), avec le contenu de la plus récente déclaration
 * d'intérêts ; une panne retire seulement le bloc.
 */
async function getDeclarationsHatvp(slug: string) {
  return fetchFromApi<ReponseDeclarations>(`/gouvernements/membres/${encodeURIComponent(slug)}/declarations?contenu=dernier`);
}

/** L'application des lois issues de ses projets ; une panne retire seulement le bloc. */
async function getApplicationLois(slug: string) {
  return fetchFromApi<ApplicationDuMembre>(`/gouvernements/membres/${encodeURIComponent(slug)}/application-lois`);
}

/** Ses auditions au Parlement (agenda) ; une panne retire seulement l'onglet. */
async function getAuditions(slug: string) {
  return fetchFromApi<AuditionsDuMembre>(`/gouvernements/membres/${encodeURIComponent(slug)}/auditions`);
}

/** Ce que la page dit de la personne, en tête et dans ses métadonnées. */
function lecture(m: MembreGouvernement) {
  const fonctions = fonctionsDuMembre(m);
  const enCours = fonctionEnCours(fonctions, m.civilite === 'Mme' ? 'F' : null);
  const debut = fonctions.map((f) => f.dateDebut).sort()[0] ?? null;
  const ancien = m.civilite === 'Mme' ? 'Ancienne membre du Gouvernement' : 'Ancien membre du Gouvernement';
  const gouvernements = new Set(m.postes.flatMap((p) => (p.gouvernement ? [p.gouvernement.slug] : [])));
  return { fonctions, entrees: regrouperPostes(fonctions), enCours, debut, ancien, nbGouvernements: gouvernements.size };
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const reponse = await getMembre(params.slug);
  if (!reponse || reponse.data.parlementaire) return {};
  const m = reponse.data;
  const { enCours, debut, ancien, nbGouvernements } = lecture(m);
  const nom = nomComplet(m);
  // Au format des fiches (« Élisabeth Borne, députée — votes et activité ») :
  // le nom, sa fonction, puis ce que la page donne.
  const fonction = enCours ? enCours.dansUnTitre : ancien.charAt(0).toLowerCase() + ancien.slice(1);
  const title = `${nom}, ${fonction} — parcours et bilan au Gouvernement`;
  const description =
    `${nom}, ${fonction} : ` +
    `${nombre(m.postes.length, 'poste ministériel', 'postes ministériels')}` +
    (nbGouvernements > 0 ? ` dans ${nombre(nbGouvernements, 'gouvernement')}` : '') +
    (debut ? ` depuis ${debut.slice(0, 4)}` : '') +
    `, les projets de loi signés et les réponses en séance, d'après l'open data de l'Assemblée nationale et du Sénat.`;
  const url = `${BASE_URL}/gouvernements/membres/${m.slug}`;
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url } };
}

/**
 * La page d'un membre du Gouvernement qui n'a pas de fiche de député ou de
 * sénateur (la plupart des ministres d'avant 2007), au gabarit d'une fiche : en-tête, bilan
 * au Gouvernement avec les mêmes cartes, parcours avec la même frise. Une
 * personne qui a une fiche y est redirigée : une seule page par personne.
 */
export default async function MembrePage({ params }: { params: { slug: string } }) {
  const reponse = await getMembre(params.slug);
  if (!reponse) notFound();
  const m = reponse.data;
  const fiche = lienFiche(m);
  if (fiche) permanentRedirect(fiche);
  const [questions, applicationLois, declarationsHatvp, auditions] = await Promise.all([
    getQuestions(m.slug),
    getApplicationLois(m.slug),
    getDeclarationsHatvp(m.slug),
    getAuditions(m.slug),
  ]);
  const questionsParPoste = new Map((questions?.data.postes ?? []).map((p) => [p.uid, p.questions]));

  const { fonctions, entrees, enCours, ancien, nbGouvernements } = lecture(m);
  const nom = nomComplet(m);
  const url = `${BASE_URL}/gouvernements/membres/${m.slug}`;
  // Fil d'Ariane : la personne sous sa fonction la plus récente.
  const rattachement = rattachementDuMembre(m);
  const parent = rattachement ?? { nom: 'Gouvernements', href: '/gouvernements' };

  return (
    <div className="container mx-auto px-4 py-8">
      <BreadcrumbJsonLd
        items={[
          { name: 'Accueil', url: BASE_URL },
          { name: 'Gouvernements', url: `${BASE_URL}/gouvernements` },
          ...(rattachement ? [{ name: parent.nom, url: `${BASE_URL}${parent.href}` }] : []),
          { name: nom, url },
        ]}
      />
      <PersonJsonLd name={nom} givenName={m.prenom} familyName={m.nom} jobTitle={enCours?.titre} image={m.photo?.url} url={url} />

      {/* Fil d'Ariane, comme sur une fiche */}
      <nav className="mb-6 flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
        <Link
          href={parent.href}
          className="inline-flex flex-shrink-0 items-center justify-center rounded-lg p-1.5 transition-colors hover:bg-muted"
          aria-label={`Retour : ${parent.nom}`}
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        {rattachement && (
          // Masqué sur mobile pour laisser la place au nom : la flèche ramène au niveau parent.
          <span className="hidden flex-shrink-0 items-center gap-2 sm:flex">
            <Link href="/gouvernements" className="transition-colors hover:text-foreground">
              Gouvernements
            </Link>
            <span>/</span>
          </span>
        )}
        <Link href={parent.href} className="flex-shrink-0 transition-colors hover:text-foreground">
          {parent.nom}
        </Link>
        <span className="flex-shrink-0">/</span>
        <span className="truncate font-medium text-foreground">{nom}</span>
      </nav>

      {/* En-tête */}
      <div className="mb-8 flex flex-col gap-8 md:flex-row">
        <div className="mx-auto md:mx-0">
          <Portrait personne={m} taille="xl" />
        </div>

        <div className="flex-1 text-center md:text-left">
          <h1 className="text-3xl font-bold">{nom}</h1>

          {enCours ? (
            <TitresFiche titres={titresDeLaFiche(enCours, [])} />
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">{ancien}</p>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-muted-foreground md:justify-start">
            <div className="flex items-center gap-1">
              <Landmark className="h-4 w-4" />
              <span>
                {nombre(m.postes.length, 'poste ministériel', 'postes ministériels')}
                {nbGouvernements > 1 && `, ${nbGouvernements} gouvernements`}
              </span>
            </div>
            {m.dateNaissance && (
              <div className="flex items-center gap-1">
                <Calendar className="h-4 w-4" />
                <span>{dateLongue(m.dateNaissance)}</span>
              </div>
            )}
          </div>

          {/* Comme l'en-tête d'une fiche : les sources des chiffres de la page
              (ses blocs n'ont pas de note), puis la méthodologie. Ses postes
              viennent de l'Assemblée (AMO30), leur bilan et ses questions reçues
              des deux chambres, l'application de ses lois de LexImpact. Le crédit
              de la photo, exigé par sa licence, juste en dessous. */}
          <div className="mt-4 space-y-1 text-xs text-muted-foreground">
            <LigneSources
              className=""
              sources={[
                sourceComposition(reponse.source.url),
                ...(reponse.sourceHistorique ? [{ ...SOURCE_HISTORIQUE, url: reponse.sourceHistorique.url }] : []),
                ...((questions && totalRecues(questions.data.total) > 0) || m.postes.some((p) => p.bilan) ? [SOURCE_SENAT] : []),
                ...(applicationLois?.data.chefDeFile || applicationLois?.data.cosignataire
                  ? [sourceLexImpact(applicationLois.source.url)]
                  : []),
              ]}
              methodologie="/methodologie#gouvernements"
            />
            {m.photo && <CreditPhoto photo={m.photo} />}
          </div>
        </div>
      </div>

      <StatsGouvernement fonctions={fonctions} />
      <FicheCompareCallout variant="ministre" slug={m.slug} />

      {questions && <QuestionsMembre reponse={questions} />}
      {applicationLois && <ApplicationMembre reponse={applicationLois} enFonction={enCours !== null} />}

      {/* Parcours, titré et dessiné comme le bloc « Parcours » d'une fiche */}
      <section aria-labelledby="parcours">
        <div className="mb-4 flex items-center gap-2">
          <ScrollText className="h-5 w-5 text-blue-500" />
          <h2 id="parcours" className="text-xl font-semibold">
            Parcours
          </h2>
        </div>
        <ol className="relative space-y-5 border-l-2 border-muted pl-6">
          {entrees.map((e) => (
            <EntreeParcours key={e.postes[0]!.uid} entree={e}>
              <BilanEntreeDeplie
                entree={e}
                questions={cumulerStatsQuestions(e.postes.map((f) => questionsParPoste.get(f.uid)))}
              />
            </EntreeParcours>
          ))}
        </ol>
      </section>

      {/* Ses listes en onglets, comme sur une fiche : celle des questions reçues
          défile à l'infini. Les liens du bloc « Questions reçues » y mènent ;
          la HATVP retire les déclarations d'un ancien ministre à la fin de ses
          fonctions. */}
      <OngletsMembre
        panneaux={{
          'questions-recues': questions?.data.total && totalRecues(questions.data.total) > 0 ? (
            <QuestionsRecuesListe
              portee={{ membre: m.slug }}
              parNature={{
                ecrite: questions.data.total.ecrites.recues,
                orale: questions.data.total.orales.recues,
                gouvernement: questions.data.total.gouvernement.recues,
              }}
            />
          ) : null,
          auditions: auditions && auditions.data.total > 0 ? <ListeAuditions reponse={auditions} /> : null,
          application:
            applicationLois && applicationLois.data.lois.length > 0 ? (
              <ListeLoisApplication lois={applicationLois.data.lois} role />
            ) : null,
          declarations: declarationsHatvp && declarationsHatvp.data.declarations.length > 0 ? (
            <DeclarationsHatvp
              declarations={declarationsHatvp.data.declarations}
              source={declarationsHatvp.source}
              cheminApi={`/gouvernements/membres/${m.slug}/declarations`}
            />
          ) : null,
        }}
      />
    </div>
  );
}

/**
 * Crédit d'une photo de Wikimedia Commons, exigé par la plupart de ses
 * licences : dans l'en-tête, sous la source.
 */
function CreditPhoto({ photo }: { photo: PhotoCommons }) {
  const lien = 'underline hover:text-foreground';
  return (
    <p>
      Photo : {photo.auteur && <>{photo.auteur}, </>}
      {photo.licenceUrl ? (
        <a href={photo.licenceUrl} target="_blank" rel="noopener noreferrer license" className={lien}>
          {photo.licence}
        </a>
      ) : (
        photo.licence
      )}
      , via{' '}
      <a href={photo.source} target="_blank" rel="noopener noreferrer" className={lien}>
        Wikimedia Commons
      </a>
      .
    </p>
  );
}
