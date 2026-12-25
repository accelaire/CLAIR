"use client";

import { libelleAlinea, type RenvoiDispositif } from "@clair/data";
import { ChevronDown, ChevronRight, CornerDownRight, FileText, Vote } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import type { CardHeading } from "../../core/card/Card.tsx";
import { Quand } from "../../lib/dates.tsx";
import { useNavigation } from "../../lib/navigation.tsx";
import { GroupeBadge, type GroupeBadgeProps } from "../groupe-badge/GroupeBadge.tsx";
import classes from "./AmendementCard.module.css";
import { SortAmendement } from "./SortAmendement.tsx";
import { TexteAmendement } from "./TexteAmendement.tsx";

/** Ce qu'il faut d'un amendement (`/dossiers/:uid/amendements`, fiches) pour en faire une carte. */
export type AmendementCardData = {
  numero: string;
  articleVise?: string | null;
  /** Alinéa visé, tel que publié (« Après l'alinéa 9 », « 2 » au Sénat). */
  alinea?: string | null;
  /** Son numéro, quand la source ne publie que lui. */
  alineaNumero?: number | null;
  auteurLibelle?: string | null;
  /** Sort brut de l'API (« Adopté », `rejete`, « Irrecevable (art. 40) »…). */
  sort?: string | null;
  /** Exposé sommaire (HTML de la source accepté : il est réduit à son texte). */
  exposeSommaire?: string | null;
  dispositif?: string | null;
  /** Renvois au droit en vigueur cités par le dispositif : liens Légifrance. */
  renvois?: readonly RenvoiDispositif[] | null;
  /** Ceux que cite l'exposé sommaire. */
  renvoisExpose?: readonly RenvoiDispositif[] | null;
  dateDepot?: string | null;
  texteRef?: string | null;
  /** Amendement que celui-ci sous-amende. */
  amendementParent?: { numero: string; auteurLibelle?: string | null } | null;
};

export type AmendementCardLink = { label: string; href: string };

export type AmendementCardProps = {
  amendement: AmendementCardData;
  /** Groupe de l'auteur (sigle, nom complet, couleur de l'API). */
  groupe?: Pick<GroupeBadgeProps, "sigle" | "nom" | "couleur"> | null;
  /** Affiche l'auteur (masqué sur la fiche de l'auteur lui-même). */
  showAuteur?: boolean;
  /** Adresse de l'amendement parent : la mention « Sous-amendement à… » devient un lien. */
  parentHref?: string;
  /** Bloc « D'où vient ce texte ? », sous le texte, avant les liens ; il porte sa propre mise en page. */
  origine?: ReactNode;
  /** Sous-amendements et discussions de l'amendement, en bas de la carte. */
  seance?: ReactNode;
  /** Scrutins publics où l'amendement a été mis aux voix. */
  scrutins?: Array<{ numero: number | string; href: string }>;
  /** Dossier législatif de l'amendement. */
  dossier?: AmendementCardLink | null;
  /** Amendement visé par le lien qui a ouvert la page : mis en évidence. */
  highlighted?: boolean;
  /** Ancre de la carte (`id`), pour y renvoyer depuis un autre amendement. */
  id?: string;
  as?: "div" | "article" | "li";
  titleAs?: CardHeading;
};

/** « 4 mars 2026 », mois abrégé. */
const jourCourt = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/Paris",
});

/** Texte d'un fragment HTML de la source (balises retirées, espaces insécables remplacés). */
const texteDe = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Premier nom d'une liste de signataires (« Mme A, M. B et M. C » → « Mme A »). */
const premierAuteur = (libelle: string | null | undefined) =>
  libelle?.split(/,\s*|\s+et\s+/u)[0]?.trim() || null;

/** « de M. X », mais « du Gouvernement ». */
const deLAuteur = (auteur: string) =>
  /^le gouvernement$/iu.test(auteur) ? "du Gouvernement" : `de ${auteur}`;

const SOUS_TITRE: Record<CardHeading, CardHeading> = {
  h2: "h3",
  h3: "h4",
  h4: "h5",
  h5: "h6",
  h6: "h6",
};

/** Une carte repliée coupe-t-elle ce texte ? Trois lignes font environ 150 caractères sur mobile. */
const depasse = (texte: string) => texte.length > 150 || texte.split("\n").length > 3;

/**
 * Carte d'un amendement : numéro, article visé et sort sur une ligne, auteur et groupe, texte de
 * l'amendement (avec ses liens Légifrance) puis exposé sommaire, coupés à trois lignes jusqu'à
 * « Lire en entier », liens vers les scrutins et le dossier.
 * Reprend `ExpandableAmendementCard.tsx` et `ContenuAmendement.tsx` de apps/web.
 */
export const AmendementCard = ({
  amendement,
  groupe,
  showAuteur = true,
  parentHref,
  origine,
  seance,
  scrutins = [],
  dossier,
  highlighted = false,
  id,
  as = "article",
  titleAs = "h3",
}: AmendementCardProps) => {
  const { Link } = useNavigation();
  const [ouvert, setOuvert] = useState(false);
  const contenuId = useId();
  const Heading = titleAs;
  const SubHeading = SOUS_TITRE[titleAs];
  const cible = [amendement.articleVise, libelleAlinea(amendement)].filter(Boolean).join(", ");
  const parent = amendement.amendementParent;
  const auteurParent = premierAuteur(parent?.auteurLibelle);
  const expose = amendement.exposeSommaire ? texteDe(amendement.exposeSommaire) : "";
  const dispositif = amendement.dispositif ? texteDe(amendement.dispositif) : "";
  const repliable = depasse(dispositif) || depasse(expose);

  const libelleParent = parent
    ? `l'amendement n° ${parent.numero}${auteurParent ? ` ${deLAuteur(auteurParent)}` : ""}`
    : "";
  const Racine = as;

  return (
    <Racine id={id} className={classes.root} data-highlighted={highlighted || undefined}>
      <div className={classes.entete}>
        <div className={classes.titre}>
          <Heading className={classes.numero}>
            <span className="clair-visually-hidden">Amendement </span>
            <span>n°{amendement.numero}</span>
          </Heading>
          {cible ? (
            <p className={classes.cible}>
              <span aria-hidden="true">• </span>
              <span>{cible}</span>
            </p>
          ) : null}
        </div>
        <SortAmendement sort={amendement.sort} />
      </div>
      {parent ? (
        <p className={classes.parent}>
          <CornerDownRight className={classes.icon} aria-hidden="true" />
          <span>
            Sous-amendement à{" "}
            {parentHref ? (
              <Link href={parentHref} className={classes.lien}>
                {libelleParent}
              </Link>
            ) : (
              libelleParent
            )}
          </span>
        </p>
      ) : null}
      {showAuteur && (amendement.auteurLibelle || groupe) ? (
        <div className={classes.auteur}>
          {amendement.auteurLibelle ? (
            <p
              className={classes.auteurs}
              data-ouvert={ouvert || undefined}
              title={amendement.auteurLibelle}
            >
              {amendement.auteurLibelle}
            </p>
          ) : null}
          {groupe ? (
            <GroupeBadge sigle={groupe.sigle} nom={groupe.nom} couleur={groupe.couleur} size="sm" />
          ) : null}
        </div>
      ) : null}
      <div id={contenuId} className={classes.contenu}>
        {!dispositif && !expose ? <p className={classes.sansTexte}>Texte non disponible</p> : null}
        {dispositif && amendement.dispositif ? (
          <section>
            <SubHeading className={classes.sectionTitle}>
              Texte de l'amendement<span> · la modification proposée</span>
            </SubHeading>
            <div className={classes.dispositif}>
              {/* Brut : les positions des renvois portent sur le texte tel que l'API le sert. */}
              <TexteAmendement
                texte={amendement.dispositif}
                renvois={amendement.renvois ?? undefined}
                replie={!ouvert}
              />
            </div>
          </section>
        ) : null}
        {expose && amendement.exposeSommaire ? (
          <section className={classes.expose}>
            <SubHeading className={classes.sectionTitle}>
              Exposé sommaire<span> · les raisons données par ses auteurs</span>
            </SubHeading>
            <TexteAmendement
              texte={amendement.exposeSommaire}
              renvois={amendement.renvoisExpose ?? undefined}
              replie={!ouvert}
            />
          </section>
        ) : null}
      </div>
      {repliable ? (
        <button
          type="button"
          className={classes.bascule}
          aria-expanded={ouvert}
          aria-controls={contenuId}
          onClick={() => setOuvert((valeur) => !valeur)}
        >
          <ChevronDown aria-hidden="true" />
          {ouvert ? "Réduire" : "Lire en entier"}
        </button>
      ) : null}
      {origine}
      {scrutins.length > 0 || dossier ? (
        <ul className={classes.links}>
          {scrutins.map((scrutin) => (
            <li key={scrutin.href}>
              <Link href={scrutin.href} className={classes.vote}>
                <Vote aria-hidden="true" />
                Voir le vote n°{scrutin.numero}
                <ChevronRight className={classes.petit} aria-hidden="true" />
              </Link>
            </li>
          ))}
          {dossier ? (
            <li className={classes.itemDossier}>
              <Link href={dossier.href} className={classes.dossier}>
                <FileText aria-hidden="true" />
                <span className="clair-visually-hidden">Dossier : </span>
                <span className={classes.tronque}>{dossier.label}</span>
              </Link>
            </li>
          ) : null}
        </ul>
      ) : null}
      {amendement.dateDepot || amendement.texteRef ? (
        <p className={classes.footer}>
          {amendement.dateDepot ? (
            <span>
              Déposé le <Quand iso={amendement.dateDepot} format={jourCourt} />
            </span>
          ) : null}
          {amendement.texteRef ? (
            <span className={classes.reference}>
              {amendement.dateDepot ? <span aria-hidden="true">• </span> : null}
              <span className="clair-visually-hidden">Texte </span>
              <span>{amendement.texteRef}</span>
            </span>
          ) : null}
        </p>
      ) : null}
      {seance}
    </Racine>
  );
};
