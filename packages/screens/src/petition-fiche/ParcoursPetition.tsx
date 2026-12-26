import type { EtapePetition, PetitionDetail, RenvoiPersonne } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { Calendar, ExternalLink, FileText, Users } from "lucide-react";
import { EtiquettePetition } from "../shared/petitions/EtiquettePetition.tsx";
import {
  dateLongue,
  estAVenir,
  libelleEtape,
  morceauxDeTexte,
  sourceEtape,
  TON_ETAPE,
} from "../shared/petitions/petitions.ts";
import classes from "./PetitionFicheScreen.module.css";

/**
 * Un texte venu de la source : paragraphes, liens cliquables, et les personnes que l'API a reconnues
 * menées à leur fiche CLAIR.
 */
const TexteSource = ({ texte, renvois }: { texte: string; renvois?: RenvoiPersonne[] }) => {
  const { Link } = useNavigation();
  return (
    <div className={classes.libelle}>
      {texte.split(/\n{2,}/).map((paragraphe, rang) => (
        <p key={rang}>
          {morceauxDeTexte(paragraphe, renvois).map(({ texte: morceau, href, interne }, index) => {
            if (!href) return <span key={index}>{morceau}</span>;
            return interne ? (
              <Link key={index} href={href} className={classes.personne}>
                {morceau}
              </Link>
            ) : (
              <a key={index} href={href} target="_blank" rel="noopener noreferrer">
                {morceau}
                <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
              </a>
            );
          })}
        </p>
      ))}
    </div>
  );
};

const Etape = ({
  etape,
  petition,
  jour,
}: {
  etape: EtapePetition;
  petition: PetitionDetail;
  jour: string;
}) => {
  const { Link } = useNavigation();
  const source = sourceEtape(etape, petition.url);
  const commission = etape.reunion?.commission;
  return (
    <li className={classes.etape} data-a-venir={estAVenir(etape.date, jour) || undefined}>
      <div className={classes.etapeEntete}>
        <EtiquettePetition ton={TON_ETAPE[etape.type]} taille="etape">
          {libelleEtape(etape.type, etape.date, jour)}
        </EtiquettePetition>
        <span className={classes.etapeDate}>
          <Calendar aria-hidden="true" />
          {etape.date ? dateLongue(etape.date) : "Date non publiée"}
        </span>
        {commission ? (
          <Link href={`/commissions/${commission.slug}`}>
            <Users aria-hidden="true" />
            {commission.nom}
          </Link>
        ) : null}
      </div>
      <TexteSource texte={etape.libelle} renvois={petition.renvois} />
      <p className={classes.source}>
        Source :{" "}
        {source.externe ? (
          <a href={source.href} target="_blank" rel="noopener noreferrer">
            {source.libelle}
            <ExternalLink aria-hidden="true" />
            <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
          </a>
        ) : (
          <Link href={source.href}>{source.libelle}</Link>
        )}
        {etape.rattachement === "titre_exact"
          ? " · rattachée par son titre exact, l'ordre du jour ne donnant pas son numéro"
          : null}
      </p>
    </li>
  );
};

/** Les étapes datées et sourcées de la pétition : la raison d'être de sa page. */
export const ParcoursPetition = ({
  petition,
  jour,
}: {
  petition: PetitionDetail;
  jour: string;
}) => {
  const { Link } = useNavigation();
  const { etapes, commission } = petition;
  return (
    <section className={classes.section} aria-labelledby="parcours">
      <h2 id="parcours" className={classes.sectionTitre} data-serre>
        Le parcours de la pétition
      </h2>
      <p className={classes.chapo}>
        Chaque étape est datée et renvoie à sa source : l'ordre du jour de la commission, le dossier
        parlementaire ou la page officielle de la pétition.
      </p>
      {etapes.length === 0 ? (
        <p className={classes.sansEtape}>
          {commission ? (
            <>
              La pétition est renvoyée à la{" "}
              <Link href={`/commissions/${commission.slug}`}>
                {commission.nom.charAt(0).toLowerCase() + commission.nom.slice(1)}
              </Link>
              , qui n'a publié aucune étape à son sujet.
            </>
          ) : (
            "Aucune étape publiée pour cette pétition."
          )}
        </p>
      ) : (
        <ol className={classes.etapes}>
          {etapes.map((etape, rang) => (
            <Etape
              key={`${etape.type}-${etape.source}-${rang}`}
              etape={etape}
              petition={petition}
              jour={jour}
            />
          ))}
        </ol>
      )}
      {petition.statutSource.toLowerCase() === "ouverte" && petition.collecte === "close" ? (
        <p className={classes.note}>
          La plateforme affiche encore cette pétition comme « ouverte », mais sa date limite est
          passée.
        </p>
      ) : null}
    </section>
  );
};

/** Le dossier de la procédure « Pétitions », quand une étape y mène. */
export const DossiersPetition = ({ etapes }: { etapes: EtapePetition[] }) => {
  const { Link } = useNavigation();
  const dossiers = etapes.flatMap(({ dossier }) => (dossier ? [dossier] : []));
  if (dossiers.length === 0) return null;
  return (
    <section className={classes.section} aria-labelledby="dossier-parlementaire">
      <h2 id="dossier-parlementaire" className={classes.sectionTitre}>
        Le dossier parlementaire
      </h2>
      {dossiers.map(({ uid, titre }) => (
        <Link key={uid} href={`/dossiers/${uid}`} className={classes.dossier}>
          <FileText aria-hidden="true" />
          <span>{titre}</span>
        </Link>
      ))}
    </section>
  );
};
