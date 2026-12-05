import Link from 'next/link';
import { cheminPetition, signaturesEnClair, type PetitionVisant } from '@/lib/petitions';

/**
 * Pétitions suivies qui citent ce texte ou le désignent (pages dossier et
 * sujet). « Désigne » est un rapprochement automatique, dit comme tel ; la
 * phrase qui le justifie est sur la fiche de la pétition.
 */
export function PetitionsVisant({ petitions }: { petitions: PetitionVisant[] | undefined }) {
  if (!petitions || petitions.length === 0) return null;
  return (
    <div className="mb-8 rounded-lg border bg-card p-5">
      <h2 className="mb-3 text-sm font-semibold">
        {petitions.length > 1 ? 'Pétitions sur ce texte' : 'Pétition sur ce texte'}
      </h2>
      <ul className="space-y-2">
        {petitions.map((p) => (
          <li key={`${p.chambre}-${p.numero}`} className="text-sm">
            <Link href={cheminPetition(p)} className="font-medium hover:underline">
              Pétition n° {p.numero} : {p.titre}
            </Link>
            <span className="block text-xs text-muted-foreground">
              {signaturesEnClair(p.signatures)} ·{' '}
              {p.relation === 'designe' ? 'le désigne (rapprochement automatique)' : 'le cite'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
