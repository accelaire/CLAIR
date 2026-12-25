import Link from 'next/link';
import { dossierTitreCourant } from '@/lib/dossiers';
import type { TexteDemande } from '@/lib/lobbying-accueil';

/** Ce que les listes acceptent dans leur adresse. */
export interface ParametresDuTexte {
  page?: string;
  dossier?: string;
  sujet?: string;
}

/** « dossier=X » ou « sujet=Y », tel que l'attend l'API ; vide pour tous les textes. */
export function filtreDuTexte({ dossier, sujet }: ParametresDuTexte): string {
  if (sujet) return `sujet=${encodeURIComponent(sujet)}`;
  return dossier ? `dossier=${encodeURIComponent(dossier)}` : '';
}

/** Le texte dont on lit la liste, et la sortie vers tous les textes. */
export function TexteEnTete({ texte, chemin }: { texte: TexteDemande | null; chemin: string }) {
  if (!texte) return null;
  const { href, titre } = texte.sujet
    ? { href: `/sujets/${encodeURIComponent(texte.sujet.slug)}`, titre: texte.sujet.label }
    : { href: `/dossiers/${encodeURIComponent(texte.dossier!.uid)}`, titre: dossierTitreCourant(texte.dossier!) };
  return (
    <p className="mt-3 text-lg">
      <Link href={href} className="font-semibold text-primary hover:underline">
        {titre}
      </Link>
      <Link href={chemin} className="ml-3 text-sm text-muted-foreground hover:text-foreground hover:underline">
        Voir tous les textes
      </Link>
    </p>
  );
}
