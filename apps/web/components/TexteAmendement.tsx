import { Fragment } from 'react';
import { segmenterTexteAmendement, type RenvoiDroit } from '@/lib/texte-amendement';

interface TexteAmendementProps {
  /** Le texte tel que l'API le renvoie (dispositif ou exposé sommaire). */
  texte: string;
  /** Renvois au droit en vigueur, en positions dans `texte`. */
  renvois?: RenvoiDroit[];
  className?: string;
  /** Sans lignes vides : pour un texte coupé à quelques lignes. */
  compact?: boolean;
  /** Bulle des liens : la date de la version liée, qui dépend du texte. */
  titreLien?: string;
  /** Texte déjà propre (résumé IA), rendu tel quel. */
  brut?: boolean;
}

const TITRE_LIEN = "Sur Légifrance, dans la version en vigueur au dépôt de l'amendement";

/**
 * Texte d'un amendement, rendu en texte (jamais en HTML), retours à la ligne
 * gardés. Les articles et textes de loi cités mènent à Légifrance.
 */
export function TexteAmendement({
  texte, renvois, className, compact, titreLien = TITRE_LIEN, brut,
}: TexteAmendementProps) {
  const segments = segmenterTexteAmendement(texte, renvois, { compact, brut });
  return (
    <p className={`whitespace-pre-line break-words ${className ?? ''}`}>
      {segments.map((s, i) =>
        s.renvoi ? (
          <a
            key={i}
            href={s.renvoi.url}
            target="_blank"
            rel="noopener noreferrer"
            title={titreLien}
            className="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
          >
            {s.texte}
            <span className="sr-only"> (Légifrance, nouvel onglet)</span>
          </a>
        ) : (
          <Fragment key={i}>{s.texte}</Fragment>
        ),
      )}
    </p>
  );
}
