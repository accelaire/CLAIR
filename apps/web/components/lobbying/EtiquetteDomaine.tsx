// Couleurs des domaines (basées sur un hash simple du nom)
const COULEURS = [
  'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-400',
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400',
  'bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-400',
  'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-400',
  'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400',
  'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-400',
  'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-400',
  'bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-400',
];

function couleur(domaine: string): string {
  let hash = 0;
  for (let i = 0; i < domaine.length; i++) {
    hash = domaine.charCodeAt(i) + ((hash << 5) - hash);
  }
  return COULEURS[Math.abs(hash) % COULEURS.length]!;
}

export function EtiquetteDomaine({ domaine }: { domaine: string }) {
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${couleur(domaine)}`}>{domaine}</span>;
}
