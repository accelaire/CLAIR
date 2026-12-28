import type { RelationLobbying } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { jourLocal } from "../shared/lobbying/lobbying.ts";
import classes from "./Fiche.module.css";
import { ListeASuite } from "./ListeASuite.tsx";

type Cote = "clients" | "mandats";

/** « Ancien client, ajouté le 1er avril 2024, terminé le 3 mai 2025 ». */
export const dateDeRelation = (r: RelationLobbying, cote: Cote) => {
  const texte = [
    r.ancien ? (cote === "clients" ? "Ancien client" : "Ancien mandat") : null,
    r.dateAjout ? `ajouté le ${jourLocal(r.dateAjout)}` : null,
    r.dateCessation
      ? `${r.ancien ? "terminé" : "se termine"} le ${jourLocal(r.dateCessation)}`
      : null,
  ]
    .filter(Boolean)
    .join(", ");
  return texte.charAt(0).toUpperCase() + texte.slice(1);
};

/** Clients déclarés par l'organisation, ou organisations qui la déclarent comme cliente. */
export const Relations = ({ id, cote }: { id: string; cote: Cote }) => {
  const { Link } = useNavigation();
  return (
    <ListeASuite<RelationLobbying>
      chemin={`/lobbying/${encodeURIComponent(id)}/${cote}`}
      limite={50}
      cle={(relation) => relation.id}
      introduction={
        <p className={classes.contexte}>
          {cote === "clients"
            ? "Organisations pour lesquelles celle-ci déclare agir auprès des responsables publics."
            : "Organisations inscrites au répertoire qui déclarent celle-ci comme cliente."}
        </p>
      }
    >
      {(relations) => (
        <ul className={classes.relations}>
          {relations.map((r) => (
            <li key={r.id}>
              <p className={classes.relation}>
                {r.lobbyiste ? <Link href={`/lobbying/${r.lobbyiste.id}`}>{r.nom}</Link> : r.nom}
              </p>
              <p className={classes.dates}>{dateDeRelation(r, cote)}</p>
            </li>
          ))}
        </ul>
      )}
    </ListeASuite>
  );
};
