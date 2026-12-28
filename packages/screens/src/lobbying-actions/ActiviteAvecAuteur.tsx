import type { ActiviteListee } from "@clair/data";
import { LobbyisteLogo, useNavigation } from "@clair/ui";
import { ArrowRight } from "lucide-react";
import { ActiviteDeclaree } from "../shared/lobbying/ActiviteDeclaree.tsx";
import { categorieEnLettres } from "../shared/lobbying/lobbying.ts";
import classes from "./ActiviteAvecAuteur.module.css";

/** Activité déclarée et, à droite d'un filet, l'organisation qui la déclare. Élément de liste. */
export const ActiviteAvecAuteur = ({ activite }: { activite: ActiviteListee }) => {
  const { Link } = useNavigation();
  const { lobbyiste } = activite;
  const categorie = categorieEnLettres(lobbyiste);
  return (
    <li className={classes.carte}>
      <div className={classes.contenu}>
        <ActiviteDeclaree activite={activite} declarant={lobbyiste.nom} titleAs="h2" />
      </div>
      <Link href={`/lobbying/${lobbyiste.id}`} className={classes.auteur}>
        <LobbyisteLogo nom={lobbyiste.nom} size="md" decorative />
        <span className={classes.texte}>
          <span className={classes.nom}>{lobbyiste.nom}</span>
          {categorie ? <span className={classes.categorie}>{categorie}</span> : null}
        </span>
        <ArrowRight className={classes.fleche} aria-hidden="true" />
      </Link>
    </li>
  );
};
