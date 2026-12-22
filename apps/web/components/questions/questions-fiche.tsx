'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ExternalLink, Loader2, BellRing, ChevronDown, ArrowRight } from 'lucide-react';
import { api, fetcher } from '@/lib/api';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { FilterBar } from '@/components/FilterBar';
import { FiltreSelect } from '@/components/FiltreSelect';
import { FiltreChambre, paramChambre, type ChambreFiltre, type ParcoursFiche } from '@/components/parlementaire/filtre-chambre';
import { PastilleStatut } from './statut-question';
import { dateLongue } from '@/lib/gouvernements';
import {
  LIBELLES_NATURE_QUESTION,
  LIBELLES_STATUT_QUESTION,
  NATURES_QUESTION,
  STATUTS_FILTRE,
  delaiEnJours,
  referenceQuestion,
  type NatureQuestion,
  type PageQuestions,
  type QuestionDetail,
  type AuteurQuestion,
  type QuestionListee,
  type StatutQuestion,
} from '@/lib/questions';

const TAILLE_PAGE = 20;

/**
 * Avant ce jour, les questions sont chargées sans leur texte (G6) : celles du
 * Sénat depuis 1978, celles de la 14e législature de l'Assemblée. Il se lit
 * sur le site de la chambre.
 */
const DEBUT_TEXTES = '2017-06-21';

/** Ce que la ligne dit du sort de la question : la réponse et son délai, ou depuis quand elle attend. */
function Sort({ q }: { q: QuestionListee }) {
  // Une question au Gouvernement est posée et répondue en séance le même jour.
  if (q.nature === 'gouvernement') {
    return q.dateReponse ? <span>Réponse en séance</span> : null;
  }
  if (q.statut === 'repondue' && q.dateReponse) {
    return (
      <span>
        Réponse publiée le {dateLongue(q.dateReponse)}
        {q.delaiJours !== null && q.delaiJours > 0 && <>, après {delaiEnJours(q.delaiJours)}</>}
        {q.dansLesDelais === false && <span className="text-amber-700 dark:text-amber-400"> (hors du délai de deux mois)</span>}
      </span>
    );
  }
  if (q.statut !== 'en_attente' && q.dateCloture) return <span>Close le {dateLongue(q.dateCloture)}</span>;
  return null;
}

/** Un texte de la source, en clair : ses paragraphes gardés. */
function Texte({ titre, texte }: { titre: string; texte: string }) {
  return (
    <div>
      <p className="mb-1 text-xs font-semibold text-muted-foreground">{titre}</p>
      <div className="whitespace-pre-line rounded-lg bg-muted/30 p-3 text-sm leading-relaxed">{texte}</div>
    </div>
  );
}

/**
 * Le texte de la question et sa réponse, chargés à l'ouverture
 * (`/questions/:uid`) : une liste ne porte ni l'un ni l'autre.
 */
function DetailQuestion({ uid }: { uid: string }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['question', uid],
    queryFn: () => fetcher<{ data: QuestionDetail }>(`/questions/${encodeURIComponent(uid)}`),
    staleTime: 3_600_000,
  });
  if (isLoading) return <p className="text-xs text-muted-foreground">Chargement…</p>;
  if (isError || !data) return <p className="text-xs text-muted-foreground">La question n’a pas pu être chargée.</p>;
  const q = data.data;
  const enSeance = q.nature === 'gouvernement';
  const attributions = q.attributions.filter((a, i, t) => i === 0 || a.libelle !== t[i - 1]!.libelle);

  return (
    <div className="space-y-3">
      {q.texte && <Texte titre="Question" texte={q.texte} />}
      {q.reponse?.texte && (
        <Texte
          titre={
            enSeance
              ? 'Échange en séance'
              : `Réponse${q.reponse.ministere ? ` : ${q.reponse.ministere}` : ''}${q.reponse.date ? `, publiée le ${dateLongue(q.reponse.date)}` : ''}`
          }
          texte={q.reponse.texte}
        />
      )}
      {!q.texte && !q.reponse?.texte && (
        <p className="text-xs text-muted-foreground">
          {q.dateDepot < DEBUT_TEXTES ? (
            // Questions d'avant le 21/06/2017 : chargées sans leur texte (G6).
            <>
              Le texte de cette question et de sa réponse se lit sur le site {q.chambre === 'senat' ? 'du Sénat' : 'de l’Assemblée nationale'}
              {q.urlSource && (
                <>
                  {' : '}
                  <a href={q.urlSource} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                    {q.chambre === 'senat' ? 'senat.fr' : 'assemblee-nationale.fr'}
                  </a>
                </>
              )}
              .
            </>
          ) : (
            'La source ne publie pas de texte pour cette question.'
          )}
        </p>
      )}

      <ul className="space-y-1 text-xs text-muted-foreground">
        {attributions.length > 1 && (
          <li>
            Attribuée successivement à :{' '}
            {attributions.map((a, i) => (
              <span key={a.rang}>
                {i > 0 && ', '}
                {a.libelleCourt ?? a.libelle}
                {a.dateJo && <> ({dateLongue(a.dateJo)})</>}
              </span>
            ))}
          </li>
        )}
        {q.liaison === 'theme_date' && (
          <li>
            Le Sénat ne nomme pas le ministre qui a répondu (jamais avant juin 2002, pas toujours jusqu’en 2017) : CLAIR le
            déduit du thème de la réponse et du gouvernement en fonction à sa date.
          </li>
        )}
        {q.dateSignalement && <li>Signalée le {dateLongue(q.dateSignalement)} par un président de groupe : réponse attendue sous dix jours.</li>}
        {q.renouvellements.length > 0 && (
          <li>Renouvelée le {q.renouvellements.map(dateLongue).join(', le ')}.</li>
        )}
        {q.rappels.length > 0 && <li>Rappelée {q.rappels.length === 1 ? 'une fois' : `${q.rappels.length} fois`} par son auteur.</li>}
        {q.questionRappelee && (
          <li>Rappel d’une question {q.questionRappelee.dateDepot ? `publiée le ${dateLongue(q.questionRappelee.dateDepot)}` : 'antérieure à 1978'}.</li>
        )}
        {q.transformeeEn && (
          <li>Transformée en question orale{q.transformeeEn.dateDepot && <> le {dateLongue(q.transformeeEn.dateDepot)}</>}.</li>
        )}
        {q.issueDe && <li>Issue d’une question écrite publiée le {dateLongue(q.issueDe.dateDepot)}.</li>}
      </ul>

      {q.seance?.reunionUid ? (
        <Link
          href={`/reunions/${encodeURIComponent(q.seance.reunionUid)}`}
          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
        >
          Voir la séance du {dateLongue(q.seance.date)}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      ) : (
        // Sénat : pas de page de séance sur CLAIR, l'échange au compte rendu du Sénat.
        q.seance?.url && (
          <a
            href={q.seance.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
          >
            L’échange au compte rendu de la séance du {dateLongue(q.seance.date)}
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )
      )}
    </div>
  );
}

/** L'auteur, lié à sa fiche, et son groupe tel que publié avec la question. */
function Auteur({ a }: { a: AuteurQuestion }) {
  const p = a.parlementaire;
  return (
    <span>
      {p ? (
        <Link
          href={`/${p.chambre === 'senat' ? 'senateurs' : 'deputes'}/${p.slug}`}
          className="font-medium text-foreground hover:text-primary hover:underline"
        >
          {p.prenom} {p.nom}
        </Link>
      ) : (
        'Auteur non rattaché'
      )}
      {a.groupeSource && <> ({a.groupeSource})</>}
    </span>
  );
}

function LigneQuestion({ q }: { q: QuestionListee & { auteur?: AuteurQuestion } }) {
  const [ouverte, setOuverte] = useState(false);
  const titre = q.titre ?? q.rubrique ?? referenceQuestion(q);
  return (
    <li className="overflow-hidden rounded-lg border bg-card">
      <button
        type="button"
        onClick={() => setOuverte((o) => !o)}
        aria-expanded={ouverte}
        className="flex w-full items-start justify-between gap-3 p-4 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="rounded bg-muted px-2 py-0.5 text-foreground/80">{LIBELLES_NATURE_QUESTION[q.nature].singulier}</span>
            <span>{referenceQuestion(q)}</span>
            <span>· {q.chambre === 'senat' ? 'Sénat' : 'Assemblée'}</span>
            <span>· publiée le {dateLongue(q.dateDepot)}</span>
          </div>
          <h3 className="mt-2 font-medium leading-snug">{titre}</h3>
          {q.rubrique && q.titre && <p className="mt-0.5 text-xs text-muted-foreground first-letter:uppercase">{q.rubrique}</p>}
        </div>
        <ChevronDown
          className={`mt-0.5 h-5 w-5 flex-shrink-0 text-muted-foreground transition-transform ${ouverte ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 pb-4 text-xs text-muted-foreground">
        <PastilleStatut statut={q.statut} />
        {q.auteur && <Auteur a={q.auteur} />}
        {q.ministere && <span>{q.ministere}</span>}
        {q.ministreDeduit && (
          <span title="Le Sénat ne nomme pas ce ministre : CLAIR le déduit du thème de la réponse et de la date">
            Ministre déduit
          </span>
        )}
        <Sort q={q} />
        {q.signalee && (
          <span className="inline-flex items-center gap-1" title="Signalée par un président de groupe : réponse attendue sous dix jours">
            <BellRing className="h-3 w-3" aria-hidden="true" />
            Signalée
          </span>
        )}
        {q.urlSource && (
          <a
            href={q.urlSource}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto inline-flex items-center gap-1 hover:text-foreground"
          >
            Source
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
      </div>
      {ouverte && (
        <div className="border-t px-4 py-3">
          <DetailQuestion uid={q.uid} />
        </div>
      )}
    </li>
  );
}

/** Le filtre de sort : un statut, ou « en attente depuis plus de deux mois » (questions reçues). */
type FiltreSort = StatutQuestion | '' | 'hors_delai';

/**
 * Une liste paginée de questions, de la plus récente à la plus ancienne,
 * chacune dépliable sur son texte et sa réponse. Commune aux questions posées
 * (onglet d'une fiche) et aux questions reçues (ministre).
 */
export function ListeQuestions({
  chemin,
  params,
  cle,
  parNatureInitial,
  natureInitiale,
  filtreChambre = false,
  sortInitial = '',
  avecHorsDelai = false,
  note,
}: {
  /** La route de l'API (`/deputes/:slug/questions`, `/questions`). */
  chemin: string;
  /** Les paramètres fixes de la route (`{ membre }`). */
  params?: Record<string, string>;
  cle: readonly unknown[];
  parNatureInitial?: Record<NatureQuestion, number>;
  natureInitiale?: NatureQuestion;
  /** Filtre de chambre : pour une personne passée par les deux. */
  filtreChambre?: boolean;
  sortInitial?: FiltreSort;
  /** Proposer « En attente depuis plus de deux mois » (questions reçues). */
  avecHorsDelai?: boolean;
  note?: ReactNode;
}) {
  const [nature, setNature] = useState<NatureQuestion | ''>(natureInitiale ?? '');
  const [sort, setSort] = useState<FiltreSort>(sortInitial);
  const [chambreFiltre, setChambreFiltre] = useState<ChambreFiltre>('');

  const { data, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: [...cle, nature, sort, chambreFiltre],
    queryFn: ({ pageParam = 1 }) =>
      api
        .get<PageQuestions<QuestionListee & { auteur?: AuteurQuestion }>>(chemin, {
          params: {
            ...params,
            page: pageParam,
            limit: TAILLE_PAGE,
            ...(nature && { nature }),
            ...(sort === 'hors_delai' ? { horsDelai: 'true' } : sort && { statut: sort }),
            ...paramChambre(chambreFiltre),
          },
        })
        .then((res) => res.data),
    getNextPageParam: (derniere) => (derniere.meta?.hasNext ? derniere.meta.page + 1 : undefined),
    initialPageParam: 1,
  });

  const { loadMoreRef } = useInfiniteScroll({ hasNextPage: !!hasNextPage, isFetchingNextPage, fetchNextPage });

  const questions = data?.pages.flatMap((p) => p.data) ?? [];
  const parNature = data?.pages[0]?.parNature ?? parNatureInitial;
  const total = parNature ? NATURES_QUESTION.reduce((n, k) => n + (parNature[k] ?? 0), 0) : null;
  const natures = NATURES_QUESTION.filter((k) => !parNature || (parNature[k] ?? 0) > 0);
  const filtres = data?.pages[0]?.meta.total;
  const optionsSort: { value: FiltreSort; label: string }[] = [{ value: '', label: 'Tous les sorts' }];
  for (const s of STATUTS_FILTRE) {
    optionsSort.push({ value: s, label: LIBELLES_STATUT_QUESTION[s] });
    if (s === 'en_attente' && avecHorsDelai) optionsSort.push({ value: 'hors_delai', label: 'En attente depuis plus de deux mois' });
  }

  return (
    <div className="space-y-4">
      {/* Les natures en pastilles, sur la ligne des filtres : c'est le premier
          choix. Elles restent visibles sur un téléphone, à côté du bouton
          « Filtres », et y défilent si elles débordent. */}
      <FilterBar
        className=""
        search={
          natures.length > 1 ? (
            <div className="flex gap-2 overflow-x-auto scrollbar-none" role="group" aria-label="Nature des questions">
              {(['', ...natures] as const).map((k) => {
                const actif = nature === k;
                const compte = k === '' ? total : parNature?.[k];
                return (
                  <button
                    key={k || 'toutes'}
                    type="button"
                    onClick={() => setNature(k)}
                    aria-pressed={actif}
                    className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm transition-colors ${
                      actif ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {k === '' ? 'Toutes' : LIBELLES_NATURE_QUESTION[k].onglet}
                    {compte !== null && compte !== undefined && <span className="ml-1.5 text-xs">{compte.toLocaleString('fr-FR')}</span>}
                  </button>
                );
              })}
            </div>
          ) : undefined
        }
        activeFilterCount={(sort ? 1 : 0) + (chambreFiltre ? 1 : 0)}
        onClear={() => {
          setSort('');
          setChambreFiltre('');
        }}
      >
        <FiltreSelect
          value={sort}
          onChange={setSort}
          ariaLabel="Filtrer par sort de la question"
          largeur="md:w-[260px]"
          options={optionsSort}
        />
        {filtreChambre && <FiltreChambre value={chambreFiltre} onChange={setChambreFiltre} />}
      </FilterBar>

      {isLoading ? (
        <ul className="space-y-3">
          {[...Array(3)].map((_, i) => (
            <li key={i} className="animate-pulse rounded-lg border p-4">
              <div className="h-3 w-1/3 rounded bg-muted" />
              <div className="mt-3 h-4 w-3/4 rounded bg-muted" />
              <div className="mt-3 h-3 w-1/2 rounded bg-muted" />
            </li>
          ))}
        </ul>
      ) : error ? (
        <p className="py-8 text-center text-muted-foreground">Les questions n’ont pas pu être chargées.</p>
      ) : questions.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">Aucune question avec ces filtres.</p>
      ) : (
        <>
          {(sort || chambreFiltre) && filtres !== undefined && (
            <p className="text-sm text-muted-foreground">
              {filtres.toLocaleString('fr-FR')} question{filtres > 1 ? 's' : ''}
            </p>
          )}
          <ul className="space-y-3">
            {questions.map((q) => (
              <LigneQuestion key={q.uid} q={q} />
            ))}
          </ul>
          <div ref={loadMoreRef} className="h-4" />
          {isFetchingNextPage && (
            <div className="flex justify-center py-4">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
        </>
      )}

      {note}
    </div>
  );
}

/**
 * L'onglet « Questions » d'une fiche : les questions écrites, orales sans
 * débat et au Gouvernement déposées par le parlementaire.
 */
export function QuestionsFiche({
  slug,
  chambre,
  parcours,
  parNatureInitial,
}: {
  slug: string;
  chambre: 'assemblee' | 'senat';
  parcours?: ParcoursFiche;
  /** Les comptes de la fiche (`stats.questionsParNature`), pour les pastilles avant la première page. */
  parNatureInitial?: Record<NatureQuestion, number>;
}) {
  const apiPrefix = chambre === 'senat' ? 'senateurs' : 'deputes';
  return (
    <ListeQuestions
      chemin={`/${apiPrefix}/${slug}/questions`}
      cle={['parlementaire-questions', slug, chambre]}
      parNatureInitial={parNatureInitial}
      filtreChambre={!!parcours?.deuxChambres}
      note={
        <p className="text-xs text-muted-foreground">
          Questions publiées au Journal officiel depuis la XIVe législature (juin 2012) à l’Assemblée et depuis 1978 au Sénat (avant juin 2017, le texte se lit sur le site de chaque chambre). Le délai de
          réponse va de la publication de la question à celle de la réponse ; le règlement des deux chambres donne un mois au ministre,
          renouvelable une fois.{' '}
          <Link href="/methodologie#questions" className="underline hover:text-foreground">
            Méthodologie
          </Link>
        </p>
      }
    />
  );
}
