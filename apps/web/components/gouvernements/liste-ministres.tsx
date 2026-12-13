'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Check, ChevronDown, GitCompareArrows, Search, X } from 'lucide-react';
import { useDebouncedCallback } from 'use-debounce';
import { useUrlFilters } from '@/hooks/useUrlFilters';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { FilterBar } from '@/components/FilterBar';
import { ComparisonSelectionBar, useComparisonSelection, type SelectedParlementaire } from '@/components/comparison';
import { PortraitImage } from '@/components/gouvernements/portrait';
import { LigneSources, SOURCE_AN, SOURCE_HISTORIQUE } from '@/components/ui/ligne-sources';
import { nomComplet } from '@/lib/gouvernements';

// La liste des ministres (G5, #157), sur le modèle de celle des députés :
// recherche, filtres (portefeuille, gouvernement), cartes, et le mode
// comparaison qui mène au comparateur des ministres. Les 300 membres arrivent
// avec la page, réduits à ce que la carte affiche : la recherche et les filtres
// ne font aucun appel réseau. Les cartes s'affichent par tranches au
// défilement, comme les députés : le HTML n'en porte que la première.
// `?compare=a,b` ouvre le mode avec ces membres cochés (retour du comparateur,
// page d'un membre) ; `?compare=true` l'ouvre sans rien cocher (menu « Outils »).

/** Un poste, tel que la carte l'affiche et que les filtres le lisent. */
export interface PosteListe {
  /** « Ministre · Armées » (`libellePoste`, calculé côté serveur) */
  libelle: string;
  domaine: string | null;
  /** Slug du gouvernement */
  gouvernement: string | null;
  /** Années de début et de fin ; fin null pour un poste en cours */
  debut: string;
  fin: string | null;
}

/** Un membre, réduit à ce que sa carte affiche : la liste entière part avec la page. */
export interface MinistreListe {
  slug: string;
  prenom: string;
  nom: string;
  /** La photo retenue (`photoDe`) et, pour une photo de Commons, son crédit (`creditPhoto`) */
  photo: string | null;
  credit?: string;
  /** Sa fiche, sinon sa page de membre (`lienPersonne`) */
  lien: string | null;
  /** Le plus récent d'abord */
  postes: PosteListe[];
}

/** Cartes rendues d'abord, puis à chaque arrivée en bas de liste. */
const TRANCHE = 48;

const sansAccents = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const pourSelection = (m: MinistreListe): SelectedParlementaire => ({
  slug: m.slug,
  prenom: m.prenom,
  nom: m.nom,
  photoUrl: m.photo,
  groupe: null,
});

/** Le poste à montrer : le plus récent de ceux que les filtres retiennent. */
function posteAffiche(m: MinistreListe, portefeuille: string, gouvernement: string): PosteListe | undefined {
  return (
    m.postes.find((p) => (!portefeuille || p.domaine === portefeuille) && (!gouvernement || p.gouvernement === gouvernement)) ?? m.postes[0]
  );
}

function CarteMinistre({
  m,
  poste,
  nomGouvernement,
  comparaison,
  coche,
  basculer,
}: {
  m: MinistreListe;
  poste: PosteListe | undefined;
  nomGouvernement: string | undefined;
  comparaison: boolean;
  coche: boolean;
  basculer: () => void;
}) {
  const lien = m.lien;
  const contenu = (
    <>
      {comparaison && (
        <span
          className={`absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full border-2 transition-all ${
            coche ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/30 bg-background'
          }`}
          aria-hidden
        >
          {coche && <Check className="h-3.5 w-3.5" />}
        </span>
      )}
      <div className="flex items-center gap-4">
        <PortraitImage personne={m} photo={m.photo} credit={m.credit} taille="carte" />
        <div className={`min-w-0 flex-1 ${comparaison ? 'pr-6' : ''}`}>
          <h3 className={`truncate font-semibold ${comparaison ? '' : 'group-hover:text-primary'}`}>{nomComplet(m)}</h3>
          {poste && (
            <>
              {/* Tronqué sur la carte : l'intitulé entier en infobulle. */}
              <p className="mt-1 truncate text-sm text-muted-foreground" title={poste.libelle}>
                {poste.libelle}
              </p>
              <p className="mt-1 truncate text-xs text-muted-foreground">
                {nomGouvernement ? `${nomGouvernement} · ` : ''}
                {poste.fin ? `${poste.debut} → ${poste.fin}` : `en fonction depuis ${poste.debut}`}
              </p>
            </>
          )}
        </div>
      </div>
    </>
  );
  const classe = `group relative block w-full rounded-lg border bg-card p-4 text-left transition-all hover:shadow-md ${
    coche ? 'border-primary bg-primary/5 ring-2 ring-primary/20' : 'hover:border-primary'
  }`;
  if (comparaison) {
    return (
      <button type="button" onClick={basculer} aria-pressed={coche} className={classe}>
        {contenu}
      </button>
    );
  }
  return lien ? (
    <Link href={lien} className={classe}>
      {contenu}
    </Link>
  ) : (
    <div className={classe}>{contenu}</div>
  );
}

export function ListeMinistres({
  membres,
  domaines,
  gouvernements,
  depuis,
  source,
  sourceHistorique,
}: {
  membres: readonly MinistreListe[];
  domaines: ReadonlyArray<{ cle: string; libelle: string }>;
  /** Du plus récent au plus ancien */
  gouvernements: ReadonlyArray<{ slug: string; nom: string }>;
  /** L'année du plus ancien gouvernement servi */
  depuis: string;
  source: string;
  /** Adresse du relevé des décrets (gouvernements d'avant 2007) ; absente d'une réponse plus ancienne. */
  sourceHistorique?: string | null;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [filtres, setFiltre, , effacer] = useUrlFilters<{ search: string; portefeuille: string; gouvernement: string }>([
    'search',
    'portefeuille',
    'gouvernement',
  ]);
  const [saisie, setSaisie] = useState(filtres.search);
  const chercher = useDebouncedCallback((v: string) => setFiltre('search', v), 300);
  useEffect(() => setSaisie(filtres.search), [filtres.search]);

  const { selected, isSelected, toggle, remove, clear, replace, canCompare, compareUrl } = useComparisonSelection({ liste: 'ministres' });
  const [modeComparaison, setModeComparaison] = useState(false);
  const parametreComparaison = searchParams.get('compare');
  const comparaison = modeComparaison || selected.length > 0 || parametreComparaison !== null;

  // `?compare=` : cocher les membres nommés à la place de la sélection gardée
  // de la visite, une fois, à l'arrivée sur la page.
  useEffect(() => {
    if (!parametreComparaison) return;
    const nommes = parametreComparaison
      .split(',')
      .map((s) => membres.find((m) => m.slug === s.trim()))
      .filter((m): m is MinistreListe => m !== undefined);
    if (nommes.length > 0) replace(nommes.map(pourSelection));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const quitter = () => {
    setModeComparaison(false);
    clear();
    if (parametreComparaison !== null) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete('compare');
      const reste = params.toString();
      router.replace(reste ? `/gouvernements/membres?${reste}` : '/gouvernements/membres', { scroll: false });
    }
  };

  const { portefeuille, gouvernement, search } = filtres;
  const resultats = useMemo(() => {
    const mots = sansAccents(search).split(/\s+/).filter(Boolean);
    return membres.filter((m) => {
      const nom = sansAccents(`${m.prenom} ${m.nom}`);
      if (!mots.every((x) => nom.includes(x))) return false;
      return m.postes.some((p) => (!portefeuille || p.domaine === portefeuille) && (!gouvernement || p.gouvernement === gouvernement));
    });
  }, [membres, search, portefeuille, gouvernement]);

  const nomDe = useMemo(() => new Map(gouvernements.map((g) => [g.slug, g.nom])), [gouvernements]);

  // Une tranche de cartes, puis la suivante en arrivant en bas ; un filtre repart de la première.
  const [affiches, setAffiches] = useState(TRANCHE);
  useEffect(() => setAffiches(TRANCHE), [search, portefeuille, gouvernement]);
  const suite = useCallback(() => setAffiches((n) => n + TRANCHE), []);
  const { loadMoreRef } = useInfiniteScroll({ hasNextPage: affiches < resultats.length, isFetchingNextPage: false, fetchNextPage: suite });

  const nbFiltres = [portefeuille, gouvernement, search].filter(Boolean).length;

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold">Ministres</h1>
          <p className="mt-2 text-muted-foreground">
            {nbFiltres > 0
              ? `${resultats.length.toLocaleString('fr-FR')} sur ${membres.length.toLocaleString('fr-FR')} membres du Gouvernement depuis ${depuis}`
              : `${membres.length.toLocaleString('fr-FR')} membres du Gouvernement depuis ${depuis} : ministres, ministres délégués et secrétaires d’État`}
          </p>
          <LigneSources
            className="mt-1 text-xs text-muted-foreground"
            sources={[{ ...SOURCE_AN, url: source }, ...(sourceHistorique ? [{ ...SOURCE_HISTORIQUE, url: sourceHistorique }] : [])]}
            methodologie="/methodologie#gouvernements"
            liens={[{ libelle: 'Tous les gouvernements', href: '/gouvernements' }]}
          />
        </div>
        {!comparaison ? (
          <button
            type="button"
            onClick={() => setModeComparaison(true)}
            className="inline-flex items-center gap-2 self-start rounded-lg border-2 border-primary/20 bg-primary/5 px-4 py-2 text-sm font-medium text-primary transition-colors hover:border-primary/40 hover:bg-primary/10"
          >
            <GitCompareArrows className="h-4 w-4" />
            <span>Comparer des ministres</span>
          </button>
        ) : (
          <button type="button" onClick={quitter} className="inline-flex items-center gap-2 self-start rounded-lg border px-4 py-2 text-sm transition-colors hover:bg-muted">
            <X className="h-4 w-4" />
            <span>Quitter la comparaison</span>
          </button>
        )}
      </div>

      {comparaison && (
        <div className="mb-6 rounded-lg border-2 border-primary/30 bg-primary/5 p-4">
          <p className="text-sm font-medium text-primary">
            <GitCompareArrows className="mr-2 inline h-4 w-4" />
            Mode comparaison actif — Cliquez sur les cartes pour sélectionner 2 à 4 ministres
          </p>
        </div>
      )}

      <FilterBar
        activeFilterCount={nbFiltres}
        onClear={() => {
          setSaisie('');
          effacer();
        }}
        search={
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Rechercher un ministre..."
              aria-label="Rechercher un ministre"
              value={saisie}
              onChange={(e) => {
                setSaisie(e.target.value);
                chercher(e.target.value);
              }}
              className="w-full rounded-lg border bg-background px-10 py-2 focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        }
      >
        <div className="relative md:w-auto">
          <select
            value={portefeuille}
            onChange={(e) => setFiltre('portefeuille', e.target.value)}
            aria-label="Portefeuille"
            className="w-full appearance-none rounded-lg border bg-background px-4 py-2 pr-10 focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">Tous les portefeuilles</option>
            {domaines.map((d) => (
              <option key={d.cle} value={d.cle}>
                {d.libelle}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        </div>
        <div className="relative md:w-auto">
          <select
            value={gouvernement}
            onChange={(e) => setFiltre('gouvernement', e.target.value)}
            aria-label="Gouvernement"
            className="w-full appearance-none rounded-lg border bg-background px-4 py-2 pr-10 focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">Tous les gouvernements</option>
            {gouvernements.map((g) => (
              <option key={g.slug} value={g.slug}>
                {g.nom}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        </div>
      </FilterBar>

      {resultats.length > 0 ? (
        // `grid-cols-1` borne la colonne en mobile : sans lui, un intitulé long élargit la carte au lieu d’être tronqué.
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {resultats.slice(0, affiches).map((m) => {
              const poste = posteAffiche(m, portefeuille, gouvernement);
              return (
                <CarteMinistre
                  key={m.slug}
                  m={m}
                  poste={poste}
                  nomGouvernement={poste?.gouvernement ? nomDe.get(poste.gouvernement) : undefined}
                  comparaison={comparaison}
                  coche={isSelected(m.slug)}
                  basculer={() => toggle(pourSelection(m))}
                />
              );
            })}
          </div>
          <div ref={loadMoreRef} className="mt-8 flex justify-center py-4">
            {affiches >= resultats.length && <p className="text-sm text-muted-foreground">Tous les membres ont été chargés</p>}
          </div>
        </>
      ) : (
        <p className="rounded-lg border bg-card p-6 text-center text-sm text-muted-foreground">Aucun membre du Gouvernement ne correspond à ces critères.</p>
      )}

      {/* Espace pour la barre de sélection */}
      {selected.length > 0 && <div className="h-24" />}
      <ComparisonSelectionBar selected={selected} liste="ministres" onRemove={remove} onClear={clear} compareUrl={compareUrl} canCompare={canCompare} />
    </div>
  );
}
