import { Button } from "@clair/ui";
import classes from "./PageMessage.module.css";

/** Page sans contenu (erreur, page introuvable) : un code, un message et une seule action. */
export const PageMessage = ({
  code,
  titre,
  texte,
  erreur,
  onRetry,
}: {
  code: string;
  titre: string;
  texte: string;
  /** Erreur : code en rouge, message annoncé aux lecteurs d'écran. */
  erreur?: boolean;
  /** Nouvelle tentative ; sans elle, l'action ramène à l'accueil. */
  onRetry?: () => void;
}) => (
  <div className={classes.page} role={erreur ? "alert" : undefined}>
    <p className={classes.code} data-erreur={erreur || undefined}>
      {code}
    </p>
    <h1 className={classes.titre}>{titre}</h1>
    <p className={classes.texte}>{texte}</p>
    {onRetry ? (
      <Button size="lg" className={classes.bouton} onClick={onRetry}>
        Réessayer
      </Button>
    ) : (
      <Button href="/" size="lg" className={classes.bouton}>
        Retour à l'accueil
      </Button>
    )}
  </div>
);
