import { Button, Container } from "@clair/ui";
import editorial from "../shared/editorial/Editorial.module.css";
import { Steps } from "../shared/editorial/Steps.tsx";
import { GUIDE_ARTICLES, type GuideSlug } from "./articles/index.ts";
import classes from "./GuideArticleScreen.module.css";

export type GuideArticleScreenProps = {
  /** Parcours à afficher : son contenu vit dans `articles/<slug>.ts`. */
  slug: GuideSlug;
};

/**
 * Parcours du guide pratique : titre et chapeau, étapes numérotées (chaque étape est un
 * intertitre) et lien pour commencer.
 */
export const GuideArticleScreen = ({ slug }: GuideArticleScreenProps) => {
  const article = GUIDE_ARTICLES[slug];
  const Icon = article.icon;
  return (
    <Container className={editorial.page}>
      <h1 className={editorial.titreArticle}>
        <Icon aria-hidden="true" />
        {article.title}
      </h1>
      <p className={editorial.chapeau}>{article.intro}</p>

      <div className={classes.steps}>
        <Steps steps={article.steps} headingLevel={2} variante="guide" />
      </div>

      <div className={editorial.actions} data-ecart="article">
        <Button href={article.start.href} className={editorial.bouton}>
          Commencer <span aria-hidden="true">→</span> {article.start.label}
        </Button>
      </div>
    </Container>
  );
};
