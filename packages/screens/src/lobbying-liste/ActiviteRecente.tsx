import type { ActiviteListee } from "@clair/data";
import { Link, LobbyisteLogo } from "@clair/ui";
import { ArrowRight, Calendar } from "lucide-react";
import carte from "../shared/CarteLien.module.css";
import { EtiquetteDomaine } from "../shared/lobbying/EtiquetteDomaine.tsx";
import { ciblesParType, publicationEnLettres } from "../shared/lobbying/lobbying.ts";
import classes from "./CarteLobbying.module.css";

/**
 * Dernière activité publiée, en carte : domaines, publication, objet, responsables visés et
 * organisation. Toute la carte mène à la fiche de l'organisation. Élément de liste (`li`).
 */
export const ActiviteRecente = ({ activite: a }: { activite: ActiviteListee }) => (
  <li className={`${carte.carte} ${classes.carte} ${classes.recente}`}>
    <h3 className={classes.objet}>
      <Link href={`/lobbying/${a.lobbyiste.id}`} className={carte.lien}>
        {a.objet}
      </Link>
    </h3>
    {/* Au-dessus de l'objet à l'écran, après lui dans la lecture. */}
    <div className={classes.etiquettes}>
      {a.domaines.slice(0, 2).map((domaine) => (
        <EtiquetteDomaine key={domaine} domaine={domaine} />
      ))}
      <span className={classes.date}>
        <Calendar aria-hidden="true" />
        {publicationEnLettres(a.datePublication, a.exerciceDebut, a.exerciceFin)}
      </span>
    </div>
    <p className={classes.vise}>
      Vise :{" "}
      {ciblesParType(a.cibles)
        .map((cible) => cible.libelle)
        .join(", ")}
    </p>
    <div className={classes.auteur}>
      <LobbyisteLogo nom={a.lobbyiste.nom} size="sm" decorative />
      <div className={classes.auteurTexte}>
        <p className={classes.auteurNom}>{a.lobbyiste.nom}</p>
        {a.lobbyiste.secteur ? <p className={classes.mention}>{a.lobbyiste.secteur}</p> : null}
      </div>
      <ArrowRight className={classes.fleche} aria-hidden="true" />
    </div>
  </li>
);
