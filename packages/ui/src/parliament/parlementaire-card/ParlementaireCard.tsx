"use client";

import type { Circonscription, GroupeResume, ParlementaireListItem } from "@clair/data";
import { Check, ChevronRight } from "lucide-react";
import type { CSSProperties } from "react";
import { Badge, type BadgeTone } from "../../core/badge/Badge.tsx";
import { Card, type CardHeading } from "../../core/card/Card.tsx";
import type { Chambre } from "../../core/chambre-badge/ChambreBadge.tsx";
import { couleurGroupe } from "../groupe-badge/GroupeBadge.tsx";
import { ParlementaireAvatar } from "../parlementaire-avatar/ParlementaireAvatar.tsx";
import classes from "./ParlementaireCard.module.css";

/** Ce qu'il faut d'un parlementaire (`/deputes`, `/senateurs`) pour en faire une carte. */
export type ParlementaireCardData = Pick<ParlementaireListItem, "prenom" | "nom" | "photoUrl"> &
  Partial<Pick<ParlementaireListItem, "actif" | "sexe">> & {
    /** Groupe : `nom` porte le sigle, `nomComplet` le nom lu par les lecteurs d'écran. */
    groupe: Pick<GroupeResume, "nom" | "nomComplet" | "couleur"> | null;
    circonscription: Pick<Circonscription, "nom" | "departement" | "numero"> | null;
  };

export type ParlementaireCardProps = {
  parlementaire: ParlementaireCardData;
  /** Chambre du mandat : règle le libellé du statut. */
  chambre: Chambre;
  /** Adresse de la fiche : le nom est l'unique lien de la carte. */
  href: string;
  /**
   * Statut ou période, écrit sous le groupe. Par défaut, un parlementaire dont `actif` vaut
   * `false` est annoncé aux lecteurs d'écran comme ancien élu de sa chambre : apps/web ne
   * l'affiche pas sur la carte.
   */
  statut?: string | null;
  /**
   * Fonction dans un organe (« Président », « Secrétaire »), en badge à côté du nom : elle fait
   * partie du nom accessible du lien, comme dans apps/web.
   */
  fonction?: string | null;
  /** Ton du badge de fonction (`info` par défaut ; la présidence peut ressortir davantage). */
  fonctionTone?: BadgeTone;
  /** Carte resserrée (marges, détails sur une ligne), pour les longues listes de membres. */
  compact?: boolean;
  /**
   * Mode comparateur : toute la carte devient une case à cocher « Comparer », à la place du lien
   * vers la fiche. Un cercle en haut à droite montre l'état.
   */
  selectable?: boolean;
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  /** Case désactivée (nombre maximal de parlementaires déjà sélectionnés). */
  selectionDisabled?: boolean;
  /** Élément racine : `li` dans une liste de cartes. */
  as?: "div" | "li";
  titleAs?: CardHeading;
};

/** « Exemple-sur-Mer (99) », comme dans apps/web. */
const libelleCirconscription = ({
  nom,
  departement,
}: NonNullable<ParlementaireCardData["circonscription"]>) =>
  departement ? `${nom} (${departement})` : nom;

const statutParDefaut = (parlementaire: ParlementaireCardData, chambre: Chambre) => {
  if (parlementaire.actif !== false) return null;
  const femme = parlementaire.sexe === "F";
  if (chambre === "senat") return femme ? "Ancienne sénatrice" : "Ancien sénateur";
  return femme ? "Ancienne députée" : "Ancien député";
};

/**
 * Carte d'un député ou d'un sénateur : photo, nom (lien vers la fiche), groupe et circonscription.
 * En mode comparateur, la carte entière sélectionne la personne.
 * Remplace les cartes des listes /deputes et /senateurs et des membres d'une commission.
 */
export const ParlementaireCard = ({
  parlementaire,
  chambre,
  href,
  statut,
  fonction = null,
  fonctionTone = "info",
  compact = false,
  selectable = false,
  selected = false,
  onSelectedChange,
  selectionDisabled = false,
  as: Root = "div",
  titleAs = "h3",
}: ParlementaireCardProps) => {
  const nomAffiche = `${parlementaire.prenom} ${parlementaire.nom}`;
  const ancien = statut === undefined ? statutParDefaut(parlementaire, chambre) : null;
  const { groupe, circonscription } = parlementaire;

  const titre = (
    <>
      <span className={classes.photo}>
        <ParlementaireAvatar nom={nomAffiche} photoUrl={parlementaire.photoUrl} decorative />
      </span>
      <span className={classes.nom}>
        <span>{nomAffiche}</span>
        {fonction ? (
          <>
            {" "}
            <Badge tone={fonctionTone} size="sm">
              {fonction}
            </Badge>
          </>
        ) : null}
      </span>
    </>
  );

  const details = (
    <>
      {groupe ? (
        <p className={classes.groupe} title={groupe.nomComplet ?? undefined}>
          <span
            className={classes.pastille}
            style={
              { "--groupe-couleur": couleurGroupe(groupe.nom, groupe.couleur) } as CSSProperties
            }
            aria-hidden="true"
          />
          <span className={classes.sigle}>
            {groupe.nom}
            {groupe.nomComplet && groupe.nomComplet !== groupe.nom ? (
              <span className="clair-visually-hidden">, {groupe.nomComplet}</span>
            ) : null}
          </span>
        </p>
      ) : null}
      {circonscription ? (
        <p className={classes.circonscription}>{libelleCirconscription(circonscription)}</p>
      ) : null}
      {statut ? <p className={classes.statut}>{statut}</p> : null}
      {ancien ? <p className="clair-visually-hidden">{ancien}</p> : null}
    </>
  );

  return (
    <Root
      className={classes.root}
      data-chambre={chambre}
      data-compact={compact || undefined}
      data-selectable={selectable || undefined}
      data-selected={(selectable && selected) || undefined}
    >
      {selectable ? (
        <Card as="article" titleAs={titleAs} className={classes.card} title={titre}>
          {details}
        </Card>
      ) : (
        <Card as="article" titleAs={titleAs} href={href} className={classes.card} title={titre}>
          {details}
        </Card>
      )}
      {selectable ? (
        <>
          <input
            type="checkbox"
            className={classes.case}
            checked={selected}
            disabled={selectionDisabled}
            aria-label={`Comparer ${nomAffiche}`}
            onChange={(event) => onSelectedChange?.(event.currentTarget.checked)}
          />
          <span className={classes.cercle} aria-hidden="true">
            {selected ? <Check /> : null}
          </span>
        </>
      ) : compact ? (
        <ChevronRight className={classes.chevron} aria-hidden="true" />
      ) : null}
    </Root>
  );
};
