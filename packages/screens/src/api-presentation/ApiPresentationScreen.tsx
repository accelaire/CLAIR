import { Button, Link } from "@clair/ui";
import { Code, Database, ExternalLink, FileText } from "lucide-react";
import editorial from "../shared/editorial/Editorial.module.css";
import classes from "./ApiPresentationScreen.module.css";
import {
  curlExample,
  DATAGOUV_URL,
  DOCS_URL,
  dataSources,
  endpoints,
  GITHUB_URL,
  PUBLIC_API_URL,
  usageTerms,
} from "./contenu.ts";

/**
 * Page « API ouverte » : pourquoi une API ouverte, ressources disponibles (liens vers des
 * exemples en direct), exemple `curl`, conditions d'utilisation et sources.
 */
export const ApiPresentationScreen = () => (
  <>
    <header className={classes.hero}>
      <div className={classes.colonne}>
        <p className={classes.ouvertes}>
          <Database aria-hidden="true" />
          Données ouvertes &amp; gratuites
        </p>
        <h1 className={classes.heroTitre}>
          L'API ouverte <span className={classes.accent}>CLAIR</span>
        </h1>
        <p className={classes.heroTexte}>
          Accédez librement aux données politiques françaises. Députés, sénateurs, scrutins,
          lobbying, dossiers législatifs. Tout est documenté, structuré et gratuit.
        </p>
        <div className={classes.actions}>
          <Button
            href={`${DOCS_URL}/api`}
            external
            size="lg"
            icon={<FileText />}
            className={classes.bouton}
          >
            <span className={classes.libelleBouton}>
              Documentation de l'API
              <ExternalLink className={classes.iconeFin} aria-hidden="true" />
            </span>
          </Button>
          <Button
            href={DATAGOUV_URL}
            external
            size="lg"
            variant="secondaire"
            icon={<img src="/images/datagouv.svg" alt="" className={classes.logo} />}
            className={classes.bouton}
          >
            <span className={classes.libelleBouton}>
              Voir sur data.gouv.fr
              <ExternalLink className={classes.iconeFin} aria-hidden="true" />
            </span>
          </Button>
        </div>
      </div>
    </header>

    <section className={classes.section} aria-labelledby="pourquoi">
      <div className={classes.colonne}>
        <div className={classes.pourquoi}>
          <div className={classes.pourquoiTexte}>
            <h2 id="pourquoi">Pourquoi une API ouverte ?</h2>
            <p>
              Les données politiques sont publiques par nature. Elles proviennent de l'Assemblée
              nationale, du Sénat, de la HATVP et de la DILA. CLAIR les agrège, les structure et les
              enrichit pour les rendre réellement exploitables.
            </p>
            <p>
              Notre API est <strong>gratuite, sans authentification</strong> et sans limite abusive.
              Que vous soyez journaliste, chercheur, développeur ou citoyen curieux, ces données
              vous appartiennent.
            </p>
            <p>
              CLAIR est désormais référencé sur <strong>data.gouv.fr</strong>, la plateforme ouverte
              des données publiques françaises.
            </p>
          </div>
          <ul className={classes.chiffres} aria-label="L'API en chiffres">
            <li>
              <span className={classes.chiffre}>{endpoints.length}</span> endpoints principaux
            </li>
            <li>
              <span className={classes.chiffre}>{dataSources.length}</span> sources officielles
            </li>
            <li>
              <span className={classes.chiffre}>0{"\u2009"}€</span> gratuit, sans clé API
            </li>
          </ul>
        </div>
      </div>
    </section>

    <section className={classes.section} aria-labelledby="ressources">
      <div className={classes.colonne} data-largeur="5xl">
        <div className={classes.tete}>
          <h2 id="ressources">Ce que vous pouvez récupérer</h2>
          <p>
            Chaque ressource est paginée, filtrable et documentée. Cliquez pour voir l'exemple en
            direct.
          </p>
        </div>
        <ul className={classes.ressources}>
          {endpoints.map((endpoint) => {
            const Icon = endpoint.icon;
            return (
              <li key={endpoint.path} className={classes.ressource}>
                <span className={`${editorial.pastille} ${classes.pastille}`} aria-hidden="true">
                  <Icon />
                </span>
                <div className={classes.ressourceTexte}>
                  <h3>
                    <a
                      href={`${PUBLIC_API_URL}${endpoint.example}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {endpoint.title}
                      <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
                    </a>
                  </h3>
                  <p>{endpoint.description}</p>
                  <code>{endpoint.path}</code>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>

    <section className={classes.section} data-fond="neutre" aria-labelledby="exemple">
      <div className={classes.colonne}>
        <div className={classes.tete} data-ecart="serre">
          <h2 id="exemple">Prêt en une ligne</h2>
          <p>
            Pas de clé API, pas d'inscription. Un simple <code>curl</code> suffit.
          </p>
        </div>
        <figure className={classes.terminal}>
          <figcaption>
            <Code aria-hidden="true" />
            Terminal
          </figcaption>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: zone à défilement horizontal, atteignable au clavier. */}
          <pre tabIndex={0}>{curlExample}</pre>
        </figure>
        <p className={classes.note}>
          Les réponses sont en JSON. Pagination via <code>page</code> et <code>limit</code>.
          Consultez la{" "}
          <Link href={`${DOCS_URL}/api`} external className={classes.lien}>
            documentation de l'API
          </Link>{" "}
          pour le détail de chaque endpoint, ou testez-les dans le{" "}
          <Link href={`${PUBLIC_API_URL}/docs`} external className={classes.lien}>
            Swagger
          </Link>
          .
        </p>
      </div>
    </section>

    <div className={classes.section}>
      <div className={`${classes.colonne} ${classes.conditions}`}>
        <section className={classes.condition} aria-labelledby="conditions">
          <h2 id="conditions">Conditions d'utilisation</h2>
          <ul>
            {usageTerms.map((term) => (
              <li key={term}>{term}</li>
            ))}
            <li>
              <Link href={GITHUB_URL} external className={classes.lien}>
                Code source ouvert sur GitHub
              </Link>
            </li>
          </ul>
        </section>
        <section className={classes.condition} aria-labelledby="donnees">
          <h2 id="donnees">Sources des données</h2>
          <ul>
            {dataSources.map((source) => (
              <li key={source.name}>
                <strong>{source.name}</strong> : {source.text}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>

    <section className={classes.section} data-espace="large" aria-labelledby="contribuer">
      <div className={classes.colonne}>
        <div className={classes.appel}>
          <h2 id="contribuer">Construisons ensemble la transparence</h2>
          <p>
            Vous avez un projet qui utilise nos données ? Une idée d'amélioration ? Contribuez au
            code ou contactez-nous.
          </p>
          <div className={classes.actions}>
            <Button
              href={DOCS_URL}
              external
              size="lg"
              icon={<FileText />}
              className={`${classes.bouton} ${classes.appelPlein}`}
            >
              Explorer la documentation
            </Button>
            <Button
              href="/soutenir"
              size="lg"
              variant="secondaire"
              className={`${classes.bouton} ${classes.appelVide}`}
            >
              Soutenir CLAIR
            </Button>
          </div>
        </div>
      </div>
    </section>
  </>
);
