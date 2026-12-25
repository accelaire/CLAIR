import { useApiQuery } from "@clair/api-client";
import type { PetitionResume } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { ArrowRight, Landmark } from "lucide-react";
import { PetitionCard } from "../shared/petitions/PetitionCard.tsx";
import classes from "./PetitionsListeScreen.module.css";

/**
 * Bandeau « Dernières étapes au Parlement » : la liste est triée par signatures, lui donne
 * l'actualité. Facultatif : rien tant qu'il n'est pas chargé, ni en cas d'échec.
 */
export const DernieresEtapes = ({ jour, toutesHref }: { jour: string; toutesHref: string }) => {
  const { Link } = useNavigation();
  const { data: petitions = [] } = useApiQuery<PetitionResume[]>("/petitions/dernieres-etapes");
  if (petitions.length === 0) return null;
  return (
    <section className={classes.etapes} aria-labelledby="dernieres-etapes">
      <div className={classes.etapesEntete}>
        <h2 id="dernieres-etapes">
          <Landmark aria-hidden="true" />
          Dernières étapes au Parlement
        </h2>
        <Link href={toutesHref}>
          Toutes, par étape la plus récente
          <ArrowRight aria-hidden="true" />
        </Link>
      </div>
      <div className={classes.grille}>
        {petitions.map((petition) => (
          <PetitionCard
            key={`${petition.chambre}-${petition.numero}`}
            petition={petition}
            jour={jour}
          />
        ))}
      </div>
    </section>
  );
};
