import type { PetitionVisant } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { useId } from "react";
import classes from "./PetitionsVisant.module.css";
import { cheminPetition, signaturesEnClair } from "./petitions.ts";

/**
 * Pétitions suivies qui citent ce texte ou le désignent (pages dossier et sujet) ; rien sans
 * pétition. « Désigne » est un rapprochement automatique, dit comme tel ; la phrase qui le justifie
 * est sur la fiche de la pétition.
 */
export const PetitionsVisant = ({ petitions }: { petitions: PetitionVisant[] | undefined }) => {
  const { Link } = useNavigation();
  const titre = useId();
  if (!petitions || petitions.length === 0) return null;
  return (
    <section className={classes.bloc} aria-labelledby={titre}>
      <h2 id={titre} className={classes.titre}>
        {petitions.length > 1 ? "Pétitions sur ce texte" : "Pétition sur ce texte"}
      </h2>
      <ul className={classes.liste}>
        {petitions.map((p) => (
          <li key={`${p.chambre}-${p.numero}`}>
            <Link href={cheminPetition(p)}>
              Pétition n° {p.numero} : {p.titre}
            </Link>
            <span>
              {signaturesEnClair(p.signatures)} ·{" "}
              {p.relation === "designe" ? "le désigne (rapprochement automatique)" : "le cite"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};
