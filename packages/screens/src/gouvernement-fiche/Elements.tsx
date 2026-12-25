import type {
  CouvertureChiffres,
  MotionDuBilan,
  PersonneGouvernement,
  ProjetLoi,
} from "@clair/data";
import { Aide, useNavigation } from "@clair/ui";
import { Fragment, type ReactNode } from "react";
import {
  dateLongue,
  initiales,
  LIBELLES_STADE,
  lienPersonne,
  nomPersonne,
} from "../shared/gouvernements/gouvernements.ts";
import { scrutinHref } from "../shared/scrutins.ts";
import classes from "./Elements.module.css";

/** Le nom d'une personne, dans la couleur du texte ; lié à sa fiche, sinon à sa page de membre du Gouvernement. */
export const Nom = ({ personne }: { personne: PersonneGouvernement }) => {
  const { Link } = useNavigation();
  const fiche = lienPersonne(personne);
  return fiche ? (
    <Link href={fiche} className={classes.nom}>
      {nomPersonne(personne)}
    </Link>
  ) : (
    <span>{nomPersonne(personne)}</span>
  );
};

/** Bloc qui mène à la page de la personne ; un simple cadre quand elle n'en a pas. */
export const BlocPersonne = ({
  personne,
  className,
  children,
}: {
  personne: PersonneGouvernement;
  className?: string;
  children: ReactNode;
}) => {
  const { Link } = useNavigation();
  const fiche = lienPersonne(personne);
  return fiche ? (
    <Link href={fiche} className={className}>
      {children}
    </Link>
  ) : (
    <span className={className}>{children}</span>
  );
};

/**
 * Photo de la fiche, sinon celle de Wikimedia Commons (son crédit en infobulle), sinon les
 * initiales. Décorative : le nom est toujours écrit à côté.
 */
export const Portrait = ({
  personne,
  taille = "sm",
}: {
  personne: PersonneGouvernement;
  taille?: "sm" | "lg";
}) => {
  const officielle = personne.parlementaire?.photoUrl ?? null;
  const commons = officielle ? null : (personne.photo ?? null);
  const photo = officielle ?? commons?.url ?? null;
  return (
    <span
      className={classes.portrait}
      data-taille={taille}
      title={
        commons
          ? `Photo : ${commons.auteur ? `${commons.auteur}, ` : ""}${commons.licence}, Wikimedia Commons`
          : undefined
      }
    >
      {photo ? (
        <img src={photo} alt="" loading="lazy" />
      ) : (
        <span aria-hidden="true">{initiales(personne)}</span>
      )}
    </span>
  );
};

/** Un projet de loi : titre, dépôt, porteur, stade atteint, loi promulguée. */
export const LigneProjet = ({
  projet,
  porteur,
}: {
  projet: ProjetLoi;
  porteur?: PersonneGouvernement | null;
}) => {
  const { Link } = useNavigation();
  const { loi } = projet;
  return (
    <li className={classes.projet}>
      <Link href={`/dossiers/${projet.dossier.uid}`} className={classes.titreProjet}>
        {projet.dossier.titre}
      </Link>
      <div className={classes.precisions}>
        <span>
          Déposé {projet.chambreDepot === "senat" ? "au Sénat" : "à l’Assemblée"} le{" "}
          {dateLongue(projet.dateDepot)}
        </span>
        {porteur ? (
          <span>
            · porté par <Nom personne={porteur} />
          </span>
        ) : null}
        <span className={classes.stade} data-stade={projet.stade}>
          {LIBELLES_STADE[projet.stade]}
        </span>
        {loi?.urlLegifrance ? (
          <a
            href={loi.urlLegifrance}
            target="_blank"
            rel="noopener noreferrer"
            className={classes.lien}
          >
            loi n° {loi.numero}
            <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
          </a>
        ) : loi ? (
          <span>loi n° {loi.numero}</span>
        ) : null}
      </div>
    </li>
  );
};

/** Une motion de censure : voix, majorité requise, issue et lien vers son scrutin. */
export const LigneMotion = ({ motion }: { motion: MotionDuBilan }) => {
  const { Link } = useNavigation();
  return (
    <li className={classes.motion} data-adoptee={motion.adoptee || undefined}>
      <span className={classes.motionTitre}>
        {motion.premierSignataire ? `Motion de ${motion.premierSignataire}` : "Motion de censure"}
      </span>
      {" : "}
      {motion.pour !== null
        ? `${motion.pour.toLocaleString("fr-FR")} voix pour`
        : "voix non publiées"}
      {motion.majoriteRequise !== null
        ? `, ${motion.majoriteRequise.toLocaleString("fr-FR")} requises`
        : ""}
      , {motion.adoptee ? <strong>adoptée, le gouvernement est renversé</strong> : "rejetée"}
      {" · "}
      {motion.scrutin ? (
        <Link href={scrutinHref(motion.scrutin)} className={classes.lien}>
          scrutin du {dateLongue(motion.date)}
        </Link>
      ) : (
        `vote du ${dateLongue(motion.date)}`
      )}
    </li>
  );
};

/** Des chiffres partiels : le mot, et ce qu'ils couvrent dans la bulle. */
export const ChiffresPartiels = ({ couverture }: { couverture?: CouvertureChiffres | null }) =>
  couverture?.etat === "partielle" ? (
    <span className={classes.partiels}>
      Chiffres partiels
      <Aide label="chiffres partiels" learnMoreHref="/methodologie#gouvernements">
        Chiffres partiels : {couverture.perimetre ?? "une partie de la période seulement"}.
      </Aide>
    </span>
  ) : null;

/** La ligne de sources de l'en-tête : les données de la page, puis la méthodologie. */
export const LigneSources = ({ sources }: { sources: { libelle: string; url: string }[] }) => {
  const { Link } = useNavigation();
  return (
    <p className={classes.sources}>
      {sources.length > 1 ? "Sources" : "Source"} :{" "}
      {sources.map(({ libelle, url }, rang) => (
        <Fragment key={libelle}>
          {rang > 0 ? ", " : ""}
          <a href={url} target="_blank" rel="noopener noreferrer" className={classes.lien}>
            {libelle}
            <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
          </a>
        </Fragment>
      ))}
      {" · "}
      <Link href="/methodologie#gouvernements" className={classes.lien}>
        Méthodologie
      </Link>
    </p>
  );
};
