'use client';

import { useState, useMemo, useCallback, useEffect, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { Search } from 'lucide-react';
import { reunionsParJour } from '@/lib/agenda';
import {
  CATEGORIES,
  actePasse,
  categorieDeReunion,
  evenementPasse,
  lireFiltres,
  nombreDeFiltres,
  optionsOrganes,
  reunionPasse,
  type CategorieAgenda,
} from '@/lib/agenda-filtres';
import { jourAParis } from '@/lib/live-url';
import { api } from '@/lib/api';
import { useUrlFilters } from '@/hooks/useUrlFilters';
import { FilterBar } from '@/components/FilterBar';
import { FiltreSelect } from '@/components/FiltreSelect';
import { MultiSelectFilter } from '@/components/MultiSelectFilter';
import { MonthCalendar } from './components/MonthCalendar';
import { DayDetail } from './components/DayDetail';
import { SemaineMobile } from './components/SemaineMobile';
import type { AgendaReunion } from './components/ReunionCard';
import { joursCouverts, type AgendaEvenement } from './components/EvenementCard';
import { textesDeLActe, type AgendaActe } from './components/ActeGouvernementCard';

interface AgendaResponse {
  dateFrom: string;
  dateTo: string;
  total: number;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  byDay: Record<string, AgendaReunion[]>;
  evenements: AgendaEvenement[];
  /** Absent d'une réponse mise en cache avant son ajout. */
  gouvernement?: AgendaActe[];
}

const CHAMBRES = [
  { value: '', label: 'Toutes les chambres' },
  { value: 'assemblee', label: 'Assemblée nationale' },
  { value: 'senat', label: 'Sénat' },
] as const;

/** Réunions non annulées d'un mois, comptées une fois même sur plusieurs jours. */
function compterDuMois(parJour: Record<string, AgendaReunion[]>, prefixeMois: string): number {
  const ids = new Set<string>();
  for (const [jour, liste] of Object.entries(parJour)) {
    if (!jour.startsWith(prefixeMois)) continue;
    for (const r of liste) if (r.etat !== 'annule') ids.add(r.id);
  }
  return ids.size;
}

const MOIS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

function toDateStr(year: number, month: number, day: number): string {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

function getFirstDayOfMonth(year: number, month: number): string {
  return toDateStr(year, month, 1);
}

function getLastDayOfMonth(year: number, month: number): string {
  const last = new Date(year, month + 1, 0).getDate();
  return toDateStr(year, month, last);
}

/** Aujourd'hui à Paris : c'est le jour de l'agenda, quel que soit le fuseau du lecteur. */
function todayStr(): string {
  return jourAParis(Date.now());
}

function decalerJour(dateStr: string, jours: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}

const CLES_FILTRES: Array<'q' | 'chambre' | 'types' | 'organes' | 'video' | 'type'> = ['q', 'chambre', 'types', 'organes', 'video', 'type'];

function AgendaPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const dateParam = searchParams.get('date');
  const initialDate = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? new Date(dateParam + 'T12:00:00') : new Date();

  const [year, setYear] = useState(initialDate.getFullYear());
  const [month, setMonth] = useState(initialDate.getMonth()); // 0-indexed
  const [selectedDate, setSelectedDateRaw] = useState<string | null>(
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : todayStr(),
  );

  const setSelectedDate = useCallback(
    (date: string | null) => {
      setSelectedDateRaw(date);
      const params = new URLSearchParams(searchParams.toString());
      if (date) params.set('date', date);
      else params.delete('date');
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [searchParams, router, pathname],
  );

  // Restore month/year from URL date param when navigating back
  useEffect(() => {
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      const d = new Date(dateParam + 'T12:00:00');
      setYear(d.getFullYear());
      setMonth(d.getMonth());
      setSelectedDateRaw(dateParam);
    }
  }, [dateParam]);

  // Les filtres vivent dans l'URL (lien partageable, retour arrière) et
  // s'appliquent ici, au mois chargé : voir `lib/agenda-filtres`. `type` est
  // l'ancien paramètre, lu pour les liens déjà partagés et effacé au premier
  // changement de type.
  const [, setFilter, setFilters, clearAll] = useUrlFilters<{
    q: string;
    chambre: string;
    types: string;
    organes: string;
    video: string;
    type: string;
  }>(CLES_FILTRES);
  const filtres = useMemo(() => lireFiltres(searchParams), [searchParams]);

  // Une semaine de marge avant le mois : une mission commencée fin octobre
  // court encore début novembre. Un jour après : l'API borne en UTC, et une
  // réunion du 1er à 0 h 30 à Paris tombe la veille en UTC.
  const premierJour = getFirstDayOfMonth(year, month);
  const dernierJour = getLastDayOfMonth(year, month);
  const dateFrom = decalerJour(premierJour, -7);
  const dateTo = decalerJour(dernierJour, 1);
  const prefixeMois = premierJour.slice(0, 7);

  // Une seule requête par mois, sans filtre : la même URL pour tous les
  // lecteurs, mise en cache une fois. Les scrutins d'une séance se chargent
  // quand on déplie sa carte.
  const { data, isLoading, error } = useQuery<AgendaResponse>({
    queryKey: ['agenda', year, month],
    queryFn: () =>
      api
        .get('/agenda', { params: { dateFrom, dateTo, limit: 1000, scrutins: 'nombre' } })
        .then((res) => res.data),
    staleTime: 60000,
  });

  const toutesReunions = useMemo(() => Object.values(data?.byDay ?? {}).flat(), [data]);
  const reunionsFiltrees = useMemo(
    () => toutesReunions.filter((r) => reunionPasse(r, filtres)),
    [toutesReunions, filtres],
  );

  // Rangées par jour À PARIS, missions de plusieurs jours à chacun de leurs jours.
  const byDay = useMemo(() => reunionsParJour(reunionsFiltrees), [reunionsFiltrees]);
  const byDayComplet = useMemo(() => reunionsParJour(toutesReunions), [toutesReunions]);

  const reunionsDuMois = useMemo(() => compterDuMois(byDay, prefixeMois), [byDay, prefixeMois]);
  const reunionsDuMoisSansFiltre = useMemo(() => compterDuMois(byDayComplet, prefixeMois), [byDayComplet, prefixeMois]);

  // Les choix des menus : les organes et les types présents ce mois-ci, avec
  // leur nombre de réunions.
  const reunionsDuMoisListe = useMemo(
    () => toutesReunions.filter((r) => jourAParis(r.dateDebut).startsWith(prefixeMois)),
    [toutesReunions, prefixeMois],
  );
  const organes = useMemo(
    () => optionsOrganes(reunionsDuMoisListe, filtres.chambre),
    [reunionsDuMoisListe, filtres.chambre],
  );
  const optionsTypes = useMemo(() => {
    const n = new Map<CategorieAgenda, number>();
    const plus = (c: CategorieAgenda, k = 1) => n.set(c, (n.get(c) ?? 0) + k);
    for (const r of reunionsDuMoisListe) {
      if (r.etat === 'annule') continue;
      plus(categorieDeReunion(r));
      if ((r.membresGouvernement?.length ?? 0) > 0) plus('gouvernement');
    }
    plus('gouvernement', (data?.gouvernement ?? []).filter((a) => a.date.startsWith(prefixeMois)).length);
    plus('reperes', (data?.evenements ?? []).length);
    return CATEGORIES.map((c) => ({ ...c, count: n.get(c.value) ?? 0 }));
  }, [reunionsDuMoisListe, data, prefixeMois]);

  // Changer de mois sélectionne un jour : aujourd'hui s'il en fait partie,
  // sinon le premier jour qui a des réunions, une fois les données arrivées.
  const [selectionEnAttente, setSelectionEnAttente] = useState(false);

  const allerAuMois = (y: number, m: number) => {
    setYear(y);
    setMonth(m);
    const aujourdhui = todayStr();
    if (aujourdhui.startsWith(toDateStr(y, m, 1).slice(0, 7))) {
      setSelectedDate(aujourdhui);
    } else {
      setSelectedDate(null);
      setSelectionEnAttente(true);
    }
  };

  useEffect(() => {
    if (!selectionEnAttente || !data) return;
    setSelectionEnAttente(false);
    const premier = Object.keys(byDay)
      .filter((j) => j.startsWith(prefixeMois))
      .sort()[0];
    if (premier) setSelectedDate(premier);
  }, [selectionEnAttente, data, byDay, prefixeMois, setSelectedDate]);

  const handlePrevMonth = () => (month === 0 ? allerAuMois(year - 1, 11) : allerAuMois(year, month - 1));
  const handleNextMonth = () => (month === 11 ? allerAuMois(year + 1, 0) : allerAuMois(year, month + 1));

  /** Un jour quelconque, mois suivant ou précédent compris. */
  const allerAuJour = useCallback(
    (jour: string) => {
      const [y, m] = jour.split('-').map(Number);
      setYear(y!);
      setMonth(m! - 1);
      setSelectedDate(jour);
    },
    [setSelectedDate],
  );

  const evenements = useMemo(
    () => (data?.evenements ?? []).filter((e) => evenementPasse(e, filtres)),
    [data, filtres],
  );
  const actes = useMemo(
    () => (data?.gouvernement ?? []).filter((a) => actePasse({ chambre: a.chambre, textes: textesDeLActe(a) }, filtres)),
    [data, filtres],
  );
  const joursActes = useMemo(() => new Set(actes.map((a) => a.date)), [actes]);
  const actesDuMois = useMemo(() => actes.filter((a) => a.date.startsWith(prefixeMois)).length, [actes, prefixeMois]);

  // Après minuit, la séance de 21 h 30 est souvent encore en direct : la
  // journée en cours reprend la veille, et n'en garde que ce qui dure encore.
  const reunionsDeLaVeille = useMemo<AgendaReunion[]>(() => {
    if (!selectedDate || selectedDate !== todayStr()) return [];
    return (byDay[decalerJour(selectedDate, -1)] ?? []) as AgendaReunion[];
  }, [selectedDate, byDay]);

  const selectedReunions = useMemo<AgendaReunion[]>(() => {
    if (!selectedDate) return [];
    return (byDay[selectedDate] ?? []) as AgendaReunion[];
  }, [selectedDate, byDay]);

  // Un jour donné hérite des événements ponctuels tombant dessus ET des périodes
  // qui le couvrent : sélectionner le 10 septembre doit rappeler que les travaux
  // sont suspendus, même si la suspension a commencé en juillet.
  const selectedEvenements = useMemo<AgendaEvenement[]>(() => {
    if (!selectedDate) return [];
    return evenements.filter((e) => joursCouverts(e).includes(selectedDate));
  }, [selectedDate, evenements]);

  const selectedActes = useMemo<AgendaActe[]>(
    () => (selectedDate ? actes.filter((a) => a.date === selectedDate) : []),
    [selectedDate, actes],
  );

  const activeFilterCount = nombreDeFiltres(filtres);

  const [moisOuvert, setMoisOuvert] = useState(false);

  return (
    <div className='container mx-auto px-4 pt-8'>
      {/* Header + Filtres. Plus ancrés sous le header du site : à 800 px de
          haut, ils mangeaient un tiers de l'écran et masquaient les cartes. */}
      <div className='pt-4 pb-4 border-b'>
        <div className='mb-4'>
          <h1 className='text-3xl font-bold'>Agenda parlementaire</h1>
          <p className='mt-1 text-muted-foreground'>
            {isLoading
              ? 'Chargement...'
              : [
                reunionsDuMois > 0
                  ? `${reunionsDuMois}${activeFilterCount > 0 ? ` sur ${reunionsDuMoisSansFiltre}` : ''} réunion${
                    (activeFilterCount > 0 ? reunionsDuMoisSansFiltre : reunionsDuMois) > 1 ? 's' : ''
                  } en ${MOIS[month]}`
                  : null,
                actesDuMois > 0
                  ? `${actesDuMois} acte${actesDuMois > 1 ? 's' : ''} du Gouvernement`
                  : null,
                evenements.length > 0
                  ? `${evenements.length} événement${evenements.length > 1 ? 's' : ''}`
                  : null,
              ].filter(Boolean).join(' · ') || (activeFilterCount > 0 ? 'Rien ce mois avec ces filtres' : 'Rien ce mois')}{' '}
            — Assemblée nationale &amp; Sénat
          </p>
        </div>

        <FilterBar
          activeFilterCount={activeFilterCount}
          onClear={() => clearAll()}
          search={
            <div className='relative flex-1 min-w-[200px] md:max-w-[260px]'>
              <Search className='absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none' />
              <input
                type='search'
                value={filtres.q}
                onChange={(e) => setFilter('q', e.target.value)}
                placeholder='Rechercher dans l’agenda'
                aria-label='Rechercher dans l’ordre du jour, les organes et les ministres entendus'
                className='w-full rounded-lg border bg-background pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary'
              />
            </div>
          }
        >
          <FiltreSelect
            value={filtres.chambre}
            onChange={(v) => setFilters({ chambre: v, organes: '' })}
            options={CHAMBRES}
            ariaLabel='Chambre'
            largeur='md:w-[210px]'
          />
          <MultiSelectFilter
            options={optionsTypes}
            selected={filtres.types}
            onChange={(sel) => setFilters({ types: sel.join(','), type: '' })}
            placeholder='Tous les types'
            pluriel='types'
          />
          <MultiSelectFilter
            options={organes}
            selected={filtres.organes}
            onChange={(sel) => setFilter('organes', sel.join(','))}
            placeholder='Tous les organes'
            pluriel='organes'
          />
          <label className='flex cursor-pointer items-center gap-2 rounded-lg border bg-background px-4 py-2 text-sm'>
            <input
              type='checkbox'
              checked={filtres.video}
              onChange={(e) => setFilter('video', e.target.checked ? '1' : '')}
              className='h-4 w-4 accent-primary'
            />
            Filmées
          </label>
        </FilterBar>
      </div>

      {/* Error */}
      {error && (
        <div className='mt-4 rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-destructive'>
          Erreur lors du chargement de l&apos;agenda.
        </div>
      )}

      {/* Main layout: calendar sticky + day detail */}
      <div className='grid gap-6 lg:grid-cols-[380px_1fr] items-start py-6'>
        {/* Téléphone : la semaine en bande, le mois à la demande. */}
        <div className='lg:hidden'>
          <SemaineMobile
            selectedDate={selectedDate}
            byDay={byDay}
            onSelectDate={allerAuJour}
            moisOuvert={moisOuvert}
            onToggleMois={() => setMoisOuvert((v) => !v)}
          />
        </div>

        {/* Left: Calendar — sticky sous le header page */}
        <div className={`rounded-lg border bg-card p-5 lg:sticky lg:top-20 lg:block lg:self-start ${moisOuvert ? '' : 'hidden'}`}>
          {isLoading ? (
            <div className='animate-pulse space-y-3'>
              <div className='flex justify-between'>
                <div className='h-8 w-8 rounded bg-muted' />
                <div className='h-6 w-32 rounded bg-muted' />
                <div className='h-8 w-8 rounded bg-muted' />
              </div>
              <div className='grid grid-cols-7 gap-1'>
                {Array.from({ length: 42 }).map((_, i) => (
                  <div key={i} className='h-9 rounded bg-muted' />
                ))}
              </div>
            </div>
          ) : (
            <MonthCalendar
              year={year}
              month={month}
              byDay={byDay}
              evenements={evenements}
              joursActes={joursActes}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
            />
          )}
        </div>

        {/* Right: Day detail — défile avec la page. Sans cadre sur téléphone :
            des cartes dans un cadre dans la page perdaient un tiers de la largeur. */}
        <div className='min-w-0 lg:rounded-lg lg:border lg:bg-card lg:p-5'>
          {isLoading ? (
            <div className='animate-pulse space-y-3'>
              <div className='h-6 w-48 rounded bg-muted' />
              <div className='space-y-2'>
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className='h-20 rounded-lg border bg-muted' />
                ))}
              </div>
            </div>
          ) : (
            <DayDetail
              selectedDate={selectedDate}
              reunions={selectedReunions}
              veille={reunionsDeLaVeille}
              evenements={selectedEvenements}
              actes={selectedActes}
              replierAutres={!filtres.types.includes('autres')}
              filtre={activeFilterCount > 0}
              onNavigate={allerAuJour}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export default function PageClient() {
  return (
    <Suspense
      fallback={
        <div className='container mx-auto px-4 py-8'>
          <div className='mb-8 animate-pulse'>
            <div className='h-8 w-56 rounded bg-muted' />
            <div className='mt-2 h-4 w-40 rounded bg-muted' />
          </div>
          <div className='grid gap-6 lg:grid-cols-[380px_1fr]'>
            <div className='animate-pulse rounded-lg border bg-card p-5 h-80' />
            <div className='animate-pulse rounded-lg border bg-card p-5 h-80' />
          </div>
        </div>
      }
    >
      <AgendaPageContent />
    </Suspense>
  );
}
