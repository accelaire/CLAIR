import { Badge, type BadgeTone, parseStatut, STATUTS, type Statut } from "@clair/ui";
import classes from "./EtatDossier.module.css";

/** Tons d'apps/web pour l'état d'un dossier : « Adopté » n'est qu'une étape, « Promulgué » la fin. */
const TONS: Partial<Record<Statut, BadgeTone>> = {
  en_cours: "avertissement",
  adopte: "info",
  rejete: "erreur",
  promulgue: "succes",
  fusionne: "violet",
  retire: "avertissement",
};

/** État d'un dossier législatif, en pilule (petite étiquette carrée en `xs`) ; un état inconnu est écrit tel quel. */
export const EtatDossier = ({ etat, size = "sm" }: { etat: string; size?: "xs" | "sm" | "md" }) => {
  const statut = parseStatut(etat);
  return (
    <span className={classes.etat} data-size={size} data-statut={statut ?? undefined}>
      <Badge tone={(statut && TONS[statut]) ?? "neutre"} size={size === "md" ? "md" : "sm"}>
        {statut ? STATUTS[statut].label : etat}
      </Badge>
    </span>
  );
};
