import { Button, Faq, GithubIcon, Link, ShareButton } from "@clair/ui";
import { ArrowRight, BadgeCheck, ExternalLink, Heart } from "lucide-react";
import editorial from "../shared/editorial/Editorial.module.css";
import { LinkedinIcon } from "../shared/editorial/IconesMarques.tsx";
import type { ScreenProps } from "../shared/types.ts";
import {
  CONTACT_EMAIL,
  faq,
  figures,
  guarantees,
  HELLOASSO_URL,
  HELLOASSO_WIDGET_URL,
  helpTracks,
  ROADMAP_URL,
  type SoutenirStats,
  team,
  uses,
} from "./contenu.ts";
import classes from "./SoutenirScreen.module.css";

export type SoutenirScreenProps = ScreenProps<SoutenirStats>;

const nombre = (valeur: number) => valeur.toLocaleString("fr-FR");

/**
 * Page « Soutenir » : appel au don (formulaire HelloAsso intégré sur grand écran, lien direct en
 * mobile), chiffres de CLAIR, autres façons d'aider, équipe et questions fréquentes.
 * Les chiffres (`initialData`, chargés par la route) sont un plus : sans eux, la section
 * disparaît et la page de don reste servie.
 */
export const SoutenirScreen = ({ initialData }: SoutenirScreenProps) => (
  <>
    <header className={classes.hero}>
      <div className={classes.colonne} data-largeur="3xl">
        <p className={classes.interet}>
          <BadgeCheck aria-hidden="true" />
          Association d'intérêt général
        </p>
        <h1 className={classes.heroTitre}>CLAIR reste gratuit grâce à vous</h1>
        <p className={classes.heroTexte}>
          Pas de publicité, pas de compte, pas un euro de partis ou de lobbies. Juste les votes, les
          débats et le lobbying, ouverts à tous. Pour que ça dure, on a besoin de vous.
        </p>
        <div className={classes.heroActions}>
          <Button href="#don" size="lg" icon={<Heart />} className={classes.bouton}>
            Faire un don
          </Button>
          <Button href="#aider" size="lg" variant="secondaire" className={classes.bouton}>
            Aider autrement
          </Button>
        </div>
        <p className={classes.heroNote}>
          Déductible à 66 % de vos impôts, reçu fiscal automatique.
        </p>
      </div>
    </header>

    {initialData ? (
      <section className={classes.section} aria-labelledby="chiffres">
        <div className={classes.colonne}>
          <h2 id="chiffres" className={classes.titre}>
            Ce que vous trouvez déjà sur CLAIR
          </h2>
          <p className={classes.sousTitre}>
            Mis à jour chaque nuit, depuis les sources officielles.
          </p>
          <ul className={classes.chiffres}>
            {figures.map((figure) => (
              <li key={figure.key} className={`${classes.carte} ${classes.chiffre}`}>
                <p className={classes.chiffreValeur}>{nombre(initialData[figure.key])}</p>
                <p className={classes.chiffreLibelle}>{figure.label}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    ) : null}

    <section className={classes.section} aria-labelledby="usages">
      <div className={classes.colonne}>
        <h2 id="usages" className={classes.titre} data-seul>
          Ce que votre don rend possible
        </h2>
        <ul className={classes.usages}>
          {uses.map((use) => {
            const Icon = use.icon;
            return (
              <li key={use.title} className={classes.carte}>
                <span className={`${editorial.pastille} ${classes.pastille}`} aria-hidden="true">
                  <Icon />
                </span>
                <h3 className={classes.carteTitre}>{use.title}</h3>
                <p className={classes.carteTexte}>{use.text}</p>
              </li>
            );
          })}
        </ul>
        <p className={classes.note}>
          L'équipe est bénévole : chaque euro va au projet.{" "}
          <Link href={ROADMAP_URL} external className={classes.lien}>
            Notre feuille de route est publique
          </Link>
          .
        </p>
      </div>
    </section>

    <section id="don" className={classes.section} aria-labelledby="don-titre">
      <div className={`${classes.colonne} ${classes.don}`}>
        <div className={classes.formulaire}>
          <h2 id="don-titre" className={`${classes.titre} ${classes.donTitre}`}>
            <Heart aria-hidden="true" />
            Faire un don
          </h2>
          <div className={classes.widget}>
            <iframe
              src={HELLOASSO_WIDGET_URL}
              title="Formulaire de don HelloAsso"
              allow="payment"
              loading="lazy"
              className={classes.iframe}
            />
          </div>
          <div className={`${classes.encart} ${classes.donMobile}`}>
            <p>Le formulaire s'ouvre sur HelloAsso, la plateforme de paiement des associations.</p>
            <Button
              href={HELLOASSO_URL}
              external
              size="lg"
              icon={<Heart />}
              className={`${classes.bouton} ${classes.donBouton}`}
            >
              Faire un don
              <ExternalLink className={classes.iconeFin} aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className={classes.comment}>
          <div className={classes.encart}>
            <h3 className={classes.commentTitre}>Comment ça marche</h3>
            <ul className={classes.garanties}>
              {guarantees.map((guarantee) => {
                const Icon = guarantee.icon;
                return (
                  <li key={guarantee.title}>
                    <Icon aria-hidden="true" />
                    <div>
                      <p className={classes.garantieTitre}>{guarantee.title}</p>
                      <p>{guarantee.text}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </section>

    <section
      id="aider"
      className={classes.section}
      data-espace="large"
      aria-labelledby="aider-titre"
    >
      <div className={classes.colonne}>
        <h2 id="aider-titre" className={classes.titre}>
          Pas de budget ? Aidez autrement
        </h2>
        <p className={classes.sousTitre}>Le plus précieux pour nous, c'est que CLAIR soit connu.</p>
        <ul className={classes.pistes}>
          <li className={`${classes.carte} ${classes.piste}`}>
            <h3 className={classes.carteTitre}>Partagez CLAIR</h3>
            <p className={classes.carteTexte}>
              Une fiche de député, un scrutin, un dossier : envoyez-le à quelqu'un que ça intéresse.
            </p>
            <div className={classes.pisteAction}>
              <ShareButton
                url="https://clair.vote"
                title="CLAIR"
                text="Les votes, les débats et le lobbying au Parlement, ouverts à tous."
              />
            </div>
          </li>
          {helpTracks.map((track) => {
            const Icon = track.icon ?? GithubIcon;
            const externe = track.href.startsWith("http");
            return (
              <li key={track.id} className={`${classes.carte} ${classes.piste}`}>
                <h3 className={classes.carteTitre}>{track.title}</h3>
                <p className={classes.carteTexte}>{track.text}</p>
                <a
                  href={track.href}
                  target={externe ? "_blank" : undefined}
                  rel={externe ? "noopener noreferrer" : undefined}
                  className={`${classes.pisteAction} ${classes.lienIcone}`}
                >
                  <Icon aria-hidden="true" />
                  {track.label}
                  {externe ? (
                    <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
                  ) : null}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </section>

    <section
      className={classes.section}
      data-espace="large"
      data-fond="neutre"
      aria-labelledby="equipe"
    >
      <div className={classes.colonne}>
        <h2 id="equipe" className={classes.titre} data-seul data-taille="grande">
          Derrière le projet
        </h2>
        <ul className={classes.equipe}>
          {team.map((member) => (
            <li key={member.name} className={classes.membre}>
              <img
                src={member.photo}
                alt={member.alt}
                width={120}
                height={120}
                className={classes.photo}
              />
              <h3 className={classes.membreNom}>{member.name}</h3>
              <p className={classes.membreRole}>{member.role}</p>
              <p className={classes.membreTexte}>{member.quote}</p>
              {member.linkedin ? (
                <a
                  href={member.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${classes.lienIcone} ${classes.membreLien}`}
                >
                  <LinkedinIcon />
                  LinkedIn
                  <span className="clair-visually-hidden">
                    {" "}
                    de {member.name} (nouvelle fenêtre)
                  </span>
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </section>

    <section className={classes.section} data-espace="large" aria-labelledby="faq">
      <div className={classes.colonne} data-largeur="3xl">
        <h2 id="faq" className={classes.titre} data-taille="faq">
          Questions fréquentes
        </h2>
        <p className={classes.sousTitre} data-ecart="faq">
          Une question ? Écrivez-nous à{" "}
          <Link href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</Link>
        </p>
        <Faq items={faq} defaultOpened={[0]} />
        <div className={classes.fin}>
          <Button href="#don" size="lg" icon={<Heart />} className={classes.bouton}>
            Je soutiens CLAIR
            <ArrowRight className={classes.iconeFin} aria-hidden="true" />
          </Button>
        </div>
      </div>
    </section>
  </>
);
