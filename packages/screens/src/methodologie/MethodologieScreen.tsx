import { Container } from "@clair/ui";
import { ExternalLink } from "lucide-react";
import editorial from "../shared/editorial/Editorial.module.css";
import { RichText } from "../shared/rich-text/RichText.tsx";
import {
  type BlocListe,
  type BlocMethodologie,
  type CarteMethodologie,
  limitations,
  sections,
} from "./contenu.ts";
import classes from "./MethodologieScreen.module.css";

const Liste = ({ bloc }: { bloc: BlocListe }) => {
  const Balise = bloc.puces === "numero" ? "ol" : "ul";
  return (
    <Balise
      className={classes.liste}
      data-puces={bloc.puces}
      data-haut={bloc.haut}
      data-ecart={bloc.ecart}
    >
      {bloc.items.map((item, index) => (
        <li key={index}>
          <RichText text={item} />
        </li>
      ))}
    </Balise>
  );
};

const Bloc = ({ bloc }: { bloc: BlocMethodologie }) => {
  switch (bloc.type) {
    case "texte":
      return (
        <p className={classes.texte} data-haut={bloc.haut}>
          <RichText text={bloc.texte} />
        </p>
      );
    case "liste":
      return <Liste bloc={bloc} />;
    case "donnees":
      return (
        <div>
          <p className={classes.intitule}>{bloc.titre}</p>
          <Liste bloc={bloc.liste} />
        </div>
      );
    case "format":
      return (
        <p className={classes.texte}>
          <span className={classes.intitule}>Format :</span> {bloc.texte}
        </p>
      );
    case "note":
      return (
        <div className={classes.note}>
          <h4 className={classes.noteTitre}>{bloc.titre}</h4>
          {bloc.blocs.map((contenu, index) => (
            <Bloc key={index} bloc={contenu} />
          ))}
        </div>
      );
  }
};

/** Source de données : titre et lien dans un bandeau, contenu dessous. */
const Source = ({ carte }: { carte: CarteMethodologie }) => (
  <li id={carte.id} className={classes.source}>
    <h3 className={`${editorial.carteTitre} ${classes.sourceTitre}`}>
      {carte.titre}
      {carte.lien ? (
        <a
          href={carte.lien}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${carte.titre} : ouvrir le site (nouvelle fenêtre)`}
        >
          <ExternalLink aria-hidden="true" />
        </a>
      ) : null}
    </h3>
    <div className={classes.sourceCorps}>
      {carte.blocs.map((bloc, index) => (
        <Bloc key={index} bloc={bloc} />
      ))}
    </div>
  </li>
);

const Carte = ({ carte }: { carte: CarteMethodologie }) => (
  <li className={classes.carte} data-ton={carte.ton}>
    <h3 className={editorial.carteTitre}>{carte.titre}</h3>
    {carte.blocs.map((bloc, index) => (
      <Bloc key={index} bloc={bloc} />
    ))}
  </li>
);

const COLONNES = { sources: undefined, pile: undefined, deux: "2", trois: "3" } as const;

/**
 * Page « Méthodologie » : sources officielles, synchronisation, enrichissement par IA (donnée
 * générée, distinguée de la donnée officielle), modèle de données, règles de chaque rubrique et
 * limites. Les ancres (`#hatvp`, `#enrichissement-ia`, `#questions`…) sont citées par d'autres pages.
 */
export const MethodologieScreen = () => (
  <Container className={editorial.page}>
    <header className={classes.tete}>
      <h1 className={editorial.titreTexte}>Méthodologie</h1>
      <p>
        CLAIR agrège des données publiques provenant de sources officielles. Cette page explique
        comment nous collectons, structurons et présentons ces informations.
      </p>
    </header>

    {sections.map((section) => {
      const Icone = section.icone;
      return (
        <section
          key={section.id}
          id={section.id}
          className={`${editorial.section} ${classes.section}`}
          aria-labelledby={`${section.id}-titre`}
        >
          <h2 id={`${section.id}-titre`} className={`${editorial.titreSection} ${classes.titre}`}>
            <Icone aria-hidden="true" />
            {section.titre}
          </h2>
          <p className={classes.intro}>{section.intro}</p>
          <ul
            className={editorial.grille}
            data-columns={COLONNES[section.disposition]}
            data-disposition={section.disposition}
          >
            {section.cartes.map((carte) =>
              section.disposition === "sources" ? (
                <Source key={carte.titre} carte={carte} />
              ) : (
                <Carte key={carte.titre} carte={carte} />
              ),
            )}
          </ul>
        </section>
      );
    })}

    <section
      id="limitations"
      className={`${editorial.section} ${editorial.panneau}`}
      aria-labelledby="limitations-titre"
    >
      <h2 id="limitations-titre" className={editorial.titreSection}>
        Limitations et transparence
      </h2>
      <ul className={classes.limitations}>
        {limitations.map((limite, index) => (
          <li key={index}>
            <RichText text={limite} />
          </li>
        ))}
      </ul>
    </section>
  </Container>
);
