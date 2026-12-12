'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { Plus, X } from 'lucide-react';
import { signalStrongAction } from '@/components/feedback/FeedbackWidget';

// Les cartes en tête des comparateurs du Gouvernement, comme celles des
// députés et des sénateurs : une carte par élément comparé, avec sa croix pour
// le retirer, et une carte en pointillés pour en ajouter un depuis la liste.

export function CarteComparee({ retirer, libelleRetirer, children }: { retirer: string; libelleRetirer: string; children: ReactNode }) {
  return (
    <div className="relative rounded-lg border bg-card p-4 transition-shadow hover:shadow-md">
      <Link
        href={retirer}
        scroll={false}
        rel="nofollow"
        className="absolute right-2 top-2 rounded-full p-1 transition-colors hover:bg-muted"
        aria-label={libelleRetirer}
      >
        <X className="h-4 w-4" />
      </Link>
      {children}
    </div>
  );
}

export function CarteAjouter({ href, libelle }: { href: string; libelle: string }) {
  return (
    <Link
      href={href}
      rel="nofollow"
      className="flex min-h-[180px] flex-col items-center justify-center rounded-lg border-2 border-dashed bg-muted/30 p-4 text-muted-foreground transition-colors hover:border-primary hover:text-primary"
    >
      <Plus className="h-8 w-8" />
      <span className="mt-2 text-sm">{libelle}</span>
    </Link>
  );
}

/** Une comparaison affichée est une action forte pour le widget de retour, comme chez les parlementaires. */
export function SignalComparaison() {
  const fait = useRef(false);
  useEffect(() => {
    if (fait.current) return;
    fait.current = true;
    signalStrongAction();
  }, []);
  return null;
}
