import type { SujetListItem } from "@clair/data";
import { type CardHeading, Link, STATUTS, type Statut } from "@clair/ui";
import { Layers, Sparkles, Vote } from "lucide-react";
import carte from "../shared/CarteLien.module.css";
import { compte, formatMois, statutSujet } from "./format.ts";
import classes from "./SujetsListeScreen.module.css";

type SujetCardProps = {
  sujet: SujetListItem;
  /** `une` : mise en avant « À la une » ; `promulgue` : carte étroite de la bande défilante. */
  variante?: "une" | "promulgue";
  titleAs?: CardHeading;
};

/** Statut : une pastille de couleur et son libellé, jamais la couleur seule. */
const StatutSujet = ({ statut }: { statut: Statut }) => (
  <span className={classes.statut} data-statut={statut}>
    {STATUTS[statut].label}
  </span>
);

const Scrutins = ({ sujet }: { sujet: SujetListItem }) => (
  <span className={classes.metaItem}>
    <Vote aria-hidden="true" />
    {compte(sujet.scrutinCount, "scrutin")}
  </span>
);

const Dossiers = ({ sujet }: { sujet: SujetListItem }) => (
  <span className={classes.metaItem}>
    <Layers aria-hidden="true" />
    {compte(sujet.dossierCount, "dossier")}
  </span>
);

/**
 * Carte d'un sujet : statut, intitulé (lien vers la fiche, sur toute la carte), dates et nombre de
 * scrutins.
 */
export const SujetCard = ({ sujet, variante, titleAs: Titre = "h3" }: SujetCardProps) => {
  const statut = statutSujet(sujet.status);
  return (
    <li className={`${carte.carte} ${classes.carte}`} data-variante={variante}>
      <Titre className={classes.titre}>
        <Link href={`/sujets/${sujet.slug}`} className={carte.lien}>
          {sujet.label}
        </Link>
      </Titre>
      <div className={classes.tete}>
        {variante === "une" ? (
          <span className={classes.une}>
            <Sparkles aria-hidden="true" />À la une
          </span>
        ) : null}
        <StatutSujet statut={statut} />
        {variante === "promulgue" && sujet.dateFin ? (
          <span className={classes.dateFin}>{formatMois(sujet.dateFin)}</span>
        ) : null}
      </div>
      {variante ? (
        <p className={classes.meta}>
          <Scrutins sujet={sujet} />
          <Dossiers sujet={sujet} />
          {variante === "une" && sujet.dateDernierVote ? (
            <span>Dernier vote : {formatMois(sujet.dateDernierVote)}</span>
          ) : null}
        </p>
      ) : (
        <div className={classes.pied}>
          <p>
            <span>{sujet.dateDebut ? `Dépôt : ${formatMois(sujet.dateDebut)}` : null}</span>
            <Scrutins sujet={sujet} />
          </p>
          {sujet.dateDernierVote || sujet.dateFin ? (
            <p>
              {sujet.dateDernierVote ? (
                <span>Dernier vote : {formatMois(sujet.dateDernierVote)}</span>
              ) : null}
              {statut === "promulgue" && sujet.dateFin ? (
                <span className={classes.promulgue}>Promulgué {formatMois(sujet.dateFin)}</span>
              ) : null}
            </p>
          ) : null}
        </div>
      )}
    </li>
  );
};
