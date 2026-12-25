"use client";

import { Button, useNavigation } from "@clair/ui";
import { AlertCircle, ArrowLeft, LoaderCircle, Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import classes from "./Comparaison.module.css";

/** En-tête d'un comparateur : retour à la liste, titre, phrase et ligne de sources. */
export const EnTeteComparaison = ({
  liste,
  titre,
  description,
  sources,
}: {
  liste: string;
  titre: string;
  description: string;
  sources?: ReactNode;
}) => {
  const { Link } = useNavigation();
  return (
    <header className={classes.entete}>
      <Link href={liste} className={classes.retour}>
        <ArrowLeft aria-hidden="true" />
        Retour à la liste
      </Link>
      <h1>{titre}</h1>
      <p className={classes.description}>{description}</p>
      {sources}
    </header>
  );
};

/** Attente des chiffres comparés. */
export const ChargementComparaison = () => (
  <div className={classes.chargement} role="status">
    <LoaderCircle aria-hidden="true" />
    <span className="clair-visually-hidden">Chargement de la comparaison…</span>
  </div>
);

/** Moins de deux éléments choisis : rien à comparer, retour à la liste. */
export const SelectionInsuffisante = ({
  message,
  liste,
  titreAs: Titre = "h1",
}: {
  message: string;
  liste: string;
  titreAs?: "h1" | "h2";
}) => (
  <div className={classes.insuffisant}>
    <AlertCircle aria-hidden="true" />
    <Titre>Sélection insuffisante</Titre>
    <p>{message}</p>
    <Button href={liste} icon={<ArrowLeft />}>
      Retour à la liste
    </Button>
  </div>
);

/** Carte en pointillés qui ramène à la liste pour y choisir un élément de plus. */
export const AjouterAComparer = ({ href, libelle }: { href: string; libelle: string }) => {
  const { Link } = useNavigation();
  return (
    <li className={classes.ajout}>
      <Link href={href} rel="nofollow" className={classes.ajouter}>
        <Plus aria-hidden="true" />
        {libelle}
      </Link>
    </li>
  );
};

/** Cartes en tête d'un comparateur, puis la carte en pointillés qui ramène à la liste. */
export const CartesComparees = ({
  label,
  ajouter,
  children,
}: {
  label: string;
  /** Absent quand le maximum est atteint. */
  ajouter?: { href: string; libelle: string };
  children: ReactNode;
}) => (
  <ul className={classes.cartes} aria-label={label}>
    {children}
    {ajouter ? <AjouterAComparer {...ajouter} /> : null}
  </ul>
);

/** Un élément comparé : portrait, nom lié à sa page, précisions, et la croix qui le retire. */
export const CarteComparee = ({
  portrait,
  nom,
  href,
  retirer,
  children,
}: {
  portrait: ReactNode;
  nom: string;
  href: string | null;
  /** Adresse de la comparaison sans lui, et nom accessible de la croix. */
  retirer: { href: string; libelle: string };
  children?: ReactNode;
}) => {
  const { Link } = useNavigation();
  return (
    <li className={classes.carte}>
      {portrait}
      <h2>{href ? <Link href={href}>{nom}</Link> : nom}</h2>
      {children}
      <Link
        href={retirer.href}
        rel="nofollow"
        className={classes.retirer}
        aria-label={retirer.libelle}
      >
        <X aria-hidden="true" />
      </Link>
    </li>
  );
};

/** Période d'un élément comparé, en plus petit que la ligne du dessus. */
export const DatesComparees = ({ children }: { children: ReactNode }) => (
  <p className={classes.dates}>{children}</p>
);

/** Pastille d'un gouvernement encore en fonction. */
export const Provisoire = () => (
  <span className={classes.provisoire}>En fonction : chiffres provisoires</span>
);
