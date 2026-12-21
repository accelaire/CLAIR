'use client';

// =============================================================================
// Comment a voté mon sénateur (mon député) ce jour-là
// =============================================================================
//
// POURQUOI. Le retour qui a lancé ce chantier venait d'une journée du Sénat :
// « retrouver plus clairement et rapidement les sénateurs qui ont voté ». Pour
// savoir comment UN élu a voté ce jour-là, il fallait ouvrir chaque scrutin,
// chercher son nom dans 348 votants, revenir, recommencer neuf fois.
//
// CE QUE ÇA DONNE. On tape un nom, on choisit, et sa position s'affiche en face
// de chaque vote de la séance. Deux requêtes, toutes deux existantes : la
// recherche de personnes (`/search?type=personnes`) et les votes de l'élu
// bornés à la journée (`/parlementaires/:slug/votes?dateFrom&dateTo`).
//
// SES PRISES DE PAROLE AUSSI. Qui suit son élu veut savoir s'il a parlé, et de
// quoi : le débat filtré sur lui (`/agenda/:uid/debat?parlementaire=`) donne
// la liste, chaque entrée mène au passage dans l'onglet Débat.
//
// L'ÉLU EST RETENU, sur cet appareil seulement (localStorage) : qui suit son
// sénateur le retrouve d'une séance à l'autre sans retaper son nom. Rien ne
// quitte le navigateur.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { useDebounce } from 'use-debounce';
import { ArrowRight, Search } from 'lucide-react';
import { api } from '@/lib/api';
import { scrutinHref } from '@/lib/scrutin-url';
import { LibelleCourtDuVote } from '@/components/scrutins/LibelleCourtDuVote';
import { VotePositionBadge, POSITIONS_VOTE } from '@/components/parlementaire/vote-position-badge';
import type { ScrutinDeSeance } from './DebatDeReunion';

/** Ce que la page retient de l'élu choisi : de quoi l'afficher sans requête. */
interface EluSuivi {
  slug: string;
  prenom: string;
  nom: string;
  photoUrl: string | null;
  groupe: string | null;
  departement: string | null;
}

/** Une personne de `/search?type=personnes`, réduite à ce qu'on en lit. */
interface PersonneTrouvee {
  cle: string;
  prenom: string;
  nom: string;
  photoUrl: string | null;
  parlementaire: {
    slug: string;
    groupe: { nom: string } | null;
    circonscription: { nom: string } | null;
    dernierMandat: { dateFin: string | null } | null;
  } | null;
}

interface VoteDeLElu {
  position: string;
  groupePosition: string | null;
  scrutin: { id: string };
}

interface PageDeVotes {
  data: VoteDeLElu[];
  meta: { hasNext: boolean };
}

/** Une prise de `/agenda/:uid/debat`, réduite à ce que la liste en montre. */
interface PriseDeLElu {
  id: string;
  /** `intervention`, `interruption` (« C'est honteux ! »), `question`… */
  type: string;
  ordre: number | null;
  contenu: string;
  estPresidence: boolean;
  articleVise: string | null;
  amendementsVises: string[] | null;
  dossier: { uid: string; titre: string } | null;
  parlementaire: { slug: string } | null;
}

/** Au-delà, la liste se replie : un rapporteur parle jusqu'à 161 fois dans une séance. */
const PRISES_VISIBLES = 5;

/** Une journée de l'Assemblée dépasse rarement cent scrutins ; cinq pages bornent l'imprévu. */
const PAGES_MAX = 5;

const cleDeStockage = (chambre: string) => `clair_elu_suivi_${chambre}`;

function lireEluSuivi(chambre: string): EluSuivi | null {
  try {
    const brut = JSON.parse(localStorage.getItem(cleDeStockage(chambre)) ?? 'null');
    return brut && typeof brut.slug === 'string' && typeof brut.nom === 'string' ? brut : null;
  } catch {
    return null;
  }
}

function ecrireEluSuivi(chambre: string, elu: EluSuivi | null) {
  try {
    if (elu) localStorage.setItem(cleDeStockage(chambre), JSON.stringify(elu));
    else localStorage.removeItem(cleDeStockage(chambre));
  } catch {
    // Navigation privée ou stockage plein : l'élu ne sera simplement pas retenu.
  }
}

/** « 2026-11-24 » ; le lendemain sert de borne haute, quelle que soit l'heure stockée. */
function jour(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function VotesDUnElu({
  uid,
  chambre,
  scrutins,
  avecDebat,
  onEluChange,
  onLireLaPrise,
}: {
  uid: string;
  chambre: 'senat' | 'assemblee';
  scrutins: ScrutinDeSeance[];
  /** Vrai quand la séance a des prises de parole en base. */
  avecDebat: boolean;
  /** L'élu choisi, pour que le débat surligne ses prises et dise de qui. */
  onEluChange?: (elu: { slug: string; nom: string } | null) => void;
  /** Ouvrir le débat au rang d'une prise. */
  onLireLaPrise?: (rang: number) => void;
}) {
  const unElu = chambre === 'senat' ? 'un sénateur' : 'un député';
  const ficheHref = (slug: string) => (chambre === 'senat' ? `/senateurs/${slug}` : `/deputes/${slug}`);

  const [elu, setElu] = useState<EluSuivi | null>(null);
  const [saisie, setSaisie] = useState('');
  const [toutesLesPrises, setToutesLesPrises] = useState(false);
  const [interruptionsOuvertes, setInterruptionsOuvertes] = useState(false);
  const [recherche] = useDebounce(saisie.trim(), 300);

  // Lu après le montage : la page est servie en cache, la même pour tous.
  useEffect(() => {
    setElu(lireEluSuivi(chambre));
  }, [chambre]);

  useEffect(() => {
    onEluChange?.(elu ? { slug: elu.slug, nom: `${elu.prenom} ${elu.nom}` } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elu?.slug]);

  const choisir = (suivant: EluSuivi | null) => {
    setElu(suivant);
    ecrireEluSuivi(chambre, suivant);
    setSaisie('');
    setToutesLesPrises(false);
    setInterruptionsOuvertes(false);
  };

  // La journée de la séance, bornes incluses. Les votes hors séance qui
  // tomberaient dedans sont écartés plus bas, par l'identifiant du scrutin.
  const dates = scrutins.map((s) => new Date(s.date).getTime()).filter(Number.isFinite);
  const dateFrom = dates.length ? jour(new Date(Math.min(...dates))) : null;
  const dateTo = dates.length ? jour(new Date(Math.max(...dates) + 24 * 3600 * 1000)) : null;

  const trouvees = useQuery({
    queryKey: ['seance-elu-recherche', chambre, recherche, dateFrom],
    queryFn: async () => {
      const res = await api.get('/search', {
        params: {
          q: recherche,
          type: 'personnes',
          role: chambre === 'senat' ? 'senateurs' : 'deputes',
          limit: 6,
        },
      });
      // Un ancien dont le dernier mandat a pris fin avant la séance n'a pas pu
      // y voter : « martin » proposait un sénateur sorti en 2014.
      return (res.data.data as PersonneTrouvee[]).filter((p) => {
        const fin = p.parlementaire?.dernierMandat?.dateFin;
        return p.parlementaire && !(fin && dateFrom && fin.slice(0, 10) < dateFrom);
      });
    },
    enabled: !elu && recherche.length >= 2,
    staleTime: 5 * 60 * 1000,
  });

  const votes = useQuery({
    queryKey: ['seance-elu-votes', elu?.slug, chambre, dateFrom, dateTo],
    queryFn: async () => {
      const parScrutin = new Map<string, VoteDeLElu>();
      for (let page = 1; page <= PAGES_MAX; page++) {
        const res = await api.get<PageDeVotes>(`/parlementaires/${encodeURIComponent(elu!.slug)}/votes`, {
          params: { dateFrom, dateTo, chambre, limit: 100, page },
        });
        for (const vote of res.data.data) parScrutin.set(vote.scrutin.id, vote);
        if (!res.data.meta?.hasNext) break;
      }
      return parScrutin;
    },
    enabled: !!elu && !!dateFrom,
    staleTime: 5 * 60 * 1000,
  });

  const prises = useQuery({
    queryKey: ['seance-elu-prises', uid, elu?.slug],
    queryFn: async () => {
      const res = await api.get<{ data: PriseDeLElu[] }>(`/agenda/${encodeURIComponent(uid)}/debat`, {
        params: { parlementaire: elu!.slug, limit: 200 },
      });
      // Filtré ici aussi : une API qui ne connaîtrait pas encore le paramètre
      // rendrait tout le débat, qu'on attribuerait à l'élu.
      return res.data.data.filter((p) => p.parlementaire?.slug === elu!.slug && !p.estPresidence);
    },
    enabled: !!elu && avecDebat,
    staleTime: 5 * 60 * 1000,
  });

  if (scrutins.length === 0 && !avecDebat) return null;
  const nbPrisesDeLElu = (prises.data ?? []).filter((p) => p.type !== 'interruption').length;
  const leSenateur = chambre === 'senat' ? 'sénateur' : 'député';

  const comptes = votes.data
    ? scrutins.reduce<Record<string, number>>((acc, s) => {
        const position = votes.data.get(s.id)?.position;
        // Sans ligne de vote, l'élu n'a pas pris part au scrutin : l'Assemblée
        // ne publie pas ses non-votants, et une motion de censure ne compte
        // que les voix pour.
        const cle = position ?? 'sansVote';
        acc[cle] = (acc[cle] ?? 0) + 1;
        return acc;
      }, {})
    : null;

  return (
    <section className="mb-8">
      <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {scrutins.length > 0
          ? `Comment a voté votre ${leSenateur} ?`
          : `Votre ${leSenateur} dans cette séance`}
      </h2>
      <p className="mb-3 text-xs text-muted-foreground">
        {scrutins.length > 0
          ? `Sa position sur chacun des ${scrutins.length} vote${scrutins.length > 1 ? 's' : ''} de la ${
              chambre === 'senat' ? 'journée' : 'séance'
            }${avecDebat ? ', et ses prises de parole' : ''}.`
          : 'Ses prises de parole dans la séance.'}{' '}
        Retenu sur cet appareil pour les prochaines séances.
      </p>

      {!elu ? (
        <div className="rounded-lg border bg-card p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={saisie}
              onChange={(e) => setSaisie(e.target.value)}
              onKeyDown={(e) => {
                // Entrée choisit le premier nom proposé : le cas le plus courant
                // est un nom tapé en entier, qui ne laisse qu'un candidat.
                const premiere = trouvees.data?.[0];
                if (e.key === 'Enter' && premiere) choisir(depuisRecherche(premiere));
              }}
              placeholder={`Nom d'${unElu}`}
              aria-label={`Chercher ${unElu} par son nom`}
              className="w-full rounded-lg border bg-background py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          {recherche.length >= 2 && (
            <div className="mt-2" aria-live="polite">
              {trouvees.isLoading ? (
                <p className="px-1 py-2 text-sm text-muted-foreground">Recherche…</p>
              ) : trouvees.isError ? (
                <p className="px-1 py-2 text-sm text-muted-foreground">
                  La recherche n&apos;a pas abouti. Réessayez dans un instant.
                </p>
              ) : trouvees.data && trouvees.data.length > 0 ? (
                <ul className="divide-y">
                  {trouvees.data.map((personne) => {
                    const candidat = depuisRecherche(personne);
                    return (
                      <li key={personne.cle}>
                        <button
                          type="button"
                          onClick={() => choisir(candidat)}
                          className="flex w-full items-center gap-3 rounded px-1 py-2 text-left transition-colors hover:bg-muted/60"
                        >
                          <Photo elu={candidat} />
                          <span className="min-w-0">
                            <span className="block text-sm font-medium">
                              {candidat.prenom} {candidat.nom}
                            </span>
                            <IdentiteSecondaire elu={candidat} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="px-1 py-2 text-sm text-muted-foreground">
                  Aucun {leSenateur} ne correspond à « {recherche} ».
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border bg-card">
          <div className="flex items-center gap-3 border-b px-4 py-3">
            <Photo elu={elu} />
            <div className="min-w-0 flex-1">
              <Link href={ficheHref(elu.slug)} className="text-sm font-semibold hover:underline">
                {elu.prenom} {elu.nom}
              </Link>
              <IdentiteSecondaire elu={elu} />
            </div>
            <button
              type="button"
              onClick={() => choisir(null)}
              className="shrink-0 rounded px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-muted"
            >
              Changer
            </button>
          </div>

          {scrutins.length > 0 && comptes && (
            <p className="border-b px-4 py-2 text-xs text-muted-foreground">
              {[
                ...Object.keys(POSITIONS_VOTE)
                  .filter((position) => comptes[position])
                  .map((position) => `${comptes[position]} ${POSITIONS_VOTE[position].label.toLowerCase()}`),
                ...(comptes.sansVote ? [`${comptes.sansVote} sans vote`] : []),
              ].join(' · ')}
              {/* Les prises viennent après la liste des votes, trente écrans
                  plus bas sur mobile un jour de budget : on y mène d'ici. */}
              {nbPrisesDeLElu > 0 && (
                <>
                  {' · '}
                  <button
                    type="button"
                    onClick={() =>
                      document.getElementById('prises-de-l-elu')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }
                    className="font-medium text-primary hover:underline"
                  >
                    {nbPrisesDeLElu} prise{nbPrisesDeLElu > 1 ? 's' : ''} de parole
                  </button>
                </>
              )}
            </p>
          )}

          {scrutins.length === 0 ? null : votes.isLoading ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">Chargement de ses votes…</p>
          ) : votes.isError ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">
              Ses votes n&apos;ont pas pu être chargés. Réessayez dans un instant.
            </p>
          ) : (
            <ul className="p-2">
              {scrutins.map((scrutin) => {
                const vote = votes.data?.get(scrutin.id);
                const dissident =
                  vote?.groupePosition &&
                  vote.position !== 'absent' &&
                  vote.groupePosition !== vote.position;
                return (
                  <li key={scrutin.id}>
                    {/* Même tracé que les lignes du sommaire : sur mobile, la
                        position au-dessus et le libellé sur toute la largeur. */}
                    <Link
                      href={scrutinHref(scrutin)}
                      title={scrutin.titre}
                      className="flex flex-wrap items-start gap-x-3 gap-y-1 rounded px-2 py-2 transition-colors hover:bg-muted/60 sm:flex-nowrap"
                    >
                      <span className="shrink-0 sm:w-28">
                        {vote ? (
                          <VotePositionBadge position={vote.position} />
                        ) : (
                          <span className="inline-flex rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                            Pas de vote
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 basis-full text-sm sm:flex-1 sm:basis-auto">
                        <LibelleCourtDuVote titre={scrutin.titre} />
                        {dissident && (
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            Son groupe : {POSITIONS_VOTE[vote.groupePosition!]?.label.toLowerCase() ?? vote.groupePosition}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}

          {avecDebat && (
            <PrisesDeLElu
              prises={prises.data}
              chargement={prises.isLoading}
              erreur={prises.isError}
              toutes={toutesLesPrises}
              onToutes={() => setToutesLesPrises(true)}
              interruptionsOuvertes={interruptionsOuvertes}
              onInterruptions={() => setInterruptionsOuvertes((o) => !o)}
              onLire={onLireLaPrise}
              separee={scrutins.length > 0}
            />
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Ce que l'élu a dit, une ligne par prise : le sujet, le début du propos, et
 * le chemin vers le passage. Le texte entier est dans le débat, avec ce qui
 * précède et ce qui suit : c'est là qu'il se lit.
 *
 * LES INTERRUPTIONS À PART. Un député qui a parlé cinq fois en a souvent lancé
 * trente depuis son banc (« Vous n'aimez pas les salariés ! ») : mêlées aux
 * interventions, elles les noyaient. On les compte, et on les déplie sur demande.
 */
function PrisesDeLElu({
  prises,
  chargement,
  erreur,
  toutes,
  onToutes,
  interruptionsOuvertes,
  onInterruptions,
  onLire,
  separee,
}: {
  prises: PriseDeLElu[] | undefined;
  chargement: boolean;
  erreur: boolean;
  toutes: boolean;
  onToutes: () => void;
  interruptionsOuvertes: boolean;
  onInterruptions: () => void;
  onLire?: (rang: number) => void;
  separee: boolean;
}) {
  const interventions = (prises ?? []).filter((p) => p.type !== 'interruption');
  const interruptions = (prises ?? []).filter((p) => p.type === 'interruption');
  const visibles = toutes ? interventions : interventions.slice(0, PRISES_VISIBLES);
  return (
    <div id="prises-de-l-elu" className={`scroll-mt-20 px-4 py-3 ${separee ? 'border-t' : ''}`}>
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Ses prises de parole{interventions.length > 0 ? ` · ${interventions.length}` : ''}
      </h3>
      {chargement ? (
        <p className="py-1 text-sm text-muted-foreground">Chargement de ses prises de parole…</p>
      ) : erreur ? (
        <p className="py-1 text-sm text-muted-foreground">
          Ses prises de parole n&apos;ont pas pu être chargées. Réessayez dans un instant.
        </p>
      ) : (
        <>
          {interventions.length === 0 ? (
            <p className="py-1 text-sm text-muted-foreground">Aucune prise de parole dans cette séance.</p>
          ) : (
            <ul className="-mx-2">
              {visibles.map((prise) => (
                <LigneDePrise key={prise.id} prise={prise} onLire={onLire} />
              ))}
            </ul>
          )}
          {!toutes && interventions.length > PRISES_VISIBLES && (
            <button
              type="button"
              onClick={onToutes}
              className="mt-1 block text-xs font-medium text-primary hover:underline"
            >
              Voir les {interventions.length - PRISES_VISIBLES} autres
            </button>
          )}
          {interruptions.length > 0 && (
            <div className="mt-2">
              <button
                type="button"
                onClick={onInterruptions}
                aria-expanded={interruptionsOuvertes}
                className="text-xs font-medium text-primary hover:underline"
              >
                {interruptionsOuvertes ? 'Masquer' : 'Voir'} ses {interruptions.length} interruption
                {interruptions.length > 1 ? 's' : ''} depuis son banc
              </button>
              {interruptionsOuvertes && (
                <ul className="-mx-2 mt-1">
                  {interruptions.map((prise) => (
                    <LigneDePrise key={prise.id} prise={prise} onLire={onLire} breve />
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function LigneDePrise({
  prise,
  onLire,
  breve = false,
}: {
  prise: PriseDeLElu;
  onLire?: (rang: number) => void;
  /** Une interruption tient en une ligne, sans sujet. */
  breve?: boolean;
}) {
  const sujet = breve ? null : sujetDeLaPrise(prise);
  const corps = (
    <>
      {sujet && <span className="block text-xs text-muted-foreground">{sujet}</span>}
      <span className={`text-sm ${breve ? 'line-clamp-1 italic' : 'line-clamp-2'}`}>{prise.contenu}</span>
    </>
  );
  return (
    <li>
      {prise.ordre !== null && onLire ? (
        <button
          type="button"
          onClick={() => onLire(prise.ordre!)}
          className="flex w-full items-start gap-3 rounded px-2 py-1.5 text-left transition-colors hover:bg-muted/60"
        >
          <span className="min-w-0 flex-1">{corps}</span>
          <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
            <span className="max-sm:sr-only">Lire dans le débat</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>
      ) : (
        <div className="px-2 py-1.5">{corps}</div>
      )}
    </li>
  );
}

/** « Projet de loi de finances pour 2027 · art. 12 · amendement n° 3898 ». */
function sujetDeLaPrise(prise: PriseDeLElu): string | null {
  const parties = [
    prise.dossier?.titre,
    articleDeLaPrise(prise.articleVise),
    prise.amendementsVises?.length
      ? `amendement${prise.amendementsVises.length > 1 ? 's' : ''} n° ${prise.amendementsVises.slice(0, 3).join(', ')}${
          prise.amendementsVises.length > 3 ? '…' : ''
        }`
      : null,
  ].filter(Boolean);
  return parties.length ? parties.join(' · ') : null;
}

function depuisRecherche(personne: PersonneTrouvee): EluSuivi {
  return {
    slug: personne.parlementaire!.slug,
    prenom: personne.prenom,
    nom: personne.nom,
    photoUrl: personne.photoUrl,
    groupe: personne.parlementaire!.groupe?.nom ?? null,
    departement: personne.parlementaire!.circonscription?.nom ?? null,
  };
}

function Photo({ elu }: { elu: EluSuivi }) {
  return elu.photoUrl ? (
    <Image
      src={elu.photoUrl}
      alt=""
      width={32}
      height={32}
      className="h-8 w-8 shrink-0 rounded-full object-cover"
    />
  ) : (
    <span className="h-8 w-8 shrink-0 rounded-full bg-muted" aria-hidden />
  );
}

/** « UCI · Finistère » : de quoi départager deux homonymes. */
function IdentiteSecondaire({ elu }: { elu: EluSuivi }) {
  const parties = [elu.groupe, elu.departement].filter(Boolean);
  if (parties.length === 0) return null;
  return <span className="block truncate text-xs text-muted-foreground">{parties.join(' · ')}</span>;
}

/** « 1er » → « art. 1er » ; « Après 3 » → « après l'art. 3 ». */
function articleDeLaPrise(article: string | null): string | null {
  if (!article) return null;
  const position = /^(après|avant)\s+(.+)$/i.exec(article.trim());
  if (position) return `${position[1].toLowerCase()} l'art. ${position[2]}`;
  return `art. ${article.trim()}`;
}
