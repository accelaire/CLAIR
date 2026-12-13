'use client';

import Link from 'next/link';
import { FileText, Flag, FlagOff, Gavel, Scale } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { scrutinHref } from '@/lib/scrutin-url';

/**
 * Un acte du Gouvernement à l'agenda (`gouvernement` de `GET /agenda`), lu
 * dans les tables du bilan : rien n'est saisi à la main.
 */
interface ActeBase {
  id: string;
  date: string; // 'YYYY-MM-DD', à Paris
  chambre: 'assemblee' | 'senat' | null;
  gouvernement: { slug: string; nom: string } | null;
}

interface DossierActe {
  uid: string;
  titre: string;
  titreCourt: string | null;
}

export type AgendaActe =
  | (ActeBase & { type: 'nomination' | 'fin' })
  | (ActeBase & { type: 'projet'; nature: string; dossier: DossierActe })
  | (ActeBase & { type: 'engagement'; dossier: DossierActe })
  | (ActeBase & {
    type: 'motion';
    alinea: number;
    premierSignataire: string | null;
    scrutin: { numero: number; chambre: string; session: string; sort: string; titre: string };
  });

/** Carte et pastille du calendrier, comme les repères institutionnels. */
export const ACTE_GOUVERNEMENT_META = {
  card: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/30 dark:text-sky-300 dark:border-sky-900',
  dot: 'bg-sky-500',
};

const MOTION_ADOPTEE = 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/30 dark:text-red-300 dark:border-red-900';

const ICONE: Record<AgendaActe['type'], LucideIcon> = {
  nomination: Flag,
  fin: FlagOff,
  projet: FileText,
  engagement: Scale,
  motion: Gavel,
};

const DEPOT: Record<string, string> = { assemblee: 'à l’Assemblée nationale', senat: 'au Sénat' };

/** « Gouvernement Lecornu II », « gouvernement Lecornu II ». */
function gouvernementDe(a: ActeBase, majuscule = false): string {
  const g = a.gouvernement?.nom ? `gouvernement ${a.gouvernement.nom}` : 'Gouvernement';
  return majuscule ? g.charAt(0).toUpperCase() + g.slice(1) : g;
}

/** Le titre et la ligne de contexte d'un acte, aussi lus par la recherche de l'agenda. */
export function texteDeLActe(a: AgendaActe): { surtitre: string; titre: string; detail: string | null } {
  switch (a.type) {
    case 'nomination':
      return { surtitre: 'Gouvernement', titre: `Nomination du ${gouvernementDe(a)}`, detail: null };
    case 'fin':
      return { surtitre: 'Gouvernement', titre: `Fin du ${gouvernementDe(a)}`, detail: null };
    case 'projet':
      return {
        surtitre: `Dépôt d’un projet de loi ${DEPOT[a.chambre ?? ''] ?? ''}`.trim(),
        titre: a.dossier.titre,
        detail: gouvernementDe(a, true),
      };
    case 'engagement':
      return {
        surtitre: 'Recours à l’article 49, alinéa 3',
        titre: `Le ${gouvernementDe(a)} engage sa responsabilité`,
        detail: a.dossier.titre.replace(/^Engagement de la responsabilité du Gouvernement sur /i, ''),
      };
    case 'motion':
      return {
        surtitre: `Motion de censure · article 49, alinéa ${a.alinea}`,
        titre: `Motion de censure ${a.scrutin.sort === 'adopte' ? 'adoptée' : 'rejetée'}`,
        detail: [`Contre le ${gouvernementDe(a)}`, a.premierSignataire ? `déposée par ${a.premierSignataire}` : null]
          .filter(Boolean)
          .join(', '),
      };
  }
}

/**
 * Les textes d'un acte où chercher (`actePasse`). « 49.3 » s'y trouve par
 * le surtitre, « article 49, alinéa 3 ».
 */
export function textesDeLActe(a: AgendaActe): string[] {
  const t = texteDeLActe(a);
  return [t.surtitre, t.titre, t.detail ?? '', a.gouvernement?.nom ?? ''];
}

function lienDeLActe(a: AgendaActe): { href: string; libelle: string } | null {
  switch (a.type) {
    case 'projet':
    case 'engagement':
      return { href: `/dossiers/${a.dossier.uid}`, libelle: 'Voir le dossier' };
    case 'motion':
      return { href: scrutinHref(a.scrutin), libelle: 'Voir le scrutin' };
    default:
      return a.gouvernement ? { href: `/gouvernements/${a.gouvernement.slug}`, libelle: 'Voir le gouvernement' } : null;
  }
}

export function ActeGouvernementCard({ acte }: { acte: AgendaActe }) {
  const Icon = ICONE[acte.type];
  const { surtitre, titre, detail } = texteDeLActe(acte);
  const lien = lienDeLActe(acte);
  const adoptee = acte.type === 'motion' && acte.scrutin.sort === 'adopte';

  return (
    <article className={`relative rounded-lg border p-4 transition-shadow ${lien ? 'hover:shadow-sm' : ''} ${adoptee ? MOTION_ADOPTEE : ACTE_GOUVERNEMENT_META.card}`}>
      {/* Toute la carte mène à la page de l'acte, comme une carte de réunion. */}
      {lien && (
        <Link href={lien.href} className='absolute inset-0 z-[1] rounded-lg'>
          <span className='sr-only'>{lien.libelle} : {titre}</span>
        </Link>
      )}
      <div className='flex items-start gap-3'>
        <Icon className='mt-0.5 h-5 w-5 shrink-0' aria-hidden />
        <div className='min-w-0 flex-1'>
          <p className='text-xs font-semibold uppercase tracking-wide opacity-80'>{surtitre}</p>
          <h4 className='mt-1 font-semibold leading-snug'>{titre}</h4>
          {detail && <p className='mt-0.5 text-sm opacity-90'>{detail}</p>}
        </div>
      </div>
    </article>
  );
}
