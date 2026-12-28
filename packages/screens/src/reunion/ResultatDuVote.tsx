import type { ScrutinDeSeance } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { Vote } from "lucide-react";
import { PastilleSort } from "../shared/pastille/Pastille.tsx";
import { scrutinHref } from "../shared/scrutins.ts";
import classes from "./ResultatDuVote.module.css";

/**
 * Résultat d'un vote posé dans le fil du débat : verdict écrit, barre et les trois décomptes
 * (« adopté par 84 voix contre 79 » ne raconte pas la même séance que « 400 contre 12 »).
 */
export const ResultatDuVote = ({
  scrutin,
  suivi = false,
}: {
  scrutin: ScrutinDeSeance;
  /** Le vote d'où l'on arrive. */
  suivi?: boolean;
}) => {
  const { Link } = useNavigation();
  const { nombrePour, nombreContre, nombreAbstention } = scrutin;
  const total = nombrePour + nombreContre + nombreAbstention;
  const part = (nombre: number) => ({ width: `${(nombre / total) * 100}%` });
  return (
    <Link
      href={scrutinHref(scrutin)}
      aria-current={suivi ? "true" : undefined}
      className={classes.vote}
    >
      <span className={classes.entete}>
        <Vote aria-hidden="true" />
        <span className={classes.numero}>Vote n°{scrutin.numero}</span>
        <PastilleSort sort={scrutin.sort} taille="sm" />
        {suivi ? <span className={classes.consulte}>Le vote que vous consultiez</span> : null}
      </span>
      <span className={classes.titre}>
        <span>{scrutin.titre}</span>
      </span>
      {total > 0 ? (
        <span className={classes.resultat}>
          <span className={classes.barre} aria-hidden="true">
            <span data-position="pour" style={part(nombrePour)} />
            <span data-position="abstention" style={part(nombreAbstention)} />
            <span data-position="contre" style={part(nombreContre)} />
          </span>
          <span className={classes.voix}>
            <span data-position="pour">{nombrePour} pour</span> ·{" "}
            <span data-position="contre">{nombreContre} contre</span> · {nombreAbstention}{" "}
            <abbr title={nombreAbstention > 1 ? "abstentions" : "abstention"}>abst.</abbr>
          </span>
        </span>
      ) : null}
    </Link>
  );
};
