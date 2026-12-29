import Link from 'next/link';
import { FileText } from 'lucide-react';
import { getDossierEtat } from '@/lib/dossiers';
import { titreDuTexteDepose, type TextesDeposes } from '@/lib/parcours';

const NATURES: Record<string, string> = {
  proposition_loi: 'Proposition de loi',
  proposition_resolution: 'Proposition de résolution',
};

/** Ses propositions de loi et de résolution comme premier auteur, les plus récentes. */
export function TextesDeposesBlock({ textesDeposes }: { textesDeposes?: TextesDeposes }) {
  const textes = textesDeposes?.textes ?? [];
  if (textes.length === 0) return null;
  return (
    <div className="mb-8">
      <div className="mb-4 flex items-center gap-2">
        <FileText className="h-5 w-5 text-blue-500" />
        <h2 className="text-xl font-semibold">Textes déposés</h2>
      </div>
      <ul className="divide-y rounded-lg border bg-card text-sm">
        {textes.map((t) => (
          <li key={t.uid} className="px-4 py-3">
            <Link href={`/dossiers/${t.uid}`} className="font-medium hover:text-primary hover:underline">
              {titreDuTexteDepose(t)}
            </Link>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {[NATURES[t.nature], t.dateDepot.slice(0, 4), getDossierEtat(t.etat)?.label].filter(Boolean).join(' · ')}
            </p>
          </li>
        ))}
      </ul>
      {textesDeposes!.total > textes.length && (
        <p className="mt-2 text-xs text-muted-foreground">
          Les {textes.length} plus récents, sur {textesDeposes!.total} textes déposés comme premier auteur.
        </p>
      )}
    </div>
  );
}
