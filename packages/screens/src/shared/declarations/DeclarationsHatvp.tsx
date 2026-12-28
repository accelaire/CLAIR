"use client";

import { useApiQuery } from "@clair/api-client";
import type {
  ContenuInterets,
  DeclarationHatvp,
  ElementDeclare,
  RemunerationDeclaree,
  ReponseDeclarations,
} from "@clair/data";
import { useNavigation } from "@clair/ui";
import { ExternalLink, FileText } from "lucide-react";
import { Fragment, useState } from "react";
import { dateLongue } from "../gouvernements/gouvernements.ts";
import classes from "./DeclarationsHatvp.module.css";
import {
  type ChampsSection,
  estModification,
  etatDeclaration,
  LIBELLE_FONCTION,
  LIEU_FONCTION,
  MARQUE_NON_PUBLIE,
  METHODOLOGIE_DECLARATIONS,
  SECTIONS,
  SECTIONS_INTERETS,
} from "./declarations.ts";

const NouvelleFenetre = () => <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>;

/** Un texte saisi par le déclarant, tel quel ; la marque de la HATVP devient lisible. */
const Texte = ({ valeur }: { valeur: string }) =>
  valeur.split(MARQUE_NON_PUBLIE).map((morceau, rang) => (
    <Fragment key={rang}>
      {rang > 0 ? <em className={classes.nonPublie}>non publié par la HATVP</em> : null}
      {morceau}
    </Fragment>
  ));

/** « 44 571 » → « 44 571 € » ; un montant saisi autrement reste tel quel. */
const montantAffiche = (montant: string | null) =>
  montant === null ? "?" : /^-?[\d\s.,]+$/.test(montant) ? `${montant} €` : montant;

const Remuneration = ({ remuneration }: { remuneration: RemunerationDeclaree }) => {
  const { brutNet, texte, montants } = remuneration;
  return (
    <p className={classes.remuneration}>
      <span>Rémunération{brutNet ? ` (${brutNet.toLowerCase()})` : ""} : </span>
      {texte ? (
        <Texte valeur={texte} />
      ) : (
        montants.map(({ annee, montant }) => `${annee} : ${montantAffiche(montant)}`).join(" · ")
      )}
    </p>
  );
};

/** Ce que le déclarant dit de la durée : « 01/2019 – en cours · conservée ». */
const dureeDe = ({ champs: { debut, fin }, conservee }: ElementDeclare) =>
  [
    debut || fin ? `${debut ?? "?"} – ${fin ?? "en cours"}` : null,
    conservee === null ? null : conservee ? "conservée" : "non conservée",
  ]
    .filter(Boolean)
    .join(" · ");

const Element = ({
  element,
  champs: [principal, ...autres],
}: {
  element: ElementDeclare;
  champs: ChampsSection;
}) => {
  const titre = element.champs[principal[0]];
  const details = autres.flatMap(([cle, libelle]) => {
    const valeur = element.champs[cle];
    return cle !== "debut" && cle !== "fin" && valeur ? [{ cle, libelle, valeur }] : [];
  });
  const duree = dureeDe(element);
  return (
    <li className={classes.element}>
      <div className={classes.enteteElement}>
        <p className={classes.titreElement}>
          {titre ? <Texte valeur={titre} /> : <span>Sans intitulé</span>}
        </p>
        {duree ? <p className={classes.duree}>{duree}</p> : null}
      </div>
      {details.length > 0 ? (
        <dl className={classes.details}>
          {details.map(({ cle, libelle, valeur }) => (
            <div key={cle}>
              <dt>{libelle}</dt>
              <dd>
                <Texte valeur={valeur} />
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {element.remuneration ? <Remuneration remuneration={element.remuneration} /> : null}
      {element.commentaire ? (
        <p className={classes.commentaire}>
          <Texte valeur={element.commentaire} />
        </p>
      ) : null}
    </li>
  );
};

const Contenu = ({
  contenu,
  gouvernement,
}: {
  contenu: ContenuInterets;
  gouvernement: boolean;
}) => {
  const sections = SECTIONS_INTERETS.map((cle) => {
    const { titre, titreGouvernement, champs } = SECTIONS[cle];
    const { elements, neant } = contenu.sections[cle] ?? { elements: [], neant: false };
    return {
      cle,
      champs,
      titre: (gouvernement && titreGouvernement) || titre,
      elements,
      neant,
    };
  });
  const neant = sections.filter((section) => section.neant);
  return (
    <div className={classes.contenu}>
      {sections.map(({ cle, titre, champs, elements }) =>
        elements.length > 0 ? (
          <section key={cle}>
            <h4 className={classes.titreSection}>{titre}</h4>
            <ul className={classes.elements}>
              {elements.map((element, rang) => (
                <Element key={rang} element={element} champs={champs} />
              ))}
            </ul>
          </section>
        ) : null,
      )}
      {neant.length > 0 ? (
        <p className={classes.mention}>
          Néant : {neant.map(({ titre }) => titre.toLowerCase()).join(" ; ")}.
        </p>
      ) : null}
    </div>
  );
};

/**
 * Une version, en peu de mots : « Modification du 28 mars 2026 », à la date du dépôt. Le lieu de la
 * fonction ne vient devant que si la personne en déclare plusieurs.
 */
const intituleDe = (declaration: DeclarationHatvp, plusieursFonctions: boolean): string => {
  const { typeDocument, typeMandat, dateDepot } = declaration;
  const nature = estModification(typeDocument) ? "modification" : "déclaration";
  const date = dateDepot ? `${nature} du ${dateLongue(dateDepot)}` : nature;
  const texte = plusieursFonctions ? `${LIEU_FONCTION[typeMandat] ?? typeMandat}, ${date}` : date;
  return texte.charAt(0).toUpperCase() + texte.slice(1);
};

/** Le contenu des déclarations d'intérêts publiées, la plus récente d'abord. */
const Interets = ({
  versions,
  premiere,
  cheminApi,
}: {
  versions: DeclarationHatvp[];
  premiere: DeclarationHatvp;
  cheminApi: string;
}) => {
  const [choisie, setChoisie] = useState(premiere.id);
  const courante = versions.find(({ id }) => id === choisie) ?? premiere;
  // Seul le contenu de la plus récente vient avec la page : les autres versions à la demande.
  const toutes = useApiQuery<ReponseDeclarations>(
    cheminApi,
    { contenu: "tous" },
    { enabled: !courante.contenu },
  );
  const contenu =
    courante.contenu ??
    toutes.data?.data.declarations.find(({ id }) => id === courante.id)?.contenu;
  const plusieursFonctions = new Set(versions.map(({ typeMandat }) => typeMandat)).size > 1;
  return (
    <section aria-labelledby="titre-interets">
      <div className={classes.enteteInterets}>
        <h3 id="titre-interets" className={classes.titre}>
          Ses intérêts déclarés
        </h3>
        {courante.document ? (
          <a
            href={courante.document}
            target="_blank"
            rel="noopener noreferrer"
            className={classes.document}
          >
            Document officiel
            <NouvelleFenetre />
            <ExternalLink aria-hidden="true" />
          </a>
        ) : null}
      </div>
      {versions.length > 1 ? (
        <fieldset className={classes.versions}>
          <legend className="clair-visually-hidden">Version de la déclaration</legend>
          {versions.map((version) => (
            <button
              key={version.id}
              type="button"
              className={classes.version}
              aria-pressed={version.id === courante.id}
              title={etatDeclaration(version)}
              onClick={() => setChoisie(version.id)}
            >
              {intituleDe(version, plusieursFonctions)}
            </button>
          ))}
        </fieldset>
      ) : (
        <p className={classes.versionSeule}>{intituleDe(courante, false)}</p>
      )}
      {contenu ? (
        <Contenu contenu={contenu} gouvernement={courante.typeMandat === "gouvernement"} />
      ) : toutes.isLoading ? (
        <div className={classes.attente} role="status">
          <span className="clair-visually-hidden">Chargement de la déclaration…</span>
        </div>
      ) : (
        <p className={classes.absent} role="alert">
          Le contenu de cette version n’a pas pu être chargé. Le document officiel reste en lien.
        </p>
      )}
    </section>
  );
};

export type DeclarationsHatvpProps = {
  declarations: DeclarationHatvp[];
  source?: ReponseDeclarations["source"] | null;
  /** Route de l'API qui sert le contenu de toutes les versions (`/deputes/:slug/declarations`). */
  cheminApi: string;
};

/**
 * Les déclarations HATVP d'une personne : le contenu de sa dernière déclaration d'intérêts, tel que
 * saisi, puis tout ce que la HATVP liste, avec les documents officiels. Rien que la HATVP ne publie
 * pas : le patrimoine d'un parlementaire n'est que consultable en préfecture.
 */
export const DeclarationsHatvp = ({ declarations, source, cheminApi }: DeclarationsHatvpProps) => {
  const { Link } = useNavigation();
  const versions = declarations.filter(({ contenuDisponible }) => contenuDisponible);
  const [premiere] = versions;
  const prefecture = declarations.some(({ publication }) => publication.startsWith("prefecture"));
  return (
    <div className={classes.declarations}>
      {premiere ? <Interets versions={versions} premiere={premiere} cheminApi={cheminApi} /> : null}
      <section aria-labelledby="titre-liste-declarations">
        <h3 id="titre-liste-declarations" className={classes.titreListe}>
          Ses déclarations
        </h3>
        <ul className={classes.liste}>
          {declarations.map((declaration) => {
            const { id, libelle, qualite, typeMandat, document, urlDossier } = declaration;
            return (
              <li key={id} className={classes.declaration}>
                <FileText aria-hidden="true" />
                <div className={classes.texte}>
                  <p className={classes.libelle}>{libelle}</p>
                  <p className={classes.mention}>
                    {qualite ?? LIBELLE_FONCTION[typeMandat] ?? typeMandat} ·{" "}
                    {etatDeclaration(declaration)}
                  </p>
                </div>
                <a
                  href={document ?? urlDossier}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={classes.lien}
                  title={
                    document ? "Document officiel sur hatvp.fr" : "Page de la personne sur hatvp.fr"
                  }
                >
                  <ExternalLink aria-hidden="true" />
                  <span className="clair-visually-hidden">
                    {libelle} : {document ? "document officiel" : "page"} sur hatvp.fr (nouvelle
                    fenêtre)
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
        {prefecture ? (
          <p className={classes.prefecture}>
            Le patrimoine d’un parlementaire n’est pas publié : la loi le rend seulement consultable
            en préfecture.
          </p>
        ) : null}
      </section>
      <p className={classes.source}>
        Source :{" "}
        <a
          href={source?.url ?? "https://www.hatvp.fr/open-data/"}
          target="_blank"
          rel="noopener noreferrer"
        >
          open data de la HATVP
          <NouvelleFenetre />
        </a>
        {source?.miseAJour ? `, fichier du ${dateLongue(source.miseAJour)}` : null} (Licence
        Ouverte) · <Link href={METHODOLOGIE_DECLARATIONS}>Méthodologie</Link>
      </p>
    </div>
  );
};
