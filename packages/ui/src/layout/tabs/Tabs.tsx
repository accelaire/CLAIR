"use client";

import { Tabs as MantineTabs } from "@mantine/core";
import type { ReactNode } from "react";
import classes from "./Tabs.module.css";

export type TabItem = {
  /** Identifiant de l'onglet, repris tel quel dans l'URL (`?onglet=vote`). */
  value: string;
  /** Libellé visible de l'onglet. */
  label: string;
  /**
   * Compteur affiché dans une pastille à côté du libellé : un nombre (mis en forme à la
   * française) ou un texte déjà composé (« 3 · 13 » pour deux comptes).
   */
  count?: number | string;
  /**
   * Libellé complet du compteur pour les lecteurs d'écran (« 3 recours au 49.3, 13 motions de
   * censure »). Indispensable quand `count` est un texte qui réunit plusieurs comptes ; sans
   * lui, le compteur est annoncé tel qu'affiché.
   */
  countLabel?: string;
  /** Icône décorative placée avant le libellé. */
  icon?: ReactNode;
  /** Contenu du panneau. */
  content: ReactNode;
  disabled?: boolean;
};

/**
 * Dessin de la barre d'onglets, repris des trois styles du site :
 * - `barre` : onglets jointifs avec icône et compteur en pastille (scrutins, classements) ;
 * - `souligne` : libellés en taille de texte courant, espacés, soulignés s'ils sont actifs
 *   (fiche d'un parlementaire) ;
 * - `compact` : onglets bas, compteur entre parenthèses dans le libellé (dossiers).
 */
export type TabsVariant = "barre" | "souligne" | "compact";

export type TabsProps = {
  /** Onglets et leurs panneaux. */
  items: TabItem[];
  /** Nom accessible de la liste d'onglets (« Détail du scrutin »). */
  label: string;
  /** Onglet actif en mode contrôlé (par exemple lu dans l'URL). */
  value?: string;
  /** Onglet actif au premier rendu en mode non contrôlé ; le premier par défaut. */
  defaultValue?: string;
  /** Dessin de la barre : `barre` (par défaut), `souligne` ou `compact`. */
  variant?: TabsVariant;
  /** Appelé au changement d'onglet : en mode contrôlé, mettre à jour `value` (et l'URL). */
  onChange?: (value: string) => void;
};

const formatCount = (count: number | string) =>
  typeof count === "number" ? count.toLocaleString("fr-FR") : count;

/**
 * Onglets accessibles (motif « tabs » du W3C, via Mantine) : flèches pour passer d'un onglet à
 * l'autre, panneaux reliés à leur onglet. En mode contrôlé (`value` + `onChange`), l'onglet
 * actif peut vivre dans l'URL. Le compteur est annoncé entre parenthèses, en toutes lettres
 * quand `countLabel` le précise.
 */
export const Tabs = ({
  items,
  label,
  value,
  defaultValue,
  variant = "barre",
  onChange,
}: TabsProps) => (
  <MantineTabs
    value={value}
    defaultValue={value === undefined ? (defaultValue ?? items[0]?.value) : undefined}
    onChange={(next) => {
      if (next !== null) onChange?.(next);
    }}
    color="var(--clair-fond-action)"
    data-variante={variant}
    classNames={{
      root: classes.root,
      list: classes.list,
      tab: classes.tab,
      tabLabel: classes.label,
      tabSection: classes.section,
      panel: classes.panel,
    }}
  >
    <MantineTabs.List aria-label={label}>
      {items.map((item) => (
        <MantineTabs.Tab
          key={item.value}
          value={item.value}
          disabled={item.disabled}
          leftSection={item.icon ? <span aria-hidden="true">{item.icon}</span> : undefined}
          rightSection={
            item.count === undefined ? undefined : (
              <>
                <span className={classes.count} aria-hidden="true">
                  {variant === "compact" ? `(${formatCount(item.count)})` : formatCount(item.count)}
                </span>
                <span className="clair-visually-hidden">
                  {" "}
                  ({item.countLabel ?? formatCount(item.count)})
                </span>
              </>
            )
          }
        >
          {item.label}
        </MantineTabs.Tab>
      ))}
    </MantineTabs.List>
    {items.map((item) => (
      <MantineTabs.Panel key={item.value} value={item.value}>
        {item.content}
      </MantineTabs.Panel>
    ))}
  </MantineTabs>
);
