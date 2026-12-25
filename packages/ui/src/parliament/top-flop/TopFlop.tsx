"use client";

import { TrendingDown, Trophy, Users } from "lucide-react";
import { type CSSProperties, useId } from "react";
import { Link } from "../../core/link/Link.tsx";
import { type Provenance, ProvenanceLabel } from "../../core/provenance-label/ProvenanceLabel.tsx";
import { EmptyState } from "../../core/query-states/QueryStates.tsx";
import { ShareButton } from "../../layout/share-button/ShareButton.tsx";
import { couleurGroupe } from "../groupe-badge/GroupeBadge.tsx";
import classes from "./TopFlop.module.css";

export type TopFlopItem = {
  id: string;
  /** Nom affiché (« Camille Exemple »). */
  name: string;
  /** Page de la personne ou de l'entité : le nom devient un lien. */
  href?: string;
  /** Valeur du critère ; `null` si elle n'est pas connue. */
  value: number | null;
  /** Rang dans le classement complet ; position dans la liste par défaut. */
  rank?: number;
  /** Précision sous le nom (groupe, chambre). */
  detail?: string;
  /** Couleur du groupe, en pastille devant `detail` ; valeur de l'API, repli sur le sigle. */
  couleur?: string | null;
  /** Photo ; une icône de personne à défaut. */
  photoUrl?: string | null;
};

export type TopFlopProps = {
  /** Critère du classement (« Présence aux scrutins »). */
  criterion: string;
  /** Les valeurs les plus élevées, de la plus haute à la plus basse. */
  top: TopFlopItem[];
  /** Les valeurs les moins élevées, dans l'ordre d'affichage. */
  flop: TopFlopItem[];
  /** Formatage de la valeur (« 98 % ») ; nombre à la française par défaut. */
  formatValue?: (value: number) => string;
  /** Titre de la liste haute ; « Top 5 » par défaut. */
  topTitle?: string;
  /** Titre de la liste basse ; « Flop 5 » par défaut. */
  flopTitle?: string;
  /** Niveau des titres de liste. */
  headingLevel?: 2 | 3 | 4;
  /** Nature des valeurs : un classement est presque toujours calculé par CLAIR. */
  provenance?: Provenance;
  /** Lien vers la méthodologie du calcul. */
  methodologyHref?: string;
};

const numberFormat = new Intl.NumberFormat("fr-FR");

const RankList = ({
  variant,
  title,
  items,
  criterion,
  formatValue,
  headingLevel,
}: {
  variant: "top" | "flop";
  title: string;
  items: TopFlopItem[];
  criterion: string;
  formatValue: (value: number) => string;
  headingLevel: 2 | 3 | 4;
}) => {
  const titleId = useId();
  const Heading = `h${headingLevel}` as const;
  const Icon = variant === "top" ? Trophy : TrendingDown;
  return (
    <section data-variant={variant} aria-labelledby={titleId}>
      <div className={classes.header}>
        <Icon className={classes.icon} aria-hidden="true" />
        <Heading id={titleId} className={classes.title}>
          {title} — {criterion}
        </Heading>
        <ShareButton
          iconOnly
          bare
          label={`Partager : ${title} — ${criterion}`}
          title={`${title} ${criterion} — CLAIR`}
        />
      </div>
      {items.length === 0 ? (
        <EmptyState title="Aucun résultat" />
      ) : (
        <ol className={classes.list} aria-labelledby={titleId}>
          {items.map((item, index) => (
            <li key={item.id} className={classes.item}>
              <span className={classes.rank}>
                <span className="clair-visually-hidden">Rang </span>
                {item.rank ?? index + 1}
              </span>
              <span className={classes.photo} aria-hidden="true">
                {item.photoUrl ? <img src={item.photoUrl} alt="" loading="lazy" /> : <Users />}
              </span>
              <span className={classes.identity}>
                <span className={classes.name}>
                  {item.href ? (
                    <Link href={item.href} className={classes.link}>
                      {item.name}
                    </Link>
                  ) : (
                    item.name
                  )}
                </span>
                {item.detail ? (
                  <span className={classes.detail}>
                    {item.couleur === undefined ? null : (
                      <span
                        className={classes.pastille}
                        style={
                          {
                            "--groupe-couleur": couleurGroupe(item.detail, item.couleur),
                          } as CSSProperties
                        }
                        aria-hidden="true"
                      />
                    )}
                    <span className={classes.detailTexte}>{item.detail}</span>
                  </span>
                ) : null}
              </span>
              <span className={classes.value}>
                <span className="clair-visually-hidden">{criterion} : </span>
                {item.value === null ? (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="clair-visually-hidden">non disponible</span>
                  </>
                ) : (
                  formatValue(item.value)
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
};

/**
 * Deux listes « Top 5 » / « Flop 5 » sur un critère (présence, amendements…) : rang, photo, nom
 * (lien sur toute la carte), groupe et valeur en texte ; mêmes cartes et mêmes couleurs que
 * `TopFlopCards` de apps/web, qu'il remplace. La nature de la donnée est dite aux lecteurs
 * d'écran, et affichée quand un lien mène à la méthodologie.
 */
export const TopFlop = ({
  criterion,
  top,
  flop,
  formatValue = (value) => numberFormat.format(value),
  topTitle = "Top 5",
  flopTitle = "Flop 5",
  headingLevel = 3,
  provenance = "calculee",
  methodologyHref,
}: TopFlopProps) => (
  <div className={classes.topFlop}>
    <div className={classes.columns}>
      <RankList
        variant="top"
        title={topTitle}
        items={top}
        criterion={criterion}
        formatValue={formatValue}
        headingLevel={headingLevel}
      />
      <RankList
        variant="flop"
        title={flopTitle}
        items={flop}
        criterion={criterion}
        formatValue={formatValue}
        headingLevel={headingLevel}
      />
    </div>
    <div className={methodologyHref ? classes.provenance : "clair-visually-hidden"}>
      <ProvenanceLabel provenance={provenance} methodologyHref={methodologyHref} />
    </div>
  </div>
);
