import { Button, Container } from "@clair/ui";
import { ArrowRight } from "lucide-react";
import editorial from "../shared/editorial/Editorial.module.css";
import { ArticleBlocks } from "./ArticleBlocks.tsx";
import { COMPRENDRE_ARTICLES, type ComprendreSlug } from "./articles/index.ts";
import classes from "./ComprendreArticleScreen.module.css";

export type ComprendreArticleScreenProps = {
  /** Fiche à afficher : son contenu vit dans `articles/<slug>.ts`. */
  slug: ComprendreSlug;
};

/** Ancre d'une section : celle du contenu (citée ailleurs) ou sa position. */
const sectionId = (id: string | undefined, index: number) => id ?? `section-${index + 1}`;

/**
 * Fiche « Comprendre » : titre, encart de données en direct éventuel, sections (texte, cartes,
 * étapes) et liens d'exploration.
 */
export const ComprendreArticleScreen = ({ slug }: ComprendreArticleScreenProps) => {
  const article = COMPRENDRE_ARTICLES[slug];
  const Icon = article.icon;
  return (
    <Container className={editorial.page}>
      <h1 className={editorial.titreArticle}>
        <Icon aria-hidden="true" />
        {article.title}
      </h1>

      {article.liveData ? (
        <div className={classes.direct}>
          <p className={classes.directTitre}>{article.liveData.title}</p>
          <ul className={`${editorial.actions} ${classes.directActions}`}>
            {article.liveData.actions.map((action, index) => {
              const ActionIcon = action.icon;
              return (
                <li key={action.href}>
                  <Button
                    href={action.href}
                    variant={index === 0 ? "primaire" : "secondaire"}
                    icon={ActionIcon ? <ActionIcon /> : undefined}
                    className={`${editorial.bouton} ${classes.directBouton}`}
                  >
                    {action.label}
                    <ArrowRight className={classes.fleche} aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {article.sections.map((section, index) => {
        const id = sectionId(section.id, index);
        return (
          <section
            key={section.title}
            id={id}
            className={editorial.section}
            data-ecart="article"
            aria-labelledby={`${id}-titre`}
          >
            <h2 id={`${id}-titre`} className={editorial.titreSection}>
              {section.title}
            </h2>
            <ArticleBlocks blocks={section.blocks} rythme={section.rythme} tete={section.tete} />
          </section>
        );
      })}

      <ul className={editorial.actions} data-ecart="article">
        {article.actions.map((action, index) => (
          <li key={action.href}>
            <Button
              href={action.href}
              variant={index === 0 ? "primaire" : "secondaire"}
              className={editorial.bouton}
            >
              {action.label}
            </Button>
          </li>
        ))}
      </ul>
    </Container>
  );
};
