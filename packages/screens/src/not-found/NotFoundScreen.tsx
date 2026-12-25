import { PageMessage } from "../shared/page-message/PageMessage.tsx";

/** Page introuvable : code, message et retour à l'accueil. */
export const NotFoundScreen = () => (
  <PageMessage
    code="404"
    titre="Page introuvable"
    texte="La page que vous recherchez n'existe pas ou a été déplacée."
  />
);
