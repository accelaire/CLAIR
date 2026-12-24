'use client';

import type { ReactNode } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Building2, Users, Briefcase, Globe, TrendingUp, ExternalLink, Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { DateRangePicker } from '@/components/DateRangePicker';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { formatLocalDate as jourUrl, useUrlDateRange } from '@/hooks/useUrlFilters';
import { useOngletAncre } from '@/lib/use-onglet-ancre';
import { depensesDeLExercice, etatDInscription, exerciceEnLettres, lienHatvp, trancheEnLettres, TYPES_LOBBYISTE } from '@/lib/lobbying';
import { BarreDOnglets, PanneauDOnglet } from '@/components/gouvernements/onglets';
import { ActiviteDeclaree, LobbyisteLogo, type Activite } from '@/components/lobbying';
import { STALE_TIME_LISTE_MS } from '@/lib/liste-ssr';
import { ActivitesRetirees } from './ActivitesRetirees';
import { AmendementsCitants, Concordances } from './Preuves';
import { Relations } from './Relations';

export interface ActivitesResponse {
  data: Activite[];
  meta: { total: number; page: number; hasNext: boolean };
}

interface SecteurRef {
  slug: string;
  label: string;
}

interface Exercice {
  id: number;
  debut: string;
  fin: string;
  montantLibelle: string | null;
  effectif: number | null;
  sansActivite: boolean;
  defautDeclaration: boolean;
  activitesCount: number;
}

export interface LobbyisteDetail {
  id: string;
  siren: string | null;
  identifiantNational?: string | null;
  nom: string;
  nomUsage?: string | null;
  sigle?: string | null;
  type: string | null;
  secteur: string | null;
  categorieLibelle?: string | null;
  budgetLibelle?: string | null;
  exerciceDebut?: string | null;
  exerciceFin?: string | null;
  effectifDeclare?: number | null;
  defautDeclaration?: boolean;
  dateCessation?: string | null;
  motifCessation?: string | null;
  sortiDuRegistreLe?: string | null;
  exercices?: Exercice[];
  clientsCount?: number;
  mandatsCount?: number;
  activitesRetireesCount?: number;
  amendementsCitantsCount?: number;
  concordancesCount?: number;
  adresse: string | null;
  ville: string | null;
  siteWeb: string | null;
  actionsCount?: number;
  secteursList?: SecteurRef[];
}

export default function PageClient({
  initialData,
  initialActivites,
}: {
  initialData?: { data: LobbyisteDetail };
  /** Première page d'activités, sans filtre de dates (rendu serveur). */
  initialActivites?: ActivitesResponse;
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
    data: pagesActivites,
    isLoading: activitesEnChargement,
    error: erreurActivites,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<ActivitesResponse>({
    queryKey: ['lobbyiste-activites', id, dateFrom, dateTo],
    queryFn: ({ pageParam }) =>
      api
        .get(`/lobbying/${id}/activites`, { params: { page: pageParam, limit: 20, dateFrom, dateTo } })
        .then((res) => res.data),
    getNextPageParam: (derniere) => (derniere.meta.hasNext ? derniere.meta.page + 1 : undefined),
    initialPageParam: 1,
    initialData: initialActivites && !filtre ? { pages: [initialActivites], pageParams: [1] } : undefined,
    staleTime: STALE_TIME_LISTE_MS,
  });
  const { loadMoreRef } = useInfiniteScroll({ hasNextPage, isFetchingNextPage, fetchNextPage });
  const activites = pagesActivites?.pages.flatMap((page) => page.data) ?? [];
  const total = pagesActivites?.pages[0]?.meta.total;

  const nbClients = data?.data.clientsCount ?? 0;
  const nbMandats = data?.data.mandatsCount ?? 0;
  const nbCitants = data?.data.amendementsCitantsCount ?? 0;
  const nbConcordances = data?.data.concordancesCount ?? 0;
  const preuves = [
    ...(nbCitants > 0 ? [{ cle: 'citants', libelle: 'Amendements qui la citent', compte: nbCitants.toLocaleString('fr-FR') }] : []),
    ...(nbConcordances > 0 ? [{ cle: 'mot-pour-mot', libelle: 'Mot pour mot', compte: nbConcordances.toLocaleString('fr-FR') }] : []),
  ];
  const onglets = [
    { cle: 'activites', libelle: 'Activités déclarées', compte: data?.data.actionsCount?.toLocaleString('fr-FR') },
    ...preuves,
    ...(nbClients > 0 ? [{ cle: 'clients', libelle: 'Clients', compte: nbClients.toLocaleString('fr-FR') }] : []),
    ...(nbMandats > 0 ? [{ cle: 'mandats', libelle: 'Mandats', compte: nbMandats.toLocaleString('fr-FR') }] : []),
  ];
  const nbRetirees = data?.data.activitesRetireesCount ?? 0;
  if (nbRetirees > 0) onglets.push({ cle: 'retirees', libelle: 'Retirées du répertoire', compte: nbRetirees.toLocaleString('fr-FR') });
  const { actif, choisir, barre } = useOngletAncre(onglets.map((o) => o.cle), 'activites');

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
  const exercices = lobbyiste.exercices ?? [];
  const etat = etatDInscription(lobbyiste);
  const sortie = Boolean(lobbyiste.sortiDuRegistreLe);
  const nomUsage = [lobbyiste.nomUsage, lobbyiste.sigle !== lobbyiste.nomUsage ? lobbyiste.sigle : null].filter(Boolean).join(' · ');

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
          <LobbyisteLogo siteWeb={lobbyiste.siteWeb} nom={lobbyiste.nom} size="lg" className="shrink-0" />
          <div className="min-w-0">
            <h1 className="text-2xl md:text-3xl font-bold mb-2 break-words">{lobbyiste.nom}</h1>
            {nomUsage && <p className="mb-2 break-words text-lg">{nomUsage}</p>}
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
            <p className="mt-2 text-sm text-muted-foreground">
              {etat ?? 'Inscrite au répertoire des représentants d’intérêts'}
              {lobbyiste.motifCessation && ` (motif publié : ${lobbyiste.motifCessation.toLowerCase()})`}
              {!sortie && lobbyiste.identifiantNational && (
                <>
                  {' · '}
                  <a href={lienHatvp(lobbyiste.identifiantNational)} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                    Sa page sur hatvp.fr<span className="sr-only"> (nouvel onglet)</span>
                  </a>
                </>
              )}
            </p>
          </div>
        </div>
      </div>

      {sortie && (
        <p className="mb-8 rounded-lg border bg-muted/30 p-4">
          Cette organisation ne figure plus au répertoire et la HATVP ne publie plus ses déclarations.
        </p>
      )}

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
                <Globe className="h-4 w-4 shrink-0 text-muted-foreground" />
                <a
                  href={lobbyiste.siteWeb.startsWith('http') ? lobbyiste.siteWeb : `https://${lobbyiste.siteWeb}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline flex min-w-0 items-center gap-1"
                >
                  <span className="min-w-0 break-all">{lobbyiste.siteWeb}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" />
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
        {!sortie && lobbyiste.actionsCount !== undefined && (
          <div className="rounded-lg border bg-card p-4">
            <div className="flex items-center gap-2 text-muted-foreground mb-1">
              <Briefcase className="h-4 w-4" aria-hidden="true" />
              <span className="text-sm">Activités déclarées</span>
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

      {exercices.length > 1 && <Exercices exercices={exercices} />}

      {sortie && nbRetirees > 0 && (
        <section>
          <h2 className="mb-4 text-xl font-semibold">Déclarations qui ne figurent plus au répertoire ({nbRetirees.toLocaleString('fr-FR')})</h2>
          <ActivitesRetirees id={id} declarant={lobbyiste.nom} visible desinscrite={Boolean(lobbyiste.dateCessation)} />
        </section>
      )}

      {sortie && nbCitants > 0 && (
        <section className="mt-8">
          <h2 className="mb-4 text-xl font-semibold">Amendements qui la citent ({nbCitants.toLocaleString('fr-FR')})</h2>
          <AmendementsCitants id={id} visible />
        </section>
      )}
      {sortie && nbConcordances > 0 && (
        <section className="mt-8">
          <h2 className="mb-4 text-xl font-semibold">Mot pour mot ({nbConcordances.toLocaleString('fr-FR')})</h2>
          <Concordances id={id} visible />
        </section>
      )}

      {!sortie && (
        <>
          {onglets.length > 1 ? (
            <BarreDOnglets onglets={onglets} etiquette="Déclarations de l’organisation" actif={actif} choisir={choisir} barre={barre} />
          ) : (
            <h2 className="mb-4 text-xl font-semibold">Activités déclarées</h2>
          )}

          <Panneau cle="activites" actif={actif} onglets={onglets.length}>
            {/* Filtre sur la date de publication, seule date que donne la HATVP */}
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <DateRangePicker
                value={dateRange}
                onChange={setDateRange}
                placeholder="Filtrer par date de publication"
              />
              {filtre && total !== undefined && (
                <p className="text-sm text-muted-foreground" role="status">
                  {total.toLocaleString('fr-FR')} activité{total > 1 ? 's' : ''} sur {(lobbyiste.actionsCount ?? total).toLocaleString('fr-FR')}
                </p>
              )}
            </div>

            {erreurActivites ? (
              <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive">
                Les activités n&apos;ont pas pu être chargées.
              </div>
            ) : activitesEnChargement ? (
              <div className="space-y-3" aria-busy="true">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" />
                ))}
              </div>
            ) : activites.length === 0 ? (
              <div className="rounded-lg border bg-muted/30 p-8 text-center text-muted-foreground">
                {filtre
                  ? 'Aucune activité publiée à ces dates.'
                  : `Aucune activité publiée${exercice ? ` à ce jour, dernière déclaration : ${exercice}` : ' à ce jour'}.`}
              </div>
            ) : (
              <div className="space-y-3">
                {activites.map((a) => (
                  <article key={a.id} className="rounded-lg border bg-card p-4">
                    <ActiviteDeclaree activite={a} declarant={lobbyiste.nom} />
                  </article>
                ))}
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
          </Panneau>
          {nbCitants > 0 && (
            <Panneau cle="citants" actif={actif} onglets={onglets.length}>
              <AmendementsCitants id={id} visible={actif === 'citants'} />
            </Panneau>
          )}
          {nbConcordances > 0 && (
            <Panneau cle="mot-pour-mot" actif={actif} onglets={onglets.length}>
              <Concordances id={id} visible={actif === 'mot-pour-mot'} />
            </Panneau>
          )}
          {nbClients > 0 && (
            <Panneau cle="clients" actif={actif} onglets={onglets.length}>
              <Relations id={id} cote="clients" visible={actif === 'clients'} />
            </Panneau>
          )}
          {nbMandats > 0 && (
            <Panneau cle="mandats" actif={actif} onglets={onglets.length}>
              <Relations id={id} cote="mandats" visible={actif === 'mandats'} />
            </Panneau>
          )}
          {nbRetirees > 0 && (
            <Panneau cle="retirees" actif={actif} onglets={onglets.length}>
              <ActivitesRetirees id={id} declarant={lobbyiste.nom} visible={actif === 'retirees'} desinscrite={false} />
            </Panneau>
          )}
        </>
      )}
    </div>
  );
}

/** Sans barre d'onglets, un panneau n'a pas à en porter le rôle. */
function Panneau({ cle, actif, onglets, children }: { cle: string; actif: string; onglets: number; children: ReactNode }) {
  if (onglets < 2) return <>{children}</>;
  return (
    <PanneauDOnglet cle={cle} actif={actif}>
      {children}
    </PanneauDOnglet>
  );
}

function Exercices({ exercices }: { exercices: Exercice[] }) {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  return (
    <details className="mb-8 rounded-lg border bg-card">
      <summary className="cursor-pointer p-4 font-semibold">Tous les exercices ({exercices.length})</summary>
      <div className="overflow-x-auto border-t">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Dépenses, effectif et activités déclarés par exercice</caption>
          <thead className="text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">Exercice</th>
              <th scope="col" className="px-4 py-2 font-medium">Dépenses de lobbying</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">Effectif</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">Activités</th>
            </tr>
          </thead>
          <tbody>
            {exercices.map((e) => (
              <tr key={e.id} className="border-t">
                <th scope="row" className="px-4 py-2 font-medium">
                  {exerciceEnLettres(e.debut, e.fin)?.replace(/^exercice (du )?/, (_, du) => (du ? 'Du ' : ''))}
                </th>
                <td className={`px-4 py-2 ${e.montantLibelle ? '' : 'text-muted-foreground'}`}>{depensesDeLExercice(e, aujourdhui)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{e.effectif === null ? '–' : e.effectif.toLocaleString('fr-FR')}</td>
                <td className="px-4 py-2 text-right tabular-nums">{e.activitesCount.toLocaleString('fr-FR')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
