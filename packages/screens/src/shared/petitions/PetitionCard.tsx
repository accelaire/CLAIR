import type { PetitionResume } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { CalendarDays, PenLine } from "lucide-react";
import { EtiquettePetition } from "./EtiquettePetition.tsx";
import classes from "./PetitionCard.module.css";
import {
  cheminPetition,
  dateLongue,
  estAVenir,
  libelleEtape,
  signaturesEnClair,
  TON_ETAPE,
} from "./petitions.ts";

export type PetitionCardProps = {
  petition: PetitionResume;
  /** Jour affiché (`AAAA-MM-JJ`, Paris) : une étape datée après lui est annoncée, pas accomplie. */
  jour: string;
  /** Faux dans l'onglet d'une commission, où elle est la même pour toutes. */
  avecCommission?: boolean;
  /** Niveau du titre. */
  titreAs?: "h2" | "h3";
};

/**
 * Carte d'une pétition (`/petitions`, onglet d'une commission, accueil) : la collecte et la dernière
 * étape du parcours, jamais le statut de la plateforme, qui vaut « ouverte » par défaut à la source.
 */
export const PetitionCard = ({
  petition: p,
  jour,
  avecCommission = true,
  titreAs: Titre = "h3",
}: PetitionCardProps) => {
  const { Link } = useNavigation();
  return (
    <Link href={cheminPetition(p)} className={classes.carte}>
      <div className={classes.etiquettes}>
        <EtiquettePetition ton={p.chambre === "senat" ? "senat" : "assemblee"}>
          {p.chambre === "senat" ? "Sénat" : <abbr title="Assemblée nationale">AN</abbr>}
        </EtiquettePetition>
        <EtiquettePetition ton={p.collecte === "ouverte" ? "emeraude" : "neutre"}>
          {p.collecte === "ouverte" ? "Signatures ouvertes" : "Collecte close"}
        </EtiquettePetition>
        {p.etape ? (
          <EtiquettePetition ton={TON_ETAPE[p.etape]}>
            {libelleEtape(p.etape, p.etapeDate, jour)}
            {p.etapeDate
              ? ` ${estAVenir(p.etapeDate, jour) ? "le" : "·"} ${dateLongue(p.etapeDate)}`
              : null}
          </EtiquettePetition>
        ) : null}
      </div>
      <Titre className={classes.titre}>{p.titre}</Titre>
      <p className={classes.extrait}>{p.extrait}</p>
      <div className={classes.precisions}>
        <span className={classes.signatures}>
          <PenLine aria-hidden="true" />
          {signaturesEnClair(p.signatures)}
        </span>
        <span>
          <CalendarDays aria-hidden="true" />
          Publiée le {dateLongue(p.datePublication)}
        </span>
        <span>n° {p.numero}</span>
        {avecCommission && p.commission ? (
          <span className={classes.commission}>{p.commission.nom}</span>
        ) : null}
        {p.typeSource ? <span>{p.typeSource}</span> : null}
      </div>
    </Link>
  );
};
