import type { PersonneGouvernement } from "@clair/data";
import { creditPhoto, initiales, photoDe } from "./gouvernements.ts";
import classes from "./Portrait.module.css";

export type PortraitImageProps = {
  personne: { prenom: string; nom: string };
  photo: string | null;
  /** Crédit de la photo, en infobulle. */
  credit?: string;
  /** 36, 48, 64, 80 ou 192 px. */
  taille?: "sm" | "md" | "carte" | "lg" | "xl";
};

/** Portrait d'après une photo déjà choisie et son crédit déjà écrit ; sans photo, les initiales. */
export const PortraitImage = ({ personne, photo, credit, taille = "sm" }: PortraitImageProps) => (
  <span className={classes.portrait} data-taille={taille} title={credit}>
    {photo ? (
      <img src={photo} alt="" loading={taille === "xl" ? "eager" : "lazy"} />
    ) : (
      <span aria-hidden="true">{initiales(personne)}</span>
    )}
  </span>
);

/**
 * Portrait d'une personne du Gouvernement : photo de sa fiche, sinon de Wikimedia Commons, sinon
 * ses initiales. Décoratif : le nom est toujours écrit à côté. Reprise de `portrait.tsx`, apps/web.
 */
export const Portrait = ({
  personne,
  taille,
}: {
  personne: Pick<PersonneGouvernement, "prenom" | "nom" | "parlementaire" | "photo">;
  taille?: PortraitImageProps["taille"];
}) => (
  <PortraitImage
    personne={personne}
    photo={photoDe(personne)}
    credit={
      personne.photo && !personne.parlementaire?.photoUrl ? creditPhoto(personne.photo) : undefined
    }
    taille={taille}
  />
);
