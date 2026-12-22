'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { CheckCircle, XCircle, MinusCircle, Users, Search, Info } from 'lucide-react';
import { votantsChambreScrutin } from '@/lib/chambre-scrutin';
import {
  POSITIONS_DE_VOTE,
  chercherVotants,
  positionAffichee,
  rechercheActive,
  type PositionDeVote,
} from '@/lib/votants-scrutin';

interface Vote {
  id: string;
  position: PositionDeVote;
  parlementaire: {
    id: string;
    slug: string;
    chambre: string;
    nom: string;
    prenom: string;
    photoUrl: string | null;
    groupe: {
      slug: string;
      nom: string;
      couleur: string | null;
    } | null;
  };
}

interface ScrutinVotesTabProps {
  nombrePour: number;
  nombreContre: number;
  nombreAbstention: number;
  votesByPosition: {
    pour: Vote[];
    contre: Vote[];
    abstention: Vote[];
    absent: Vote[];
  };
  votesByGroupe: Record<string, { pour: number; contre: number; abstention: number; absent: number }>;
  totalVotes: number;
  chambre: string;
  /** Faux quand l’Assemblée n’a publié que la position des groupes et leurs dissidents (14e législature, juillet 2012 à février 2014). */
  votesComplets?: boolean;
}

const CONFIG_POSITION = {
  pour: { icon: CheckCircle, color: 'text-green-600', bg: 'bg-green-100 dark:bg-green-900/30', label: 'Pour' },
  contre: { icon: XCircle, color: 'text-red-600', bg: 'bg-red-100 dark:bg-red-900/30', label: 'Contre' },
  abstention: { icon: MinusCircle, color: 'text-amber-600', bg: 'bg-amber-100 dark:bg-amber-900/30', label: 'Abstention' },
  absent: { icon: Users, color: 'text-muted-foreground', bg: 'bg-muted', label: 'Non-votant' },
} as const;

/**
 * Sur mobile, la liste se lit dans la page, par tranches : une boîte qui défile
 * dans une page qui défile y montrait 7 noms sur 174, et le doigt faisait
 * défiler tantôt l'une, tantôt l'autre. Sur grand écran, la boîte reste.
 */
const PAR_TRANCHE_MOBILE = 30;

export function ScrutinVotesTab({
  nombrePour,
  nombreContre,
  nombreAbstention,
  votesByPosition,
  votesByGroupe,
  totalVotes,
  chambre,
  votesComplets = true,
}: ScrutinVotesTabProps) {
  const [positionChoisie, setPositionChoisie] = useState<PositionDeVote>('pour');
  const [groupeFilter, setGroupeFilter] = useState<string | null>(null);
  const [recherche, setRecherche] = useState('');
  const [limiteMobile, setLimiteMobile] = useState(PAR_TRANCHE_MOBILE);
  const detail = useRef<HTMLDivElement>(null);

  const totalExprime = nombrePour + nombreContre + nombreAbstention;
  const pourPct = totalExprime > 0 ? (nombrePour / totalExprime) * 100 : 0;
  const contrePct = totalExprime > 0 ? (nombreContre / totalExprime) * 100 : 0;
  const abstPct = totalExprime > 0 ? (nombreAbstention / totalExprime) * 100 : 0;

  const parlementaireLabel = votantsChambreScrutin(chambre);
  // « Trouver un sénateur », « un député », « un parlementaire ».
  const votantSingulier = parlementaireLabel.replace(/s$/, '');

  const getParlementaireRoute = (parlementaire: Vote['parlementaire']) => {
    return parlementaire.chambre === 'senat'
      ? `/senateurs/${parlementaire.slug}`
      : `/deputes/${parlementaire.slug}`;
  };

  const getFilteredVotes = (position: PositionDeVote) => {
    const votes = votesByPosition[position] || [];
    if (!groupeFilter) return votes;
    return votes.filter(v => v.parlementaire.groupe?.nom === groupeFilter);
  };

  const comptes = Object.fromEntries(
    POSITIONS_DE_VOTE.map((position) => [position, getFilteredVotes(position).length]),
  ) as Record<PositionDeVote, number>;
  const position = positionAffichee(positionChoisie, comptes);
  const enRecherche = rechercheActive(recherche);
  const votesAffiches = enRecherche
    ? chercherVotants(votesByPosition, recherche, groupeFilter)
    : position
      ? getFilteredVotes(position)
      : [];
  const resteMobile = votesAffiches.length - limiteMobile;
  // Filtré sur un groupe, l'en-tête compte ses membres, pas toute la chambre.
  // Quand seuls les dissidents sont nommés, ses voix publiées, pas ses noms.
  const voixDuGroupe = groupeFilter ? votesByGroupe[groupeFilter] : undefined;
  const effectif = !groupeFilter
    ? totalVotes
    : !votesComplets && voixDuGroupe
      ? voixDuGroupe.pour + voixDuGroupe.contre + voixDuGroupe.abstention
      : POSITIONS_DE_VOTE.reduce((somme, p) => somme + comptes[p], 0);

  const groupesTries = Object.entries(votesByGroupe).sort(
    ([, a], [, b]) => (b.pour + b.contre + b.abstention) - (a.pour + a.contre + a.abstention),
  );

  const choisirPosition = (p: PositionDeVote) => {
    setPositionChoisie(p);
    setRecherche('');
    setLimiteMobile(PAR_TRANCHE_MOBILE);
  };

  const filtrerGroupe = (groupe: string | null) => {
    setGroupeFilter(groupe);
    setLimiteMobile(PAR_TRANCHE_MOBILE);
    // Sur mobile, le détail est au-dessus de la liste des groupes, hors de
    // l'écran : sans défilement, le filtre ne change rien de visible là où
    // l'on touche.
    const el = detail.current;
    const haut = el?.getBoundingClientRect().top;
    if (groupe && el && haut !== undefined && (haut < 0 || haut > window.innerHeight * 0.6)) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="space-y-6">
      {!votesComplets && (
        <div
          role="note"
          className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100"
        >
          <div className="flex items-start gap-2.5">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">Seuls les votes divergents sont publiés</p>
              <p className="text-sky-900/90 dark:text-sky-100/90">
                Pour ce scrutin, l’Assemblée nationale n’a publié que la position de chaque groupe, ses voix, et le nom des députés qui ne l’ont pas suivie (article 68 du Règlement alors en vigueur). Les chiffres par groupe sont officiels ; les listes ci-dessous ne nomment que ces députés et les non-votants. Ce scrutin n’entre pas dans la présence ni la loyauté des députés.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Vote bar */}
      <div className="space-y-3">
        <div className="relative h-8 rounded-full overflow-hidden bg-muted flex">
          <div
            className="bg-green-500 flex items-center justify-center text-white text-xs font-bold transition-all"
            style={{ width: `${pourPct}%` }}
            title={`Pour: ${nombrePour} (${pourPct.toFixed(1)}%)`}
          >
            {pourPct > 10 && `${nombrePour}`}
          </div>
          <div
            className="bg-amber-400 flex items-center justify-center text-white text-xs font-bold transition-all"
            style={{ width: `${abstPct}%` }}
            title={`Abstention: ${nombreAbstention} (${abstPct.toFixed(1)}%)`}
          >
            {abstPct > 10 && `${nombreAbstention}`}
          </div>
          <div
            className="bg-red-500 flex items-center justify-center text-white text-xs font-bold transition-all"
            style={{ width: `${contrePct}%` }}
            title={`Contre: ${nombreContre} (${contrePct.toFixed(1)}%)`}
          >
            {contrePct > 10 && `${nombreContre}`}
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap justify-center gap-4 text-sm">
          <button
            onClick={() => choisirPosition('pour')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full transition-colors ${
              position === 'pour' && !enRecherche ? 'bg-green-100 dark:bg-green-900/30' : 'hover:bg-muted'
            }`}
          >
            <CheckCircle className="h-4 w-4 text-green-600" />
            <span className="font-semibold text-green-600">{nombrePour}</span>
            <span className="text-muted-foreground">pour</span>
            <span className="text-xs text-muted-foreground">({pourPct.toFixed(0)}%)</span>
          </button>
          <button
            onClick={() => choisirPosition('abstention')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full transition-colors ${
              position === 'abstention' && !enRecherche ? 'bg-amber-100 dark:bg-amber-900/30' : 'hover:bg-muted'
            }`}
          >
            <MinusCircle className="h-4 w-4 text-amber-600" />
            <span className="font-semibold text-amber-600">{nombreAbstention}</span>
            <span className="text-muted-foreground">abstention</span>
          </button>
          <button
            onClick={() => choisirPosition('contre')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full transition-colors ${
              position === 'contre' && !enRecherche ? 'bg-red-100 dark:bg-red-900/30' : 'hover:bg-muted'
            }`}
          >
            <XCircle className="h-4 w-4 text-red-600" />
            <span className="font-semibold text-red-600">{nombreContre}</span>
            <span className="text-muted-foreground">contre</span>
            <span className="text-xs text-muted-foreground">({contrePct.toFixed(0)}%)</span>
          </button>
          <button
            onClick={() => choisirPosition('absent')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full transition-colors ${
              position === 'absent' && !enRecherche ? 'bg-muted' : 'hover:bg-muted'
            }`}
          >
            <Users className="h-4 w-4 text-muted-foreground" />
            <span className="font-semibold text-muted-foreground">{votesByPosition.absent?.length || 0}</span>
            <span className="text-muted-foreground">non-votants</span>
          </button>
        </div>
      </div>

      {/* Two-column: groupes + detail */}
      <div className="grid gap-6 lg:grid-cols-5">
        {/* Groupes. Sur mobile, sous le détail : on vient chercher un élu,
            et la répartition par groupe se lit déjà sur la barre au-dessus. */}
        <div className="order-last min-w-0 lg:order-none lg:col-span-2">
          <div className="rounded-xl border bg-card">
            <div className="px-4 py-3 border-b flex items-center justify-between">
              <h3 className="font-semibold text-sm">Par groupe politique</h3>
              {groupeFilter && (
                <button
                  onClick={() => filtrerGroupe(null)}
                  className="text-xs text-primary hover:underline"
                >
                  Tous les groupes
                </button>
              )}
            </div>
            {/* LA LIGNE ENTIÈRE FILTRE. Seule la barre filtrait, et le nom menait
                à la page du groupe : le clic le plus naturel quittait la page. */}
            <div className="divide-y lg:max-h-[500px] lg:overflow-y-auto">
              {groupesTries.map(([groupeNom, votes]) => {
                const total = votes.pour + votes.contre + votes.abstention;
                const isSelected = groupeFilter === groupeNom;

                return (
                  <div key={groupeNom} className={isSelected ? 'bg-primary/5' : ''}>
                    <button
                      type="button"
                      onClick={() => filtrerGroupe(isSelected ? null : groupeNom)}
                      aria-pressed={isSelected}
                      title={isSelected ? 'Retirer le filtre' : `Voir les votes du groupe ${groupeNom}`}
                      className={`block w-full px-4 py-3 text-left transition-colors ${
                        isSelected ? '' : 'hover:bg-muted/50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span
                          className={`font-medium text-sm truncate pr-2 ${isSelected ? 'text-primary' : ''}`}
                        >
                          {groupeNom}
                        </span>
                        <span className="text-xs text-muted-foreground shrink-0">{total} votes</span>
                      </div>
                      <div className="h-2 rounded-full overflow-hidden bg-muted flex">
                        {total > 0 && (
                          <>
                            <div className="bg-green-500" style={{ width: `${(votes.pour / total) * 100}%` }} />
                            <div className="bg-amber-400" style={{ width: `${(votes.abstention / total) * 100}%` }} />
                            <div className="bg-red-500" style={{ width: `${(votes.contre / total) * 100}%` }} />
                          </>
                        )}
                      </div>
                      <div className="flex gap-3 mt-1.5 text-xs">
                        <span className="text-green-600">{votes.pour} pour</span>
                        <span className="text-amber-600">{votes.abstention} abst.</span>
                        <span className="text-red-600">{votes.contre} contre</span>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Vote detail */}
        {/* `min-w-0` : un élément de grille prend la largeur de son contenu, et
            la ligne de pastilles, qui ne passe pas à la ligne sur mobile,
            poussait la carte hors de l'écran. */}
        <div className="min-w-0 lg:col-span-3 scroll-mt-20" ref={detail}>
          <div className="rounded-xl border bg-card">
            <div className="px-4 py-3 border-b">
              <div className="flex items-center justify-between gap-2">
                <h3 className="min-w-0 font-semibold text-sm">
                  Détail des votes
                  {groupeFilter && (
                    <span className="ml-2 text-sm font-normal text-muted-foreground">
                      — {groupeFilter}
                    </span>
                  )}
                </h3>
                <span className="shrink-0 text-sm text-muted-foreground">
                  {effectif} {parlementaireLabel}
                </span>
              </div>
              {/* Le chemin le plus court vers « comment a voté mon élu » : la
                  recherche porte sur toutes les positions à la fois. */}
              <div className="relative mt-3">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  value={recherche}
                  onChange={(e) => {
                    setRecherche(e.target.value);
                    setLimiteMobile(PAR_TRANCHE_MOBILE);
                  }}
                  placeholder={`Trouver un ${votantSingulier}`}
                  aria-label={`Trouver un ${votantSingulier} parmi les votants`}
                  className="w-full rounded-lg border bg-background py-2 pl-9 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              {/* LE FILTRE SE VOIT. Cliquer un groupe dans la carte voisine
                  filtrait déjà, mais rien ne le disait. Les pastilles, celles
                  des votes d'une fiche, sont le filtre que le site montre
                  partout. Une seule ligne, qui défile : la carte garde sa
                  hauteur, quel que soit le nombre de groupes. */}
              {groupesTries.length > 1 && (
                <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
                  <PuceGroupe actif={groupeFilter === null} onClick={() => filtrerGroupe(null)}>
                    Tous les groupes
                  </PuceGroupe>
                  {groupesTries.map(([groupeNom]) => (
                    <PuceGroupe
                      key={groupeNom}
                      actif={groupeFilter === groupeNom}
                      onClick={() => filtrerGroupe(groupeFilter === groupeNom ? null : groupeNom)}
                    >
                      {groupeNom}
                    </PuceGroupe>
                  ))}
                </div>
              )}
            </div>

            {/* Position tabs — hide positions with 0 votes. En recherche, les
                résultats portent leur position : les onglets s'effacent. */}
            {!enRecherche && (
              <div className="border-b flex flex-wrap">
                {POSITIONS_DE_VOTE
                  .filter((p) => comptes[p] > 0)
                  .map((p) => {
                    const config = CONFIG_POSITION[p];
                    const Icon = config.icon;
                    const isExpanded = position === p;

                    return (
                      <button
                        key={p}
                        onClick={() => choisirPosition(p)}
                        aria-pressed={isExpanded}
                        className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                          isExpanded
                            ? `${config.color} border-current`
                            : 'text-muted-foreground border-transparent hover:text-foreground'
                        }`}
                      >
                        <Icon className={`h-4 w-4 ${config.color}`} />
                        {config.label}
                        <span className={`px-1.5 py-0.5 rounded text-xs ${isExpanded ? config.bg : 'bg-muted'}`}>
                          {comptes[p]}
                        </span>
                      </button>
                    );
                  })}
              </div>
            )}

            {/* Vote list */}
            <div className="p-2 lg:max-h-[400px] lg:overflow-y-auto">
              {votesAffiches.length === 0 ? (
                <p className="text-muted-foreground text-sm p-4 text-center">
                  {enRecherche
                    ? votesComplets
                      ? `Aucun ${votantSingulier} ne correspond à « ${recherche.trim()} »${groupeFilter ? ` dans ce groupe` : ''}`
                      : `« ${recherche.trim()} » n’est pas parmi les députés nommés : pour ce scrutin, l’Assemblée ne nomme que ceux qui n’ont pas suivi leur groupe et les non-votants.`
                    : votesComplets
                      ? 'Aucun vote'
                      : 'Aucun député nommé : l’Assemblée ne nomme que ceux qui n’ont pas suivi leur groupe et les non-votants.'}
                </p>
              ) : (
                <div className="grid gap-1 sm:grid-cols-2">
                  {votesAffiches.map((vote, i) => {
                    const config = CONFIG_POSITION[vote.position];
                    return (
                      <Link
                        key={vote.id}
                        href={getParlementaireRoute(vote.parlementaire)}
                        className={`flex items-center gap-2 p-2 rounded-lg hover:bg-muted/50 group ${
                          i >= limiteMobile ? 'max-lg:hidden' : ''
                        }`}
                      >
                        <div className="relative h-8 w-8 flex-shrink-0 overflow-hidden rounded-full bg-muted">
                          {vote.parlementaire.photoUrl ? (
                            <Image
                              src={vote.parlementaire.photoUrl}
                              alt=""
                              fill
                              className="object-cover"
                              unoptimized
                            />
                          ) : (
                            <Users className="absolute inset-0 m-auto h-4 w-4 text-muted-foreground" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate group-hover:text-primary">
                            {vote.parlementaire.prenom} {vote.parlementaire.nom}
                          </p>
                          {vote.parlementaire.groupe && (
                            <p className="text-xs text-muted-foreground truncate flex items-center gap-1">
                              <span
                                className="h-2 w-2 rounded-full flex-shrink-0"
                                style={{ backgroundColor: vote.parlementaire.groupe.couleur || '#888' }}
                              />
                              {vote.parlementaire.groupe.nom}
                            </p>
                          )}
                        </div>
                        {enRecherche && (
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${config.color} ${config.bg}`}>
                            {config.label}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
              {resteMobile > 0 && (
                <button
                  type="button"
                  onClick={() => setLimiteMobile((l) => l + PAR_TRANCHE_MOBILE)}
                  className="w-full border-t px-2 pt-3 pb-1 text-left text-xs font-medium text-primary hover:underline lg:hidden"
                >
                  {resteMobile === 1
                    ? 'Afficher le dernier'
                    : `Afficher les ${Math.min(resteMobile, PAR_TRANCHE_MOBILE)} suivants (${resteMobile} restants)`}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Une pastille de filtre, comme celles des votes d'une fiche (`votes-par-dossier`). */
function PuceGroupe({ actif, onClick, children }: { actif: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={actif}
      className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
        actif ? 'border-primary/30 bg-primary/10 text-primary' : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted'
      }`}
    >
      {children}
    </button>
  );
}
