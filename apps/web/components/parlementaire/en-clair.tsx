import { BookOpen } from 'lucide-react';
import { enClair, type PersonneEnClair } from '@/lib/en-clair';

/** Le même bloc que sur un scrutin ou un dossier, écrit ici par le code : pas de mention d'IA. */
export function EnClair({ personne }: { personne: PersonneEnClair }) {
  return (
    <div className="mb-8 rounded-lg border bg-card p-5">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <BookOpen className="h-4 w-4" />
        En clair
      </h2>
      <p className="text-sm leading-relaxed text-muted-foreground">{enClair(personne)}</p>
    </div>
  );
}
