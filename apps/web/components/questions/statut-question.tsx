import { LIBELLES_STATUT_QUESTION, type StatutQuestion } from '@/lib/questions';

// Pastille du sort d'une question, dans la liste de l'onglet « Questions » d'une fiche.

const COULEUR_STATUT: Record<StatutQuestion, string> = {
  repondue: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  en_attente: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  caduque: 'bg-red-500/10 text-red-700 dark:text-red-400',
  retiree: 'bg-muted text-muted-foreground',
  transformee: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  fin_mandat: 'bg-muted text-muted-foreground',
  annulee: 'bg-muted text-muted-foreground',
};

export function PastilleStatut({ statut }: { statut: StatutQuestion }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COULEUR_STATUT[statut] ?? 'bg-muted text-muted-foreground'}`}>
      {LIBELLES_STATUT_QUESTION[statut] ?? statut}
    </span>
  );
}
