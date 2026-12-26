"use client";

import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import classes from "./QueryStates.module.css";

export type LoadingStateProps = {
  /** Message annoncé aux lecteurs d'écran (et affiché avec l'indicateur rotatif). */
  label?: string;
  /**
   * `loader` : indicateur rotatif et message ; `skeleton` : lignes fantômes à la place du contenu ;
   * `cards` : cartes fantômes à la place d'une liste de cartes.
   */
  variant?: "loader" | "skeleton" | "cards";
  /** Nombre de lignes ou de cartes fantômes. */
  lines?: number;
  /** Formes fantômes propres à l'écran, à la place des lignes ou des cartes (décoratives). */
  children?: ReactNode;
};

/**
 * État de chargement d'un écran ou d'un bloc. Annoncé poliment (`role="status"`) ; les
 * squelettes sont décoratifs, seul le message est lu.
 */
export const LoadingState = ({
  label = "Chargement en cours…",
  variant = "loader",
  lines = 3,
  children,
}: LoadingStateProps) => (
  <div className={classes.state} data-state="loading" data-variant={variant}>
    <div role="status" aria-live="polite" className={classes.status}>
      {variant === "loader" ? (
        <>
          <LoaderCircle className={classes.spinner} aria-hidden="true" />
          <span>{label}</span>
        </>
      ) : (
        <span className="clair-visually-hidden">{label}</span>
      )}
    </div>
    {variant === "loader" ? null : (
      <div className={classes.fantomes} aria-hidden="true">
        {children ??
          Array.from({ length: lines }, (_, index) =>
            variant === "cards" ? (
              <div key={index} className={classes.carteFantome}>
                <div className={classes.barre} />
                <div className={classes.barre} />
              </div>
            ) : (
              <div key={index} className={classes.barre} />
            ),
          )}
      </div>
    )}
  </div>
);

export type ErrorStateProps = {
  /** Titre court de l'erreur. */
  title?: string;
  /** Explication et, si possible, ce que la personne peut faire. */
  message?: ReactNode;
  /** Relance la requête : affiche le bouton « Réessayer ». Sans elle, pas de bouton. */
  onRetry?: () => void;
  /** Libellé du bouton de relance. */
  retryLabel?: string;
};

/**
 * Erreur récupérable d'un écran ou d'un bloc, annoncée immédiatement (`role="alert"`),
 * avec un bouton « Réessayer » quand la requête peut être relancée.
 */
export const ErrorState = ({
  title = "Le chargement a échoué",
  message = "Les données n'ont pas pu être récupérées. Vérifiez votre connexion puis réessayez.",
  onRetry,
  retryLabel = "Réessayer",
}: ErrorStateProps) => (
  <div className={classes.state} data-state="error">
    <div role="alert" className={classes.erreur}>
      {/* Apps/web n'écrit qu'une phrase : le titre reste lu quand un message la donne. */}
      <p className={message ? "clair-visually-hidden" : classes.title}>{title}</p>
      {message ? <div className={classes.title}>{message}</div> : null}
    </div>
    {onRetry ? (
      <button type="button" className={classes.button} onClick={onRetry}>
        {retryLabel}
      </button>
    ) : null}
  </div>
);

export type EmptyStateProps = {
  /** Ce qui est vide (« Aucun scrutin trouvé »). */
  title: string;
  /** Pourquoi c'est vide, ou comment obtenir des résultats. */
  description?: ReactNode;
  /** Action proposée (lien ou bouton, par exemple « Effacer les filtres »). */
  action?: ReactNode;
  /** Icône décorative au-dessus du titre ; aucune par défaut. */
  icon?: ReactNode;
};

/** État vide : la requête a réussi mais ne renvoie rien. Propose une action si possible. */
export const EmptyState = ({ title, description, action, icon }: EmptyStateProps) => (
  <div className={classes.state} data-state="empty">
    <div className={classes.body}>
      {icon ? (
        <span className={classes.iconWrapper} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <p className={classes.title}>{title}</p>
      {description ? <div className={classes.description}>{description}</div> : null}
    </div>
    {action ? <div className={classes.action}>{action}</div> : null}
  </div>
);
