'use client';

import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useInfiniteQuery } from '@tanstack/react-query';
import Link from 'next/link';
import {
  FileText, Calendar, Vote, CheckCircle, XCircle, ExternalLink,
  ArrowLeft, ArrowRight, Loader2, Scale, ChevronDown, Users, Layers, BookOpen, Gavel, Filter, Info,
  CalendarClock,
} from 'lucide-react';
import { FilterBar } from '@/components/FilterBar';
import { api } from '@/lib/api';
import { useOngletAncre } from '@/lib/use-onglet-ancre';
import { ContexteGouvernementalBandeau } from '@/components/gouvernements/contexte-gouvernemental';
import type { ContexteGouvernemental } from '@/lib/gouvernements';
import { cheminPetition, signaturesEnClair, type ChambrePetition, type PetitionVisant } from '@/lib/petitions';
import { PetitionsVisant } from '@/components/petitions/PetitionsVisant';
import { OrigineDesTextes } from '@/components/lobbying';
import type { OrigineDesTextes as Origine } from '@/lib/lobbying-accueil';
import type { ApplicationDuDossier } from '@/lib/application-lois';
import { MesuresApplication } from '@/components/application-lois/application-dossier';
import { TextesRepris, type TexteRepris } from '@/components/dossiers/TextesRepris';
import { scrutinHref } from '@/lib/scrutin-url';
import { NATURES_FILTRABLES, natureLabels } from '@/lib/nature-scrutin';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { LoiPromulgueeCard } from '@/components/LoiPromulgueeCard';
import { ParcoursParlementaire, type EtapeDuParcours } from '@/components/parcours/ParcoursParlementaire';
import { ExpandableAmendementCard } from '@/components/ExpandableAmendementCard';
import { ancreAmendement, type MetadonneesAmendement } from '@/lib/amendements';
import type { RenvoiDroit } from '@/lib/texte-amendement';
import { TexteAmendement } from '@/components/TexteAmendement';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AmendementScrutin {
  id: string;
  numero: number;
  chambre: string;
  session: string;
  sort: string;
  date: string;
}

interface DossierAmendement extends MetadonneesAmendement {
  id: string;
  uid: string;
  numero: string;
  auteurLibelle: string | null;
  articleVise: string | null;
  dispositif: string | null;
  /** Liens Légifrance du dispositif. */
  renvois?: RenvoiDroit[];
  /** Liens Légifrance de l'exposé sommaire. */
  renvoisExpose?: RenvoiDroit[];
  exposeSommaire: string | null;
  texteRef: string | null;
  sort: string | null;
  dateDepot: string | null;
  scrutins: AmendementScrutin[];
}

interface ScrutinAmendementRef {
  id: string;
  numero: string;
  auteurLibelle: string | null;
  sort: string | null;
}

interface DossierScrutin {
  id: string;
  numero: number;
  chambre: string;
  session: string;
  date: string;
  titre: string;
  sort: string;
  typeVote: string;
  nombrePour: number;
  nombreContre: number;
  nombreAbstention: number;
  nombreVotants: number;
  amendements?: ScrutinAmendementRef[];
}

export interface DossierDetail {
  id: string;
  uid: string;
  titre: string;
  titreCourt: string | null;
  chambre: string;
  procedureCode: string | null;
  procedureLibelle: string | null;
  urlAN: string | null;
  urlSenat: string | null;
  etat: string | null;
  dateDepot: string | null;
  dateAdoption: string | null;
  loiNumero: string | null;
  loiTitre: string | null;
  loiDateJO: string | null;
  urlLegifrance: string | null;
  urlJournalOfficiel: string | null;
  resumeIA: string | null;
  /** Articles et textes de loi cités par le résumé que le dossier cite aussi (#149). */
  renvoisResume?: RenvoiDroit[];
  /** Projet de loi du Gouvernement, 49.3 et motions de censure ; absent d'une réponse antérieure. */
  gouvernement?: ContexteGouvernemental | null;
  /** Pétitions dont ce dossier porte le rapport (procédure « Pétitions ») ; absent d'une réponse antérieure. */
  petitions?: { chambre: ChambrePetition; numero: number; titre: string; signatures: number | null }[];
  /** Pétitions suivies qui citent ou désignent ce texte ; absent d'une réponse antérieure. */
  petitionsVisant?: PetitionVisant[];
  /** Organisations que ses amendements citent ; absent tant que ces données ne sont pas ouvertes au public. */
  origine?: Origine | null;
  /** La loi issue du dossier et ses mesures d'application ; absent d'une réponse antérieure, null sans loi suivie. */
  application?: ApplicationDuDossier | null;
  /** Textes déposés avant lui qu'il reprend, et après lui qui le reprennent (#165) ; absents d'une réponse antérieure. */
  reprend?: TexteRepris[];
  reprisPar?: TexteRepris[];
  sujet: {
    slug: string;
    label: string;
    status: string;
  } | null;
  commissions: Array<{
    slug: string;
    nom: string;
    chambre: string;
    type: string;
    role: string;
  }>;
  scrutins: DossierScrutin[];
  amendements: DossierAmendement[];
  scrutinsCount: number;
  amendementsCount: number;
  votedAmendementsCount: number;
  amendementsGroupes: Array<{
    slug: string;
    nom: string;
    couleur: string;
    count: number;
  }>;
  stats: {
    totalAdopte: number;
    totalRejete: number;
  };
  /** Nombre de scrutins par objet du vote, sur tout le dossier (pas la page chargée). */
  naturesCount?: Record<string, number>;
  /** Rapports et missions d'application citant la loi de ce dossier. */
  travauxApplication: Array<{
    uid: string;
    titre: string;
    procedureLibelle: string | null;
    chambre: string;
    urlAN: string | null;
    urlSenat: string | null;
  }>;
  /** Loi que ce dossier applique, quand il s'agit d'un rapport ou d'une mission. */
  loiAppliquee: {
    uid: string;
    titre: string;
    loiNumero: string | null;
    sujetSlug: string | null;
  } | null;
}

interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

import { DOSSIER_ETAT_CONFIG } from '@/lib/dossiers';
import { classeBadgeChambreScrutin, libelleCourtChambreScrutin } from '@/lib/chambre-scrutin';

const etatLabels = DOSSIER_ETAT_CONFIG;

const formatDate = (dateStr: string) =>
  new Date(dateStr).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

const formatDateShort = (dateStr: string) =>
  new Date(dateStr).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

const formatDossierTitre = (titre: string, procedureLibelle?: string | null): string => {
  const firstChar = titre.charAt(0);
  if (firstChar !== firstChar.toUpperCase() && procedureLibelle) {
    return `${procedureLibelle} ${titre}`;
  }
  return titre;
};

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function PageClient({ initialData }: { initialData?: DossierDetail }) {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const uid = params.uid as string;
  const [showVotedOnly, setShowVotedOnly] = useState(false);
  // Objet du vote sélectionné ('' = tous). Le filtrage se fait côté serveur :
  // trier en JS ne portait que sur les pages déjà chargées, ce qui masquait des
  // scrutins sur les gros dossiers.
  const [natureFilter, setNatureFilter] = useState('');
  // `null` tant que le lecteur n'a rien choisi : l'onglet par défaut dépend de
  // ce que le dossier a réellement à montrer, et cela n'est connu qu'après le
  // chargement du parcours.
  //
  // L'onglet se demande par l'ancre (`#scrutins`), comme sur toutes les pages
  // à onglets, ou par `?tab=`, que les liens existants emploient encore ;
  // l'ancre l'emporte, et un clic l'écrit.
  const ongletDeLUrl = searchParams.get('tab');
  const {
    explicite: ongletDeLAncre,
    choisir: setActiveTab,
    barre: barreOnglets,
  } = useOngletAncre(['parcours', 'amendements', 'scrutins', 'commissions', 'application'] as const, 'parcours');
  const activeTab: 'amendements' | 'scrutins' | 'parcours' | 'commissions' | 'application' | null =
    ongletDeLAncre ??
    (ongletDeLUrl === 'scrutins' || ongletDeLUrl === 'amendements' || ongletDeLUrl === 'parcours' ? ongletDeLUrl : null);

  // Groupe filter from URL (set when coming from sujet stats page)
  const groupeFilter = searchParams.get('groupe') || '';
  const sortFilter = searchParams.get('sort') || '';
  const hasAmendementFilter = showVotedOnly || !!groupeFilter || !!sortFilter;

  const setGroupeFilter = (slug: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (slug) params.set('groupe', slug);
    else params.delete('groupe');
    router.replace(`/dossiers/${uid}?${params.toString()}`, { scroll: false });
  };

  const setSortFilter = (sort: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (sort) params.set('sort', sort);
    else params.delete('sort');
    router.replace(`/dossiers/${uid}?${params.toString()}`, { scroll: false });
  };

  const clearFilters = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('groupe');
    params.delete('sort');
    router.replace(`/dossiers/${uid}?${params.toString()}`, { scroll: false });
  };

  const activeFilterCount = (groupeFilter ? 1 : 0) + (sortFilter ? 1 : 0);

  const tabParam = searchParams.get('tab');
  // L'amendement visé par un lien (`?amendement=<uid>`, cf. amendementHref).
  const cible = searchParams.get('amendement');
  useEffect(() => {
    // Un amendement visé : la page défile jusqu'à lui (plus bas), pas à l'onglet.
    if (!tabParam || cible) return;
    const el = document.getElementById('tabs-section');
    if (el) {
      requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }, [tabParam, cible]);

  const { data: dossier, isLoading, error } = useQuery<DossierDetail>({
    queryKey: ['dossier', uid],
    queryFn: () => api.get(`/dossiers/${uid}`).then((res) => res.data),
    initialData,
  });

  // Infinite query for more scrutins (after the first 20)
  const {
    data: moreScrutins,
    fetchNextPage: fetchNextScrutins,
    hasNextPage: hasNextScrutins,
    isFetchingNextPage: isFetchingNextScrutins,
  } = useInfiniteQuery<PaginatedResponse<DossierScrutin>>({
    queryKey: ['dossier-scrutins', uid, natureFilter],
    queryFn: ({ pageParam = 1 }) =>
      api.get(`/dossiers/${uid}/scrutins`, {
        params: { page: pageParam, limit: 20, nature: natureFilter || undefined },
      }).then((res) => res.data),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNext ? lastPage.meta.page + 1 : undefined,
    // Sans filtre, le détail du dossier fournit déjà les 20 premiers scrutins et
    // cette requête reprend en page 2. Avec un filtre, elle devient la seule
    // source et doit repartir de la page 1.
    initialPageParam: natureFilter ? 1 : 2,
    enabled: !!dossier && (!!natureFilter || dossier.scrutinsCount > 20),
  });

  const { loadMoreRef: loadMoreScrutinsRef } = useInfiniteScroll({
    hasNextPage: hasNextScrutins,
    isFetchingNextPage: isFetchingNextScrutins,
    fetchNextPage: fetchNextScrutins,
  });

  // Infinite query for unfiltered amendements (page 2+, detail gives first 20)
  const {
    data: moreAmendements,
    fetchNextPage: fetchNextAmendements,
    hasNextPage: hasNextAmendements,
    isFetchingNextPage: isFetchingNextAmendements,
  } = useInfiniteQuery<PaginatedResponse<DossierAmendement>>({
    queryKey: ['dossier-amendements', uid],
    queryFn: ({ pageParam = 2 }) =>
      api.get(`/dossiers/${uid}/amendements`, {
        params: { page: pageParam, limit: 20 },
      }).then((res) => res.data),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNext ? lastPage.meta.page + 1 : undefined,
    initialPageParam: 2,
    enabled: !!dossier && !hasAmendementFilter && dossier.amendementsCount > 20,
  });

  const { loadMoreRef: loadMoreAmendementsRef } = useInfiniteScroll({
    hasNextPage: hasNextAmendements,
    isFetchingNextPage: isFetchingNextAmendements,
    fetchNextPage: fetchNextAmendements,
  });

  // Infinite query for filtered amendements (voted and/or groupe, page 1+)
  const {
    data: filteredAmendementsData,
    fetchNextPage: fetchNextFiltered,
    hasNextPage: hasNextFiltered,
    isFetchingNextPage: isFetchingNextFiltered,
    isLoading: isLoadingFiltered,
  } = useInfiniteQuery<PaginatedResponse<DossierAmendement>>({
    queryKey: ['dossier-amendements-filtered', uid, showVotedOnly, groupeFilter, sortFilter],
    queryFn: ({ pageParam = 1 }) =>
      api.get(`/dossiers/${uid}/amendements`, {
        params: {
          page: pageParam,
          limit: 20,
          ...(showVotedOnly && { voted: true }),
          ...(groupeFilter && { groupe: groupeFilter }),
          ...(sortFilter && { sort: sortFilter }),
        },
      }).then((res) => res.data),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNext ? lastPage.meta.page + 1 : undefined,
    initialPageParam: 1,
    enabled: !!dossier && (hasAmendementFilter || !!groupeFilter),
  });

  // Count of voted amendements for the selected group (for counter)
  // Chargé avec la page, et non à l'ouverture de son onglet : c'est lui qui
  // décide si l'onglet existe, et lequel s'ouvre en premier. Un texte qui n'est
  // passé nulle part n'a pas de parcours à montrer.
  const { data: parcoursData, isLoading: chargementParcours } = useQuery<{ data: EtapeDuParcours[] }>({
    queryKey: ['dossier-parcours', uid],
    queryFn: () => api.get(`/dossiers/${encodeURIComponent(uid)}/chronologie`).then((r) => r.data),
    staleTime: 5 * 60 * 1000,
  });
  const parcours = parcoursData?.data ?? [];

  const { data: groupeVotedCount } = useQuery<number>({
    queryKey: ['dossier-amendements-voted-count', uid, groupeFilter],
    queryFn: () =>
      api.get(`/dossiers/${uid}/amendements`, {
        params: { page: 1, limit: 1, voted: true, ...(groupeFilter && { groupe: groupeFilter }) },
      }).then((res) => res.data.meta.total),
    enabled: !!dossier && !!groupeFilter,
  });

  const { loadMoreRef: loadMoreFilteredRef } = useInfiniteScroll({
    hasNextPage: hasNextFiltered,
    isFetchingNextPage: isFetchingNextFiltered,
    fetchNextPage: fetchNextFiltered,
  });

  // Amendements: filtered → use filtered query; unfiltered → detail batch + extras
  const displayedAmendements = hasAmendementFilter
    ? (filteredAmendementsData?.pages.flatMap((p) => p.data) ?? [])
    : [
        ...(dossier?.amendements || []),
        ...(moreAmendements?.pages.flatMap((p) => p.data) ?? []),
      ];
  const filteredTotal = filteredAmendementsData?.pages[0]?.meta.total;
  // Un sous-amendement dont le parent est chargé se lit sous lui, dépliable
  // (« N sous-amendements ») ; les autres restent dans la liste, avec la
  // mention de leur parent. Aucun amendement chargé ne disparaît.
  const idsCharges = new Set(displayedAmendements.map((a) => a.id));
  const amendementsAffiches = displayedAmendements.filter(
    (a) => !a.amendementParentId || !idsCharges.has(a.amendementParentId),
  );

  // L'amendement visé. Déjà affiché dans la liste, la page défile jusqu'à lui ;
  // sinon (pas encore chargé, ou rangé sous son parent), il est chargé seul et
  // épinglé en tête de l'onglet. Le choix se fait une fois par cible : la liste
  // qui s'allonge au défilement ne le fait pas changer de place sous les yeux.
  const [cibleTraitee, setCibleTraitee] = useState<string | null>(null);
  const [cibleEpinglee, setCibleEpinglee] = useState<string | null>(null);
  const cibleAffichee = !!cible && amendementsAffiches.some((a) => a.uid === cible);
  useEffect(() => {
    if (!cible) {
      setCibleTraitee(null);
      setCibleEpinglee(null);
      return;
    }
    if (cible === cibleTraitee || !dossier) return;
    setCibleTraitee(cible);
    setActiveTab('amendements');
    setCibleEpinglee(cibleAffichee ? null : cible);
  }, [cible, cibleTraitee, cibleAffichee, dossier, setActiveTab]);

  const { data: amendementEpingle, isFetched: epingleCherche } = useQuery<DossierAmendement | null>({
    queryKey: ['dossier-amendement-cible', uid, cibleEpinglee],
    queryFn: () =>
      api.get(`/dossiers/${uid}/amendements`, { params: { amendement: cibleEpinglee, limit: 1 } })
        .then((res) => res.data.data[0] ?? null),
    enabled: !!cibleEpinglee,
  });

  // Défiler une fois par cible, quand sa carte est à l'écran. Introuvable dans
  // ce dossier, la page défile jusqu'à l'onglet, où un message le dit.
  const cibleDefilee = useRef<string | null>(null);
  useEffect(() => {
    if (!cible || cible !== cibleTraitee || cibleDefilee.current === cible) return;
    if (cibleEpinglee === cible && !epingleCherche) return;
    cibleDefilee.current = cible;
    const el = cibleEpinglee === cible
      ? document.getElementById('amendement-epingle')
      : document.getElementById(ancreAmendement(cible)) ?? document.getElementById('tabs-section');
    if (el) requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [cible, cibleTraitee, cibleEpinglee, epingleCherche, activeTab]);

  const oublierCible = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('amendement');
    router.replace(`/dossiers/${uid}?${params.toString()}`, { scroll: false });
  };
  const amendementsListes = cibleEpinglee
    ? amendementsAffiches.filter((a) => a.uid !== cibleEpinglee)
    : amendementsAffiches;

  // Loading
  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="animate-pulse space-y-6">
          <div className="h-8 w-1/2 rounded bg-muted" />
          <div className="h-6 w-3/4 rounded bg-muted" />
          <div className="grid grid-cols-4 gap-4">
            {[1, 2, 3, 4].map(i => <div key={i} className="h-20 rounded-lg bg-muted" />)}
          </div>
          <div className="space-y-3">
            {[1, 2, 3].map(i => <div key={i} className="h-24 rounded-lg bg-muted" />)}
          </div>
        </div>
      </div>
    );
  }

  // Error
  if (error || !dossier) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">
          Dossier législatif non trouvé.
        </div>
      </div>
    );
  }

  // Avec un filtre actif, la requête paginée porte déjà le filtre et fait
  // autorité ; sans filtre, elle complète les 20 scrutins du détail.
  const scrutinsPagines = moreScrutins?.pages.flatMap((p) => p.data) ?? [];
  const filteredScrutins = natureFilter
    ? scrutinsPagines
    : [...dossier.scrutins, ...scrutinsPagines];
  const totalVotes = dossier.stats.totalAdopte + dossier.stats.totalRejete;


  // Auto-switch to scrutins tab if no amendements
  const hasAmendements = dossier.amendementsCount > 0;
  // LE PARCOURS PASSE DEVANT QUAND IL EXISTE. Les amendements et les scrutins
  // disent ce qui a été décidé ; le parcours dit où et quand, et c'est par là
  // qu'on entre dans un texte qu'on découvre. Il disparaît quand il est vide,
  // plutôt que d'offrir un onglet qui ne mène à rien.
  //
  // Tant qu'il charge, on le tient pour présent : l'onglet s'ouvre d'emblée sur
  // son squelette. Ouvrir les amendements puis basculer à l'arrivée du
  // parcours remplaçait sous les yeux du lecteur ce qu'il avait commencé à
  // lire, et un lien `?tab=parcours` s'ouvrait sur le mauvais onglet.
  const hasParcours = parcours.length > 0 || chargementParcours;
  const ongletParDefaut = hasParcours ? 'parcours' : hasAmendements ? 'amendements' : 'scrutins';
  const ongletDemande = activeTab ?? ongletParDefaut;
  // Les mesures d'application : un onglet seulement quand la loi en attend.
  const hasApplication = dossier.application?.statut === 'mesures';
  const hasCommissions = dossier.commissions.length > 0;
  const effectiveTab =
    (ongletDemande === 'amendements' && !hasAmendements) ||
    (ongletDemande === 'commissions' && !hasCommissions) ||
    (ongletDemande === 'parcours' && !hasParcours) ||
    (ongletDemande === 'application' && !hasApplication)
      ? ongletParDefaut
      : ongletDemande;


  // Compute unique sorts from all loaded amendements
  const allAmendements = [
    ...(dossier.amendements || []),
    ...(moreAmendements?.pages.flatMap((p) => p.data) ?? []),
  ];
  const uniqueSorts = Array.from(
    new Set(allAmendements.map((a) => a.sort).filter(Boolean) as string[])
  ).sort();

  // Compteurs des filtres : servis par l'API pour tout le dossier. Ils étaient
  // calculés sur les seuls scrutins chargés, donc faux dès la deuxième page.
  const naturesCount = dossier.naturesCount ?? {};
  const naturesDisponibles = NATURES_FILTRABLES.filter((n) => (naturesCount[n] ?? 0) > 0);

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-muted-foreground mb-6 min-w-0">
        <button
          onClick={() => router.back()}
          className="inline-flex items-center justify-center rounded-lg p-1.5 hover:bg-muted transition-colors flex-shrink-0"
          aria-label="Retour"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <Link href="/dossiers" className="hover:text-foreground transition-colors flex-shrink-0">Dossiers</Link>
        <span className="flex-shrink-0">/</span>
        <span className="text-foreground font-medium truncate">{dossier.uid}</span>
      </nav>

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <span className={`px-3 py-1 text-sm font-medium rounded-full ${dossier.chambre === 'senat' ? 'badge-senat' : 'badge-assemblee'}`}>
            {dossier.chambre === 'senat' ? 'Sénat' : 'Assemblée nationale'}
          </span>
          {dossier.etat && (
            <span className={`px-3 py-1 text-sm font-medium rounded-full ${etatLabels[dossier.etat]?.color || 'bg-muted text-muted-foreground'}`}>
              {etatLabels[dossier.etat]?.label || dossier.etat}
            </span>
          )}
          {dossier.procedureLibelle && (
            <span className="px-3 py-1 text-sm font-medium bg-muted text-muted-foreground rounded-full">
              {dossier.procedureLibelle}
            </span>
          )}
        </div>

        <h1 className="text-2xl md:text-3xl font-bold mb-3">
          {formatDossierTitre(dossier.titre, dossier.procedureLibelle)}
        </h1>

        <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
          {dossier.dateDepot && (
            <span className="flex items-center gap-1">
              <Calendar className="h-4 w-4" />
              Déposé le {formatDate(dossier.dateDepot)}
            </span>
          )}
          {dossier.urlAN && dossier.chambre === 'assemblee' && (
            <a href={dossier.urlAN} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 hover:underline">
              <ExternalLink className="h-3 w-3" /> Assemblée nationale
            </a>
          )}
          {dossier.urlSenat && dossier.chambre === 'senat' && (
            <a href={dossier.urlSenat} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 hover:underline">
              <ExternalLink className="h-3 w-3" /> Sénat
            </a>
          )}
          {dossier.sujet && (
            <Link
              href={`/sujets/${dossier.sujet.slug}`}
              className="ml-auto inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-sm shadow-sm hover:bg-primary/90 transition-colors"
            >
              <Layers className="h-4 w-4 flex-shrink-0" />
              Voir l&apos;analyse complète du sujet
              <ArrowRight className="h-4 w-4 flex-shrink-0" />
            </Link>
          )}
        </div>
      </div>

      {/* La pétition dont ce dossier est le rapport : le lien inverse de sa fiche. */}
      {dossier.petitions && dossier.petitions.length > 0 && (
        <div className="rounded-lg border bg-card p-5 mb-8">
          <h2 className="text-sm font-semibold mb-3">
            {dossier.petitions.length > 1 ? 'Pétitions examinées' : 'Pétition examinée'}
          </h2>
          <ul className="space-y-2">
            {dossier.petitions.map((p) => (
              <li key={`${p.chambre}-${p.numero}`} className="text-sm">
                <Link href={cheminPetition(p)} className="font-medium hover:underline">
                  Pétition n° {p.numero} : {p.titre}
                </Link>
                <span className="block text-xs text-muted-foreground">{signaturesEnClair(p.signatures)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Pétitions suivies qui citent ou désignent ce texte. */}
      <PetitionsVisant petitions={dossier.petitionsVisant} />

      {/* Le Gouvernement et ce texte : qui l'a porté, 49.3, motions de censure. */}
      <ContexteGouvernementalBandeau contexte={dossier.gouvernement} dossierUid={dossier.uid} />

      {/* En clair — IA summary */}
      {dossier.resumeIA && (
        <div className="rounded-lg border bg-card p-5 mb-8">
          <h2 className="text-sm font-semibold flex items-center gap-2 mb-2">
            <BookOpen className="h-4 w-4" />
            En clair
          </h2>
          <TexteAmendement
            texte={dossier.resumeIA}
            renvois={dossier.renvoisResume}
            brut
            titreLien="Sur Légifrance, dans la version en vigueur à la date du résumé"
            className="text-sm text-muted-foreground leading-relaxed"
          />
          <Link
            href="/methodologie#enrichissement-ia"
            className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground/60 hover:text-muted-foreground hover:underline"
          >
            <Info className="h-3 w-3" />
            Résumé généré par IA
          </Link>
        </div>
      )}

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <div className="rounded-lg border bg-card p-4 text-center">
          <div className="text-2xl font-bold text-primary">{dossier.scrutinsCount}</div>
          <div className="text-sm text-muted-foreground">Scrutin{dossier.scrutinsCount > 1 ? 's' : ''}</div>
        </div>
        <div className="rounded-lg border bg-card p-4 text-center">
          <div className="text-2xl font-bold text-green-600">{dossier.stats.totalAdopte}</div>
          <div className="text-sm text-muted-foreground">Adopté{dossier.stats.totalAdopte > 1 ? 's' : ''}</div>
        </div>
        <div className="rounded-lg border bg-card p-4 text-center">
          <div className="text-2xl font-bold text-red-600">{dossier.stats.totalRejete}</div>
          <div className="text-sm text-muted-foreground">Rejeté{dossier.stats.totalRejete > 1 ? 's' : ''}</div>
        </div>
        <div className="rounded-lg border bg-card p-4 text-center">
          <div className="text-2xl font-bold">{dossier.amendementsCount}</div>
          <div className="text-sm text-muted-foreground">Amendement{dossier.amendementsCount > 1 ? 's' : ''}</div>
        </div>
      </div>

      {/* Adopte/Rejete bar */}
      {totalVotes > 0 && (
        <div className="mb-8">
          <div className="flex justify-between text-sm mb-1">
            <span className="text-adopte font-medium">{dossier.stats.totalAdopte} adopté{dossier.stats.totalAdopte > 1 ? 's' : ''}</span>
            <span className="text-rejete font-medium">{dossier.stats.totalRejete} rejeté{dossier.stats.totalRejete > 1 ? 's' : ''}</span>
          </div>
          <div className="h-2 rounded-full bg-muted overflow-hidden flex">
            <div className="bg-green-500 transition-all" style={{ width: `${(dossier.stats.totalAdopte / totalVotes) * 100}%` }} />
            <div className="bg-red-500 transition-all" style={{ width: `${(dossier.stats.totalRejete / totalVotes) * 100}%` }} />
          </div>
        </div>
      )}

      {/* Loi promulguee — composant partagé avec la page sujet, avec où en
          sont ses mesures d'application. */}
      <LoiPromulgueeCard
        className="mb-8"
        loiNumero={dossier.loiNumero}
        loiTitre={dossier.loiTitre}
        loiDateJO={dossier.loiDateJO}
        urlLegifrance={dossier.urlLegifrance}
        urlJournalOfficiel={dossier.urlJournalOfficiel}
        application={dossier.application}
        voirMesures={hasApplication ? () => setActiveTab('application', { defiler: true }) : undefined}
      />

      {/* Loi appliquée — sur un rapport/mission, le lien retour vers le texte.
          Ces pages n'ont ni vote ni amendement : c'est leur contenu principal. */}
      {dossier.loiAppliquee && (
        <Link
          href={`/dossiers/${dossier.loiAppliquee.uid}`}
          className="mb-8 flex items-start gap-3 rounded-lg border bg-card p-4 transition-colors hover:border-primary"
        >
          <Scale className="mt-0.5 h-5 w-5 flex-shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Porte sur la loi
              {dossier.loiAppliquee.loiNumero && ` n°${dossier.loiAppliquee.loiNumero}`}
            </p>
            <p className="mt-1 text-sm font-medium leading-tight">
              {dossier.loiAppliquee.titre}
            </p>
            {dossier.loiAppliquee.sujetSlug && (
              <p className="mt-1 text-xs text-muted-foreground">
                Voir aussi l&apos;analyse complète du sujet
              </p>
            )}
          </div>
          <ArrowRight className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground" />
        </Link>
      )}

      {/* Travaux d'application — absents de la liste des dossiers, qui exige au
          moins un scrutin. Sans ce bloc ils sont introuvables depuis la loi. */}
      {dossier.travauxApplication.length > 0 && (
        <div className="mb-8 rounded-lg border bg-card">
          <div className="border-b px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <BookOpen className="h-4 w-4" />
              Travaux d&apos;application
              <span className="text-xs font-normal text-muted-foreground">
                ({dossier.travauxApplication.length})
              </span>
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Rapports et missions portant sur cette loi, sans vote propre
            </p>
          </div>
          <div className="divide-y">
            {dossier.travauxApplication.map((doc) => (
              <Link
                key={doc.uid}
                href={`/dossiers/${doc.uid}`}
                className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
              >
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${doc.chambre === 'senat' ? 'badge-senat' : 'badge-assemblee'}`}>
                      {doc.chambre === 'senat' ? 'Sénat' : 'AN'}
                    </span>
                    {doc.procedureLibelle && (
                      <span className="text-[10px] text-muted-foreground">
                        {doc.procedureLibelle}
                      </span>
                    )}
                  </div>
                  <p className="line-clamp-2 text-sm font-medium leading-tight">{doc.titre}</p>
                </div>
                <ArrowRight className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Textes déposés avant lui qu'il reprend, et après lui qui le reprennent. */}
      <TextesRepris reprend={dossier.reprend} reprisPar={dossier.reprisPar} />

      {/* Tabs: Parcours / Amendements / Scrutins / Commissions / Application */}
      <div ref={barreOnglets} id="tabs-section" className="mb-6 flex items-center gap-1 overflow-x-auto border-b scroll-mt-20">
        {hasParcours && (
          <button
            onClick={() => setActiveTab('parcours')}
            className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
              effectiveTab === 'parcours'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <CalendarClock className="mr-1.5 -mt-0.5 inline h-4 w-4" />
            {chargementParcours ? 'Parcours' : `Parcours (${parcours.length})`}
          </button>
        )}
        {hasAmendements && (
          <button
            onClick={() => setActiveTab('amendements')}
            className={`whitespace-nowrap px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              effectiveTab === 'amendements'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <FileText className="h-4 w-4 inline mr-1.5 -mt-0.5" />
            Amendements ({dossier.amendementsCount})
          </button>
        )}
        <button
          onClick={() => setActiveTab('scrutins')}
          className={`whitespace-nowrap px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            effectiveTab === 'scrutins'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Vote className="h-4 w-4 inline mr-1.5 -mt-0.5" />
          Scrutins ({dossier.scrutinsCount})
        </button>
        {hasCommissions && (
          <button
            onClick={() => setActiveTab('commissions')}
            className={`whitespace-nowrap px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              effectiveTab === 'commissions'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Users className="h-4 w-4 inline mr-1.5 -mt-0.5" />
            Commissions ({dossier.commissions.length})
          </button>
        )}
        {hasApplication && (
          <button
            onClick={() => setActiveTab('application')}
            className={`whitespace-nowrap px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              effectiveTab === 'application'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Scale className="h-4 w-4 inline mr-1.5 -mt-0.5" />
            Application ({dossier.application!.mesuresAttendues})
          </button>
        )}
      </div>

      {effectiveTab === 'application' && hasApplication && <MesuresApplication uid={dossier.uid} />}

      {/* Commissions saisies : un texte passe souvent devant les deux chambres */}
      {effectiveTab === 'commissions' && (
        <div className="rounded-lg border bg-card p-5">
          <p className="mb-4 text-sm text-muted-foreground">
            Les commissions saisies de ce texte, au fond ou pour avis.
          </p>
          {/* Deux colonnes dès `lg` : un projet de loi de finances mobilise
              jusqu'à neuf commissions, et une seule colonne laissait la moitié
              de la largeur vide sur écran large. */}
          <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-1 lg:grid-cols-2">
            {dossier.commissions.map((c) => (
              <li key={`${c.slug}-${c.role}`} className="flex items-start gap-2.5 text-sm">
                {/* `shrink-0` + `items-start` : sans ça, un nom long repoussait
                    le badge et la chambre sur leurs propres lignes. */}
                <span
                  className={`shrink-0 mt-0.5 px-2 py-0.5 rounded text-xs font-medium border whitespace-nowrap ${
                    c.role === 'fond'
                      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-700'
                      : 'bg-muted text-muted-foreground border-border'
                  }`}
                >
                  {c.role === 'fond' ? 'Fond' : 'Avis'}
                </span>
                <span className="min-w-0">
                  <Link href={`/commissions/${c.slug}`} className="hover:underline">
                    {c.nom}
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    {c.chambre === 'senat' ? 'Sénat' : 'Assemblée nationale'}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {effectiveTab === 'parcours' && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Les réunions de commission et les séances publiques où ce texte a été examiné, dans
            l&apos;ordre. Chaque étape mène à son débat complet.
          </p>
          {chargementParcours ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-24 animate-pulse rounded-lg border bg-card" />
              ))}
            </div>
          ) : (
            <ParcoursParlementaire etapes={parcours} />
          )}
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB: Amendements                                                   */}
      {/* ================================================================== */}
      {effectiveTab === 'amendements' && (
        <div className="space-y-4">
          {/* Qui les auteurs des amendements citent, et les passages communs avec la HATVP. */}
          <OrigineDesTextes origine={dossier.origine} filtre={`dossier=${encodeURIComponent(dossier.uid)}`} resserre />

          {/* Filter bar — same pattern as deputes/dossiers pages: FilterBar is standalone */}
          <FilterBar
            search={
              dossier.votedAmendementsCount > 0 ? (
                <button
                  onClick={() => setShowVotedOnly(!showVotedOnly)}
                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-colors ${
                    showVotedOnly
                      ? 'bg-indigo-100 border-indigo-300 text-indigo-700 hover:bg-indigo-200'
                      : 'bg-background border-input hover:bg-accent'
                  }`}
                >
                  <Vote className={`h-4 w-4 ${showVotedOnly ? 'text-indigo-600' : 'text-muted-foreground'}`} />
                  Votes publics
                  <span className={`px-1.5 py-0.5 rounded text-xs ${
                    showVotedOnly ? 'bg-indigo-200 text-indigo-800' : 'bg-muted text-muted-foreground'
                  }`}>
                    {showVotedOnly && filteredTotal !== undefined
                      ? filteredTotal
                      : !!groupeFilter && groupeVotedCount !== undefined
                      ? groupeVotedCount
                      : dossier.votedAmendementsCount}
                  </span>
                </button>
              ) : (
                <div className="w-px" />
              )
            }
            activeFilterCount={activeFilterCount}
            onClear={activeFilterCount > 0 ? clearFilters : undefined}
          >
            {/* Groupe filter */}
            {dossier.amendementsGroupes && dossier.amendementsGroupes.length > 0 && (
              <div className="relative md:w-auto md:min-w-[160px]">
                <Users className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <select
                  value={groupeFilter}
                  onChange={(e) => setGroupeFilter(e.target.value)}
                  className={`appearance-none w-full rounded-lg border pl-9 pr-8 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-primary ${
                    groupeFilter
                      ? 'bg-purple-100 border-purple-300 text-purple-700'
                      : 'bg-background border-input hover:bg-accent'
                  }`}
                >
                  <option value="">Tous les groupes</option>
                  {dossier.amendementsGroupes.map((g) => (
                    <option key={g.slug} value={g.slug}>
                      {g.nom} ({g.count})
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              </div>
            )}

            {/* Sort filter */}
            <div className="relative md:w-auto md:min-w-[160px]">
              <Filter className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              <select
                value={sortFilter}
                onChange={(e) => setSortFilter(e.target.value)}
                className={`appearance-none w-full rounded-lg border pl-9 pr-8 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-primary ${
                  sortFilter
                    ? 'bg-orange-100 border-orange-300 text-orange-700'
                    : 'bg-background border-input hover:bg-accent'
                }`}
              >
                <option value="">Tous les sorts</option>
                {uniqueSorts.map((sort) => (
                  <option key={sort} value={sort}>
                    {sort}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            </div>
          </FilterBar>

          {/* L'amendement visé par le lien, quand la liste ne le montrait pas */}
          {cibleEpinglee && (
            <div id="amendement-epingle" className="mb-6 scroll-mt-20">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="text-sm font-medium">L&apos;amendement demandé</p>
                <button
                  type="button"
                  onClick={oublierCible}
                  className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                >
                  Revenir à la liste seule
                </button>
              </div>
              {amendementEpingle ? (
                <ExpandableAmendementCard amendement={amendementEpingle} showAuteur dossierUid={uid} surligne />
              ) : epingleCherche ? (
                <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
                  Cet amendement n&apos;est pas rangé dans ce dossier.
                </p>
              ) : (
                <div className="h-24 animate-pulse rounded-lg bg-muted" />
              )}
            </div>
          )}

          {/* Loading state for filtered query */}
          {hasAmendementFilter && isLoadingFiltered && (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}

          {displayedAmendements.length > 0 ? (
            <>
              <div className="space-y-4">
                {amendementsListes.map((a) => (
                  <ExpandableAmendementCard
                    key={a.id}
                    amendement={a}
                    showAuteur
                    dossierUid={uid}
                    surligne={a.uid === cible}
                  />
                ))}
              </div>

              {/* Infinite scroll sentinel: filtered */}
              {hasAmendementFilter && (
                <div ref={loadMoreFilteredRef} className="mt-8 flex justify-center py-4">
                  {isFetchingNextFiltered && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Loader2 className="h-5 w-5 animate-spin" /> <span>Chargement...</span>
                    </div>
                  )}
                  {!hasNextFiltered && !isFetchingNextFiltered && displayedAmendements.length > 0 && (
                    <p className="text-sm text-muted-foreground">Tous les amendements ont été chargés</p>
                  )}
                </div>
              )}

              {/* Infinite scroll sentinel: unfiltered */}
              {!hasAmendementFilter && dossier.amendementsCount > 20 && (
                <div ref={loadMoreAmendementsRef} className="mt-8 flex justify-center py-4">
                  {isFetchingNextAmendements && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Loader2 className="h-5 w-5 animate-spin" /> <span>Chargement...</span>
                    </div>
                  )}
                  {!hasNextAmendements && (
                    <p className="text-sm text-muted-foreground">Tous les amendements ont été chargés</p>
                  )}
                </div>
              )}
            </>
          ) : (
            !isLoadingFiltered && (
              <p className="text-center text-muted-foreground py-8">
                {hasAmendementFilter
                  ? 'Aucun amendement correspondant aux filtres.'
                  : 'Aucun amendement associé à ce dossier.'}
              </p>
            )
          )}
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB: Scrutins                                                      */}
      {/* ================================================================== */}
      {effectiveTab === 'scrutins' && (
        <>
          {/* Filtre par objet du vote. Un dossier budgétaire dépasse les 800
              scrutins, dont un seul porte sur l'adoption du texte : sans ce
              filtre, il faut dérouler 40 pages pour le trouver. */}
          {naturesDisponibles.length > 1 && (
            // Sur mobile, une rangée unique qui défile horizontalement plutôt
            // qu'un retour à la ligne en escalier : même parti pris que les
            // rangées de puces de l'accueil. Le débord jusqu'aux bords de
            // l'écran (`-mx-4 px-4`) signale qu'il y a à faire défiler.
            <div className="mb-6 -mx-4 flex items-center gap-2 overflow-x-auto scrollbar-none px-4 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
              <button
                onClick={() => setNatureFilter('')}
                className={`inline-flex shrink-0 items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-colors ${
                  natureFilter === ''
                    ? 'bg-indigo-100 border-indigo-300 text-indigo-700 hover:bg-indigo-200'
                    : 'bg-background border-input hover:bg-accent'
                }`}
              >
                <Filter className={`h-4 w-4 ${natureFilter === '' ? 'text-indigo-600' : 'text-muted-foreground'}`} />
                Tous les votes
                <span className={`px-1.5 py-0.5 rounded text-xs ${
                  natureFilter === '' ? 'bg-indigo-200 text-indigo-800' : 'bg-muted text-muted-foreground'
                }`}>
                  {dossier.scrutinsCount}
                </span>
              </button>

              {naturesDisponibles.map((n) => {
                const actif = natureFilter === n;
                const Icone = n === 'motion' ? Gavel : Scale;
                return (
                  <button
                    key={n}
                    onClick={() => setNatureFilter(actif ? '' : n)}
                    className={`inline-flex shrink-0 items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-colors ${
                      actif
                        ? 'bg-indigo-100 border-indigo-300 text-indigo-700 hover:bg-indigo-200'
                        : 'bg-background border-input hover:bg-accent'
                    }`}
                  >
                    <Icone className={`h-4 w-4 ${actif ? 'text-indigo-600' : 'text-muted-foreground'}`} />
                    {natureLabels[n]}
                    <span className={`px-1.5 py-0.5 rounded text-xs ${
                      actif ? 'bg-indigo-200 text-indigo-800' : 'bg-muted text-muted-foreground'
                    }`}>
                      {naturesCount[n]}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {filteredScrutins.length > 0 ? (
            <>
              <div className="space-y-3">
                {filteredScrutins.map((scrutin) => {
                  const total = scrutin.nombrePour + scrutin.nombreContre + scrutin.nombreAbstention;
                  const pourPct = total > 0 ? (scrutin.nombrePour / total) * 100 : 0;
                  const contrePct = total > 0 ? (scrutin.nombreContre / total) * 100 : 0;

                  return (
                    <Link
                      key={scrutin.id}
                      href={scrutinHref(scrutin)}
                      className="block rounded-lg border bg-card p-4 transition-all hover:border-primary hover:shadow-md"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span className="text-sm text-muted-foreground">{formatDateShort(scrutin.date)}</span>
                            <span className="text-sm font-medium text-muted-foreground">n&deg;{scrutin.numero}</span>
                            <span className={`px-2 py-0.5 text-xs font-medium rounded ${classeBadgeChambreScrutin(scrutin.chambre)}`}>
                              {libelleCourtChambreScrutin(scrutin.chambre)}
                            </span>
                            {/* Amendements linked to this scrutin */}
                            {scrutin.amendements && scrutin.amendements.length > 0 && (
                              <span className="px-2 py-0.5 text-xs badge-important rounded">
                                {scrutin.amendements.length} amdt{scrutin.amendements.length > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                          <h3 className="font-medium leading-tight line-clamp-2 mb-2">{scrutin.titre}</h3>
                          <div className="h-1.5 rounded-full bg-muted overflow-hidden flex max-w-md">
                            <div className="bg-green-500" style={{ width: `${pourPct}%` }} />
                            <div className="bg-red-500" style={{ width: `${contrePct}%` }} />
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-2 text-sm">
                            <span className="flex items-center gap-1 text-green-600">
                              <CheckCircle className="h-4 w-4" /> {scrutin.nombrePour}
                            </span>
                            <span className="flex items-center gap-1 text-red-600">
                              <XCircle className="h-4 w-4" /> {scrutin.nombreContre}
                            </span>
                          </div>
                          <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                            scrutin.sort === 'adopte' ? 'badge-adopte' : 'badge-rejete'
                          }`}>
                            {scrutin.sort === 'adopte' ? 'Adopté' : 'Rejeté'}
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>

              {dossier.scrutinsCount > 20 && (
                <div ref={loadMoreScrutinsRef} className="mt-8 flex justify-center py-4">
                  {isFetchingNextScrutins && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Loader2 className="h-5 w-5 animate-spin" /> <span>Chargement...</span>
                    </div>
                  )}
                  {!hasNextScrutins && (
                    <p className="text-sm text-muted-foreground">Tous les scrutins ont été chargés</p>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="text-muted-foreground">Aucun scrutin associé à ce dossier.</p>
          )}
        </>
      )}
    </div>
  );
}
