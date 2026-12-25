import type { LucideIcon } from "lucide-react";
import type { Step } from "../shared/editorial/Steps.tsx";
import type { Block } from "../shared/rich-text/rich-text.ts";

/** Étiquette d'une carte (position de vote, état d'un dossier, sort d'un amendement). */
export type ArticleBadge = {
  label: string;
  tone:
    | "succes"
    | "erreur"
    | "avertissement"
    | "info"
    | "violet"
    | "ciel"
    | "pour"
    | "absent"
    | "contre"
    | "sort-adopte"
    | "sort-rejete"
    | "sort-retire"
    | "sort-tombe"
    | "sort-irrecevable"
    | "sort-attente";
  /** Étiquette posée comme un titre, plus près du texte (types de saisine). */
  serre?: boolean;
  /** Libellé sans demi-gras (états d'un dossier). */
  fin?: boolean;
};

export type ArticleCard = {
  /** Ancre de la carte, citée par d'autres pages. */
  id?: string;
  /** Petite ligne au-dessus du titre (« Article 49, alinéa 3 »). */
  surtitre?: string;
  title?: string;
  /** Titre de la couleur du texte courant. */
  titreDiscret?: boolean;
  /** Icône décorative placée avant le titre. */
  icon?: LucideIcon;
  badge?: ArticleBadge;
  blocks: readonly Block[];
};

export type ArticleBlock =
  | Block
  | {
      type: "cards";
      columns: 1 | 2 | 3;
      cards: readonly ArticleCard[];
      /** Écart entre les cartes, 16 px par défaut. */
      ecart?: "serre";
      /** Puces des listes : rondes et bleues, au lieu des puces ordinaires. */
      puces?: "point";
      /** Liste longue : seules les `visible` premières cartes sont affichées d'abord. */
      collapsible?: { visible: number; moreLabel: string };
    }
  | { type: "steps"; steps: readonly Step[] };

export type ArticleSection = {
  /** Ancre citée par d'autres pages (`#saisine`, `#amendements-sort`). */
  id?: string;
  title: string;
  /**
   * Place des cartes ou étapes après un texte : `large` à 24 px (défaut), `moyen` à 16 px,
   * `suivi` à 12 px, dans le fil des paragraphes.
   */
  rythme?: "large" | "moyen" | "suivi";
  /** Écart sous le titre, 16 px par défaut, 24 px en `large`. */
  tete?: "large";
  blocks: readonly ArticleBlock[];
};

export type ArticleAction = { label: string; href: string; icon?: LucideIcon };

/** Fiche « Comprendre » : un thème institutionnel expliqué simplement. */
export type ComprendreArticle = {
  slug: string;
  title: string;
  /** Titre court de la carte sur la page d'accueil de la rubrique. */
  shortTitle: string;
  icon: LucideIcon;
  /** Résumé affiché sur la page d'accueil de la rubrique. */
  summary: string;
  /** Encart « Explorez les données en temps réel sur CLAIR ». */
  liveData?: { title: string; actions: readonly ArticleAction[] };
  sections: readonly ArticleSection[];
  /** Liens d'exploration en fin de fiche (le premier est l'action principale). */
  actions: readonly ArticleAction[];
};
