'use client';

import { useState } from 'react';
import { useQuery, useInfiniteQuery } from '@tanstack/react-query';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { type MetadonneesAmendement } from '@/lib/amendements';
import { FicheCompareCallout } from '@/components/FicheCompareCallout';
import { bilanMandats, fonctionParlementaire, mentionFinDeMandat } from '@/lib/meta-parlementaire';
import { StatsParlementaire } from '@/components/parlementaire/stats-parlementaire';
import { SoutenirCallout } from '@/components/donations/SoutenirCallout';
import { aucunFiltre } from '@/lib/liste-ssr';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { useOngletAncre } from '@/lib/use-onglet-ancre';
import { BarreOngletsFiche, ongletsVisibles, type ListesFiche } from '@/components/parlementaire/onglets-fiche';
import {
  Users,
  MapPin,
  Calendar,
  Briefcase,
  Twitter,
  Mail,
  Globe,
  Vote,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Facebook,
  Loader2,  AlertTriangle,
  Sparkles,
  Shield,
  ExternalLink,
  Info,
} from 'lucide-react';
import { api } from '@/lib/api';
import { scrutinHref } from '@/lib/scrutin-url';
import { DateRangePicker, dateRangeToParams } from '@/components/DateRangePicker';
import { FilterBar } from '@/components/FilterBar';
import { useUrlDateRange } from '@/hooks/useUrlFilters';
import { InterventionsList } from '@/components/parlementaire/interventions-list';
import { QuestionsFiche } from '@/components/questions/questions-fiche';
import { totalRecues, type NatureQuestion, type QuestionsDuMembre } from '@/lib/questions';
import { QuestionsRecuesListe } from '@/components/questions/questions-recues';
import { QuestionsMembre } from '@/components/questions/questions-membre';
import { ApplicationMembre } from '@/components/application-lois/application-membre';
import { ListeLoisApplication } from '@/components/application-lois/lois-application';
import type { ApplicationDuMembre } from '@/lib/application-lois';
import { VotePositionBadge } from '@/components/parlementaire/vote-position-badge';
import { VotesParDossier, type PageGroupesVotes } from '@/components/parlementaire/votes-par-dossier';
import { AmendementsParDossier } from '@/components/parlementaire/amendements-par-dossier';
import { FiltreRole, libelleRole, roleParDefaut, type RoleAmendement } from '@/components/parlementaire/filtre-role';
import { BasculeVue, type VueFiche } from '@/components/parlementaire/bascule-vue';
import { MandatsBlock } from '@/components/parlementaire/mandats-timeline';
import { fonctionsEnVue, presideUneAssemblee } from '@/lib/fonctions-en-vue';
import { fonctionEnCours, type FonctionGouvernementale } from '@/lib/gouvernements';
import { TitresFiche, titresDeLaFiche } from '@/components/parlementaire/titres-fiche';
import {
  FiltreChambre,
  paramChambre,
  parcoursFiche,
  type ChambreFiltre,
  type ParcoursFiche,
} from '@/components/parlementaire/filtre-chambre';
import { SiegeRenouvelableCallout } from '@/components/SiegeRenouvelableCallout';
import type { RenvoiDroit } from '@/lib/texte-amendement';
import { ExpandableAmendementCard } from '@/components/ExpandableAmendementCard';

export interface SenateurDetail {
  id: string;
  slug: string;
  nom: string;
  prenom: string;
  sexe: string | null;
  dateNaissance: string | null;
  profession: string | null;
  photoUrl: string | null;
  twitter: string | null;
  facebook: string | null;
  email: string | null;
  siteWeb: string | null;
  serie: string | null;
  actif: boolean | null;
  chambre: string | null;
  commissionPermanente: string | null;
  groupe: {
    slug: string;
    nom: string;
    nomComplet: string | null;
    couleur: string | null;
  } | null;
  circonscription: {
    departement: string;
    numero: number;
    nom: string;
  } | null;
  stats?: {
    presence: number | null;
    presenceSolennel?: number | null;
    loyaute: number | null;
    participation: number;
    interventions: number;
    interventionsGouvernement?: number;
    amendements: { proposes: number; adoptes: number };
    /** Questions au Gouvernement déposées, toutes natures (G2, D4). */
    questions: number;
    questionsParNature?: Record<NatureQuestion, number>;
    scrutins?: number | null;
  };
  /** Taille des listes de la fiche : une liste vide n'a pas d'onglet. */
  listes?: ListesFiche;
  // Enrichissement IA
  resumeIA?: string | null;
  parcoursIA?: string | null;
  positionsClesIA?: string | null;
  faitsNotablesIA?: string | null;
  iaGeneratedAt?: string | null;
  // Mandats
  mandats?: Array<{
    id: string;
    typeOrgane: string;
    institution: string | null;
    qualite: string | null;
    dateDebut: string;
    dateFin: string | null;
    commission?: { slug: string; nom: string; chambre: string } | null;
    sourceUid?: string | null;
    organeRef?: string | null;
  }>;
  // Postes ministériels et présidence de la République (AMO30)
  fonctionsGouvernementales?: FonctionGouvernementale[];
  // Mandats parlementaires (parcours par mandature : groupe + circonscription)
  mandatsParlementaires?: Array<{
    chambre?: string;
    legislature: number | null;
    mandature: number | null;
    dateDebut: string;
    dateFin: string | null;
    groupe: { slug: string; nom: string; couleur: string | null; legislature: number | null } | null;
    circonscription: { nom: string; departement: string; numero: number } | null;
  }>;
  // Déclarations HATVP
  declarations?: Array<{
    id: string;
    typeDocument: string;
    datePublication: string | null;
    urlDossier: string | null;
    statut: string | null;
  }>;
}

interface VoteItem {
  id: string;
  position: string;
  groupePosition: string | null;
  scrutin: {
    id: string;
    numero: number;
    chambre: string;
    session: string;
    date: string;
    titre: string;
    sort: string;
    typeVote: string;
    tags: string[];
    importance: number;
    nombrePour: number;
    nombreContre: number;
    nombreAbstention: number;
  };
}

interface AmendementItem extends MetadonneesAmendement {
  id: string;
  uid: string;
  numero: string;
  legislature: number;
  texteRef: string | null;
  articleVise: string | null;
  dispositif: string | null;
  /** Liens Légifrance du dispositif. */
  renvois?: RenvoiDroit[];
  /** Liens Légifrance de l'exposé sommaire. */
  renvoisExpose?: RenvoiDroit[];
  exposeSommaire: string | null;
  auteurLibelle: string | null;
  sort: string | null;
  dateDepot: string | null;
  dateSort: string | null;
  scrutins: Array<{
    id: string;
    numero: number;
    chambre: string;
    session: string;
    titre: string;
    date: string;
    sort: string;
  }>;
  dossier: {
    uid: string;
    titre: string;
    titreCourt: string | null;
  } | null;
}

function AmendementsList({
  slug,
  parcours,
  listes,
}: {
  slug: string;
  parcours: ParcoursFiche;
  listes?: ListesFiche;
}) {
  const [role, setRole] = useState<RoleAmendement>(() => roleParDefaut(listes));
  const [dateRange, setDateRange] = useUrlDateRange();
  const [votedOnly, setVotedOnly] = useState(false);
  const [chambre, setChambre] = useState<ChambreFiltre>('');
  const [vue, setVue] = useState<VueFiche>('dossier');
  const [totalDossiers, setTotalDossiers] = useState<number | null>(null);
  const dateParams = dateRangeToParams(dateRange);

  const {
    data,
    isLoading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ['senateur-amendements', slug, role, dateParams, votedOnly, chambre],
    queryFn: ({ pageParam = 1 }) =>
      api.get(`/senateurs/${slug}/amendements`, {
        params: {
          page: pageParam,
          limit: 20,
          role,
          votedOnly,
          ...dateParams,
          ...paramChambre(chambre),
        },
      }).then((res) => res.data),
    getNextPageParam: (lastPage) =>
      lastPage.meta?.hasNext ? lastPage.meta.page + 1 : undefined,
    initialPageParam: 1,
    enabled: !!slug && vue === 'chrono',
  });

  const { loadMoreRef } = useInfiniteScroll({
    hasNextPage: !!hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  });

  const amendements = data?.pages.flatMap((page) => page.data) ?? [];
  const total = data?.pages[0]?.meta?.total ?? 0;

  return (
    <div className="space-y-4">
      <FilterBar
        className=""
        search={<BasculeVue value={vue} onChange={setVue} />}
        activeFilterCount={
          (role !== roleParDefaut(listes) ? 1 : 0) +
          (dateRange.from || dateRange.to ? 1 : 0) +
          (chambre ? 1 : 0) +
          (votedOnly ? 1 : 0)
        }
        onClear={() => {
          setRole(roleParDefaut(listes));
          setDateRange({ from: null, to: null });
          setChambre('');
          setVotedOnly(false);
        }}
      >
        <FiltreRole value={role} onChange={setRole} listes={listes} />
        <DateRangePicker
          value={dateRange}
          onChange={setDateRange}
          placeholder="Filtrer par période"
          resultCount={vue === 'dossier' ? totalDossiers : total}
          minDate={parcours.debut}
        />
        {parcours.deuxChambres && <FiltreChambre value={chambre} onChange={setChambre} />}
        <button
          type="button"
          onClick={() => setVotedOnly(!votedOnly)}
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-colors ${
            votedOnly
              ? 'bg-indigo-100 border-indigo-300 text-indigo-700 hover:bg-indigo-200'
              : 'bg-background border-input hover:bg-accent'
          }`}
        >
          <Vote className={`h-4 w-4 ${votedOnly ? 'text-indigo-600' : 'text-muted-foreground'}`} />
          Votes publics
          {votedOnly && total > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-indigo-200 text-indigo-800 text-xs">
              {total.toLocaleString('fr-FR')}
            </span>
          )}
        </button>
      </FilterBar>

      {vue === 'dossier' ? (
        <AmendementsParDossier
          role={role}
          base={`/senateurs/${slug}`}
          params={{ votedOnly, ...dateParams, ...paramChambre(chambre) }}
          onTotal={setTotalDossiers}
        />
      ) : isLoading ? (
        <div className="space-y-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="animate-pulse rounded-lg border p-4">
              <div className="h-4 w-1/3 rounded bg-muted" />
              <div className="mt-2 h-16 w-full rounded bg-muted" />
            </div>
          ))}
        </div>
      ) : error || amendements.length === 0 ? (
        <p className="text-center text-muted-foreground py-8">
          Aucun amendement {libelleRole(role, 1)} pour cette période.
        </p>
      ) : (
        <div className="space-y-4">
          {amendements.map((amendement: AmendementItem) => (
            <ExpandableAmendementCard key={amendement.id} amendement={amendement} />
          ))}

          {/* Sentinel pour le scroll infini */}
          <div ref={loadMoreRef} className="h-4" />

          {isFetchingNextPage && (
            <div className="flex justify-center py-4">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Première page de la vue par dossier, telle que le serveur la rend : c'est la
 * vue ouverte par défaut, donc celle que lisent les moteurs de recherche.
 */
export type PageVotes = PageGroupesVotes;

function VotesList({
  slug,
  initialVotes,
  parcours,
}: {
  slug: string;
  initialVotes?: PageVotes;
  parcours: ParcoursFiche;
}) {
  const [dateRange, setDateRange] = useUrlDateRange();
  const [dissidentOnly, setDissidentOnly] = useState(false);
  const [chambre, setChambre] = useState<ChambreFiltre>('');
  const [vue, setVue] = useState<VueFiche>('dossier');
  const [totalDossiers, setTotalDossiers] = useState<number | null>(null);
  const dateParams = dateRangeToParams(dateRange);

  // La donnée rendue côté serveur ne vaut que pour la vue canonique : dès
  // qu'une période ou le filtre « dissidents » est actif, elle ne correspond
  // plus à ce qui est demandé.
  const peutHydrater =
    aucunFiltre([dateParams.dateFrom, dateParams.dateTo]) && !dissidentOnly && !chambre;

  const {
    data,
    isLoading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ['senateur-votes', slug, dateParams, dissidentOnly, chambre],
    queryFn: ({ pageParam = 1 }) =>
      api.get(`/senateurs/${slug}/votes`, {
        params: {
          page: pageParam,
          limit: 20,
          dissidentOnly,
          ...dateParams,
          ...paramChambre(chambre),
        },
      }).then((res) => res.data),
    getNextPageParam: (lastPage) =>
      lastPage.meta?.hasNext ? lastPage.meta.page + 1 : undefined,
    initialPageParam: 1,
    enabled: !!slug && vue === 'chrono',
  });

  const { loadMoreRef } = useInfiniteScroll({
    hasNextPage: !!hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  });

  const votes = data?.pages.flatMap((page) => page.data) ?? [];
  const total = data?.pages[0]?.meta?.total ?? 0;

  return (
    <div className="space-y-4">
      <FilterBar
        className=""
        search={<BasculeVue value={vue} onChange={setVue} />}
        activeFilterCount={(dateRange.from || dateRange.to ? 1 : 0) + (chambre ? 1 : 0) + (dissidentOnly ? 1 : 0)}
        onClear={() => {
          setDateRange({ from: null, to: null });
          setChambre('');
          setDissidentOnly(false);
        }}
      >
        <DateRangePicker
          value={dateRange}
          onChange={setDateRange}
          placeholder="Filtrer par période"
          resultCount={vue === 'dossier' ? totalDossiers : total}
          minDate={parcours.debut}
        />
        {parcours.deuxChambres && <FiltreChambre value={chambre} onChange={setChambre} />}
        <button
          type="button"
          onClick={() => setDissidentOnly(!dissidentOnly)}
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-colors ${
            dissidentOnly
              ? 'bg-orange-100 border-orange-300 text-orange-700 hover:bg-orange-200'
              : 'bg-background border-input hover:bg-accent'
          }`}
        >
          <AlertTriangle className={`h-4 w-4 ${dissidentOnly ? 'text-orange-600' : 'text-muted-foreground'}`} />
          Votes dissidents
          {dissidentOnly && total > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-orange-200 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400 text-xs">
              {total.toLocaleString('fr-FR')}
            </span>
          )}
        </button>
      </FilterBar>

      {vue === 'dossier' ? (
        <VotesParDossier
          base={`/senateurs/${slug}`}
          params={{ dissidentOnly, ...dateParams, ...paramChambre(chambre) }}
          onTotal={setTotalDossiers}
          // Pièce 2 de la recette de `lib/liste-ssr` : sans elle, le HTML servi
          // ne contenait aucun vote. Le relevé de vote, raison d'être de la
          // page, n'était visible que d'un lecteur exécutant le JavaScript.
          initial={peutHydrater ? initialVotes : undefined}
        />
      ) : isLoading ? (
        <div className="space-y-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="animate-pulse rounded-lg border p-4">
              <div className="h-4 w-3/4 rounded bg-muted" />
              <div className="mt-2 h-3 w-1/4 rounded bg-muted" />
            </div>
          ))}
        </div>
      ) : error || !votes.length ? (
        <p className="text-center text-muted-foreground py-8">
          Aucun vote trouvé pour cette période.
        </p>
      ) : (
        <div className="space-y-3">
          {votes.map((vote: VoteItem) => {
            const isDissident = vote.groupePosition && vote.position !== vote.groupePosition && vote.position !== 'absent';
            return (
              <Link
                key={vote.id}
                href={scrutinHref(vote.scrutin)}
                className={`block rounded-lg border bg-card p-4 transition-colors hover:bg-accent ${
                  isDissident ? 'border-orange-200 bg-orange-50/50' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium line-clamp-2">{vote.scrutin.titre}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      <span>
                        {new Date(vote.scrutin.date).toLocaleDateString('fr-FR', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                      <span>•</span>
                      <span className={vote.scrutin.sort === 'adopte' ? 'text-adopte' : 'text-rejete'}>
                        {vote.scrutin.sort === 'adopte' ? 'Adopté' : 'Rejeté'}
                      </span>
                      {vote.scrutin.tags?.length > 0 && (
                        <>
                          <span>•</span>
                          {vote.scrutin.tags.slice(0, 2).map((tag) => (
                            <span key={tag} className="rounded bg-muted px-1.5 py-0.5 text-xs">
                              {tag}
                            </span>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <VotePositionBadge position={vote.position} />
                    {isDissident && vote.groupePosition && (
                      <span className="text-xs text-orange-600 font-medium">
                        Groupe: {vote.groupePosition === 'pour' ? 'Pour' : vote.groupePosition === 'contre' ? 'Contre' : 'Abstention'}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
          <div ref={loadMoreRef} className="h-1" />
          {isFetchingNextPage && (
            <div className="flex justify-center py-4">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function PageClient({
  initialData,
  initialVotes,
  questionsRecues,
  applicationLois,
}: {
  initialData?: SenateurDetail;
  initialVotes?: PageVotes;
  /** Questions reçues au Gouvernement (ministre depuis juin 2017), lues côté serveur. */
  questionsRecues?: QuestionsDuMembre;
  /** Lois issues de ses projets de ministre et leur application (G3) */
  applicationLois?: ApplicationDuMembre;
}) {
  const params = useParams();
  const router = useRouter();
  const slug = params.slug as string;
  const [showAllDeclarations, setShowAllDeclarations] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['senateur', slug],
    queryFn: () =>
      api
        .get(`/senateurs/${slug}`, { params: { include: 'stats' } })
        .then((res) => res.data.data as SenateurDetail),
    enabled: !!slug,
    initialData,
  });

  // L'onglet ouvert suit l'ancre de l'URL (`#interventions`) : un lien peut y
  // mener. Une liste vide n'a pas d'onglet ; s'il n'en reste aucun, pas de barre.
  const recuesParNature = questionsRecues?.data.total
    ? {
        ecrite: questionsRecues.data.total.ecrites.recues,
        orale: questionsRecues.data.total.orales.recues,
        gouvernement: questionsRecues.data.total.gouvernement.recues,
      }
    : undefined;
  const onglets = ongletsVisibles(data?.listes, totalRecues(questionsRecues?.data.total), applicationLois?.data.lois.length ?? 0);
  const { actif: activeTab, choisir: setActiveTab, barre: barreOnglets } = useOngletAncre(
    onglets,
    onglets[0] ?? 'votes',
  );

  if (isLoading && !initialData) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="animate-pulse space-y-8">
          <div className="h-8 w-48 rounded bg-muted" />
          <div className="flex gap-8">
            <div className="h-48 w-48 rounded-full bg-muted" />
            <div className="flex-1 space-y-4">
              <div className="h-8 w-64 rounded bg-muted" />
              <div className="h-4 w-48 rounded bg-muted" />
              <div className="h-4 w-32 rounded bg-muted" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-8 text-center">
          <h2 className="text-xl font-semibold text-destructive">
            Sénateur non trouvé
          </h2>
          <p className="mt-2 text-muted-foreground">
            Ce sénateur n&apos;existe pas ou a été supprimé.
          </p>
          <Link
            href="/senateurs"
            className="mt-4 inline-flex items-center gap-2 text-primary hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Retour à la liste
          </Link>
        </div>
      </div>
    );
  }

  const senateur = data;
  // Borne les filtres des listes : années depuis le premier mandat, et choix de
  // la chambre pour une personne passée par les deux.
  const parcours = parcoursFiche(senateur.mandatsParlementaires);
  const fonction = fonctionParlementaire({
    chambre: 'senat',
    sexe: senateur.sexe,
    actif: senateur.actif,
    mandats: senateur.mandatsParlementaires,
  });
  const gouvernementEnCours = fonctionEnCours(senateur.fonctionsGouvernementales, senateur.sexe);

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Breadcrumb + Action */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <nav className="flex items-center gap-2 text-sm text-muted-foreground min-w-0">
          <button
            onClick={() => router.back()}
            className="inline-flex items-center justify-center rounded-lg p-1.5 hover:bg-muted transition-colors flex-shrink-0"
            aria-label="Retour"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <Link href="/senateurs" className="hover:text-foreground transition-colors flex-shrink-0">Sénateurs</Link>
          <span className="flex-shrink-0">/</span>
          <span className="text-foreground font-medium truncate">{senateur.prenom} {senateur.nom}</span>
        </nav>
      </div>

      {/* Header */}
      <div className="mb-8 flex flex-col gap-8 md:flex-row">
        {/* Photo */}
        <div className="relative h-48 w-48 flex-shrink-0 overflow-hidden rounded-full bg-muted mx-auto md:mx-0">
          {senateur.photoUrl ? (
            <Image
              src={senateur.photoUrl}
              alt={`${senateur.prenom} ${senateur.nom}`}
              fill
              className="object-cover"
              priority
              unoptimized
            />
          ) : (
            <Users className="absolute inset-0 m-auto h-16 w-16 text-muted-foreground" />
          )}
        </div>

        {/* Infos */}
        <div className="flex-1 text-center md:text-left">
          <h1 className="text-3xl font-bold">
            {senateur.prenom} {senateur.nom}
          </h1>

          {/* Titres en cours, dans un seul encadré : le poste au Gouvernement
              d'abord (la fiche de Sébastien Lecornu, sénateur un mois en 2020,
              présente d'abord le Premier ministre), puis la présidence de
              l'assemblée, d'une commission ou d'un groupe (sans elle, rien ne
              disait que Gérard Larcher préside le Sénat, #118). */}
          <TitresFiche titres={titresDeLaFiche(gouvernementEnCours, fonctionsEnVue(senateur.mandats ?? []))} />

          {/* Groupe. Pour un mandat terminé, le groupe affiché est celui du dernier
              mandat : présenté seul, il laissait croire à un élu en exercice (David
              Guiraud, maire de Roubaix depuis avril 2026, apparaissait « La France
              insoumise » sans autre précision). La mention est posée juste au-dessus
              de la ligne qui induisait en erreur, plutôt que dans un bandeau : la fin d'un
              mandat n'est pas une alerte. Sans date : la date de fin en base est
              souvent celle où l'ingestion a constaté le départ (27 mandats de
              députés « terminés » le 22 juillet 2026), pas la date réelle. */}
          {!fonction.enCours && (
            <p className="mt-2 text-sm text-muted-foreground">
              {mentionFinDeMandat(fonction.libelle, !!gouvernementEnCours, !!senateur.groupe)}
            </p>
          )}
          {/* La ligne du groupe reste la même que pour un élu en exercice : le
              libellé « Dernier groupe » est sur la ligne de la mention, au-dessus. */}
          {senateur.groupe && (
            <Link
              href={`/groupes/senat/${senateur.groupe.slug}`}
              className="mt-2 block text-center text-lg hover:underline transition-colors md:text-left"
            >
              {/* Pastille dans le flux du texte : en flex, un nom de groupe long
                  passait sur deux lignes sur mobile et la pastille restait seule
                  au bord de l'écran. */}
              <span
                className="mr-2 inline-block h-3 w-3 rounded-full align-middle"
                style={{ backgroundColor: senateur.groupe.couleur || '#888' }}
              />
              {senateur.groupe.nomComplet || senateur.groupe.nom}
            </Link>
          )}

          {/* Infos secondaires */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-muted-foreground md:justify-start">
            {senateur.circonscription && (
              <div className="flex items-center gap-1">
                <MapPin className="h-4 w-4" />
                <span>{senateur.circonscription.nom}</span>
              </div>
            )}
            {senateur.serie && (
              <div className="flex items-center gap-1">
                <span className="text-sm">Série {senateur.serie}</span>
              </div>
            )}
            {senateur.commissionPermanente && (
              <div className="flex items-center gap-1 text-sm">
                <span>{senateur.commissionPermanente}</span>
              </div>
            )}
            {senateur.profession && (
              <div className="flex items-center gap-1">
                <Briefcase className="h-4 w-4" />
                <span>{senateur.profession}</span>
              </div>
            )}
            {senateur.dateNaissance && (
              <div className="flex items-center gap-1">
                <Calendar className="h-4 w-4" />
                <span>
                  {new Date(senateur.dateNaissance).toLocaleDateString('fr-FR', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                </span>
              </div>
            )}
          </div>

          {/* Liens */}
          <div className="mt-4 flex items-center justify-center gap-4 md:justify-start">
            {senateur.twitter && (
              <a
                href={`https://twitter.com/${senateur.twitter}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border p-2 hover:bg-accent"
                title="Twitter"
              >
                <Twitter className="h-5 w-5" />
              </a>
            )}
            {senateur.facebook && (
              <a
                href={senateur.facebook.startsWith('http') ? senateur.facebook : `https://facebook.com/${senateur.facebook}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border p-2 hover:bg-accent"
                title="Facebook"
              >
                <Facebook className="h-5 w-5" />
              </a>
            )}
            {senateur.email && (
              <a
                href={`mailto:${senateur.email}`}
                className="rounded-lg border p-2 hover:bg-accent"
                title="Email"
              >
                <Mail className="h-5 w-5" />
              </a>
            )}
            {senateur.siteWeb && (
              <a
                href={senateur.siteWeb}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border p-2 hover:bg-accent"
                title="Site web"
              >
                <Globe className="h-5 w-5" />
              </a>
            )}
          </div>

          {/* Source */}
          <p className="mt-4 text-xs text-muted-foreground">
            Source : <a href="https://data.senat.fr" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">data.senat.fr</a>
          </p>
        </div>
      </div>

      <SiegeRenouvelableCallout parlementaire={senateur} />

      {/* Statistiques */}
      {senateur.stats && (
        <StatsParlementaire
          stats={senateur.stats}
          titre={fonction.enCours || gouvernementEnCours ? 'Statistiques' : bilanMandats(fonction.plusieursMandats)}
          preside={presideUneAssemblee(senateur.mandats ?? [])}
          chambre="senat"
          fonctionsGouvernementales={senateur.fonctionsGouvernementales ?? []}
          gouvernementEnCours={!!gouvernementEnCours}
        />
      )}

      {/* Ministre depuis juin 2017 : les questions des parlementaires qu'il a
          reçues, le bloc de sa page de membre (qui redirige ici). */}
      {questionsRecues && <QuestionsMembre reponse={questionsRecues} titre="Questions reçues au Gouvernement" />}
      {applicationLois && <ApplicationMembre reponse={applicationLois} enFonction={gouvernementEnCours !== null} />}

      {/* Mandats et fonctions */}
      {((senateur.mandats?.length ?? 0) > 0 ||
        (senateur.mandatsParlementaires?.length ?? 0) > 0 ||
        (senateur.fonctionsGouvernementales?.length ?? 0) > 0) && (
        <div className="mb-8">
          {/* Mandats : frise des mandatures + fonctions en commission rattachées */}
          <MandatsBlock
            mandats={senateur.mandatsParlementaires ?? []}
            sexe={senateur.sexe}
            chambre="senat"
            fonctions={senateur.mandats ?? []}
            fonctionsGouvernementales={senateur.fonctionsGouvernementales ?? []}
          />
        </div>
      )}

      <FicheCompareCallout variant="parlementaire" chambre="senat" slug={senateur.slug} />

      {/* Fiche enrichie par IA */}
      {senateur.resumeIA && (
        <div className="mb-8 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-amber-500" />
            {/* Une personne passée par le Gouvernement n'est pas qu'un parlementaire :
                sa fiche IA couvre aussi ses fonctions ministérielles. */}
            <h2 className="text-xl font-semibold">
              {(senateur.fonctionsGouvernementales?.length ?? 0) > 0 ? 'Portrait' : 'Fiche parlementaire'}
            </h2>
            <span className="text-xs text-muted-foreground">
              {senateur.iaGeneratedAt && `Mise à jour le ${new Date(senateur.iaGeneratedAt).toLocaleDateString('fr-FR')} - `}
              <Link href="/methodologie#enrichissement-ia" className="inline-flex items-center gap-1 align-baseline hover:underline">
                <Info className="h-3 w-3" />
                Généré par IA
              </Link>
            </span>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border bg-card p-5">
              <h3 className="mb-2 text-sm font-semibold text-muted-foreground uppercase tracking-wide">En bref</h3>
              <p className="text-sm leading-relaxed">{senateur.resumeIA}</p>
            </div>

            {senateur.parcoursIA && (
              <div className="rounded-lg border bg-card p-5">
                <h3 className="mb-2 text-sm font-semibold text-muted-foreground uppercase tracking-wide">Parcours</h3>
                <p className="text-sm leading-relaxed">{senateur.parcoursIA}</p>
              </div>
            )}

            {senateur.positionsClesIA && (
              <div className="rounded-lg border bg-card p-5">
                <h3 className="mb-2 text-sm font-semibold text-muted-foreground uppercase tracking-wide">Positions clés</h3>
                <p className="text-sm leading-relaxed">{senateur.positionsClesIA}</p>
              </div>
            )}

            {senateur.faitsNotablesIA && (
              <div className="rounded-lg border bg-card p-5">
                <h3 className="mb-2 text-sm font-semibold text-muted-foreground uppercase tracking-wide">Faits notables</h3>
                <p className="text-sm leading-relaxed">{senateur.faitsNotablesIA}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Déclarations HATVP */}
      {senateur.declarations && senateur.declarations.length > 0 && (
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-4">
            <Shield className="h-5 w-5 text-emerald-500" />
            <h2 className="text-xl font-semibold">Transparence HATVP</h2>
          </div>
          <div className="space-y-2">
            {(() => {
              const visibleDeclarations = showAllDeclarations
                ? (senateur.declarations ?? [])
                : (senateur.declarations ?? []).slice(0, 4);
              return (
                <>
                  <div className="grid gap-2 sm:grid-cols-2">
                  {visibleDeclarations.map((d) => {
                    const labels: Record<string, string> = {
                      di: "Déclaration d'intérêts",
                      dia: "Déclaration d'intérêts et d'activités",
                      diam: "Déclaration d'intérêts (modification)",
                      dsp: 'Déclaration de patrimoine',
                      dspm: 'Déclaration de patrimoine (modification)',
                      dspfm: 'Déclaration de patrimoine (fin de mandat)',
                    };
                    return (
                      <div key={d.id} className="flex items-center gap-3 rounded-lg border bg-card p-3">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium">{labels[d.typeDocument] || d.typeDocument}</p>
                          {d.datePublication && (
                            <p className="text-xs text-muted-foreground">
                              Publiée le {new Date(d.datePublication).toLocaleDateString('fr-FR')}
                            </p>
                          )}
                        </div>
                        {d.urlDossier && (
                          <a
                            href={d.urlDossier}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-shrink-0 rounded-lg border p-2 hover:bg-accent transition-colors"
                            title="Voir sur hatvp.fr"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                  </div>
                  {(senateur.declarations ?? []).length > 4 && (
                    <div className="mt-2">
                      <button
                        onClick={() => setShowAllDeclarations((v) => !v)}
                        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                      >
                        {showAllDeclarations ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5" />
                            Réduire
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" />
                            Voir {(senateur.declarations ?? []).length - 4} de plus
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Placé avant les onglets, et non en pied de page : les listes de
          votes, d'interventions et d'amendements défilent à l'infini, donc
          il n'y a pas de pied de page à atteindre. */}
      <SoutenirCallout spaced={false} className="mb-8" />

      {/* Onglets : seulement ceux dont la liste n'est pas vide */}
      {onglets.length > 0 && (
        <>
          <BarreOngletsFiche onglets={onglets} actif={activeTab} choisir={setActiveTab} barre={barreOnglets} />

          {/* Contenu */}
          <div className="mt-8">
            {activeTab === 'votes' && <VotesList slug={senateur.slug} initialVotes={initialVotes} parcours={parcours} />}
            {activeTab === 'interventions' && (
              <InterventionsList slug={senateur.slug} chambre="senat" parcours={parcours} />
            )}
            {activeTab === 'amendements' && <AmendementsList slug={senateur.slug} parcours={parcours} listes={data?.listes} />}
            {activeTab === 'questions' && (
              <QuestionsFiche
                slug={senateur.slug}
                chambre="senat"
                parcours={parcours}
                parNatureInitial={data?.stats?.questionsParNature}
              />
            )}
            {activeTab === 'questions-recues' && questionsRecues && (
              <QuestionsRecuesListe portee={{ membre: questionsRecues.data.membre.slug }} parNature={recuesParNature} />
            )}
            {activeTab === 'application' && applicationLois && <ListeLoisApplication lois={applicationLois.data.lois} role />}
          </div>
        </>
      )}
    </div>
  );
}
