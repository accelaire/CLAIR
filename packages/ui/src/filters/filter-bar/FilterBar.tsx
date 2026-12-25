"use client";

import { Drawer } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { SlidersHorizontal, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../../core/button/Button.tsx";
import classes from "./FilterBar.module.css";

/** Filtre actif (« Groupe : SOC »), retirable un par un au clavier et au lecteur d'écran. */
export type ActiveFilter = {
  /** Clé stable (nom du paramètre d'URL et valeur, par exemple `groupe=SOC`). */
  id: string;
  /** Libellé lisible hors contexte. */
  label: string;
  /** Retire ce filtre (l'écran met l'URL à jour). */
  onRemove: () => void;
};

export type FilterBarProps = {
  /** Filtres (ChambreSwitch, MultiSelectFilter…) : en ligne sur grand écran, dans un tiroir sur mobile. */
  children: ReactNode;
  /** Recherche, toujours visible (aussi sur mobile, à côté du bouton « Filtres »). */
  search?: ReactNode;
  /**
   * Filtres actifs : leur nombre s'affiche sur le bouton « Filtres », et leur liste retirable
   * n'apparaît qu'au focus clavier (apps/web n'affiche pas de pastilles).
   */
  activeFilters?: ActiveFilter[];
  /** Nombre de filtres actifs, si différent du nombre de filtres listés. */
  activeCount?: number;
  /** Réinitialise tous les filtres ; le bouton n'apparaît que si un filtre est actif. */
  onReset?: () => void;
  /** Nom du groupe de filtres et titre du tiroir. */
  label?: string;
  /**
   * Résumé des choix en cours (« Critère : Présence »), affiché sur mobile à côté du bouton qui
   * ouvre le tiroir : les filtres repliés restent lisibles sans l'ouvrir.
   */
  summary?: ReactNode;
  /**
   * Sur grand écran, la recherche prend place dans la rangée des filtres (par défaut, comme dans
   * apps/web). `false` : elle occupe seule une ligne au-dessus.
   */
  searchInline?: boolean;
  /** Plafonne la recherche à 260 px sur grand écran, quand les filtres sont nombreux. */
  searchLimited?: boolean;
};

/** « 1 filtre actif », « 3 filtres actifs ». */
const countLabel = (count: number) =>
  `${count} filtre${count > 1 ? "s" : ""} actif${count > 1 ? "s" : ""}`;

/**
 * Barre de filtres d'une liste : recherche, filtres et lien « Effacer ». Sur mobile, les filtres
 * passent dans un tiroir ouvert par le bouton « Filtres », qui porte leur nombre. L'état reste dans l'URL : la barre ne fait que l'afficher.
 * Remplace `components/FilterBar.tsx` de apps/web (sans framer-motion).
 */
export const FilterBar = ({
  children,
  search,
  activeFilters = [],
  activeCount,
  onReset,
  label = "Filtres",
  summary,
  searchInline = true,
  searchLimited = false,
}: FilterBarProps) => {
  const [opened, { open, close }] = useDisclosure(false);
  const count = activeCount ?? activeFilters.length;
  const canReset = count > 0 && onReset !== undefined;

  return (
    <section className={classes.root} aria-label={label}>
      <div
        className={classes.bar}
        data-search-inline={searchInline || undefined}
        data-search-limited={searchLimited || undefined}
      >
        {search ? <div className={classes.search}>{search}</div> : null}
        <div className={classes.filters}>{children}</div>
        <div className={classes.mobileOnly}>
          <Button
            variant="secondaire"
            icon={<SlidersHorizontal />}
            aria-expanded={opened}
            aria-haspopup="dialog"
            className={classes.ouvrir}
            onClick={open}
          >
            Filtres
            {count > 0 ? (
              <>
                <span className={`${classes.count} clair-chiffres`} aria-hidden="true">
                  {count}
                </span>
                <span className="clair-visually-hidden">, {countLabel(count)}</span>
              </>
            ) : null}
          </Button>
          {summary ? <p className={classes.summary}>{summary}</p> : null}
        </div>
        {canReset ? (
          <div className={classes.desktopOnly}>
            <button type="button" className={classes.effacer} onClick={onReset}>
              <X aria-hidden="true" />
              Effacer
            </button>
          </div>
        ) : null}
      </div>

      {activeFilters.length > 0 ? (
        <ul className={classes.pills} aria-label="Filtres actifs">
          {activeFilters.map((filter) => (
            <li key={filter.id} className={classes.pill}>
              <span>{filter.label}</span>
              <Button
                variant="tertiaire"
                size="sm"
                icon={<X />}
                aria-label={`Retirer le filtre ${filter.label}`}
                className={classes.remove}
                onClick={filter.onRemove}
              />
            </li>
          ))}
        </ul>
      ) : null}

      <Drawer.Root opened={opened} onClose={close} position="bottom" size="auto">
        <Drawer.Overlay />
        <Drawer.Content className={classes.tiroir}>
          <Drawer.Header className={classes.tiroirEntete}>
            <Drawer.Title className={classes.tiroirTitre}>Filtres</Drawer.Title>
            <div className={classes.tiroirActions}>
              {canReset ? (
                <button
                  type="button"
                  className={classes.effacer}
                  onClick={() => {
                    onReset();
                    close();
                  }}
                >
                  Réinitialiser
                </button>
              ) : null}
              <Drawer.CloseButton
                className={classes.fermer}
                aria-label="Fermer les filtres"
                icon={<X aria-hidden="true" />}
              />
            </div>
          </Drawer.Header>
          <Drawer.Body className={classes.tiroirCorps}>{children}</Drawer.Body>
          <div className={classes.tiroirPied}>
            <Button variant="primaire" fullWidth onClick={close}>
              Appliquer
            </Button>
          </div>
        </Drawer.Content>
      </Drawer.Root>
    </section>
  );
};
