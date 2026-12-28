import { Container, Link } from "@clair/ui";
import { GUIDE_ORDER } from "../guide-article/articles/index.ts";
import editorial from "../shared/editorial/Editorial.module.css";
import { Rubriques } from "../shared/editorial/Rubriques.tsx";

const rubriques = GUIDE_ORDER.map((article) => {
  const Icon = article.cardIcon ?? article.icon;
  return {
    titre: article.title,
    resume: article.summary,
    href: `/guide/${article.slug}`,
    icon: <Icon />,
  };
});

/** Accueil du guide pratique : une carte par parcours, lien vers les fiches « Comprendre ». */
export const GuideScreen = () => (
  <Container className={editorial.page}>
    <header className={editorial.accroche} data-taille="grande">
      <h1>Guide pratique</h1>
      <p>
        Parcours guidés pour tirer le maximum de CLAIR. Choisissez un parcours et laissez-vous
        guider étape par étape.
      </p>
    </header>
    <Rubriques rubriques={rubriques} />
    <p className={editorial.renvoi}>
      Vous souhaitez comprendre les institutions ?{" "}
      <Link href="/comprendre">Consultez nos pages pédagogiques</Link>
    </p>
  </Container>
);
