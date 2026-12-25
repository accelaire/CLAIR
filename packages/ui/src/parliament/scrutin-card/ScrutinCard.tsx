"use client";

import type { ScrutinListItem } from "@clair/data";
import { Calendar, CircleCheckBig, CircleX, Tag } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "../../core/badge/Badge.tsx";
import { Card, type CardHeading } from "../../core/card/Card.tsx";
import { ChambreBadge } from "../../core/chambre-badge/ChambreBadge.tsx";
import { parseStatut, STATUTS, type Statut } from "../../core/statut-badge/statuts.ts";
import { Quand } from "../../lib/dates.tsx";
import { libelleThematique } from "../../lib/thematiques.ts";
import classes from "./ScrutinCard.module.css";

/** Ce qu'il faut d'un scrutin (`/scrutins`) pour en faire une carte. */
export type ScrutinCardData = Pick<
  ScrutinListItem,
  | "numero"
  | "chambre"
  | "date"
  | "titre"
  | "sort"
  | "nombrePour"
  | "nombreContre"
  | "nombreAbstention"
> &
  Partial<Pick<ScrutinListItem, "typeVote" | "importance" | "tags">>;

export type ScrutinCardProps = {
  scrutin: ScrutinCardData;
  /** Adresse du scrutin : le titre est l'unique lien de la carte. */
  href: string;
  /**
   * Période qui désambiguïse le numéro (« 2025-2026 », « XVIIe ») :
   * il est réinitialisé à chaque session au Sénat et à chaque législature à l'Assemblée.
   */
  periode?: string | null;
  as?: "div" | "article" | "li";
  titleAs?: CardHeading;
};

const TYPES_VOTE: Record<string, string> = {
  solennel: "Solennel",
  ordinaire: "Ordinaire",
  motion: "Motion",
};

/** Thématiques montrées sur la carte ; les suivantes sont comptées (« +2 »), comme apps/web. */
const TAGS_MAX = 3;

/** Seuil d'importance (classement automatique de 1 à 5) à partir duquel le scrutin est signalé. */
const SEUIL_IMPORTANT = 4;

const nombre = new Intl.NumberFormat("fr-FR");

const ICONES_SORT: Partial<Record<Statut, ReactNode>> = {
  adopte: <CircleCheckBig />,
  rejete: <CircleX />,
};

/**
 * Carte d'un scrutin : numéro, chambre et période, titre (lien vers le scrutin, coupé à deux
 * lignes à l'écran mais lu en entier), date, mode et thématiques (trois au plus) ; à droite, les
 * voix (pour, contre, abstention) et le sort en badge. Même disposition que
 * `scrutins/ScrutinListCard.tsx` de apps/web.
 */
export const ScrutinCard = ({
  scrutin,
  href,
  periode,
  as = "article",
  titleAs = "h3",
}: ScrutinCardProps) => {
  const statut = parseStatut(scrutin.sort);
  const important = (scrutin.importance ?? 0) >= SEUIL_IMPORTANT;
  const typeVote = scrutin.typeVote ? (TYPES_VOTE[scrutin.typeVote] ?? scrutin.typeVote) : null;
  const tags = scrutin.tags ?? [];
  const autresTags = tags.length - TAGS_MAX;

  return (
    <Card
      as={as}
      titleAs={titleAs}
      href={href}
      className={classes.carte}
      title={<span className={classes.titre}>{scrutin.titre}</span>}
      eyebrow={
        <>
          <span className={classes.numero}>Scrutin n°{scrutin.numero}</span>
          <ChambreBadge chambre={scrutin.chambre} size="sm" />
          {periode ? (
            <Badge tone="neutre" size="sm">
              {periode}
            </Badge>
          ) : null}
          {important ? (
            <Badge tone="avertissement" size="sm">
              Important
              <span className="clair-visually-hidden">, classement calculé par CLAIR</span>
            </Badge>
          ) : null}
        </>
      }
    >
      <p className={classes.meta}>
        <span className={classes.item}>
          <Calendar className={classes.icon} aria-hidden="true" />
          <Quand iso={scrutin.date} />
        </span>
        {typeVote ? <span className={classes.type}>{typeVote}</span> : null}
        {tags.length > 0 ? (
          <span className={classes.item}>
            <Tag className={classes.iconTag} aria-hidden="true" />
            <span>
              <span className="clair-visually-hidden">Thématiques : </span>
              {tags.slice(0, TAGS_MAX).map(libelleThematique).join(", ")}
              {autresTags > 0 ? (
                <>
                  {" "}
                  <span aria-hidden="true">+{autresTags}</span>
                  <span className="clair-visually-hidden">
                    {` et ${autresTags} autre${autresTags > 1 ? "s" : ""}`}
                  </span>
                </>
              ) : null}
            </span>
          </span>
        ) : null}
      </p>
      <div className={classes.resultat}>
        <dl className={classes.counts}>
          <div className={classes.pour}>
            <dt className="clair-visually-hidden">Pour</dt>
            <dd>
              <CircleCheckBig aria-hidden="true" />
              {nombre.format(scrutin.nombrePour)}
            </dd>
          </div>
          <div className={classes.contre}>
            <dt className="clair-visually-hidden">Contre</dt>
            <dd>
              <CircleX aria-hidden="true" />
              {nombre.format(scrutin.nombreContre)}
            </dd>
          </div>
          <div className={classes.abstention}>
            <dt className="clair-visually-hidden">Abstention</dt>
            <dd>{nombre.format(scrutin.nombreAbstention)} abs.</dd>
          </div>
        </dl>
        {statut ? (
          <Badge tone={STATUTS[statut].tone} icon={ICONES_SORT[statut]}>
            {STATUTS[statut].label}
          </Badge>
        ) : (
          <Badge tone="neutre">{scrutin.sort}</Badge>
        )}
      </div>
    </Card>
  );
};
