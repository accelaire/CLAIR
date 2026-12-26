"use client";

import { ApiError, useApiQuery } from "@clair/api-client";
import type {
  ApplicationDuGouvernement,
  GouvernementDetail,
  GouvernementDetailReponse,
  QuestionsDuGouvernement,
  StatsApplication,
} from "@clair/data";
import {
  buildHref,
  Container,
  EmptyState,
  ErrorState,
  Link,
  LoadingState,
  type TabItem,
  Tabs,
  useNavigation,
} from "@clair/ui";
import { ArrowLeft, ChevronLeft, ChevronRight, GitCompareArrows } from "lucide-react";
import type { ReactNode } from "react";
import { AllerPlusLoin } from "../shared/aller-plus-loin/AllerPlusLoin.tsx";
import { ApplicationGouvernement } from "../shared/application-lois/ApplicationGouvernement.tsx";
import { part } from "../shared/application-lois/application-lois.ts";
import {
  dateLongue,
  de,
  duree,
  etapes,
  jourAParis,
  lienPersonne,
  nombre,
  nomPersonne,
  qualitePremierMinistre,
} from "../shared/gouvernements/gouvernements.ts";
import { useMaintenant } from "../shared/maintenant.ts";
import { useOngletAncre } from "../shared/onglet-ancre.ts";
import { QuestionsGouvernement } from "../shared/questions/QuestionsGouvernement.tsx";
import { totalRecues } from "../shared/questions/questions.ts";
import type { ScreenProps } from "../shared/types.ts";
import { BilanCensure, BilanTextes } from "./BilanGouvernement.tsx";
import { CompositionGouvernement } from "./CompositionGouvernement.tsx";
import { BlocPersonne, ChiffresPartiels, LigneSources, Portrait } from "./Elements.tsx";
import classes from "./GouvernementFicheScreen.module.css";
import {
  type GouvernementFicheParams,
  gouvernementFicheParamsOf,
  ONGLETS_GOUVERNEMENT,
  type OngletGouvernement,
  ongletEffectif,
  parseGouvernementFicheParams,
} from "./params.ts";
import { TousLesPostes } from "./TousLesPostes.tsx";

export type GouvernementFicheScreenProps = ScreenProps<GouvernementDetailReponse> & {
  /** Slug du gouvernement (`lecornu-ii`). */
  slug: string;
  /** Questions reçues, chargées par la route ; une panne retire l'onglet, pas la page. */
  questions?: QuestionsDuGouvernement;
  /** Application des lois promulguées sous ce gouvernement ; même règle. */
  application?: ApplicationDuGouvernement;
  /** Instant du rendu serveur (ms), passé par la route : durée du gouvernement en fonction. */
  maintenant?: number;
};

/**
 * Sources des chiffres de la page, comme dans apps/web : la composition, puis le bilan et les
 * questions des deux chambres, puis l'application des lois.
 */
const sourcesDe = (composition: string, senat: boolean, application: string | null) => [
  composition.includes("data.gouv.fr")
    ? { libelle: "data.gouv.fr", url: composition }
    : { libelle: "data.assemblee-nationale.fr", url: composition },
  ...(senat ? [{ libelle: "data.senat.fr", url: "https://data.senat.fr" }] : []),
  ...(application ? [{ libelle: "LexImpact", url: application }] : []),
];

/** « · présidence d'Ariane Exemple », le nom lié à la page de la personne. */
const Presidence = ({ personne }: { personne: NonNullable<GouvernementDetail["presidence"]> }) => {
  const { Link: Lien } = useNavigation();
  const nom = nomPersonne(personne);
  const href = lienPersonne(personne);
  return (
    <>
      {" · présidence "}
      {de(nom).slice(0, -nom.length)}
      {href ? (
        <Lien href={href} className={classes.presidence}>
          {nom}
        </Lien>
      ) : (
        nom
      )}
    </>
  );
};

/** Une ligne de la colonne de faits : libellé à gauche, valeur à droite. */
const Fait = ({ libelle, children }: { libelle: string; children: ReactNode }) => (
  <div className={classes.fait}>
    <dt>{libelle}</dt>
    <dd>{children}</dd>
  </div>
);

/** Les lois promulguées sous ce gouvernement et leurs mesures d'application. */
const FaitsApplication = ({ stats, href }: { stats: StatsApplication; href: string }) => {
  const { Link: Lien } = useNavigation();
  return (
    <>
      <p className={classes.surtitre}>Application des lois</p>
      <dl className={classes.listeFaits}>
        <Fait libelle="Lois promulguées">
          <Lien href={href}>{stats.lois}</Lien>
        </Fait>
        <Fait libelle="Appliquées dans les six mois">
          {part(stats.sixMois.appliquees, stats.sixMois.mesures, stats.sixMois.part)}
        </Fait>
        <Fait libelle="Appliquées à ce jour">
          {part(stats.mesuresAppliquees, stats.mesuresAttendues, stats.taux)}
        </Fait>
        <Fait libelle="Mesures en retard">{stats.enAttenteHorsDelai.toLocaleString("fr-FR")}</Fait>
      </dl>
    </>
  );
};

/** Les faits du gouvernement : Premier ministre, durée, membres, bilan, voisins. */
const ColonneFaits = ({
  g,
  jour,
  questions,
  application,
  hrefOnglet,
}: {
  g: GouvernementDetail;
  jour: string;
  /** Nombre de questions reçues. */
  questions: number;
  application: StatsApplication | null;
  hrefOnglet: (onglet: OngletGouvernement) => string;
}) => {
  const { Link: Lien } = useNavigation();
  const pm = g.premierMinistre;
  const bilan = g.bilan ?? null;
  const textes = bilan?.textes ?? null;
  const censure =
    bilan?.engagements && bilan.motions
      ? { engagements: bilan.engagements.length, motions: bilan.motions }
      : null;
  const femmes = typeof g.nbFemmes === "number" ? g.nbFemmes : null;
  const nbChangements = etapes(g, g.postes).length - 1;
  return (
    <aside className={classes.faits} aria-label={`Faits du gouvernement ${g.nom}`}>
      <div className={classes.carteFaits}>
        {pm ? (
          <BlocPersonne personne={pm} className={classes.pm}>
            <Portrait personne={pm} taille="lg" />
            <span>
              <span className={classes.pmQualite}>{qualitePremierMinistre(pm)}</span>
              <span className={classes.pmNom}>{nomPersonne(pm)}</span>
            </span>
          </BlocPersonne>
        ) : null}
        <dl className={classes.listeFaits}>
          <Fait libelle={g.enCours ? "En fonction depuis" : "Durée"}>
            {duree(g.dateDebut, g.dateFin ?? jour)}
          </Fait>
          <Fait libelle="Membres">{g.nbMembres}</Fait>
          {femmes !== null ? (
            <Fait libelle="Femmes">
              {femmes} ({Math.round((100 * femmes) / Math.max(g.nbMembres, 1))} %)
            </Fait>
          ) : null}
          <Fait libelle="Changements de composition">{nbChangements}</Fait>
        </dl>
        {bilan ? (
          <>
            <p className={classes.surtitre}>Bilan</p>
            <dl className={classes.listeFaits}>
              {textes ? (
                <>
                  <Fait libelle="Textes portés">
                    <Lien href={hrefOnglet("textes")}>{textes.portes}</Lien>
                    {g.couvertures?.textes?.etat === "partielle" ? (
                      <span className={classes.partiels}>
                        <ChiffresPartiels couverture={g.couvertures.textes} />
                      </span>
                    ) : null}
                  </Fait>
                  <Fait libelle="dont promulgués">{textes.parStadePortes.promulgue}</Fait>
                  {textes.total > textes.portes ? (
                    <Fait libelle="Ratifications et conventions">
                      {textes.total - textes.portes}
                    </Fait>
                  ) : null}
                </>
              ) : null}
              {censure ? (
                <>
                  <Fait libelle="Recours au 49.3">
                    <Lien href={hrefOnglet("censure")}>{censure.engagements}</Lien>
                  </Fait>
                  <Fait libelle="Motions de censure">
                    <Lien href={hrefOnglet("censure")}>{censure.motions.total}</Lien>
                    {censure.motions.adoptees > 0 ? (
                      <span className={classes.adoptee}>
                        ({nombre(censure.motions.adoptees, "adoptée")})
                      </span>
                    ) : null}
                  </Fait>
                </>
              ) : null}
              {questions > 0 ? (
                <Fait libelle="Questions reçues">
                  <Lien href={hrefOnglet("questions")}>{questions.toLocaleString("fr-FR")}</Lien>
                </Fait>
              ) : null}
            </dl>
          </>
        ) : null}
        {application && application.mesuresAttendues > 0 ? (
          <FaitsApplication stats={application} href={hrefOnglet("application")} />
        ) : null}
        {bilan ? (
          <>
            {textes ? null : (
              <p className={classes.sansDonnees}>
                Projets de loi : pas de données pour ce gouvernement.
              </p>
            )}
            {censure ? null : (
              <p className={classes.sansDonnees}>
                49.3 et motions de censure : pas de données pour ce gouvernement.
              </p>
            )}
          </>
        ) : (
          <p className={classes.sansDonnees}>Pas de données de bilan pour ce gouvernement.</p>
        )}
      </div>
      <nav className={classes.voisins} aria-label="Gouvernements voisins">
        {g.precedent ? (
          <Lien href={`/gouvernements/${g.precedent.slug}`}>
            <ChevronLeft size={16} aria-hidden="true" />
            <span className="clair-visually-hidden">Gouvernement précédent : </span>
            {g.precedent.nom}
          </Lien>
        ) : (
          <span />
        )}
        {g.suivant ? (
          <Lien href={`/gouvernements/${g.suivant.slug}`}>
            <span className="clair-visually-hidden">Gouvernement suivant : </span>
            {g.suivant.nom}
            <ChevronRight size={16} aria-hidden="true" />
          </Lien>
        ) : null}
      </nav>
      <div className={classes.comparer}>
        <AllerPlusLoin
          actions={[
            {
              href: `/gouvernements?compare=${g.slug}`,
              icone: GitCompareArrows,
              titre: "Comparer avec un autre gouvernement",
              description:
                "Composition, textes, 49.3, questions et application des lois, côte à côte.",
            },
          ]}
        />
      </div>
    </aside>
  );
};

/**
 * Page d'un gouvernement (reprise de `apps/web/app/gouvernements/[slug]/page.tsx`) : en-tête,
 * colonne de faits, puis onglets composition, textes portés, application des
 * lois, 49.3 et censure, questions reçues, tous les postes.
 * L'onglet ouvert (`onglet`) et l'étape de la composition (`etape`) vivent dans l'URL ; les
 * anciennes ancres (`#textes`, `#censure`) ouvrent l'onglet qu'elles nomment.
 */
export const GouvernementFicheScreen = ({
  slug,
  params: rawParams,
  initialData,
  questions: questionsInitiales,
  application: applicationInitiale,
  maintenant: instant,
}: GouvernementFicheScreenProps) => {
  const { Link: Lien, navigate, pathname } = useNavigation();
  const jour = jourAParis(useMaintenant(instant));
  const params = parseGouvernementFicheParams(rawParams);
  const hrefDe = (patch: Partial<GouvernementFicheParams>) =>
    buildHref(pathname, gouvernementFicheParamsOf({ ...params, ...patch }));
  const hrefOnglet = (onglet: OngletGouvernement) => hrefDe({ onglet, etape: "" });
  const barre = useOngletAncre(ONGLETS_GOUVERNEMENT, hrefOnglet);
  const query = useApiQuery<GouvernementDetailReponse>(
    `/gouvernements/${encodeURIComponent(slug)}`,
    {},
    { initialData },
  );

  const { data: questions } = useApiQuery<QuestionsDuGouvernement>(
    `/gouvernements/${encodeURIComponent(slug)}/questions`,
    {},
    { initialData: questionsInitiales },
  );
  const { data: application } = useApiQuery<ApplicationDuGouvernement>(
    `/gouvernements/${encodeURIComponent(slug)}/application-lois`,
    {},
    { initialData: applicationInitiale },
  );

  if (query.isPending) {
    return (
      <Container className={classes.page}>
        <LoadingState label="Chargement du gouvernement…" variant="skeleton" lines={6} />
      </Container>
    );
  }
  if (query.isError) {
    return (
      <Container className={classes.page}>
        {query.error instanceof ApiError && query.error.status === 404 ? (
          <EmptyState
            title="Gouvernement introuvable"
            description="Ce gouvernement n'existe pas ou n'est plus référencé."
            action={<Link href="/gouvernements">Voir tous les gouvernements</Link>}
          />
        ) : (
          <ErrorState
            message="Le gouvernement n'a pas pu être chargé. Vérifiez votre connexion puis réessayez."
            onRetry={() => query.refetch()}
          />
        )}
      </Container>
    );
  }

  const { data: g, source } = query.data;
  const domaines = query.data.domaines ?? [];
  const bilan = g.bilan ?? null;
  const textes = bilan?.textes ?? null;
  const censure =
    bilan?.engagements && bilan.motions
      ? { engagements: bilan.engagements, motions: bilan.motions }
      : null;
  // Avant juin 2017, pas de total : ni onglet ni chiffre.
  const totalQuestions = totalRecues(questions?.data.total ?? null);
  const lois = application && application.data.application.lois > 0 ? application : null;
  const contenus: Record<OngletGouvernement, Omit<TabItem, "value"> | null> = {
    composition: {
      label: "Composition",
      count: g.nbMembres,
      content: (
        <CompositionGouvernement
          gouvernement={g}
          domaines={domaines}
          etape={params.etape}
          onEtape={(etape) => navigate(hrefDe({ onglet: "composition", etape }))}
        />
      ),
    },
    textes: textes
      ? {
          label: "Textes portés",
          count: textes.portes,
          content: (
            <BilanTextes
              textes={textes}
              domaines={domaines}
              couverture={g.couvertures?.textes ?? null}
            />
          ),
        }
      : null,
    // Les lois promulguées sous ce gouvernement, propositions de loi comprises : pas ses projets.
    application: lois
      ? {
          label: "Application des lois",
          count: lois.data.application.lois,
          content: <ApplicationGouvernement reponse={lois} />,
        }
      : null,
    censure: censure
      ? {
          label: "49.3 et censure",
          // « 3 · 13 » comme apps/web, dit en toutes lettres aux lecteurs d'écran.
          count: `${censure.engagements.length.toLocaleString("fr-FR")} · ${censure.motions.total.toLocaleString("fr-FR")}`,
          countLabel: `${nombre(censure.engagements.length, "recours au 49.3", "recours au 49.3")}, ${nombre(censure.motions.total, "motion de censure", "motions de censure")}`,
          content: <BilanCensure {...censure} />,
        }
      : null,
    questions:
      questions && totalQuestions > 0
        ? {
            label: "Questions reçues",
            count: totalQuestions,
            // Rendu à l'ouverture seulement : l'onglet charge la liste des questions.
            content:
              params.onglet === "questions" ? <QuestionsGouvernement reponse={questions} /> : null,
          }
        : null,
    postes: {
      label: "Tous les postes",
      count: g.nbPostes,
      content: <TousLesPostes postes={g.postes} />,
    },
  };
  // Sans données (textes avant octobre 1977), pas d'onglet : la colonne de faits le dit.
  const items = ONGLETS_GOUVERNEMENT.flatMap((value) => {
    const contenu = contenus[value];
    return contenu ? [{ value, ...contenu }] : [];
  });
  const onglet = ongletEffectif(
    params.onglet,
    items.map(({ value }) => value),
  );

  return (
    <Container className={classes.page}>
      <Lien href="/gouvernements" className={classes.retour}>
        <ArrowLeft aria-hidden="true" />
        Tous les gouvernements
      </Lien>

      <header className={classes.entete}>
        <div className={classes.titreLigne}>
          <h1 className={classes.titre}>Gouvernement {g.nom}</h1>
          {g.enCours ? <span className={classes.enFonction}>En fonction</span> : null}
        </div>
        <p className={classes.chapo}>
          {g.dateFin
            ? `Du ${dateLongue(g.dateDebut)} au ${dateLongue(g.dateFin)}`
            : `Depuis le ${dateLongue(g.dateDebut)}`}
          {g.presidence ? <Presidence personne={g.presidence} /> : null}
        </p>
        <LigneSources
          sources={sourcesDe(
            source.url,
            bilan !== null || totalQuestions > 0,
            lois ? lois.source.url : null,
          )}
        />
      </header>

      <div className={classes.grille}>
        <ColonneFaits
          g={g}
          jour={jour}
          questions={totalQuestions}
          application={lois?.data.application ?? null}
          hrefOnglet={hrefOnglet}
        />
        <section ref={barre} className={classes.onglets} aria-label={`Gouvernement ${g.nom}`}>
          <Tabs
            label={`Gouvernement ${g.nom}`}
            value={onglet}
            items={items}
            onChange={(valeur) =>
              navigate(hrefDe(parseGouvernementFicheParams({ onglet: valeur })))
            }
          />
        </section>
      </div>
    </Container>
  );
};
