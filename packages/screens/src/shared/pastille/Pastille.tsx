import { parseStatut, STATUTS, type Statut } from "@clair/ui";
import type { ReactNode } from "react";
import classes from "./Pastille.module.css";

export type TonPastille =
  "assemblee" | "senat" | "succes" | "erreur" | "avertissement" | "info" | "neutre";

export type PastilleProps = {
  ton: TonPastille;
  /** 10 px dans les lignes denses (défaut), 12 px ailleurs. */
  taille?: "xs" | "sm";
  children: ReactNode;
};

/** Petite étiquette à fond pâle des lignes denses, comme les `badge-*` de apps/web. */
export const Pastille = ({ ton, taille = "xs", children }: PastilleProps) => (
  <span className={classes.pastille} data-ton={ton} data-taille={taille}>
    {children}
  </span>
);

/** Chambre en pastille : « AN » ou « Sénat », nom entier à la demande. */
export const PastilleChambre = ({
  chambre,
  entier = false,
  taille,
}: {
  chambre: string;
  entier?: boolean;
  taille?: PastilleProps["taille"];
}) => {
  if (chambre === "congres")
    return (
      <Pastille ton="neutre" taille={taille}>
        Congrès
      </Pastille>
    );
  if (chambre === "senat")
    return (
      <Pastille ton="senat" taille={taille}>
        Sénat
      </Pastille>
    );
  return (
    <Pastille ton="assemblee" taille={taille}>
      {entier ? "Assemblée nationale" : <abbr title="Assemblée nationale">AN</abbr>}
    </Pastille>
  );
};

/** Issue d'un vote en pastille : « Adopté » ou « Rejeté ». */
export const PastilleSort = ({
  sort,
  taille,
}: {
  sort: string;
  taille?: PastilleProps["taille"];
}) => {
  const adopte = /^adopt/i.test(sort);
  return (
    <Pastille ton={adopte ? "succes" : "erreur"} taille={taille}>
      {adopte ? "Adopté" : "Rejeté"}
    </Pastille>
  );
};

/** Teinte de l'état d'un dossier ou d'un sujet, celle de `DOSSIER_ETAT_CONFIG` dans apps/web. */
const TON_ETAT: Partial<Record<Statut, TonPastille>> = {
  en_cours: "avertissement",
  adopte: "info",
  rejete: "erreur",
  promulgue: "succes",
  retire: "avertissement",
};

/** État d'un dossier en pastille ; rien pour un état inconnu. */
export const PastilleEtat = ({
  etat,
  taille,
}: {
  etat: string | null | undefined;
  taille?: PastilleProps["taille"];
}) => {
  const statut = parseStatut(etat);
  return statut ? (
    <Pastille ton={TON_ETAT[statut] ?? "neutre"} taille={taille}>
      {STATUTS[statut].label}
    </Pastille>
  ) : null;
};
