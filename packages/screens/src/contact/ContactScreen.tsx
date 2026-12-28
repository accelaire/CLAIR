import { Button, Container, GithubIcon } from "@clair/ui";
import { Bug, Lightbulb, Mail, MessageSquare } from "lucide-react";
import type { ReactNode } from "react";
import editorial from "../shared/editorial/Editorial.module.css";
import { TwitterIcon } from "../shared/editorial/IconesMarques.tsx";
import classes from "./ContactScreen.module.css";
import { CONTRIBUTION_GUIDE_URL, type ContactChannel, channels, GITHUB_URL } from "./contenu.ts";

/** Icône du titre de chaque canal, et icône de son bouton. */
const ICONS: Record<ContactChannel["id"], { title: ReactNode; action?: ReactNode }> = {
  email: { title: <Mail aria-hidden="true" /> },
  x: { title: <TwitterIcon /> },
  bug: { title: <Bug aria-hidden="true" />, action: <GithubIcon /> },
  idee: { title: <Lightbulb aria-hidden="true" />, action: <MessageSquare /> },
};

/** Page « Contact » : canaux de contact, contribution au projet, délai de réponse. */
export const ContactScreen = () => (
  <Container className={editorial.page}>
    <header className={editorial.accroche} data-largeur="etroite" data-taille="normale">
      <h1>Contact</h1>
      <p>
        Une question, une suggestion, une erreur à signaler ? Plusieurs moyens de nous contacter.
      </p>
    </header>

    <ul className={`${editorial.grille} ${classes.canaux}`} data-columns="2">
      {channels.map((channel) => (
        <li key={channel.id} className={classes.canal}>
          <div className={classes.canalTete}>
            <h2 className={classes.canalTitre}>
              {ICONS[channel.id].title}
              {channel.title}
            </h2>
            <p className={classes.canalSousTitre}>{channel.subtitle}</p>
          </div>
          <div className={classes.canalCorps}>
            <p>{channel.text}</p>
            <div className={classes.canalAction} data-canal={channel.id}>
              <Button
                href={channel.href}
                external={channel.external}
                variant="secondaire"
                icon={ICONS[channel.id].action}
                className={editorial.bouton}
              >
                {channel.action}
              </Button>
            </div>
          </div>
        </li>
      ))}
    </ul>

    <section
      className={`${editorial.section} ${editorial.panneau} ${editorial.centre}`}
      aria-labelledby="contribuer"
    >
      <h2 id="contribuer" className={editorial.titreSection}>
        Contribuer au projet
      </h2>
      <p className={editorial.panneauTexte}>
        CLAIR est un projet open source. Développeurs, designers, data analysts : vos contributions
        sont les bienvenues !
      </p>
      <ul className={`${editorial.actions} ${classes.contribuer}`}>
        <li>
          <Button
            href={GITHUB_URL}
            external
            icon={<GithubIcon />}
            className={`${editorial.bouton} ${classes.boutonPlein}`}
          >
            Voir le code sur GitHub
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
      </ul>
    </section>

    <p className={classes.delai}>
      Nous nous efforçons de répondre à tous les messages dans un délai de 48h. Pour les bugs
      critiques, nous intervenons généralement plus rapidement.
    </p>
  </Container>
);
