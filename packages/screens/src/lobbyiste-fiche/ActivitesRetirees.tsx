import type { ActiviteRetiree } from "@clair/data";
import { ActiviteDeclaree } from "../shared/lobbying/ActiviteDeclaree.tsx";
import { retraitEnLettres } from "../shared/lobbying/lobbying.ts";
import classes from "./Fiche.module.css";
import { Introduction, ListeASuite } from "./ListeASuite.tsx";

/** Fiches que la HATVP ne publie plus et que CLAIR a gardées : à part, et hors de tout compteur. */
export const ActivitesRetirees = ({
  id,
  declarant,
  desinscrite,
}: {
  id: string;
  declarant: string;
  desinscrite: boolean;
}) => (
  <ListeASuite<ActiviteRetiree>
    chemin={`/lobbying/${encodeURIComponent(id)}/activites`}
    filtres={{ retirees: "true" }}
    cle={(activite) => activite.id}
    erreur="Ces déclarations n'ont pas pu être chargées."
    introduction={
      <Introduction>
        CLAIR a relevé ces déclarations au répertoire, où elles ne figurent plus.{" "}
        {desinscrite
          ? "La HATVP garde les déclarations d’une organisation environ cinq ans après sa désinscription."
          : "La HATVP n’indique pas la raison d’un retrait : ce peut être une correction. Elles ne sont pas comptées dans les activités déclarées."}
      </Introduction>
    }
  >
    {(activites) =>
      activites.map((activite) => (
        <article key={activite.id} className={classes.carte}>
          <p className={classes.retrait}>
            {retraitEnLettres(activite.retireeLe, activite.dernierePresenceLe)}
          </p>
          <ActiviteDeclaree activite={activite} declarant={declarant} />
        </article>
      ))
    }
  </ListeASuite>
);
