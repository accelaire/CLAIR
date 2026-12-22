'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Video,
  FileText,
  ExternalLink,
  Vote,
} from 'lucide-react';
import { libelleDeSeance } from '@/lib/debats';
import { urlDuCompteRendu } from '@/lib/compte-rendu-url';
import { pointsDeLOrdreDuJour } from '@/lib/ordre-du-jour';
import { scrutinHref } from '@/lib/scrutin-url';
import { voteDOrigine } from '@/lib/seance-url';
import { useOngletAncre } from '@/lib/use-onglet-ancre';
import { BarreDOnglets, PanneauDOnglet } from '@/components/gouvernements/onglets';
import { DebatDeReunion, type ScrutinDeSeance } from './DebatDeReunion';
import { SommaireDeSeance, type EntreeDuSommaire } from './SommaireDeSeance';
import { VotesDUnElu } from './VotesDUnElu';

export interface ReunionDetail {
  id: string;
  uid: string;
  type: string;
  dateDebut: string;
  dateFin: string | null;
  lieu: string | null;
  etat: string | null;
  odjResume: string | null;
  odjComplet: string | null;
  captationVideo: boolean;
  urlVideo: string | null;
  compteRenduRef: string | null;
  /**
   * Le compte rendu de la chambre lu sur les prises de parole, quand l'agenda
   * n'en donne pas la référence. Optionnel : absent d'une réponse servie d'un
   * cache antérieur.
   */
  compteRenduUrl?: string | null;
  commission: {
    id: string;
    slug: string;
    nom: string;
    nomCourt: string | null;
    chambre: string;
    type: string;
  } | null;
  participants: Array<{
    presence: string | null;
    parlementaire: {
      id: string;
      slug: string;
      nom: string;
      prenom: string;
      photoUrl: string | null;
      chambre: string;
      groupe: { nom: string; couleur: string | null; slug: string } | null;
    };
  }>;
  /** Nombre de prises de parole ; le débat lui-même se charge page par page. */
  /**
   * Comme `sommaire` et `scrutins` : une réponse servie d'un cache antérieur
   * peut ne pas porter le champ, et l'heure de TTL qui suit un déploiement
   * affichait alors « undefined prise de parole », débat jamais chargé.
   */
  nbInterventions?: number;
  /** Les votes de la séance, vides pour une commission. */
  scrutins?: ScrutinDeSeance[];
  /** L'index de la séance : ses points, leurs textes, leurs votes. */
  sommaire?: EntreeDuSommaire[];
  /** Vrai quand les votes affichés sont ceux de la journée, faute de mieux. */
  votesDuJour?: boolean;
  /** La page de la journée, quand cette séance n'en est qu'une des tenues. */
  seanceCanonique?: string | null;
  avisCommission: Array<{
    id: string;
    numero: string;
    position: string;
    sens: string;
    place: string | null;
    auteur: string | null;
    groupe: string | null;
    ordre: number;
    amendement: { id: string; numero: string; sort: string | null; dossierId: string | null } | null;
  }>;
}

/** Couleurs du sens d'un avis. `autre` couvre les retraits et les irrecevabilités. */
const COULEUR_DU_SENS: Record<string, string> = {
  favorable:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800',
  defavorable:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/30 dark:text-rose-400 dark:border-rose-800',
  autre: 'bg-muted text-muted-foreground border-border',
};

export default function PageClient({ reunion }: { reunion: ReunionDetail }) {
  const router = useRouter();
  // Le rang jusqu'où le débat doit dérouler, posé par un clic sur le sommaire.
  // Un compteur l'accompagne : recliquer le même point doit refaire défiler.
  const [cible, setCible] = useState<{ rang: number; clic: number } | null>(null);
  // L'élu choisi dans le sommaire : le débat surligne ses prises.
  const [eluSuivi, setEluSuivi] = useState<{ slug: string; nom: string } | null>(null);
  const chambre = reunion.commission?.chambre === 'senat' ? 'senat' : 'assemblee';
  const chambreLabel = chambre === 'senat' ? 'Sénat' : 'Assemblée nationale';
  const crUrl = urlDuCompteRendu(reunion.compteRenduRef) ?? reunion.compteRenduUrl ?? null;

  // LE VOTE D'OÙ L'ON ARRIVE. La page d'un vote mène ici avec `?vote=…&rang=…`
  // (voir `lib/seance-url.ts`) : la séance se déroule jusqu'au débat de ce
  // vote et le met en évidence. Lu après le montage, pas au rendu serveur : la
  // page reste la même en cache pour tous, d'où qu'on vienne. Le débat attend
  // cette lecture pour se charger, puisqu'elle décide de la taille des pages.
  const [arrivee, setArrivee] = useState<{ vote: string; rang: number | null } | null>(null);
  const [urlLue, setUrlLue] = useState(false);
  useEffect(() => {
    const origine = voteDOrigine(window.location.search);
    setArrivee(origine);
    if (origine?.rang != null) setCible({ rang: origine.rang, clic: 1 });
    setUrlLue(true);
  }, []);
  const scrutins = reunion.scrutins ?? [];
  const voteSuivi = arrivee ? scrutins.find((s) => s.id === arrivee.vote) ?? null : null;

  const points = pointsDeLOrdreDuJour(reunion.odjResume, reunion.odjComplet);
  // Défensif : une réponse servie d'un cache antérieur peut ne pas porter le
  // champ. Un sommaire absent vaut mieux qu'une page blanche.
  const sommaire = reunion.sommaire ?? [];
  const nbPrises = reunion.nbInterventions ?? 0;
  const aDebat = nbPrises > 0;
  const avecElu = reunion.type === 'seance' && (scrutins.length > 0 || aDebat);
  const nbAdoptes = scrutins.filter((s) => s.sort === 'adopte').length;

  // DEUX ONGLETS, COMME LA PAGE D'UN SCRUTIN. Le sommaire réunit tout ce qui
  // se lit d'un coup d'œil (ordre du jour, l'élu suivi, les votes, les avis,
  // les participants) ; le débat, des centaines de prises, a le sien. Arrivé
  // depuis un vote, on ouvre le débat : c'est lui qu'on est venu lire.
  const aSommaire =
    points.length > 0 ||
    avecElu ||
    sommaire.length > 0 ||
    reunion.avisCommission.length > 0 ||
    reunion.participants.length > 0;
  const cles = [...(aSommaire ? (['sommaire'] as const) : []), ...(aDebat ? (['debat'] as const) : [])];
  const { actif, choisir, barre } = useOngletAncre<'sommaire' | 'debat'>(
    cles,
    aDebat && (arrivee?.rang != null || !aSommaire) ? 'debat' : 'sommaire',
  );
  const allerAuDebat = (rang: number) => {
    choisir('debat');
    setCible((c) => ({ rang, clic: (c?.clic ?? 0) + 1 }));
  };

  return (
    <main className="container mx-auto max-w-6xl px-4 py-6">
      {/* Retour et fil d'Ariane, comme sur la page d'un scrutin : une réunion
          est un objet imbriqué dans sa commission, et le lecteur y arrive aussi
          bien depuis l'agenda que depuis la commission. La flèche revient d'où
          l'on vient, le fil dit où l'on est. */}
      <nav className="mb-6 flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
        <button
          onClick={() => router.back()}
          className="inline-flex flex-shrink-0 items-center justify-center rounded-lg p-1.5 transition-colors hover:bg-muted"
          aria-label="Retour"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        {/* Une séance ne relève pas des commissions : son fil mène à l'agenda,
            et on ne cite pas la pseudo-commission qui la porte en base
            (« Assemblée nationale de la 17ème législature »). */}
        {reunion.type === 'seance' ? (
          <Link href="/agenda" className="flex-shrink-0 transition-colors hover:text-foreground">
            Agenda
          </Link>
        ) : (
          <>
            <Link
              href="/commissions"
              className="flex-shrink-0 transition-colors hover:text-foreground"
            >
              Commissions
            </Link>
            {reunion.commission && (
              <>
                <span className="hidden flex-shrink-0 sm:inline">/</span>
                <Link
                  href={`/commissions/${reunion.commission.slug}`}
                  className="hidden max-w-[16rem] truncate transition-colors hover:text-foreground sm:inline md:max-w-sm"
                >
                  {reunion.commission.nom}
                </Link>
              </>
            )}
          </>
        )}
        <span className="flex-shrink-0">/</span>
        <span className="truncate font-medium text-foreground">
          {libelleDeSeance(reunion.dateDebut)}
        </span>
      </nav>

      <header className="mb-6">
        <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {chambreLabel}
        </p>
        {/* Une séance est rattachée à une pseudo-commission qui est la chambre
            elle-même — « Assemblée nationale de la 17ème législature ». La
            donner pour titre ne dit rien au lecteur : la chambre est déjà
            au-dessus, et ce qu'il regarde est une séance publique. */}
        <h1 className="text-balance text-2xl font-bold sm:text-3xl">
          {reunion.type === 'seance'
            ? 'Séance publique'
            : (reunion.commission?.nom ?? 'Réunion de commission')}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground first-letter:uppercase">
          {libelleDeSeance(reunion.dateDebut)}
        </p>
      </header>

      {/* D'où l'on vient, et le chemin du retour : arrivé depuis un vote, le
          lecteur doit pouvoir y revenir sans compter sur le bouton précédent,
          et retrouver le passage s'il a fait défiler la séance.

          EMPILÉ, PAS EN LIGNE. Titre et actions côte à côte écrasaient le
          titre en colonne d'un mot sous 420 px. Le titre d'un vote fait
          souvent trois lignes : il est coupé à deux, les actions passent
          dessous. */}
      {voteSuivi && (
        <div className="mb-6 rounded-lg border bg-card px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Vote className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
            <span>
              Vous suivez le <span className="font-semibold">vote n°{voteSuivi.numero}</span>
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                voteSuivi.sort === 'adopte' ? 'badge-adopte' : 'badge-rejete'
              }`}
            >
              {voteSuivi.sort === 'adopte' ? 'Adopté' : 'Rejeté'}
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground first-letter:uppercase">
            {voteSuivi.titre}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {arrivee?.rang != null && (
              <button
                type="button"
                onClick={() => allerAuDebat(arrivee.rang!)}
                className="font-medium text-primary hover:underline"
              >
                Aller à son débat
              </button>
            )}
            <Link href={scrutinHref(voteSuivi)} className="font-medium text-primary hover:underline">
              Revenir au vote
            </Link>
          </div>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[300px_1fr]">
        {/* Les faits de la séance, fixes à côté des onglets en grand écran,
            au-dessus en petit : le modèle des fiches gouvernement. */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-xl border bg-card p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {reunion.type === 'seance' ? 'La séance' : 'La réunion'}
            </p>
            <dl className="mt-1 divide-y">
              {reunion.lieu && <Fait libelle="Lieu">{reunion.lieu}</Fait>}
              {scrutins.length > 0 && (
                <>
                  <Fait libelle={reunion.votesDuJour ? 'Votes de la journée' : 'Votes'}>
                    <a href="#sommaire" className="hover:text-primary hover:underline">
                      {scrutins.length}
                    </a>
                  </Fait>
                  <Fait libelle="dont adoptés">{nbAdoptes}</Fait>
                </>
              )}
              {aDebat && (
                <Fait libelle="Prises de parole">
                  <a href="#debat" className="hover:text-primary hover:underline">
                    {nbPrises.toLocaleString('fr-FR')}
                  </a>
                </Fait>
              )}
              {reunion.participants.length > 0 && (
                <Fait libelle="Participants">{reunion.participants.length}</Fait>
              )}
            </dl>

            {(reunion.urlVideo || crUrl) && (
              <div className="mt-4 flex flex-wrap gap-2">
                {reunion.urlVideo && (
                  <a
                    href={reunion.urlVideo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs text-violet-700 transition-colors hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/30 dark:text-violet-400 dark:hover:bg-violet-950/50"
                  >
                    <Video className="h-3.5 w-3.5" />
                    Voir la vidéo
                  </a>
                )}
                {crUrl && (
                  <a
                    href={crUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded border bg-muted px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Compte rendu intégral
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            )}
          </div>
        </aside>

        <div className="min-w-0">
          {cles.length > 1 && (
            <BarreDOnglets
              etiquette="Contenu de la séance"
              actif={actif}
              choisir={(cle) => choisir(cle as 'sommaire' | 'debat')}
              barre={barre}
              onglets={[
                { cle: 'sommaire', libelle: 'Sommaire', compte: scrutins.length > 0 ? scrutins.length : undefined },
                { cle: 'debat', libelle: 'Débat', compte: nbPrises.toLocaleString('fr-FR') },
              ]}
            />
          )}

          {aSommaire && (
            <PanneauDOnglet cle="sommaire" actif={actif}>
              {/* L'ordre du jour déclaré, quand la source en publie un : les
                  réunions de commission et l'agenda du Sénat. C'est lui qui
                  distingue les deux à cinq séances d'une même journée au Sénat,
                  dont le compte rendu et les scrutins sont communs — on le garde
                  donc même sous un sommaire. Les séances de l'Assemblée, elles,
                  n'en ont aucun en base. */}
              {points.length > 0 && (
                <section className="mb-8">
                  <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    Ordre du jour
                  </h2>
                  <ul className="space-y-1.5 text-sm">
                    {points.map((point, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="shrink-0 opacity-50">•</span>
                        <span className="min-w-0">{point}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Qui suit un élu veut sa position sur chaque vote et ce qu'il a
                  dit, pas la liste des votants de chacun : la question du
                  retour qui a lancé ce bloc. */}
              {avecElu && (
                <VotesDUnElu
                  uid={reunion.uid}
                  chambre={chambre}
                  scrutins={scrutins}
                  avecDebat={aDebat}
                  onEluChange={setEluSuivi}
                  onLireLaPrise={allerAuDebat}
                />
              )}

              <SommaireDeSeance
                entrees={sommaire}
                votesDuJour={reunion.votesDuJour ?? false}
                onAllerAuDebat={aDebat ? allerAuDebat : undefined}
              />

              {reunion.avisCommission.length > 0 && <AvisDeLaCommission avis={reunion.avisCommission} />}

              {reunion.participants.length > 0 && <Participants participants={reunion.participants} />}
            </PanneauDOnglet>
          )}

          {aDebat && (
            <PanneauDOnglet cle="debat" actif={actif}>
              {eluSuivi && (
                <p className="mb-4 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="h-3 w-3 shrink-0 rounded bg-amber-100 dark:bg-amber-950/60" aria-hidden />
                  Les prises de parole de {eluSuivi.nom} sont surlignées.
                </p>
              )}
              <DebatDeReunion
                uid={reunion.uid}
                total={nbPrises}
                scrutins={reunion.scrutins}
                cible={cible}
                voteSuivi={voteSuivi?.id ?? null}
                eluSuivi={eluSuivi?.slug ?? null}
                pret={urlLue}
                // Arrivé sur un passage lointain, on charge par grandes tranches : la
                // 600e prise demande trois allers-retours au lieu de douze, sous un
                // plafond de soixante requêtes par minute et par visiteur.
                parPage={arrivee?.rang != null ? 200 : undefined}
              />
            </PanneauDOnglet>
          )}
        </div>
      </div>
    </main>
  );
}

/** Une ligne de la carte de la séance, comme celles d'une fiche gouvernement. */
function Fait({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-muted-foreground">{libelle}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

function AvisDeLaCommission({ avis: liste }: { avis: ReunionDetail['avisCommission'] }) {
  return (
    <section className="mb-8">
      <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Avis sur les amendements — {liste.length}
      </h2>
      <p className="mb-3 text-xs text-muted-foreground">
        Examinés en application de l&apos;article 88 du Règlement : la commission annonce ce
        qu&apos;elle recommandera en séance, sans pouvoir rejeter elle-même l&apos;amendement.
        Les libellés sont ceux du compte rendu — « Accepté » et « Avis favorable » veulent
        dire la même chose.
      </p>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">N°</th>
              <th className="px-3 py-2 font-medium">Place</th>
              <th className="px-3 py-2 font-medium">Auteur</th>
              <th className="px-3 py-2 font-medium">Groupe</th>
              <th className="px-3 py-2 font-medium">Avis</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {liste.map((avis) => (
              <tr key={avis.id}>
                <td className="whitespace-nowrap px-3 py-2 font-medium tabular-nums">
                  {avis.numero}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                  {avis.place || '—'}
                </td>
                <td className="px-3 py-2">{avis.auteur || '—'}</td>
                <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                  {avis.groupe || '—'}
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  <span
                    className={`rounded border px-1.5 py-0.5 text-xs ${
                      COULEUR_DU_SENS[avis.sens] ?? COULEUR_DU_SENS.autre
                    }`}
                  >
                    {avis.position}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Participants({ participants }: { participants: ReunionDetail['participants'] }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Participants
      </h2>
      <div className="flex flex-wrap gap-2">
        {participants.map(({ parlementaire: p }) => (
          <Link
            key={p.id}
            href={p.chambre === 'senat' ? `/senateurs/${p.slug}` : `/deputes/${p.slug}`}
            className="inline-flex items-center gap-2 rounded-full border bg-card py-1 pl-1 pr-3 text-sm transition-colors hover:bg-accent"
          >
            {p.photoUrl ? (
              <Image
                src={p.photoUrl}
                alt=""
                width={24}
                height={24}
                className="h-6 w-6 rounded-full object-cover"
              />
            ) : (
              <span className="h-6 w-6 rounded-full bg-muted" />
            )}
            <span className="whitespace-nowrap">
              {p.prenom} {p.nom}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
