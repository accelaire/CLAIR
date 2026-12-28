import { Aide, useNavigation } from "@clair/ui";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { formatNombre } from "../parlementaires/chambre.ts";
import classes from "./CarteChiffre.module.css";

export type CarteChiffreProps = {
  label: string;
  /** Chiffre, ou texte quand il n'existe pas (« Non mesurable »). */
  value: number | string;
  unit?: string;
  /** Icône décorative. */
  icon: ReactNode;
  /** Précision sur la même ligne que le chiffre (« 52% tous scrutins »). */
  detail?: string;
  /** Mode de calcul, dans la bulle d'aide. */
  help: string;
  /** Onglet de la fiche qui détaille le chiffre : toute la carte y mène. */
  href?: string;
};

/** La rangée des cartes : toute la largeur en grand écran, quel que soit leur nombre. */
export const RangeeChiffres = ({ cartes }: { cartes: readonly CarteChiffreProps[] }) => (
  <ul className={classes.rangee} data-colonnes={Math.min(Math.max(cartes.length, 2), 5)}>
    {cartes.map((carte) => (
      <CarteChiffre key={carte.label} {...carte} />
    ))}
  </ul>
);

/**
 * Chiffre clé d'une fiche, repris de la `StatCard` d'apps/web : libellé et aide au-dessus, chiffre
 * et précision sur une ligne. Le lien est étiré sous le contenu, l'aide reste cliquable au-dessus.
 */
export const CarteChiffre = ({
  label,
  value,
  unit = "",
  icon,
  detail,
  help,
  href,
}: CarteChiffreProps) => {
  const { Link } = useNavigation();
  return (
    <li className={classes.carte} data-lien={href ? true : undefined}>
      {href ? (
        <Link href={href} className={classes.lien} aria-label={`${label} : voir la liste`} />
      ) : null}
      <div className={classes.entete}>
        <span className={classes.icone} aria-hidden="true">
          {icon}
        </span>
        <span>{label}</span>
        <span className={classes.aide}>
          <Aide label={label} learnMoreHref="/comprendre/parlementaire">
            {help}
          </Aide>
        </span>
        {href ? <ChevronRight className={classes.chevron} aria-hidden="true" /> : null}
      </div>
      <p className={classes.ligne}>
        <span className={classes.valeur}>
          {typeof value === "number" ? formatNombre(value) : value}
          {unit}
        </span>
        {detail ? <span className={classes.detail}>{detail}</span> : null}
      </p>
    </li>
  );
};
