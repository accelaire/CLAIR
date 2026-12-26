import type { SearchCategorie, SearchResult } from "@clair/data";
import { type CardHeading, ParlementaireAvatar, useNavigation } from "@clair/ui";
import classes from "./ResultatCard.module.css";
import { CATEGORIE, carteDe, categorieDe } from "./resultats.ts";
import teintes from "./teintes.module.css";

export type OuvrirResultat = (categorie: SearchCategorie, place: "meilleur" | "liste") => void;

/**
 * Résultat de recherche : vignette, nom ou intitulé (unique lien, étendu à la carte) et badge, une
 * ligne de contexte, une ligne de détail. Un statut est toujours écrit, jamais porté par la seule
 * couleur.
 */
export const ResultatCard = ({
  resultat,
  titleAs: Titre = "h3",
  enAvant = false,
  onOuvrir,
}: {
  resultat: SearchResult;
  titleAs?: CardHeading;
  /** Meilleur résultat : cadre et fond bleutés. */
  enAvant?: boolean;
  /** Un résultat est ouvert : sa catégorie, et s'il était en tête (mesure d'audience). */
  onOuvrir: OuvrirResultat;
}) => {
  const { Link: RouterLink } = useNavigation();
  const categorie = categorieDe(resultat);
  const { icone: Icone } = CATEGORIE[categorie];
  const carte = carteDe(resultat);
  return (
    <li className={classes.carte} data-en-avant={enAvant || undefined}>
      {carte.photo ? (
        <span className={classes.photo} title={carte.credit}>
          <ParlementaireAvatar nom={carte.titre} photoUrl={carte.photo} size="md" decorative />
        </span>
      ) : (
        <span
          className={`${classes.vignette} ${teintes.teinte}`}
          data-categorie={categorie}
          aria-hidden="true"
        >
          <Icone />
        </span>
      )}
      <div className={classes.corps}>
        <Titre className={classes.titre}>
          <RouterLink
            href={carte.href}
            onClick={() => onOuvrir(categorie, enAvant ? "meilleur" : "liste")}
            className={carte.titreLong ? `${classes.lien} ${classes.long}` : classes.lien}
          >
            {carte.titre}
          </RouterLink>
          {carte.badge ? (
            <span className={classes.badge} data-ton={carte.badge.ton}>
              {carte.badge.texte}
            </span>
          ) : null}
        </Titre>
        {carte.contexte ? (
          <p className={classes.contexte}>
            {carte.pastille ? (
              <span
                className={classes.pastille}
                style={{ backgroundColor: carte.pastille }}
                aria-hidden="true"
              />
            ) : null}
            {carte.contexte}
          </p>
        ) : null}
        {carte.detail ? <p className={classes.detail}>{carte.detail}</p> : null}
        {carte.photo && carte.credit ? (
          <p className="clair-visually-hidden">{carte.credit}</p>
        ) : null}
      </div>
    </li>
  );
};
