import { DidacticielTooltip } from '@/components/ui/didacticiel-tooltip';

/**
 * Des chiffres partiels (questions du Sénat seul, projets de loi lus dans
 * DOSLEG avant juin 2017) : le mot, et ce qu'ils couvrent dans la bulle, comme
 * dans les comparateurs. Rien pour une couverture complète.
 */
export function MarqueChiffresPartiels({
  couverture,
  methodologie,
}: {
  couverture: { etat: 'complete' | 'partielle' | 'aucune'; perimetre: string | null } | null | undefined;
  methodologie: string;
}) {
  if (couverture?.etat !== 'partielle') return null;
  return (
    <span className="inline-flex items-center gap-0.5 text-xs text-amber-700 dark:text-amber-400">
      Chiffres partiels
      <DidacticielTooltip
        content={`Chiffres partiels : ${couverture.perimetre ?? 'une partie de la période seulement'}.`}
        learnMoreHref={methodologie}
      />
    </span>
  );
}
