'use client';

import { Suspense, useMemo } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Search, ChevronDown, Briefcase, Loader2, ArrowLeft, ArrowRight } from 'lucide-react';
import { api } from '@/lib/api';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { formatLocalDate, useUrlFilters, useUrlDateRange } from '@/hooks/useUrlFilters';
import { DateRangePicker } from '@/components/DateRangePicker';
import { ActiviteDeclaree, LobbyisteLogo, type Activite } from '@/components/lobbying';
import { TYPES_CIBLE, TYPES_LOBBYISTE } from '@/lib/lobbying';
import { FilterBar } from '@/components/FilterBar';
import { MultiSelectFilter } from '@/components/MultiSelectFilter';

interface ActiviteListee extends Activite {
  lobbyiste: {
    id: string;
    nom: string;
    type: string | null;
    categorieLibelle?: string | null;
    secteur: string | null;
    siteWeb: string | null;
  };
}

interface ActionsResponse {
  data: ActiviteListee[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNext: boolean;
  };
}

function ActionsPageContent() {
  const [filters, setFilter, setFilters, clearAll] = useUrlFilters<{
    search: string;
    cible: string;
    texteVise: string;
    secteurs: string;
    sort: string;
    order: string;
  }>(['search', 'cible', 'texteVise', 'secteurs', 'sort', 'order'], {
    defaults: { sort: 'dateDebut', order: 'desc' },
  });

  const [dateRange, setDateRange] = useUrlDateRange();

  const sort = (filters.sort || 'dateDebut') as 'dateDebut' | 'lobbyiste';
  const order = (filters.order || 'desc') as 'asc' | 'desc';
  const selectedSecteurs = filters.secteurs ? filters.secteurs.split(',').filter(Boolean) : [];

  // Formater les dates pour l'API
  const dateFrom = dateRange.from && formatLocalDate(dateRange.from);
  const dateTo = dateRange.to && formatLocalDate(dateRange.to);

  // Fetch actions avec infinite scroll
  const {
    data,
    isLoading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<ActionsResponse>({
    queryKey: ['lobbying-activites', { ...filters, dateFrom, dateTo }],
    queryFn: ({ pageParam = 1 }) =>
      api.get('/lobbying/activites', {
        params: {
          search: filters.search || undefined,
          cible: filters.cible || undefined,
          decision: filters.texteVise || undefined,
          secteurs: filters.secteurs || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          page: pageParam,
          limit: 20,
          sort,
          order,
        },
      }).then((res) => res.data),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNext ? lastPage.meta.page + 1 : undefined,
    initialPageParam: 1,
  });

  // Fetch secteurs pour le filtre
  const { data: secteursData } = useQuery({
    queryKey: ['lobbying-secteurs'],
    queryFn: () => api.get('/lobbying/secteurs').then((res) => res.data.data),
  });

  // Hook pour le scroll infini
  const { loadMoreRef } = useInfiniteScroll({
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  });

  // Flatten all pages data
  const actions = data?.pages.flatMap((page) => page.data) ?? [];
  const total = data?.pages[0]?.meta.total ?? 0;

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.cible) count++;
    if (filters.texteVise) count++;
    if (filters.secteurs) count++;
    if (dateRange.from || dateRange.to) count++;
    if (filters.sort && filters.sort !== 'dateDebut') count++;
    if (filters.order && filters.order !== 'desc' && filters.sort === 'dateDebut') count++;
    return count;
  }, [filters.cible, filters.texteVise, filters.secteurs, filters.sort, filters.order, dateRange.from, dateRange.to]);

  const handleClearFilters = () => {
    clearAll(['dateFrom', 'dateTo']);
  };

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Header avec retour */}
      <div className="mb-8">
        <Link
          href="/lobbying"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4"
        >
          <ArrowLeft className="h-4 w-4" />
          Retour au lobbying
        </Link>
        <h1 className="text-3xl font-bold">Activités de lobbying</h1>
        <p className="mt-2 text-muted-foreground">
          Toutes les activités de lobbying déclarées auprès de la HATVP
        </p>
      </div>

      {/* Filtres */}
      <FilterBar
        activeFilterCount={activeFilterCount}
        onClear={handleClearFilters}
        search={
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Rechercher une activité, une organisation..."
              value={filters.search}
              onChange={(e) => setFilter('search', e.target.value)}
              className="w-full rounded-lg border bg-background pl-10 pr-4 py-2 focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        }
      >
        {/* Filtre par cible */}
        <div className="relative md:w-auto">
          <select
            value={filters.cible}
            onChange={(e) => setFilter('cible', e.target.value)}
            className="w-full appearance-none rounded-lg border bg-background px-4 py-2 pr-10 focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">Tous les responsables visés</option>
            {Object.entries(TYPES_CIBLE).filter(([key]) => key !== 'autre').map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
          <ChevronDown className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        </div>

        {/* Filtre par nature de la décision visée */}
        <div className="relative md:w-auto">
          <select
            value={filters.texteVise}
            onChange={(e) => setFilter('texteVise', e.target.value)}
            className="w-full appearance-none rounded-lg border bg-background px-4 py-2 pr-10 focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">Toutes les décisions visées</option>
            <option value="Lois, y compris constitutionnelles">Lois</option>
            <option value="Actes réglementaires">Actes réglementaires</option>
            <option value="Autres décisions publiques">Autres décisions publiques</option>
            <option value="Décisions d'espèce">Décisions d&apos;espèce</option>
            <option value="Ordonnances de l'article 38 de la Constitution">Ordonnances (art. 38)</option>
            <option value="Marchés publics d'une valeur supérieure aux seuils européens">Marchés publics</option>
          </select>
          <ChevronDown className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        </div>

        {/* Filtre par secteur (multi-select) */}
        <MultiSelectFilter
          options={(secteursData || [])
            .filter((s: { actionsCount: number }) => s.actionsCount > 0)
            .map((s: { slug: string; name: string; actionsCount: number }) => ({
              value: s.slug,
              label: s.name,
              count: s.actionsCount,
            }))}
          selected={selectedSecteurs}
          onChange={(sel) => setFilter('secteurs', sel.join(','))}
          placeholder="Tous les domaines"
        />
        {/* Tri */}
        <div className="relative md:w-auto">
          <select
            value={`${sort}-${order}`}
            onChange={(e) => {
              const [newSort, newOrder] = e.target.value.split('-') as [
                'dateDebut' | 'lobbyiste',
                'asc' | 'desc',
              ];
              setFilters({ sort: newSort, order: newOrder });
            }}
            className="w-full appearance-none rounded-lg border bg-background px-4 py-2 pr-10 focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="dateDebut-desc">Publication (récentes en premier)</option>
            <option value="dateDebut-asc">Publication (anciennes en premier)</option>
            <option value="lobbyiste-asc">Lobbyiste (A → Z)</option>
            <option value="lobbyiste-desc">Lobbyiste (Z → A)</option>
          </select>
          <ChevronDown className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        </div>

        {/* Filtre par période */}
        <DateRangePicker
          value={dateRange}
          onChange={setDateRange}
          placeholder="Filtrer par date de publication"
        />
      </FilterBar>

      {/* Loading initial */}
      {isLoading && (
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="animate-pulse rounded-lg border bg-card p-4">
              <div className="h-5 w-3/4 rounded bg-muted mb-2" />
              <div className="h-4 w-1/2 rounded bg-muted mb-2" />
              <div className="h-4 w-1/3 rounded bg-muted" />
            </div>
          ))}
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">
          Une erreur est survenue lors du chargement des activités.
        </div>
      )}

      {/* Liste */}
      {actions.length > 0 && (
        <>
          <div className="mb-4 text-sm text-muted-foreground">
            {total.toLocaleString('fr-FR')} activité{total > 1 ? 's' : ''} déclarée{total > 1 ? 's' : ''}
          </div>

          <div className="space-y-3">
            {actions.map((action) => {
              const categorie = action.lobbyiste.categorieLibelle ?? TYPES_LOBBYISTE[action.lobbyiste.type || ''];

              return (
                <article key={action.id} className="flex flex-col gap-4 rounded-lg border bg-card p-4 lg:flex-row lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <ActiviteDeclaree activite={action} declarant={action.lobbyiste.nom} />
                  </div>

                  <Link
                    href={`/lobbying/${action.lobbyiste.id}`}
                    className="group flex items-center gap-3 self-stretch border-t border-border pt-3 lg:w-[280px] lg:shrink-0 lg:self-start lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0"
                  >
                    <LobbyisteLogo siteWeb={action.lobbyiste.siteWeb} nom={action.lobbyiste.nom} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-semibold group-hover:text-primary">{action.lobbyiste.nom}</span>
                      {categorie && <span className="mt-0.5 block text-xs text-muted-foreground">{categorie}</span>}
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
                  </Link>
                </article>
              );
            })}
          </div>

          {/* Infinite scroll trigger */}
          <div ref={loadMoreRef} className="mt-8 flex justify-center py-4">
            {isFetchingNextPage && (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Chargement...</span>
              </div>
            )}
            {!hasNextPage && actions.length > 0 && (
              <p className="text-sm text-muted-foreground">
                Toutes les activités ont été chargées
              </p>
            )}
          </div>
        </>
      )}

      {/* Empty state */}
      {!isLoading && !error && actions.length === 0 && (
        <div className="text-center py-12">
          <Briefcase className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">Aucune activité trouvée</p>
          {(filters.search || filters.cible || filters.texteVise || filters.secteurs) && (
            <button
              onClick={() => setFilters({ search: '', cible: '', texteVise: '', secteurs: '' })}
              className="mt-2 text-sm text-primary hover:underline"
            >
              Effacer les filtres
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function ActionsPage() {
  return (
    <Suspense fallback={
      <div className="container mx-auto px-4 py-8">
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="animate-pulse rounded-lg border bg-card p-4">
              <div className="h-5 w-3/4 rounded bg-muted mb-2" />
              <div className="h-4 w-1/2 rounded bg-muted mb-2" />
              <div className="h-4 w-1/3 rounded bg-muted" />
            </div>
          ))}
        </div>
      </div>
    }>
      <ActionsPageContent />
    </Suspense>
  );
}
