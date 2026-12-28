import type { MembreGouvernement, PhotoCommons } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { Calendar, Landmark } from "lucide-react";
import { FilFiche } from "../shared/fiche/FilFiche.tsx";
import { titresDeLaFiche } from "../shared/gouvernements/fonctions-en-vue.ts";
import {
  dateLongue,
  nombre,
  nomPersonne,
  rattachementDuMembre,
} from "../shared/gouvernements/gouvernements.ts";
import { LigneSources, type SourceCitee } from "../shared/gouvernements/LigneSources.tsx";
import { Portrait } from "../shared/gouvernements/Portrait.tsx";
import classes from "./EnTeteMinistre.module.css";
import { lectureDuMinistre } from "./ministre.ts";

const Externe = ({
  href,
  rel = "",
  children,
}: {
  href: string;
  rel?: string;
  children: string;
}) => (
  <a href={href} target="_blank" rel={`noopener noreferrer${rel}`}>
    {children}
    <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
  </a>
);

/** Crédit d'une photo de Wikimedia Commons, exigé par la plupart de ses licences. */
const CreditPhoto = ({ photo }: { photo: PhotoCommons }) => (
  <p className={classes.credit}>
    Photo : {photo.auteur ? `${photo.auteur}, ` : null}
    {photo.licenceUrl ? (
      <Externe href={photo.licenceUrl} rel=" license">
        {photo.licence}
      </Externe>
    ) : (
      photo.licence
    )}
    , via{" "}
    {photo.source ? <Externe href={photo.source}>Wikimedia Commons</Externe> : "Wikimedia Commons"}.
  </p>
);

/** Fonction exercée aujourd'hui, encadrée et liée au gouvernement, ou « Ancien membre… ». */
const Titres = ({ m }: { m: MembreGouvernement }) => {
  const { Link } = useNavigation();
  const { enCours, ancien } = lectureDuMinistre(m);
  if (!enCours) return <p className={classes.ancien}>{ancien}</p>;
  return (
    <ul className={classes.titres} aria-label="Fonctions en cours">
      {titresDeLaFiche(enCours, []).map(({ titre, depuis, lien }) => (
        <li key={titre} className={classes.titre}>
          <span className={classes.fort}>{titre}</span>
          {depuis ? <span className={classes.depuis}>depuis le {dateLongue(depuis)}</span> : null}
          {lien ? <Link href={lien.href}>{lien.libelle}</Link> : null}
        </li>
      ))}
    </ul>
  );
};

/** En-tête de la page d'un ministre, au gabarit d'une fiche : fil, portrait, titres, sources. */
export const EnTeteMinistre = ({
  m,
  sources,
}: {
  m: MembreGouvernement;
  sources: readonly SourceCitee[];
}) => {
  const nom = nomPersonne(m);
  const { nbGouvernements } = lectureDuMinistre(m);
  // La personne est rangée sous sa fonction la plus récente.
  const rattachement = rattachementDuMembre(m);
  const parents = [
    { label: "Gouvernements", href: "/gouvernements" },
    ...(rattachement ? [{ label: rattachement.nom, href: rattachement.href }] : []),
  ];
  return (
    <>
      <FilFiche parents={parents} courant={nom} parentMobile="proche" />
      <header className={classes.identite}>
        <div className={classes.portrait}>
          <Portrait personne={m} taille="xl" />
        </div>
        <div className={classes.infos}>
          <h1 className={classes.nom}>{nom}</h1>
          <Titres m={m} />
          <ul className={classes.details}>
            <li>
              <Landmark aria-hidden="true" />
              <span>
                {nombre(m.postes.length, "poste ministériel", "postes ministériels")}
                {nbGouvernements > 1 ? `, ${nbGouvernements} gouvernements` : null}
              </span>
            </li>
            {m.dateNaissance ? (
              <li>
                <Calendar aria-hidden="true" />
                <span>
                  <span className="clair-visually-hidden">Date de naissance : </span>
                  {dateLongue(m.dateNaissance)}
                </span>
              </li>
            ) : null}
          </ul>
          <div className={classes.sources}>
            <LigneSources sources={sources} methodologie="/methodologie#gouvernements" />
            {m.photo ? <CreditPhoto photo={m.photo} /> : null}
          </div>
        </div>
      </header>
    </>
  );
};
