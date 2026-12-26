import { Avatar } from "@mantine/core";
import { Building2 } from "lucide-react";
import classes from "./LobbyisteLogo.module.css";

const TAILLES = { sm: 32, md: 48, lg: 64 } as const;

export type LobbyisteLogoProps = {
  /** Nom du représentant d'intérêts (`nom` dans le répertoire de la HATVP). */
  nom: string;
  /**
   * Adresse du logo, calculée par l'application (le composant n'appelle aucun service tiers).
   * Absente ou en erreur : une icône d'immeuble, comme dans apps/web.
   */
  logoUrl?: string | null;
  size?: "sm" | "md" | "lg";
  /** Logo décoratif, quand le nom est écrit juste à côté. */
  decorative?: boolean;
};

/**
 * Logo d'un représentant d'intérêts, ou une icône d'immeuble en repli.
 * Remplace `lobbying/LobbyisteLogo.tsx` de apps/web.
 */
export const LobbyisteLogo = ({
  nom,
  logoUrl,
  size = "md",
  decorative = false,
}: LobbyisteLogoProps) => {
  const libelle = `Logo de ${nom}`;
  return (
    // En span : le logo se place dans un titre (en-tête de la fiche), où une div est invalide.
    <Avatar
      component="span"
      src={logoUrl ?? null}
      alt=""
      size={TAILLES[size]}
      radius="md"
      classNames={{ root: classes.root, image: classes.image }}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : libelle}
      aria-hidden={decorative ? true : undefined}
      imageProps={{ loading: "lazy" }}
    >
      <Building2 className={classes.icone} aria-hidden="true" />
    </Avatar>
  );
};
