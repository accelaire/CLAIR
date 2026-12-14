import type { Metadata } from 'next';
import Link from 'next/link';
import { FicheCompareCallout } from '@/components/FicheCompareCallout';
import { notFound } from 'next/navigation';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { fetchFromApi, fetchRessource } from '@/lib/api-server';
import { BreadcrumbJsonLd } from '@/components/seo/JsonLd';
import { Portrait } from '@/components/gouvernements/portrait';
import { CompositionGouvernement } from '@/components/gouvernements/composition-gouvernement';
import { BilanCensure, BilanTextes } from '@/components/gouvernements/bilan-gouvernement';
import { MarqueChiffresPartiels } from '@/components/ui/marque-chiffres-partiels';
import { Onglets, type Onglet } from '@/components/gouvernements/onglets';
import { QuestionsGouvernement } from '@/components/questions/questions-gouvernement';
import { totalRecues, type QuestionsDuGouvernement } from '@/lib/questions';
import { ApplicationGouvernement } from '@/components/application-lois/application-gouvernement';
import { part, type ApplicationDuGouvernement } from '@/lib/application-lois';
import { LigneSources, SOURCE_SENAT, sourceComposition, sourceLexImpact } from '@/components/ui/ligne-sources';
import {
  RANGS,
  aujourdhui,
  dateLongue,
  de,
  duree,
  etapes,
  intituleAffiche,
  libellePoste,
  lienPersonne,
  nombre,
  nomComplet,
  titreDuRang,
  type Domaine,
  type GouvernementDetail,
  type PersonneGouvernement,
  type PosteMinisteriel,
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

type Reponse = { data: GouvernementDetail; domaines?: Domaine[]; source: SourceGouvernements; sourceBilan?: SourceGouvernements };

async function getGouvernement(slug: string) {
  // `fetchRessource` : `null` sur un vrai 404 seulement, une panne de l'API lève
  // (et la version précédente de la page reste servie).
  return fetchRessource<Reponse>(`/gouvernements/${slug}`);
}

/**
 * Les questions reçues par le gouvernement. `fetchFromApi` : une panne de ce
 * calcul ne doit pas faire tomber la page, qui perd alors son onglet.
 */
async function getQuestions(slug: string) {
  return fetchFromApi<QuestionsDuGouvernement>(`/gouvernements/${slug}/questions`);
}

/**
 * L'application des lois promulguées sous le gouvernement (depuis 2002) ; une
 * panne retire l'onglet, pas la page.
 */
async function getApplication(slug: string) {
  return fetchFromApi<ApplicationDuGouvernement>(`/gouvernements/${slug}/application-lois`);
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const reponse = await getGouvernement(params.slug);
  if (!reponse) return {};
  const g = reponse.data;
  const title = g.bilan ? `Gouvernement ${g.nom} : composition, bilan et dates` : `Gouvernement ${g.nom} : composition et dates`;
  const periode = g.dateFin ? `du ${dateLongue(g.dateDebut)} au ${dateLongue(g.dateFin)}` : `depuis le ${dateLongue(g.dateDebut)}`;
  const description =
    `Le gouvernement ${g.nom}${g.premierMinistre ? `, dirigé par ${nomComplet(g.premierMinistre)}` : ''}, ${periode} : ` +
    `${g.nbMembres} membres, leurs portefeuilles par domaine, les remaniements` +
    (g.bilan?.textes ? `, ${g.bilan.textes.portes} projets de loi portés${g.couvertures?.textes?.etat === 'partielle' ? ' connus' : ''}` : '') +
    (g.bilan?.engagements && g.bilan.motions
      ? `, ${g.bilan.engagements.length} recours au 49.3 et ${g.bilan.motions.total} motions de censure`
      : '') +
    `, d'après l'open data de l'Assemblée nationale.`;
  const url = `${BASE_URL}/gouvernements/${g.slug}`;
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url } };
}

/** Le nom, lié à la fiche de la personne, sinon à sa page de membre ; dans la couleur du texte, souligné au survol. */
function Nom({ p, className = '' }: { p: PersonneGouvernement; className?: string }) {
  const lien = lienPersonne(p);
  return lien ? (
    <Link href={lien} className={`hover:text-primary hover:underline ${className}`}>
      {nomComplet(p)}
    </Link>
  ) : (
    <span className={className}>{nomComplet(p)}</span>
  );
}

/** Le Premier ministre en tête de la colonne : tout le bloc mène à sa page, comme une ligne de membre. */
function PremierMinistre({ pm }: { pm: PersonneGouvernement }) {
  const lien = lienPersonne(pm);
  const contenu = (
    <>
      <Portrait personne={pm} taille="lg" />
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{pm.civilite === 'Mme' ? 'Première ministre' : 'Premier ministre'}</p>
        <p className="font-semibold transition-colors group-hover:text-primary">{nomComplet(pm)}</p>
      </div>
    </>
  );
  return lien ? (
    <Link href={lien} className="group -m-2 flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-muted/50">
      {contenu}
    </Link>
  ) : (
    <div className="flex items-center gap-3">{contenu}</div>
  );
}

/** La liste complète, par rang protocolaire, avec les dates et l'identifiant de chaque poste dans la source. */
function TousLesPostes({ postes }: { postes: PosteMinisteriel[] }) {
  const sections = [
    ...RANGS.map((r) => ({ titre: r.titre, postes: postes.filter((p) => (r.rangs as readonly number[]).includes(p.rangProtocolaire)) })),
    { titre: 'Autres membres', postes: postes.filter((p) => titreDuRang(p.rangProtocolaire) === 'Autres membres') },
  ].filter((s) => s.postes.length > 0);
  return (
    <div className="space-y-4">
      {sections.map((s) => (
        <section key={s.titre}>
          <h3 className="mb-1 text-sm font-semibold">
            {s.titre} <span className="font-normal text-muted-foreground">({s.postes.length})</span>
          </h3>
          <ul>
            {s.postes.map((p) => {
              const portefeuille = intituleAffiche(p.intituleCourt, p.intitule);
              return (
                <li key={p.uid} className="flex flex-col gap-1 border-b py-2 last:border-b-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  <div className="min-w-0 text-sm">
                    <Nom p={p.membre} className="font-medium" /> · {libellePoste(p.qualite, p.intituleCourt, p.intitule)}
                    {p.intitule.toLowerCase() !== portefeuille.toLowerCase() && (
                      <p className="text-xs text-muted-foreground">{p.intitule}</p>
                    )}
                  </div>
                  <div className="flex-shrink-0 text-xs text-muted-foreground sm:text-right">
                    <p>
                      {dateLongue(p.dateDebut)} → {p.dateFin ? dateLongue(p.dateFin) : 'en cours'}
                    </p>
                    <p className="font-mono">{p.uid}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Une ligne de la colonne de faits : libellé à gauche, valeur à droite. */
function Fait({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-muted-foreground">{libelle}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

export default async function GouvernementPage({ params }: { params: { slug: string } }) {
  const [reponse, questions, application] = await Promise.all([
    getGouvernement(params.slug),
    getQuestions(params.slug),
    getApplication(params.slug),
  ]);
  if (!reponse) notFound();
  const g = reponse.data;
  const totalQuestions = questions?.data.total ? totalRecues(questions.data.total) : 0;
  const pm = g.premierMinistre;
  const bilan = g.bilan ?? null;
  // Avant octobre 1977 : la censure seule, pas de projets de loi (null, et non zéro).
  const textes = bilan?.textes ?? null;
  // Avant juin 2017 : les projets de loi (partiels avant juin 2012), sans 49.3 ni censure (null, et non zéro).
  const censure = bilan?.engagements && bilan.motions ? { engagements: bilan.engagements, motions: bilan.motions } : null;
  const couvertureTextes = g.couvertures?.textes ?? null;
  // Depuis 2002, avant juin 2017 compris : la première donnée qui remonte au-delà du bilan.
  const app = application && application.data.application.lois > 0 ? application.data.application : null;

  // Durée jusqu'à aujourd'hui pour le gouvernement en fonction, jusqu'à sa fin sinon.
  const jour = g.dateFin ?? aujourdhui();
  const nbChangements = etapes(g, g.postes).length - 1;
  // Absent d'une réponse mise en cache avant le déploiement qui l'ajoute.
  const femmes = typeof g.nbFemmes === 'number' ? g.nbFemmes : null;
  const domaines = reponse.domaines ?? [];

  // Le bilan est sur le même plan que la composition : un onglet chacun. Avant
  // octobre 1977, pas d'onglet : la colonne de faits dit qu'il n'y a pas de
  // données ; avant juin 2017, les textes sans l'onglet de la censure.
  const onglets: Onglet[] = [
    {
      cle: 'composition',
      libelle: 'Composition',
      compte: g.nbMembres,
      contenu: (
        <CompositionGouvernement
          gouvernement={{ dateDebut: g.dateDebut, dateFin: g.dateFin, enCours: g.enCours, postes: g.postes }}
          domaines={domaines}
        />
      ),
    },
    ...(bilan && textes
      ? [
          {
            cle: 'textes',
            libelle: 'Textes portés',
            compte: textes.portes,
            contenu: <BilanTextes bilan={bilan} domaines={domaines} couverture={couvertureTextes} />,
          },
        ]
      : []),
    // Après les textes portés : ce qu'il est advenu des lois une fois promulguées.
    // Depuis 2002, avant le bilan. Pas fondu dans les textes portés : ce sont les
    // lois promulguées sous ce gouvernement, propositions de loi et textes d'un
    // gouvernement précédent compris, quand les textes portés sont ses projets.
    ...(application && app
      ? [{ cle: 'application', libelle: 'Application des lois', compte: app.lois, contenu: <ApplicationGouvernement reponse={application} /> }]
      : []),
    ...(bilan && censure
      ? [
          {
            cle: 'censure',
            libelle: '49.3 et censure',
            compte: `${censure.engagements.length} · ${censure.motions.total}`,
            contenu: <BilanCensure bilan={bilan} />,
          },
        ]
      : []),
    // Comme le bilan : depuis juin 2017 seulement (`total` null avant).
    ...(questions && totalQuestions > 0
      ? [{ cle: 'questions', libelle: 'Questions reçues', compte: totalQuestions.toLocaleString('fr-FR'), contenu: <QuestionsGouvernement reponse={questions} /> }]
      : []),
    { cle: 'postes', libelle: 'Tous les postes', compte: g.nbPostes, contenu: <TousLesPostes postes={g.postes} /> },
  ];

  return (
    <div className="container mx-auto max-w-6xl px-4 py-6">
      <BreadcrumbJsonLd
        items={[
          { name: 'Accueil', url: BASE_URL },
          { name: 'Gouvernements', url: `${BASE_URL}/gouvernements` },
          { name: `Gouvernement ${g.nom}`, url: `${BASE_URL}/gouvernements/${g.slug}` },
        ]}
      />

      <Link href="/gouvernements" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />
        Tous les gouvernements
      </Link>

      <header className="mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold md:text-3xl">Gouvernement {g.nom}</h1>
          {g.enCours && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">En fonction</span>
          )}
        </div>
        <p className="mt-1 text-muted-foreground">
          {g.dateFin ? `Du ${dateLongue(g.dateDebut)} au ${dateLongue(g.dateFin)}` : `Depuis le ${dateLongue(g.dateDebut)}`}
          {g.presidence && (
            <>
              {' · présidence '}
              {de(nomComplet(g.presidence)).slice(0, -nomComplet(g.presidence).length)}
              {lienPersonne(g.presidence) ? (
                <Link href={lienPersonne(g.presidence)!} className="hover:text-foreground hover:underline">
                  {nomComplet(g.presidence)}
                </Link>
              ) : (
                nomComplet(g.presidence)
              )}
            </>
          )}
        </p>
        {/* Comme l'en-tête d'une fiche : les sources des chiffres de la page (ses
            onglets n'ont pas de note), puis la méthodologie. La composition vient
            de l'Assemblée (AMO30), le bilan et les questions des deux chambres,
            l'application des lois de LexImpact. */}
        <LigneSources
          className="mt-2 text-xs text-muted-foreground"
          sources={[
            sourceComposition(reponse.source.url),
            ...(bilan || totalQuestions > 0 ? [SOURCE_SENAT] : []),
            ...(application && app ? [sourceLexImpact(application.source.url)] : []),
          ]}
          methodologie="/methodologie#gouvernements"
        />
      </header>

      <div className="grid gap-8 lg:grid-cols-[300px_1fr]">
        {/* Les faits du gouvernement, fixes à côté des onglets en grand écran, au-dessus en petit. */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-xl border bg-card p-5">
            {pm && <PremierMinistre pm={pm} />}

            <dl className="mt-4 divide-y">
              <Fait libelle={g.enCours ? 'En fonction depuis' : 'Durée'}>{duree(g.dateDebut, jour)}</Fait>
              <Fait libelle="Membres">{g.nbMembres}</Fait>
              {femmes !== null && (
                <Fait libelle="Femmes">
                  {femmes} ({Math.round((100 * femmes) / Math.max(g.nbMembres, 1))} %)
                </Fait>
              )}
              <Fait libelle="Changements de composition">{nbChangements}</Fait>
            </dl>

            {bilan && (
              <>
                <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Bilan</p>
                <dl className="mt-1 divide-y">
                  {textes && (
                    <>
                      <Fait libelle="Textes portés">
                        <a href="#textes" className="hover:text-primary hover:underline">
                          {textes.portes}
                        </a>
                        {couvertureTextes?.etat === 'partielle' && (
                          <span className="ml-1">
                            <MarqueChiffresPartiels couverture={couvertureTextes} methodologie="/methodologie#gouvernements" />
                          </span>
                        )}
                      </Fait>
                      <Fait libelle="dont promulgués">{textes.parStadePortes.promulgue}</Fait>
                      {textes.total > textes.portes && (
                        <Fait libelle="Ratifications et conventions">{textes.total - textes.portes}</Fait>
                      )}
                    </>
                  )}
                  {censure && (
                    <>
                      <Fait libelle="Recours au 49.3">
                        <a href="#censure" className="hover:text-primary hover:underline">
                          {censure.engagements.length}
                        </a>
                      </Fait>
                      <Fait libelle="Motions de censure">
                        <a href="#censure" className="hover:text-primary hover:underline">
                          {censure.motions.total}
                        </a>
                        {censure.motions.adoptees > 0 && (
                          <span className="ml-1 text-red-700 dark:text-red-400">
                            ({nombre(censure.motions.adoptees, 'adoptée')})
                          </span>
                        )}
                      </Fait>
                    </>
                  )}
                  {totalQuestions > 0 && (
                    <Fait libelle="Questions reçues">
                      <a href="#questions" className="hover:text-primary hover:underline">
                        {totalQuestions.toLocaleString('fr-FR')}
                      </a>
                    </Fait>
                  )}
                </dl>
              </>
            )}
            {app && app.mesuresAttendues > 0 && (
              <>
                <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Application des lois</p>
                <dl className="mt-1 divide-y">
                  <Fait libelle="Lois promulguées">
                    <a href="#application" className="hover:text-primary hover:underline">
                      {app.lois}
                    </a>
                  </Fait>
                  <Fait libelle="Appliquées dans les six mois">
                    {part(app.sixMois.appliquees, app.sixMois.mesures, app.sixMois.part)}
                  </Fait>
                  <Fait libelle="Appliquées à ce jour">{part(app.mesuresAppliquees, app.mesuresAttendues, app.taux)}</Fait>
                  <Fait libelle="Mesures en retard">{app.enAttenteHorsDelai.toLocaleString('fr-FR')}</Fait>
                </dl>
              </>
            )}
            {!bilan && (
              <p className="mt-4 text-xs text-muted-foreground">Pas de données de bilan pour ce gouvernement.</p>
            )}
            {bilan && !textes && (
              <p className="mt-4 text-xs text-muted-foreground">Projets de loi : pas de données pour ce gouvernement.</p>
            )}
            {bilan && !censure && (
              <p className="mt-4 text-xs text-muted-foreground">49.3 et motions de censure : pas de données pour ce gouvernement.</p>
            )}
          </div>

          <nav className="mt-4 flex flex-wrap justify-between gap-3 text-sm">
            {g.precedent ? (
              <Link href={`/gouvernements/${g.precedent.slug}`} className="inline-flex items-center gap-1 hover:text-primary">
                <ChevronLeft className="h-4 w-4" />
                {g.precedent.nom}
              </Link>
            ) : (
              <span />
            )}
            {g.suivant && (
              <Link href={`/gouvernements/${g.suivant.slug}`} className="inline-flex items-center gap-1 hover:text-primary">
                {g.suivant.nom}
                <ChevronRight className="h-4 w-4" />
              </Link>
            )}
          </nav>
          <FicheCompareCallout variant="gouvernement" slug={g.slug} className="mt-4" />
        </aside>

        <div className="min-w-0">
          <Onglets onglets={onglets} etiquette={`Gouvernement ${g.nom}`} />
        </div>
      </div>
    </div>
  );
}
