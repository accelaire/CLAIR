'use client';

// =============================================================================
// Le débat d'une réunion, déroulé comme il s'est tenu
// =============================================================================
//
// POURQUOI IL SE CHARGE PAR PAGES. Une séance publique porte 355 prises de
// parole en moyenne et jusqu'à 1 614, soit plus d'un mégaoctet de texte. La
// servir d'un bloc ferait une page qu'aucun lecteur n'attend. Le défilement
// continu garde pourtant la lecture d'un seul tenant, ce qu'une pagination
// numérotée casserait.
//
// POURQUOI LES VOTES SONT DANS LE FIL. Chaque prise de parole porte les
// scrutins qu'elle a précédés. Les remonter à leur passage plutôt qu'en pied de
// page, c'est rendre ce que la séance a fait : on discute, puis on vote, puis
// on passe à l'amendement suivant. Une journée compte huit votes en moyenne et
// jusqu'à 83 — les empiler à la fin ne dirait plus de quoi chacun sort.

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Loader2, Vote } from 'lucide-react';
import { api } from '@/lib/api';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { PriseDeParole } from '@/components/debat/PriseDeParole';
import { grouperParSujet, placerLesVotes } from '@/lib/debats';
import { scrutinHref } from '@/lib/scrutin-url';

/** Un vote de la séance, tel que le détail de la réunion le sert. */
export interface ScrutinDeSeance {
  id: string;
  numero: number;
  titre: string;
  date: string;
  sort: string;
  chambre: string;
  session: string;
  nombrePour: number;
  nombreContre: number;
  nombreAbstention: number;
}

interface PriseDuDebat {
  id: string;
  type: string;
  contenu: string;
  hasMore: boolean;
  date: string;
  ordre: number | null;
  sourceUrl: string | null;
  orateurNom: string | null;
  orateurPrenom: string | null;
  orateurQualite: string | null;
  orateurGroupe: string | null;
  estPresidence: boolean;
  articleVise: string | null;
  amendementsVises: string[] | null;
  texteNumero: string | null;
  dossier: { uid: string; titre: string } | null;
  scrutinIds: string[];
  parlementaire: {
    id: string;
    slug: string;
    nom: string;
    prenom: string;
    photoUrl: string | null;
    chambre: string;
    groupe: { nom: string; couleur: string | null } | null;
  } | null;
}

interface PageDeDebat {
  data: PriseDuDebat[];
  meta: { total: number; hasNext: boolean };
}

const PRISES_PAR_PAGE = 50;

export function DebatDeReunion({
  uid,
  total,
  scrutins,
  cible,
  voteSuivi,
  eluSuivi,
  pret = true,
  parPage = PRISES_PAR_PAGE,
}: {
  uid: string;
  total: number;
  scrutins?: ScrutinDeSeance[];
  /**
   * Le rang jusqu'où dérouler le débat, quand le lecteur clique un point du
   * sommaire. Le débat se charge par tranches de cinquante : atteindre la
   * 900e prise demande d'en charger dix-huit, d'où l'attente ci-dessous plutôt
   * qu'un simple ancrage.
   *
   * `clic` distingue deux demandes sur le même point : sans lui, recliquer
   * après avoir fait défiler la page ne ferait rien.
   */
  cible?: { rang: number; clic: number } | null;
  /** Le vote d'où l'on arrive : son débat et son résultat sont mis en évidence. */
  voteSuivi?: string | null;
  /** Le slug de l'élu choisi dans le sommaire : ses prises sont surlignées. */
  eluSuivi?: string | null;
  /** Faux tant que la page n'a pas lu l'URL, qui décide de `parPage`. */
  pret?: boolean;
  /** Taille des tranches chargées, constante pour toute la lecture. */
  parPage?: number;
}) {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading, isError } =
    useInfiniteQuery<PageDeDebat>({
      queryKey: ['debat-reunion', uid, parPage],
      queryFn: async ({ pageParam = 1 }) => {
        const res = await api.get(`/agenda/${encodeURIComponent(uid)}/debat`, {
          params: { page: pageParam, limit: parPage },
        });
        return res.data;
      },
      getNextPageParam: (derniere, pages) => (derniere.meta.hasNext ? pages.length + 1 : undefined),
      initialPageParam: 1,
      enabled: total > 0 && pret,
    });

  const { loadMoreRef } = useInfiniteScroll({ hasNextPage, isFetchingNextPage, fetchNextPage });

  // Le rang demandé, tant qu'on ne l'a pas atteint. On charge page après page
  // jusqu'à ce que la prise existe, puis on y va — et on oublie la consigne,
  // pour ne pas ramener le lecteur en arrière à chaque page suivante.
  const [rangAAtteindre, setRangAAtteindre] = useState<number | null>(null);
  // La prise atteinte, tenue en haut de l'écran (voir plus bas). Le compteur
  // réarme l'ancre quand on rejoint deux fois la même prise.
  const [ancre, setAncre] = useState<{ prise: string; fois: number } | null>(null);
  const conteneur = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (cible) setRangAAtteindre(cible.rang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cible?.clic]);

  const prises = useMemo(() => (data?.pages ?? []).flatMap((p) => p.data), [data]);
  const groupes = useMemo(() => grouperParSujet(prises, { avecTexte: true }), [prises]);
  // Défensif : une réponse servie d'un cache antérieur peut ne pas porter le
  // champ. Un vote manquant vaut mieux qu'une page blanche.
  const parId = useMemo(() => new Map((scrutins ?? []).map((s) => [s.id, s])), [scrutins]);

  /** Quel vote s'affiche après quelle prise de parole : voir `placerLesVotes`. */
  const votesApres = useMemo(() => placerLesVotes(prises, parId), [prises, parId]);

  /**
   * Les lignes de présidence qui nomment la personne au fauteuil : la
   * première, puis chaque relève. Les autres ne portent que le marteau.
   */
  const presidencesNommees = useMemo(() => {
    const nommees = new Set<string>();
    let precedente: string | null = null;
    for (const prise of prises) {
      if (!prise.estPresidence) continue;
      const qui =
        prise.parlementaire?.id ?? `${prise.orateurPrenom ?? ''} ${prise.orateurNom ?? ''}`;
      if (qui !== precedente) nommees.add(prise.id);
      precedente = qui;
    }
    return nommees;
  }, [prises]);

  useEffect(() => {
    if (rangAAtteindre === null) return;
    // Arrivé depuis un vote, la consigne est posée avant que la première page
    // soit là : `hasNextPage` vaut alors faux, et la poursuite renonçait avant
    // d'avoir commencé — la page restait en haut. On attend donc la première
    // réponse ; seule une erreur fait renoncer d'emblée.
    if (isError) {
      setRangAAtteindre(null);
      return;
    }
    if (!data) return;
    const cible = prises.find((p) => p.ordre !== null && p.ordre >= rangAAtteindre);
    if (!cible) {
      // Pas encore chargée : on avance d'une page. Attention au renoncement —
      // `isFetchingNextPage` passe à vrai dès l'appel, et cet effet se rejoue
      // aussitôt : n'abandonner que faute de page suivante, jamais parce que
      // l'une est en vol, sinon la poursuite s'arrête après la première.
      if (!hasNextPage) setRangAAtteindre(null);
      else if (!isFetchingNextPage) fetchNextPage();
      return;
    }
    // La présidence annonce l'orateur juste avant qu'il parle (« La parole est
    // à M. Sansu, pour soutenir l'amendement no 3898 ») : c'est la meilleure
    // entrée dans le passage, et elle restait cachée sous l'en-tête.
    const rang = prises.indexOf(cible);
    const annonce = rang > 0 && prises[rang - 1].estPresidence ? prises[rang - 1] : null;
    const arrivee = annonce ?? cible;
    const noeud = conteneur.current?.querySelector(`[data-prise="${arrivee.id}"]`);
    // Le défilement animé vaut pour un saut court, qu'il rend lisible. Pour le
    // dernier point d'une longue séance — trente mille pixels plus bas — il
    // devient une animation interminable qu'un rien interrompt : on y va
    // directement, le lecteur a déjà vu l'indicateur d'attente.
    const distance = noeud ? Math.abs(noeud.getBoundingClientRect().top) : 0;
    noeud?.scrollIntoView({
      behavior: distance > 3 * window.innerHeight ? 'auto' : 'smooth',
      block: 'start',
    });
    setAncre((a) => ({ prise: arrivee.id, fois: (a?.fois ?? 0) + 1 }));
    setRangAAtteindre(null);
  }, [rangAAtteindre, data, isError, prises, hasNextPage, isFetchingNextPage, fetchNextPage]);

  /**
   * LE PASSAGE ATTEINT RESTE EN HAUT DE L'ÉCRAN LE TEMPS QUE LA PAGE SE POSE.
   *
   * Le saut a lieu dès que la prise existe, mais tout ce qui la précède n'a
   * pas fini de prendre sa hauteur : chaque bulle mesure après coup si son
   * texte déborde et ajoute alors son « Voir plus ». Quatre-vingt-dix prises
   * au-dessus du passage, vingt pixels chacune, et le lecteur arrivé depuis un
   * vote se retrouvait dix-huit cents pixels trop haut, au milieu du débat
   * précédent. Le navigateur ne compense pas : son ancrage de défilement
   * s'efface pendant un défilement animé.
   *
   * On réaligne donc le passage à chaque changement de taille du débat, et on
   * le lâche au premier geste du lecteur — molette, doigt, clavier, clic —
   * ou passé un court délai : le ramener de force ensuite serait pire.
   */
  useEffect(() => {
    if (ancre === null || !conteneur.current) return;
    const noeud = conteneur.current.querySelector(`[data-prise="${ancre.prise}"]`);
    if (!noeud) return;

    // Le premier appel est celui que tout observateur reçoit en s'abonnant :
    // il n'annonce aucun changement et couperait le défilement animé.
    let abonne = false;
    const observateur = new ResizeObserver(() => {
      if (!abonne) {
        abonne = true;
        return;
      }
      noeud.scrollIntoView({ block: 'start' });
    });
    observateur.observe(conteneur.current);

    const lacher = () => setAncre(null);
    const gestes = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    for (const geste of gestes) window.addEventListener(geste, lacher, { passive: true });
    const delai = window.setTimeout(lacher, 1500);

    return () => {
      observateur.disconnect();
      for (const geste of gestes) window.removeEventListener(geste, lacher);
      window.clearTimeout(delai);
    };
  }, [ancre]);

  if (total === 0) return null;

  return (
    <section ref={conteneur} className="mb-8 scroll-mt-4">
      <h2 className="mb-3 flex flex-wrap items-baseline gap-x-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Débat — {total} prise{total > 1 ? 's' : ''} de parole
        {/* Rejoindre un point situé loin dans la séance demande de charger les
            tranches qui le précèdent : on le dit, plutôt que de laisser la page
            paraître inerte. */}
        {rangAAtteindre !== null && (
          <span className="inline-flex items-center gap-1.5 text-xs font-normal normal-case tracking-normal text-primary">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            On déroule jusqu&apos;au passage demandé…
          </span>
        )}
      </h2>

      {isError && (
        <p className="rounded-lg border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
          Le débat n&apos;a pas pu être chargé.
        </p>
      )}

      {isLoading && (
        <div className="flex justify-center rounded-lg border bg-card py-10">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      )}

      {prises.length > 0 && (
        <div className="space-y-6">
          {groupes.map((groupe) => (
            <div key={groupe.cle}>
              {/* L'intertitre reste collé sous l'en-tête du site pendant qu'on
                  lit le passage : dans une discussion de trois cents prises
                  sur un même texte, c'est lui qui dit où l'on en est. */}
              {groupe.titre && (
                <h3 className="sticky top-16 z-10 -mx-1 mb-3 bg-background/95 px-1 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur supports-[backdrop-filter]:bg-background/80">
                  {groupe.dossier ? (
                    <>
                      <Link
                        href={`/dossiers/${groupe.dossier.uid}`}
                        title={groupe.dossier.titre}
                        className="text-primary hover:underline"
                      >
                        {groupe.dossier.titre}
                      </Link>
                      {groupe.sousTitre && <span> · {groupe.sousTitre}</span>}
                    </>
                  ) : (
                    groupe.titre
                  )}
                </h3>
              )}

              <div className="space-y-4">
                {groupe.interventions.map((prise) => (
                  <div
                    key={prise.id}
                    data-prise={prise.id}
                    // Sous l'en-tête du site (64 px) et l'intertitre collé.
                    className={`scroll-mt-28 ${
                      voteSuivi && prise.scrutinIds.includes(voteSuivi)
                        ? '-mx-2 rounded-lg bg-indigo-50/60 px-2 py-2 dark:bg-indigo-950/20'
                        : eluSuivi && !prise.estPresidence && prise.parlementaire?.slug === eluSuivi
                          ? '-mx-2 rounded-lg bg-amber-50/70 px-2 py-2 dark:bg-amber-950/20'
                          : ''
                    }`}
                  >
                    <PriseDeParole
                      prise={prise}
                      maxLines={6}
                      nommerLaPresidence={presidencesNommees.has(prise.id)}
                    />
                    {/* Le vote tombe juste après la DERNIÈRE prise qui le
                        porte : c'est l'instant où il a eu lieu. Le mettre en
                        fin de passage l'aurait rejeté très loin — les
                        premières prises d'une séance forment souvent un seul
                        long passage sans sujet déclaré. */}
                    {(votesApres.get(prise.id) ?? []).map((scrutin) => (
                      <ResultatDuVote
                        key={scrutin.id}
                        scrutin={scrutin}
                        suivi={scrutin.id === voteSuivi}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {hasNextPage && (
        <div ref={loadMoreRef} className="flex justify-center py-6">
          {isFetchingNextPage && (
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Le résultat d'un vote, posé dans le fil du débat.
 *
 * On donne les trois chiffres plutôt que le seul verdict : « adopté par 84 voix
 * contre 79 » et « adopté par 400 voix contre 12 » ne racontent pas la même
 * séance.
 */
function ResultatDuVote({ scrutin, suivi = false }: { scrutin: ScrutinDeSeance; suivi?: boolean }) {
  const adopte = scrutin.sort === 'adopte';
  const total = scrutin.nombrePour + scrutin.nombreContre + scrutin.nombreAbstention;
  const part = (n: number) => (total > 0 ? `${(n / total) * 100}%` : '0%');
  return (
    <Link
      href={scrutinHref(scrutin)}
      aria-current={suivi ? 'true' : undefined}
      className={`mt-4 block rounded-lg border px-4 py-3 transition-colors ${
        suivi
          ? 'border-indigo-400 bg-indigo-50 ring-1 ring-indigo-400 hover:bg-indigo-100/70 dark:border-indigo-500 dark:bg-indigo-950/40 dark:ring-indigo-500 dark:hover:bg-indigo-950/60'
          : 'border-indigo-200 bg-indigo-50/60 hover:bg-indigo-100/60 dark:border-indigo-900 dark:bg-indigo-950/30 dark:hover:bg-indigo-950/50'
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Vote className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
        <span className="text-sm font-semibold text-indigo-900 dark:text-indigo-200">
          Vote n&deg;{scrutin.numero}
        </span>
        <span
          className={`rounded px-1.5 py-0.5 text-xs font-medium ${
            adopte ? 'badge-adopte' : 'badge-rejete'
          }`}
        >
          {adopte ? 'Adopté' : 'Rejeté'}
        </span>
        {suivi && (
          <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-xs font-medium text-white dark:bg-indigo-500">
            Le vote que vous consultiez
          </span>
        )}
      </div>
      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground first-letter:uppercase">
        {scrutin.titre}
      </p>
      {/* La barre se lit avant les chiffres : un vote serré et un vote
          massif ne se ressemblent pas, même à verdict égal. Même ordre et
          mêmes couleurs que sur la page du vote. */}
      {total > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <div
            className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted sm:w-auto sm:min-w-0 sm:flex-1"
            aria-hidden="true"
          >
            <div className="bg-green-500" style={{ width: part(scrutin.nombrePour) }} />
            <div className="bg-amber-400" style={{ width: part(scrutin.nombreAbstention) }} />
            <div className="bg-red-500" style={{ width: part(scrutin.nombreContre) }} />
          </div>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            <span className="text-adopte">{scrutin.nombrePour} pour</span>
            {' · '}
            <span className="text-rejete">{scrutin.nombreContre} contre</span>
            {' · '}
            {scrutin.nombreAbstention} abst.
          </span>
        </div>
      )}
    </Link>
  );
}
