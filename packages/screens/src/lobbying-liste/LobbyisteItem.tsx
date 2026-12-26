import type { LobbyisteListItem } from "@clair/data";
import { Badge, Link, LobbyisteLogo } from "@clair/ui";
import carte from "../shared/CarteLien.module.css";
import {
  categorieEnLettres,
  exerciceEnLettres,
  secteursDe,
  trancheEnLettres,
} from "../shared/lobbying/lobbying.ts";
import classes from "./CarteLobbying.module.css";

/**
 * Représentant d'intérêts dans la liste : logo, nom (lien vers la fiche, sur toute la carte), nom
 * d'usage, catégorie, secteurs et ce qu'il a déclaré (tranche de dépenses, activités, effectif).
 * Élément de liste (`li`).
 */
export const LobbyisteItem = ({ lobbyiste: o }: { lobbyiste: LobbyisteListItem }) => {
  const categorie = categorieEnLettres(o);
  const tranche = trancheEnLettres(o.budgetLibelle);
  const exercice = exerciceEnLettres(o.exerciceDebut, o.exerciceFin);
  const effectif = o.effectifDeclare ?? null;
  return (
    <li className={`${carte.carte} ${classes.carte} ${classes.lobbyiste}`}>
      <LobbyisteLogo nom={o.nom} size="md" decorative />
      <div className={classes.identite}>
        <h3 className={classes.nom}>
          <Link href={`/lobbying/${o.id}`} className={carte.lien}>
            {o.nom}
          </Link>
        </h3>
        {o.nomUsage ? <p className={classes.nomUsage}>{o.nomUsage}</p> : null}
        <div className={classes.type}>
          {categorie ? <Badge size="sm">{categorie}</Badge> : null}
          <span className={classes.tronque}>{secteursDe(o).join(", ")}</span>
        </div>
      </div>
      <dl className={classes.chiffres}>
        {tranche || o.defautDeclaration ? (
          <div>
            <dt>
              Dépenses
              {tranche && exercice ? `, ${exercice}` : null}
            </dt>
            <dd>{tranche ?? "non déclaré"}</dd>
          </div>
        ) : null}
        <div>
          <dt>Activité{o.actionsCount > 1 ? "s" : ""}</dt>
          <dd>{o.actionsCount.toLocaleString("fr-FR")}</dd>
        </div>
        {effectif !== null ? (
          <div className={classes.surOrdinateur}>
            <dt>Effectif</dt>
            <dd>{effectif.toLocaleString("fr-FR")}</dd>
          </div>
        ) : null}
      </dl>
    </li>
  );
};
