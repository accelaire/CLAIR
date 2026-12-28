import { useNavigation } from "@clair/ui";
import { Vote } from "lucide-react";
import { libelleSort } from "../parlementaires/chambre.ts";
import { scrutinHref } from "../scrutins.ts";
import classes from "./PastilleVote.module.css";

export type PastilleVoteProps = {
  scrutin: { numero: number; sort: string; chambre?: string | null; session?: string | null };
};

/** Un vote en pastille : « Vote n°12 Adopté », liée au scrutin. */
export const PastilleVote = ({ scrutin }: PastilleVoteProps) => {
  const { Link } = useNavigation();
  const sort = libelleSort(scrutin.sort);
  return (
    <Link href={scrutinHref(scrutin)} className={classes.pastille}>
      <Vote aria-hidden="true" />
      Vote n°{scrutin.numero}{" "}
      <span className={classes.sort} data-adopte={sort === "Adopté" || undefined}>
        {sort}
      </span>
    </Link>
  );
};
