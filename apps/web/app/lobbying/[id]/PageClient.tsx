'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Building2, Calendar, Users, Briefcase, Globe, TrendingUp, ExternalLink, Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { DateRangePicker } from '@/components/DateRangePicker';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { formatLocalDate as jourUrl, useUrlDateRange } from '@/hooks/useUrlFilters';
import { exerciceEnLettres, jourLocal, publicationEnLettres, trancheEnLettres, TYPES_LOBBYISTE } from '@/lib/lobbying';
import { LobbyisteLogo } from '@/components/lobbying';
import { STALE_TIME_LISTE_MS } from '@/lib/liste-ssr';

interface Action {
  id: string;
  description: string;
  cible: string | null;
  cibleNom: string | null;
  dateDebut: string | null;
  exerciceDebut?: string | null;
  exerciceFin?: string | null;
  texteVise: string | null;
  texteViseNom: string | null;
  secteursList?: SecteurRef[];
}

export interface ActionsResponse {
  data: Action[];
  meta: { total: number; page: number; hasNext: boolean };
}

interface SecteurRef {
  slug: string;
  label: string;
}

export interface LobbyisteDetail {
  id: string;
  siren: string | null;
  nom: string;
  type: string | null;
  secteur: string | null;
  categorieLibelle?: string | null;
  budgetLibelle?: string | null;
  exerciceDebut?: string | null;
  exerciceFin?: string | null;
  effectifDeclare?: number | null;
  defautDeclaration?: boolean;
  dateCessation?: string | null;
  adresse: string | null;
  ville: string | null;
  siteWeb: string | null;
  actionsCount?: number;
  secteursList?: SecteurRef[];
}

// Extraire le secteur entre crochets de la description
const extractSecteur = (description: string): { secteur: string | null; cleanDescription: string } => {
  const match = description.match(/^\[([^\]]+)\]\s*/);
  if (match) {
    return {
      secteur: match[1],
      cleanDescription: description.replace(match[0], ''),
    };
  }
  return { secteur: null, cleanDescription: description };
};

// Couleurs pour les secteurs (basées sur un hash simple du nom)
const secteurColorClasses = [
  'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-400',
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400',
  'bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-400',
  'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-400',
  'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400',
  'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-400',
  'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-400',
  'bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-400',
];

const getSecteurColor = (secteur: string): string => {
  let hash = 0;
  for (let i = 0; i < secteur.length; i++) {
    hash = secteur.charCodeAt(i) + ((hash << 5) - hash);
  }
  return secteurColorClasses[Math.abs(hash) % secteurColorClasses.length];
};

const cibleLabels: Record<string, string> = {
  parlementaire: 'Parlement',
  ministre: 'Gouvernement',
  presidence: 'Présidence',
  collectivite: 'Collectivités',
  autorite: 'AAI/API',
  administration: 'Administration',
};

export default function PageClient({
  initialData,
  initialActions,
}: {
  initialData?: { data: LobbyisteDetail };
  /** Première page d'activités, sans filtre de dates (rendu serveur). */
  initialActions?: ActionsResponse;
}) {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const [dateRange, setDateRange] = useUrlDateRange();

  const { data, isLoading, error } = useQuery<{ data: LobbyisteDetail }>({
    queryKey: ['lobbyiste', id],
    queryFn: () => api.get(`/lobbying/${id}`).then((res) => res.data),
    initialData,
  });

  // Filtre et pagination côté serveur : la fiche comptait et filtrait une liste
  // coupée à 50, Boury Tallon en a plus de 1 600.
  const dateFrom = dateRange.from ? jourUrl(dateRange.from) : undefined;
  const dateTo = dateRange.to ? jourUrl(dateRange.to) : undefined;
  const filtre = Boolean(dateFrom || dateTo);
  const {
    data: pagesActions,
    isLoading: actionsEnChargement,
    error: erreurActions,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<ActionsResponse>({
    queryKey: ['lobbyiste-actions', id, dateFrom, dateTo],
    queryFn: ({ pageParam }) =>
      api
        .get(`/lobbying/${id}/actions`, { params: { page: pageParam, limit: 20, dateFrom, dateTo } })
        .then((res) => res.data),
    getNextPageParam: (derniere) => (derniere.meta.hasNext ? derniere.meta.page + 1 : undefined),
    initialPageParam: 1,
    initialData: initialActions && !filtre ? { pages: [initialActions], pageParams: [1] } : undefined,
    staleTime: STALE_TIME_LISTE_MS,
  });
  const { loadMoreRef } = useInfiniteScroll({ hasNextPage, isFetchingNextPage, fetchNextPage });
  const actions = pagesActions?.pages.flatMap((page) => page.data) ?? [];
  const total = pagesActions?.pages[0]?.meta.total;

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="animate-pulse space-y-6">
          <div className="h-8 w-48 rounded bg-muted" />
          <div className="h-12 w-3/4 rounded bg-muted" />
          <div className="grid gap-4 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-24 rounded-lg bg-muted" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">
          Lobbyiste non trouvé.
        </div>
      </div>
    );
  }

  const lobbyiste = data.data;
  const categorie = lobbyiste.categorieLibelle ?? (lobbyiste.type ? TYPES_LOBBYISTE[lobbyiste.type] : null);
  const tranche = trancheEnLettres(lobbyiste.budgetLibelle);
  const exercice = exerciceEnLettres(lobbyiste.exerciceDebut, lobbyiste.exerciceFin);
  const effectif = lobbyiste.effectifDeclare ?? null;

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
        <Link href="/lobbying" className="hover:text-foreground transition-colors flex-shrink-0">Lobbying</Link>
        <span className="flex-shrink-0">/</span>
        <span className="text-foreground font-medium truncate">{lobbyiste.nom}</span>
      </nav>

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-start gap-4">
          <LobbyisteLogo siteWeb={lobbyiste.siteWeb} nom={lobbyiste.nom} size="lg" />
          <div>
            <h1 className="text-2xl md:text-3xl font-bold mb-2">{lobbyiste.nom}</h1>
            <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
              {categorie && (
                <span className="px-2 py-0.5 bg-primary/10 text-primary rounded text-sm">
                  {categorie}
                </span>
              )}
              {lobbyiste.secteursList && lobbyiste.secteursList.length > 0
                ? lobbyiste.secteursList.map((s) => (
                    <span key={s.slug} className="px-2 py-0.5 rounded text-sm bg-muted text-muted-foreground">
                      {s.label}
                    </span>
                  ))
                : lobbyiste.secteur && (
                    <span className="px-2 py-0.5 rounded text-sm bg-muted text-muted-foreground">{lobbyiste.secteur}</span>
                  )}
              {lobbyiste.siren && (
                <span className="text-sm font-mono">SIREN: {lobbyiste.siren}</span>
              )}
            </div>
            {lobbyiste.dateCessation && (
              <p className="mt-2 text-sm text-muted-foreground">
                Désinscrite du répertoire le {jourLocal(lobbyiste.dateCessation)}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Additional info */}
      {(lobbyiste.adresse || lobbyiste.siteWeb) && (
        <div className="rounded-lg border bg-card p-4 mb-8">
          <h2 className="text-lg font-semibold mb-3">Informations</h2>
          <div className="space-y-2 text-sm">
            {lobbyiste.adresse && (
              <p className="text-muted-foreground">
                <strong>Adresse :</strong> {lobbyiste.adresse}
              </p>
            )}
            {lobbyiste.siteWeb && (
              <p className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-muted-foreground" />
                <a
                  href={lobbyiste.siteWeb.startsWith('http') ? lobbyiste.siteWeb : `https://${lobbyiste.siteWeb}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline flex items-center gap-1"
                >
                  {lobbyiste.siteWeb}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Info cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-8">
        {(tranche || lobbyiste.defautDeclaration) && (
          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center gap-2 text-muted-foreground mb-1">
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
              <span className="text-sm">Dépenses de lobbying</span>
            </div>
            <p className="text-lg font-bold">{tranche ?? 'non déclaré'}</p>
            {tranche && exercice && <p className="text-xs text-muted-foreground">{exercice}</p>}
          </div>
        )}
        {effectif !== null && (
          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center gap-2 text-muted-foreground mb-1">
              <Users className="h-4 w-4" aria-hidden="true" />
              <span className="text-sm">Effectif déclaré</span>
            </div>
            <p className="text-lg font-bold">
              {effectif.toLocaleString('fr-FR')} {effectif >= 2 ? 'personnes' : 'personne'}
            </p>
            {exercice && <p className="text-xs text-muted-foreground">en équivalent temps plein, {exercice}</p>}
          </div>
        )}
        {lobbyiste.actionsCount !== undefined && (
          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center gap-2 text-muted-foreground mb-1">
              <Briefcase className="h-4 w-4" aria-hidden="true" />
              <span className="text-sm">Activités distinctes</span>
            </div>
            <p className="text-lg font-bold">{lobbyiste.actionsCount.toLocaleString('fr-FR')}</p>
          </div>
        )}
        {lobbyiste.ville && (
          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center gap-2 text-muted-foreground mb-1">
              <Building2 className="h-4 w-4" />
              <span className="text-sm">Ville</span>
            </div>
            <p className="text-lg font-bold">{lobbyiste.ville}</p>
          </div>
        )}
      </div>

      {/* Actions */}
      <div>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-4">
          <h2 className="text-xl font-semibold">
            Activités déclarées{total !== undefined && ` (${total.toLocaleString('fr-FR')}${filtre && lobbyiste.actionsCount !== undefined ? ` sur ${lobbyiste.actionsCount.toLocaleString('fr-FR')}` : ''})`}
          </h2>
        </div>

        {/* Filtre sur la date de publication, seule date que donne la HATVP */}
        <div className="mb-6">
          <DateRangePicker
            value={dateRange}
            onChange={setDateRange}
            placeholder="Filtrer par date de publication"
          />
        </div>

        {erreurActions ? (
          <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">
            Les activités n&apos;ont pas pu être chargées.
          </div>
        ) : actionsEnChargement ? (
          <div className="space-y-3" aria-busy="true">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : actions.length === 0 ? (
          <div className="rounded-lg border bg-muted/30 p-8 text-center text-muted-foreground">
            {filtre ? 'Aucune activité publiée à ces dates.' : 'Aucune activité déclarée.'}
          </div>
        ) : (
          <div className="space-y-3">
            {actions.map((action) => {
              const { secteur, cleanDescription } = extractSecteur(action.description || '');

              return (
              <div key={action.id} className="rounded-lg border bg-card p-4">
                <div className="flex flex-col gap-3">
                  {/* Tags: Secteur + Cible type + Date */}
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    {action.secteursList && action.secteursList.length > 0
                      ? action.secteursList.map((s) => (
                          <span key={s.slug} className={`px-2 py-0.5 rounded text-xs font-medium ${getSecteurColor(s.label)}`}>
                            {s.label}
                          </span>
                        ))
                      : secteur && (
                          <span className={`px-2 py-0.5 rounded text-xs font-medium ${getSecteurColor(secteur)}`}>
                            {secteur}
                          </span>
                        )}
                    {action.cible && (
                      <span className="px-2 py-0.5 bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400 rounded text-xs">
                        {cibleLabels[action.cible] || action.cible}
                      </span>
                    )}
                    {action.dateDebut && (
                      <span className="flex items-center gap-1 text-muted-foreground text-xs">
                        <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {publicationEnLettres(action.dateDebut, action.exerciceDebut, action.exerciceFin)}
                      </span>
                    )}
                  </div>

                  {/* Description (nettoyée du secteur) */}
                  <p className="font-medium">{cleanDescription || 'Objet non précisé'}</p>

                  {/* Texte visé */}
                  {action.texteViseNom && (
                    <p className="text-sm text-muted-foreground">
                      <strong>Texte visé :</strong> {action.texteViseNom}
                    </p>
                  )}

                  {/* Cible details */}
                  {action.cibleNom && (
                    <p className="text-sm text-muted-foreground">
                      <strong>Cible :</strong> {action.cibleNom}
                    </p>
                  )}

                </div>
              </div>
            );
            })}
            <div ref={loadMoreRef} className="flex justify-center py-4">
              {isFetchingNextPage && (
                <div className="flex items-center gap-2 text-muted-foreground" role="status">
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  <span>Chargement...</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
