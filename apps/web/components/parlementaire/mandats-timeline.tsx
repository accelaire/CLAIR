import Link from 'next/link';
import { ScrollText } from 'lucide-react';
import { legislatureLabel, mandatureLabel, sessionForDate } from '@/lib/periodes';
import { mandatDeChaqueFonction } from '@/lib/fonctions-par-mandat';
import { regrouperPostes, type FonctionGouvernementale } from '@/lib/gouvernements';
import { EntreeParcours } from '@/components/gouvernements/parcours';
import { FonctionsMandat, type FonctionItem } from './fonctions-mandat';
import { BilanPosteLigne } from './bilan-poste';
import { fonctionEtLieu, type MandatLocal } from '@/lib/mandats-locaux';
import { anneeDuFait, datesDuFait, type FaitParcours, type Parcours } from '@/lib/parcours';

export interface MandatParlementaireItem {
  /** Chambre du MANDAT, qui peut différer de celle de la fiche (député élu sénateur). */
  chambre?: string;
  legislature: number | null;
  mandature: number | null;
  dateDebut: string;
  dateFin: string | null;
  groupe: { slug: string; nom: string; couleur: string | null; legislature: number | null } | null;
  circonscription: { nom: string; departement: string; numero: number } | null;
}

type Chambre = 'assemblee' | 'senat';

function chambreDuMandat(m: MandatParlementaireItem, chambreFiche: Chambre): Chambre {
  return m.chambre === 'assemblee' || m.chambre === 'senat' ? m.chambre : chambreFiche;
}

function fonction(chambre: Chambre, sexe: string | null | undefined): string {
  const f = sexe === 'F';
  if (chambre === 'assemblee') return f ? 'Députée' : 'Député';
  return f ? 'Sénatrice' : 'Sénateur';
}

function periodeLabel(m: MandatParlementaireItem, chambre: Chambre): string {
  if (chambre === 'assemblee' && m.legislature != null) {
    return legislatureLabel(m.legislature);
  }
  if (m.mandature != null) {
    return mandatureLabel(m.mandature);
  }
  return 'Mandat';
}

function moisAnnee(date: string): string {
  return new Date(date).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' });
}

/**
 * Un mandat local, entrée de la frise au même rang qu'un mandat parlementaire.
 * Le répertoire ne donne que ceux en cours, avec le début de la période : un
 * maire réélu y repart de la dernière élection, comme un député à chaque législature.
 */
function EntreeMandatLocal({ mandat }: { mandat: MandatLocal }) {
  const { fonction, lieu } = fonctionEtLieu(mandat.libelle);
  return (
    <li className="relative">
      <span className="absolute -left-[1.85rem] top-1.5 h-3 w-3 rounded-full border-2 border-muted-foreground bg-background ring-2 ring-background" aria-hidden />
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="font-medium">{fonction}</span>
        <span className="text-xs text-muted-foreground">
          {mandat.debutMandat ? `${moisAnnee(mandat.debutMandat)} → en cours` : 'en cours'}
        </span>
      </div>
      {lieu && <p className="mt-1 text-sm text-muted-foreground">{lieu}</p>}
    </li>
  );
}

/**
 * Un fait de l'article Wikipédia (études, métier, engagement, ancien mandat local) :
 * plus discret qu'un mandat, qui vient d'une base officielle.
 */
function EntreeFait({ fait, serre }: { fait: FaitParcours; /** Suit un autre fait : pas l'écart d'un mandat à l'autre. */ serre: boolean }) {
  const dates = datesDuFait(fait)?.replace('-', ' → ');
  return (
    <li className={`relative ${serre ? '!mt-2' : ''}`}>
      <span className="absolute -left-[1.72rem] top-1.5 h-2 w-2 rounded-full bg-muted-foreground/50 ring-2 ring-background" aria-hidden />
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
        <span>{fait.texte}</span>
        {dates && <span className="text-xs text-muted-foreground">{dates}</span>}
      </div>
    </li>
  );
}

/**
 * Bloc « Parcours » : la frise des mandats parlementaires (une période par
 * législature AN / mandature Sénat, avec le groupe et la circonscription de
 * l'époque) sert de colonne vertébrale, et chaque fonction (commission, groupe
 * d'études, mission…) s'y range sous le mandat de sa chambre qui la recouvre
 * (`lib/fonctions-par-mandat`). Les postes au gouvernement et les mandats locaux
 * y sont des entrées à part entière, et les faits de l'article Wikipédia
 * (`parcours`) s'y intercalent à leur année ; ceux sans année la terminent.
 *
 * Dégrade proprement : sans frise, on rend les fonctions telles quelles.
 */
export function ParcoursBlock({
  mandats: mandatsRecus,
  chambre,
  sexe,
  fonctions = [],
  fonctionsGouvernementales = [],
  mandatsLocaux = [],
  parcours,
}: {
  mandats: MandatParlementaireItem[];
  /** Chambre de la fiche : celle des mandats qui ne disent pas la leur. */
  chambre: Chambre;
  sexe?: string | null;
  fonctions?: FonctionItem[];
  /** Postes ministériels et présidence : entrées de la frise, pas fonctions d'un mandat. */
  fonctionsGouvernementales?: FonctionGouvernementale[];
  /** Mandats locaux en cours : entrées de la frise eux aussi. */
  mandatsLocaux?: readonly MandatLocal[];
  parcours?: Parcours | null;
}) {
  const faits = parcours?.faits ?? [];
  const faitsSansDate = faits.filter((f) => anneeDuFait(f) === null);
  // Du plus récent au plus ancien. L'API trie par législature puis par
  // mandature : dans une frise qui mêle les deux chambres, cet ordre les
  // regrouperait au lieu de suivre le temps.
  const mandats = [...mandatsRecus].sort((a, b) => b.dateDebut.localeCompare(a.dateDebut));
  // Une frise des deux chambres, ou qui a d'autres entrées, nomme la fonction de
  // chaque période : sans cela, « XVe législature » et « Mandature 2020 » (ou
  // « Maire de Nice ») se suivent sans dire que l'une est un mandat de député.
  const nommerLaFonction = mandatsLocaux.length > 0 || faits.length > 0 || new Set(mandats.map((m) => chambreDuMandat(m, chambre))).size > 1;

  const entete = (
    <div className="flex items-center gap-2 mb-4">
      <ScrollText className="h-5 w-5 text-blue-500" />
      <h2 className="text-xl font-semibold">Parcours</h2>
    </div>
  );

  // Pas de frise exploitable → on garde le rendu simple des fonctions.
  if (mandats.length === 0 && fonctionsGouvernementales.length === 0 && mandatsLocaux.length === 0 && faits.length === 0) {
    return (
      <div>
        {entete}
        <FonctionsMandat fonctions={fonctions} enCours />
      </div>
    );
  }

  const rattachement = mandatDeChaqueFonction(mandats, fonctions, chambre);
  const fonctionsDe = (i: number) => fonctions.filter((_, j) => rattachement[j] === i);
  // Sans mandat parlementaire à qui les rattacher, les fonctions suivent la frise.
  const fonctionsSansMandat = fonctions.filter((_, j) => rattachement[j] === null);

  // Tout dans une seule frise, du plus récent au plus ancien. Les dates des mandats sont des horodatages ISO, les
  // autres des dates civiles : la comparaison de chaînes reste juste.
  // Les postes reconduits d'un gouvernement à l'autre font une seule entrée.
  const entrees = [
    ...mandats.map((m, i) => ({ type: 'mandat' as const, debut: m.dateDebut, m, i })),
    ...regrouperPostes(fonctionsGouvernementales).map((g) => ({ type: 'gouvernement' as const, debut: g.dateDebut, g })),
    // Sans date connue, un mandat local est quand même en cours : en tête.
    ...mandatsLocaux.map((l) => ({ type: 'local' as const, debut: l.debutMandat ?? '9999', l })),
    // « 2014 » se classe après « 2014-03-30 » : à année égale, le mandat d'abord.
    ...faits.filter((f) => anneeDuFait(f) !== null).map((f) => ({ type: 'fait' as const, debut: String(anneeDuFait(f)), f })),
  ].sort((a, b) => b.debut.localeCompare(a.debut));

  return (
    <div>
      {entete}

      <ol className="relative space-y-5 border-l-2 border-muted pl-6">
        {entrees.map((e, rang) => {
          if (e.type === 'gouvernement') {
            // Un député nommé ministre cède son siège : le poste est une entrée de
            // la frise au même rang qu'un mandat, pas une fonction exercée pendant lui.
            return (
              <EntreeParcours key={e.g.postes[0]!.uid} entree={e.g}>
                <BilanPosteLigne entree={e.g} />
              </EntreeParcours>
            );
          }
          if (e.type === 'local') return <EntreeMandatLocal key={e.l.id} mandat={e.l} />;
          if (e.type === 'fait') return <EntreeFait key={`${e.f.texte}-${e.debut}`} fait={e.f} serre={entrees[rang - 1]?.type === 'fait'} />;
          const { m, i } = e;
          const couleur = m.groupe?.couleur || '#888';
          const enCours = !m.dateFin;
          const chambreMandat = chambreDuMandat(m, chambre);
          const groupeBase = chambreMandat === 'senat' ? '/groupes/senat' : '/groupes/assemblee';
          // Le lien groupe porte la période de CE mandat, pour atterrir sur la
          // composition d'époque et non sur celle d'aujourd'hui.
          //  - AN : la législature du mandat (la cohorte EST la période).
          //  - Sénat : une mandature couvre ~6 sessions ; on vise la session de DÉBUT
          //    du mandat (le groupe tel qu'à l'entrée). Le mandat en cours reste sans
          //    paramètre = page live (session courante).
          const groupeHref = m.groupe
            ? chambreMandat === 'assemblee'
              ? `${groupeBase}/${m.groupe.slug}${m.legislature != null ? `?legislature=${m.legislature}` : ''}`
              : `${groupeBase}/${m.groupe.slug}${enCours ? '' : `?session=${sessionForDate(new Date(m.dateDebut))}`}`
            : null;
          return (
            <li key={`${m.legislature ?? m.mandature ?? 'm'}-${i}`} className="relative">
              {/* Pastille sur le rail, couleur du groupe de la période */}
              <span
                className={`absolute -left-[1.85rem] top-1.5 h-3 w-3 rounded-full ring-2 ring-background ${
                  enCours ? '' : 'opacity-60'
                }`}
                style={{ backgroundColor: couleur }}
              />

              <div className={enCours ? '' : 'opacity-75'}>
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-medium">
                    {nommerLaFonction && `${fonction(chambreMandat, sexe)} · `}
                    {periodeLabel(m, chambreMandat)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {moisAnnee(m.dateDebut)} → {enCours ? 'en cours' : moisAnnee(m.dateFin!)}
                  </span>
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  {m.groupe && (
                    <Link
                      href={groupeHref!}
                      className="inline-flex items-center gap-1.5 hover:text-foreground hover:underline"
                    >
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: couleur }} />
                      {m.groupe.nom}
                    </Link>
                  )}
                  {m.circonscription && (
                    <span>
                      {m.circonscription.nom} ({m.circonscription.departement})
                    </span>
                  )}
                </div>
              </div>

              <FonctionsMandat fonctions={fonctionsDe(i)} enCours={enCours} />
            </li>
          );
        })}
        {faitsSansDate.length > 0 && (
          <li className="text-xs text-muted-foreground">Sans date connue</li>
        )}
        {faitsSansDate.map((f) => (
          <EntreeFait key={f.texte} fait={f} serre />
        ))}
      </ol>
      {fonctionsSansMandat.length > 0 && <FonctionsMandat fonctions={fonctionsSansMandat} enCours />}
      {parcours && faits.length > 0 && (
        <p className="mt-4 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          <span className="h-2 w-2 rounded-full bg-muted-foreground/50" aria-hidden />
          <span>
            Relevé par IA dans{' '}
            <a href={parcours.source.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
              son article Wikipédia
            </a>{' '}
            et vérifié dans l’article.{' '}
            <Link href="/methodologie#enrichissement-ia" className="underline hover:text-foreground">
              Méthodologie
            </Link>
          </span>
        </p>
      )}
    </div>
  );
}
