"use client";

import { PageMessage } from "../shared/page-message/PageMessage.tsx";

/** Erreur de chargement d'une page : message et nouvelle tentative (sinon, l'accueil). */
export const ErrorScreen = ({ onRetry }: { onRetry?: () => void }) => (
  <PageMessage
    code="Erreur"
    titre="Une erreur est survenue"
    texte="Nous sommes désolés, quelque chose s'est mal passé."
    erreur
    onRetry={onRetry}
  />
);
