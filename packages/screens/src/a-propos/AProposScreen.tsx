import { Button, Container, GithubIcon } from "@clair/ui";
import { Briefcase, Database, Mail, Users, Vote } from "lucide-react";
import editorial from "../shared/editorial/Editorial.module.css";
import classes from "./AProposScreen.module.css";
import { CONTRIBUTION_GUIDE_URL, offres, valeurs } from "./contenu.ts";

const ICONES = { parlementaires: Users, scrutins: Vote, lobbying: Briefcase, donnees: Database };

/** Page « À propos » : mission, offre, valeurs, projet open source, contact. */
export const AProposScreen = () => (
  <Container className={editorial.page}>
    <header className={editorial.accroche} data-largeur="etroite" data-taille="grande">
      <h1>
        Rendre la politique <span className={classes.accent}>lisible</span>
      </h1>
      <p>
        CLAIR (Citoyen Libre, Analyse, Information, République) est une plateforme indépendante qui
        agrège et présente les données publiques de la vie politique française. Pas d'opinion, que
        des faits.
      </p>
    </header>

    <section className={editorial.section} aria-labelledby="mission">
      <h2 id="mission" className={editorial.titreSection}>
        Notre mission
      </h2>
      <div className={editorial.prose}>
        <p>
          La transparence politique est un pilier de la démocratie. Pourtant, les données sur
          l'activité de nos élus sont dispersées, difficiles d'accès et souvent incompréhensibles
          pour le citoyen lambda.
        </p>
        <p>
          CLAIR rassemble ces informations publiques en un seul endroit, les structure, et les
          présente de manière claire et accessible. Notre objectif : permettre à chaque citoyen de
          comprendre ce que font ses représentants, comment ils votent, et qui cherche à les
          influencer.
        </p>
        <p>
          Nous ne portons aucun jugement politique. Nous présentons les faits tels qu'ils sont
          publiés par les institutions : Assemblée nationale, Sénat, Haute Autorité pour la
          Transparence de la Vie Publique (HATVP), et Direction de l'Information Légale et
          Administrative (DILA). D'autres sources officielles viendront s'ajouter au fur et à mesure
          de l'avancée du projet.
        </p>
      </div>
    </section>

    <section className={editorial.section} aria-labelledby="offre">
      <h2 id="offre" className={editorial.titreSection}>
        Ce que nous proposons
      </h2>
      <ul className={editorial.grille} data-columns="2">
        {offres.map((offre) => {
          const Icone = ICONES[offre.icone];
          return (
            <li key={offre.titre} className={`${editorial.carte} ${classes.offre}`} data-marge="lg">
              <span className={`${editorial.pastille} ${classes.pastille}`} aria-hidden="true">
                <Icone />
              </span>
              <div>
                <h3 className={editorial.carteTitre}>{offre.titre}</h3>
                <p className={editorial.carteTexte}>{offre.texte}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>

    <section className={editorial.section} aria-labelledby="valeurs">
      <h2 id="valeurs" className={editorial.titreSection}>
        Nos valeurs
      </h2>
      <ul className={`${editorial.grille} ${classes.valeurs}`} data-columns="3">
        {valeurs.map((valeur) => (
          <li key={valeur.titre}>
            <h3 className={editorial.carteTitre}>{valeur.titre}</h3>
            <p className={editorial.carteTexte}>{valeur.texte}</p>
          </li>
        ))}
      </ul>
    </section>

    <section className={`${editorial.section} ${editorial.panneau}`} aria-labelledby="open-source">
      <h2 id="open-source" className={editorial.titreSection}>
        Projet open source
      </h2>
      <p className={editorial.panneauTexte}>
        CLAIR est un projet open source. Le code est disponible sur GitHub et les contributions sont
        les bienvenues. Que vous soyez développeur, designer, data analyst ou simplement citoyen
        engagé, vous pouvez participer.
      </p>
      <ul className={editorial.actions}>
        <li>
          <Button
            href="https://github.com/accelaire/CLAIR"
            external
            icon={<GithubIcon />}
            className={editorial.bouton}
          >
            Voir sur GitHub
          </Button>
        </li>
        <li>
          <Button
            href={CONTRIBUTION_GUIDE_URL}
            external
            variant="secondaire"
            className={editorial.bouton}
          >
            Guide de contribution
          </Button>
        </li>
        <li>
          <Button href="/methodologie" variant="secondaire" className={editorial.bouton}>
            En savoir plus sur la méthodologie
          </Button>
        </li>
      </ul>
    </section>

    <section className={`${editorial.section} ${editorial.centre}`} aria-labelledby="contact">
      <h2 id="contact" className={editorial.titreSection}>
        Nous contacter
      </h2>
      <p className={editorial.panneauTexte}>
        Une question, une suggestion, une erreur à signaler ?
      </p>
      <div className={editorial.actions}>
        <Button href="/contact" variant="secondaire" icon={<Mail />} className={editorial.bouton}>
          Contact
        </Button>
      </div>
    </section>
  </Container>
);
