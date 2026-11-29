// =============================================================================
// Une prise de parole, telle qu'on la lit sur tout le site
// =============================================================================
//
// POURQUOI UN SEUL COMPOSANT. Le débat d'un vote et celui d'une séance sont le
// même compte rendu, découpé autrement. Ils se dessinaient pourtant de deux
// façons : photos, groupe en couleur et bulles sur la page d'un vote ; lignes
// de texte nues sur celle de la séance, où l'on ne distinguait plus l'orateur
// du propos. Les deux pages passent désormais par ici.
//
// POURQUOI TROIS RENDUS. Une séance de l'Assemblée, c'est pour moitié la
// présidence qui la conduit (« La parole est à… », « Quel est l'avis de la
// commission ? ») et pour un cinquième des interruptions. Les dessiner comme le
// fond — même photo, même bulle — noyait le débat sous sa mécanique : on
// lisait sept cents blocs identiques. Chacun garde donc sa place dans le fil,
// mais à son poids :
//
// - le fond : photo, groupe, bulle ;
// - l'interruption : une réplique en retrait, en petit, comme dans la marge ;
// - la présidence : une ligne de régie, sans bulle, qu'on survole.
//
// Rien n'est masqué : « Voici le résultat du scrutin », l'annonce d'un point de
// l'ordre du jour ou un rappel à l'ordre sont dans la bouche de la présidence,
// et le compte rendu fait foi.

import type { ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Gavel, Users } from 'lucide-react';
import { ExpandableText } from '@/components/ui/expandable-text';
import { couleurDeTexteSur } from '@/lib/colors';

/** Ce qu'il faut d'une prise de parole pour la dessiner. */
export interface PriseDeParoleAffichee {
  id: string;
  type: string;
  contenu: string;
  hasMore?: boolean;
  sourceUrl: string | null;
  orateurNom: string | null;
  orateurPrenom: string | null;
  orateurQualite: string | null;
  /** Le groupe annoncé par le compte rendu, quand la personne n'est pas résolue. */
  orateurGroupe?: string | null;
  estPresidence?: boolean;
  parlementaire: {
    slug: string;
    nom: string;
    prenom: string;
    photoUrl: string | null;
    /** Absente des débats d'un vote : la chambre vient alors de l'appelant. */
    chambre?: string;
    groupe: { nom: string; couleur: string | null } | null;
  } | null;
}

/**
 * Les natures qui méritent d'être nommées dans le fil.
 *
 * « Intervention » est le cas courant et ne se signale pas ; l'interruption a
 * son propre rendu. Les libellés viennent d'ici et non de la base, qui les
 * écrit sans accent ni espace.
 */
const NATURE_SIGNALEE: Record<string, string> = {
  question: 'Question',
  reponse_gouvernement: 'Réponse du Gouvernement',
  explication_vote: 'Explication de vote',
};

/** Le nom à afficher : la fiche quand on l'a, le compte rendu sinon. */
function nomDeLOrateur(prise: PriseDeParoleAffichee): string {
  if (prise.parlementaire) return `${prise.parlementaire.prenom} ${prise.parlementaire.nom}`;
  return (
    [prise.orateurPrenom, prise.orateurNom].filter(Boolean).join(' ').trim() ||
    'Orateur non identifié'
  );
}

function ficheDeLOrateur(prise: PriseDeParoleAffichee, chambre?: string): string | null {
  const p = prise.parlementaire;
  if (!p) return null;
  return (p.chambre ?? chambre) === 'senat' ? `/senateurs/${p.slug}` : `/deputes/${p.slug}`;
}

export function PriseDeParole({
  prise,
  chambre,
  mention,
  accent = false,
  maxLines,
  nommerLaPresidence = true,
}: {
  prise: PriseDeParoleAffichee;
  /** La chambre de la page, quand la prise ne porte pas la sienne. */
  chambre?: string;
  /** Une pastille ajoutée après le nom, comme « Défense de l'amendement n° 12 ». */
  mention?: ReactNode;
  /** Met la bulle en avant : la prise qui défend l'amendement mis aux voix. */
  accent?: boolean;
  maxLines?: number;
  /**
   * Faux quand la ligne de présidence précédente nommait déjà la même
   * personne : répété à chaque « La parole est à… », le nom devenait le
   * motif le plus visible du fil.
   */
  nommerLaPresidence?: boolean;
}) {
  const nom = nomDeLOrateur(prise);
  const href = ficheDeLOrateur(prise, chambre);

  if (prise.estPresidence) {
    return (
      <LigneDePresidence prise={prise} nom={nom} href={href} nommer={nommerLaPresidence} />
    );
  }
  if (prise.type === 'interruption') {
    return <Interruption prise={prise} nom={nom} href={href} />;
  }

  const groupe = prise.parlementaire?.groupe ?? null;
  const nature = NATURE_SIGNALEE[prise.type];

  return (
    <div className="flex items-start gap-3">
      <Portrait href={href} photoUrl={prise.parlementaire?.photoUrl ?? null} taille="normale" />

      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <NomDeLOrateur nom={nom} href={href} className="font-medium" />
          <PastilleDeGroupe groupe={groupe} code={prise.orateurGroupe ?? null} />
          {nature && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
              {nature}
            </span>
          )}
          {mention}
          {/* La qualité dit à quel titre on parle — ministre, rapporteur — et
              c'est souvent ce qui donne son sens au propos. Elle peut faire
              une ligne entière (« rapporteur général de la commission des
              finances, de l'économie générale… ») : elle passe à la ligne
              plutôt que de pousser le nom hors de l'écran. */}
          {prise.orateurQualite && (
            <span className="text-xs italic text-muted-foreground first-letter:uppercase">
              {prise.orateurQualite}
            </span>
          )}
        </div>
        <div
          className={`rounded-lg p-3 ${
            accent ? 'border border-primary/20 bg-primary/5' : 'bg-muted/50'
          }`}
        >
          <ExpandableText
            text={prise.contenu}
            hasMore={prise.hasMore}
            interventionId={prise.id}
            sourceUrl={prise.sourceUrl}
            maxLines={maxLines}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Une interruption : la réplique lancée depuis les bancs.
 *
 * En retrait, sous la colonne des bulles, pour qu'elle se lise comme une
 * incise du propos qu'elle interrompt et non comme une prise de parole de
 * plus. Le texte reste entier : une interruption fait rarement deux lignes.
 */
function Interruption({
  prise,
  nom,
  href,
}: {
  prise: PriseDeParoleAffichee;
  nom: string;
  href: string | null;
}) {
  const groupe = prise.parlementaire?.groupe ?? null;
  return (
    <div className="flex items-start gap-2 pl-[52px]">
      <Portrait href={href} photoUrl={prise.parlementaire?.photoUrl ?? null} taille="petite" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <NomDeLOrateur nom={nom} href={href} className="text-xs font-medium" />
          <PastilleDeGroupe groupe={groupe} code={prise.orateurGroupe ?? null} petite />
        </div>
        <ExpandableText
          text={prise.contenu}
          hasMore={prise.hasMore}
          interventionId={prise.id}
          sourceUrl={prise.sourceUrl}
          maxLines={3}
          textClassName="text-sm italic text-muted-foreground"
        />
      </div>
    </div>
  );
}

/**
 * La présidence de séance : la mécanique qui fait avancer le débat.
 *
 * Pas de groupe : la personne qui préside parle au nom de l'Assemblée, pas de
 * son parti. Pas de bulle : ce sont des transitions, qu'on doit pouvoir
 * enjamber d'un coup d'œil pour aller au fond.
 */
function LigneDePresidence({
  prise,
  nom,
  href,
  nommer,
}: {
  prise: PriseDeParoleAffichee;
  nom: string;
  href: string | null;
  nommer: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex w-10 shrink-0 justify-center pt-0.5" aria-hidden="true">
        <Gavel className="h-3.5 w-3.5 text-muted-foreground/60" />
      </span>
      <div className="min-w-0 flex-1">
        {nommer ? (
          <p className="text-xs text-muted-foreground">
            <span className="font-medium uppercase tracking-wide">Présidence</span>
            <span className="opacity-60"> · </span>
            <NomDeLOrateur nom={nom} href={href} className="text-xs" sobre />
          </p>
        ) : (
          // Le marteau dit « présidence » à l'œil ; il faut le dire aussi à
          // qui écoute la page.
          <span className="sr-only">Présidence :</span>
        )}
        <ExpandableText
          text={prise.contenu}
          hasMore={prise.hasMore}
          interventionId={prise.id}
          sourceUrl={prise.sourceUrl}
          maxLines={3}
          textClassName="text-[13px] text-muted-foreground"
        />
      </div>
    </div>
  );
}

function Portrait({
  href,
  photoUrl,
  taille,
}: {
  href: string | null;
  photoUrl: string | null;
  taille: 'normale' | 'petite';
}) {
  const dimensions = taille === 'normale' ? 'h-10 w-10' : 'h-6 w-6';
  const icone = taille === 'normale' ? 'h-5 w-5' : 'h-3.5 w-3.5';
  const contenu = photoUrl ? (
    <Image src={photoUrl} alt="" fill sizes="40px" className="object-cover" unoptimized />
  ) : (
    <Users className={`absolute inset-0 m-auto ${icone} text-muted-foreground`} />
  );
  const classes = `relative ${dimensions} shrink-0 overflow-hidden rounded-full bg-muted`;

  // Le portrait double le lien du nom : on le retire du parcours clavier et des
  // lecteurs d'écran, qui entendraient deux fois la même destination.
  return href ? (
    <Link href={href} className={classes} tabIndex={-1} aria-hidden="true">
      {contenu}
    </Link>
  ) : (
    <span className={classes}>{contenu}</span>
  );
}

function NomDeLOrateur({
  nom,
  href,
  className = '',
  sobre = false,
}: {
  nom: string;
  href: string | null;
  className?: string;
  /** Sans la couleur du texte courant : pour la ligne de présidence. */
  sobre?: boolean;
}) {
  if (!href) return <span className={`${sobre ? '' : 'text-foreground'} ${className}`}>{nom}</span>;
  return (
    <Link
      href={href}
      className={`${sobre ? '' : 'text-foreground'} hover:text-primary hover:underline ${className}`}
    >
      {nom}
    </Link>
  );
}

/**
 * Le groupe de la fiche, dans sa couleur ; à défaut, le sigle que le compte
 * rendu de commission annonce (« M. Untel (LFI-NFP) »), seul repère pour une
 * personne qu'on n'a pas su relier à sa fiche.
 */
function PastilleDeGroupe({
  groupe,
  code,
  petite = false,
}: {
  groupe: { nom: string; couleur: string | null } | null;
  code: string | null;
  petite?: boolean;
}) {
  const taille = petite ? 'px-1.5 py-0 text-[10px]' : 'px-2 py-0.5 text-xs';
  if (groupe) {
    return (
      <span
        className={`rounded-full font-medium ${taille}`}
        style={{
          backgroundColor: groupe.couleur || '#888',
          color: couleurDeTexteSur(groupe.couleur || '#888'),
        }}
      >
        {groupe.nom}
      </span>
    );
  }
  if (code) {
    return (
      <span className={`rounded-full bg-muted font-medium text-muted-foreground ${taille}`}>
        {code}
      </span>
    );
  }
  return null;
}
