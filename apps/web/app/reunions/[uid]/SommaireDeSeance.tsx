'use client';

// =============================================================================
// Le sommaire d'une séance : ce qu'elle a examiné, ce qu'elle a voté
// =============================================================================
//
// POURQUOI. Une séance publique n'a pas d'ordre du jour en base — la colonne
// est vide sur les 926 séances de l'Assemblée. Il est dans le compte rendu,
// dispersé au fil de 1 600 prises de parole : la présidence annonce un point au
// micro, et le suivant arrive deux cents paragraphes plus loin. Sans index, la
// page ouvre sur un mur de texte qui ne dit ni ce que la journée a traité, ni
// ce qu'elle a voté.
//
// CE QUE ÇA DONNE. Un point par annonce, dans l'ordre, dépliable sur ses votes.
// Le débat complet reste dessous, inchangé : le sommaire y mène, il ne le
// remplace pas.
//
// AU SÉNAT, C'EST L'INVERSE. Son compte rendu ne porte pas ces annonces, et
// aucune de ses prises de parole ne nomme le texte discuté. Ce qu'on sait de sa
// journée vient des scrutins : le sommaire s'y réduit donc aux textes mis aux
// voix — ce qui est déjà tout ce que la carte de l'agenda montrait.

import { useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { scrutinHref } from '@/lib/scrutin-url';
import { formatDossierTitre } from '@/lib/dossiers';
import { LibelleCourtDuVote } from '@/components/scrutins/LibelleCourtDuVote';
import type { ScrutinDeSeance } from './DebatDeReunion';

/** Au-delà, le sommaire reste replié : voir `toutOuvert`. */
const VOTES_OUVERTS_D_OFFICE = 12;

export interface DossierDuSommaire {
  id: string;
  uid: string;
  titre: string;
  procedureLibelle: string | null;
}

export interface EntreeDuSommaire {
  cle: string;
  source: 'annonce' | 'dossier' | 'autres';
  titre: string;
  ordre: number | null;
  dossiers: DossierDuSommaire[];
  /** Le nombre de prises de parole du passage, ou `null` quand on l'ignore. */
  nbPrises: number | null;
  scrutins: ScrutinDeSeance[];
}

export function SommaireDeSeance({
  entrees,
  votesDuJour,
  onAllerAuDebat,
}: {
  entrees: EntreeDuSommaire[];
  /** Le Sénat ne rattache ses scrutins qu'à une journée, pas à une séance. */
  votesDuJour: boolean;
  /** Dérouler le débat jusqu'au rang d'ouverture d'un point. */
  onAllerAuDebat?: (rang: number) => void;
}) {
  if (entrees.length === 0) return null;

  // Le titre dit d'où vient le découpage. Annoncé par la présidence, c'est
  // l'ordre du jour de la séance ; reconstitué texte par texte, ce n'en est
  // pas un et on ne le présente pas comme tel.
  const annonce = entrees.some((entree) => entree.source === 'annonce');

  // PEU DE VOTES, TOUT OUVERT. La journée du Sénat qui a valu le retour
  // « retrouver plus vite qui a voté » comptait neuf scrutins sur deux textes,
  // repliés derrière deux clics. Jusqu'à une douzaine, la liste tient sur un
  // écran : on la montre. Au-delà (une séance budgétaire en compte quarante),
  // le sommaire reste un index qu'on déplie.
  const nbVotes = entrees.reduce((n, entree) => n + entree.scrutins.length, 0);
  const toutOuvert = nbVotes > 0 && nbVotes <= VOTES_OUVERTS_D_OFFICE;

  return (
    <section className="mb-8">
      <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {annonce ? 'Ordre du jour' : 'Textes examinés'}
      </h2>
      <p className="mb-3 text-xs text-muted-foreground">
        {annonce
          ? `Les points tels que la présidence les a appelés en séance.${
              toutOuvert ? '' : ' Dépliez-en un pour voir ce qui y a été voté.'
            }`
          : `Les textes mis aux voix ce jour-là${toutOuvert ? ', et leurs votes.' : '. Dépliez-en un pour voir ses votes.'}`}
        {votesDuJour && (
          <>
            {' '}
            Le compte rendu ne nomme pas la séance à laquelle chaque scrutin se rattache : ceux-ci
            sont les votes de la journée.
          </>
        )}
      </p>

      <div className="divide-y rounded-lg border bg-card">
        {entrees.map((entree) => (
          <PointDuSommaire
            key={entree.cle}
            entree={entree}
            ouvertParDefaut={toutOuvert && entree.scrutins.length > 0}
            onAllerAuDebat={onAllerAuDebat}
          />
        ))}
      </div>
    </section>
  );
}

function PointDuSommaire({
  entree,
  ouvertParDefaut,
  onAllerAuDebat,
}: {
  entree: EntreeDuSommaire;
  ouvertParDefaut: boolean;
  onAllerAuDebat?: (rang: number) => void;
}) {
  const [ouvert, setOuvert] = useState(ouvertParDefaut);
  const depliable = entree.scrutins.length > 0 || entree.dossiers.length > 0;

  const titre =
    entree.source === 'dossier' && entree.dossiers[0]
      ? formatDossierTitre(entree.dossiers[0].titre, entree.dossiers[0].procedureLibelle)
      : entree.titre;

  const libelle = <span className="min-w-0 flex-1 text-sm">{titre}</span>;

  // Les annexes se rendent EN DEHORS du bouton de dépliage. Le compte des
  // prises est lui-même actionnable, et un élément interactif imbriqué dans un
  // <button> est du HTML invalide : les lecteurs d'écran annoncent un bouton
  // dans un bouton, et le parcours clavier ne sait plus lequel il active.
  //
  // SUR MOBILE, SOUS LE TITRE. À côté de lui, « 39 votes » et « 552 prises de
  // parole » ne lui laissaient que deux mots par ligne sur 390 px.
  const annexes = (
    <span className="flex shrink-0 items-center gap-2 max-sm:basis-full max-sm:pl-7">
      {entree.scrutins.length > 0 && (
        <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-xs font-medium text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/30 dark:text-indigo-300">
          {entree.scrutins.length} vote{entree.scrutins.length > 1 ? 's' : ''}
        </span>
      )}
      {/* Le compte des prises mène au passage lui-même : c'est la question
          qu'on se pose en lisant un point de l'ordre du jour — « montre-moi
          ce qui s'y est dit ». Cliquable seulement quand on sait où aller. */}
      {entree.nbPrises !== null && entree.nbPrises > 0 && (
        entree.ordre !== null && onAllerAuDebat ? (
          <button
            type="button"
            onClick={() => onAllerAuDebat(entree.ordre!)}
            className="whitespace-nowrap rounded text-xs tabular-nums text-primary underline-offset-2 transition-colors hover:underline"
          >
            {entree.nbPrises} prise{entree.nbPrises > 1 ? 's' : ''} de parole
          </button>
        ) : (
          <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
            {entree.nbPrises} prise{entree.nbPrises > 1 ? 's' : ''} de parole
          </span>
        )
      )}
    </span>
  );

  if (!depliable) {
    return (
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5 px-4 py-2.5 sm:flex-nowrap">
        {/* La place du chevron, laissée vide : sans elle, un point sans vote
            démarrerait 28 px à gauche de ses voisins. */}
        <span className="h-4 w-4 shrink-0" aria-hidden />
        {libelle}
        {annexes}
      </div>
    );
  }

  return (
    <div>
      {/* Le survol vit sur la rangée, le clic sur le seul bouton de dépliage :
          la ligne réagit comme avant, sans rien imbriquer. */}
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5 px-4 py-2.5 transition-colors hover:bg-muted/50 sm:flex-nowrap">
        <button
          type="button"
          onClick={() => setOuvert((etat) => !etat)}
          aria-expanded={ouvert}
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
        >
          {ouvert ? (
            <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          )}
          {libelle}
        </button>
        {annexes}
      </div>

      {ouvert && (
        <div className="space-y-2 border-t bg-muted/20 px-4 py-3 sm:pl-11">
          {/* Le texte d'abord : un point de l'ordre du jour ne le nomme pas
              toujours, et c'est lui qui mène au dossier complet. */}
          {entree.dossiers.length > 0 && entree.source !== 'dossier' && (
            <ul className="space-y-1">
              {entree.dossiers.map((dossier) => (
                <li key={dossier.id}>
                  <Link
                    href={`/dossiers/${dossier.uid}`}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    {formatDossierTitre(dossier.titre, dossier.procedureLibelle)}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {entree.source === 'dossier' && entree.dossiers[0] && (
            <Link
              href={`/dossiers/${entree.dossiers[0].uid}`}
              className="block text-xs font-medium text-primary hover:underline"
            >
              Voir le dossier législatif
            </Link>
          )}

          {entree.scrutins.length > 0 && (
            <div>
              {entree.scrutins.map((scrutin) => (
                <LigneDeVote key={scrutin.id} scrutin={scrutin} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Un vote du sommaire, dans la forme de la carte d'agenda : verdict, objet,
 * et les voix pour et contre — « adopté par 84 voix contre 79 » et « adopté par
 * 400 voix contre 12 » ne racontent pas la même séance.
 *
 * LISIBLE D'UN COUP D'ŒIL. Le titre entier, coupé à une ligne, ne montrait que
 * « sur les amendements identiques n° I-200, présenté par M. … » : le libellé
 * court dit quel amendement, de qui, sur quel article, et passe à la ligne au
 * lieu d'être tronqué. Les voix sont écrites en toutes lettres (« 98 pour · 212
 * contre ») : « 98 / 212 » ne disait pas lequel des deux était le pour.
 *
 * SUR MOBILE, verdict et voix sur une ligne, le libellé dessous : à côté du
 * badge et du décompte, il ne restait au libellé qu'un tiers de la largeur.
 */
export function LigneDeVote({ scrutin }: { scrutin: ScrutinDeSeance }) {
  const adopte = scrutin.sort === 'adopte';
  return (
    <Link
      href={scrutinHref(scrutin)}
      title={scrutin.titre}
      className="-mx-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded px-2 py-2 transition-colors hover:bg-muted/60 sm:flex-nowrap sm:items-start sm:py-1.5"
    >
      <span
        // Largeur fixe : « Adopté » et « Rejeté » n'ont pas la même, et les
        // libellés partaient de deux colonnes différentes.
        className={`shrink-0 rounded px-1.5 text-center sm:w-[3.75rem] py-0.5 text-xs font-medium ${
          adopte ? 'badge-adopte' : 'badge-rejete'
        }`}
      >
        {adopte ? 'Adopté' : 'Rejeté'}
      </span>
      <span className="order-last min-w-0 basis-full text-sm sm:order-none sm:flex-1 sm:basis-auto">
        <LibelleCourtDuVote titre={scrutin.titre} />
      </span>
      <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground sm:pt-0.5">
        {voixDuVote(scrutin)}
      </span>
    </Link>
  );
}

/**
 * « 98 pour · 212 contre ». Une motion de censure ne compte que les voix pour :
 * « 142 pour · 0 contre » y laisserait croire à un vote unanime.
 */
function voixDuVote(scrutin: ScrutinDeSeance): string {
  if (/^(?:sur )?la motion de censure\b/i.test(scrutin.titre.trim())) {
    return `${scrutin.nombrePour} voix pour`;
  }
  return `${scrutin.nombrePour} pour · ${scrutin.nombreContre} contre`;
}
