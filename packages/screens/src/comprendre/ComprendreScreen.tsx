import { Container, Link } from "@clair/ui";
import { COMPRENDRE_ORDER } from "../comprendre-article/articles/index.ts";
import editorial from "../shared/editorial/Editorial.module.css";
import { Rubriques } from "../shared/editorial/Rubriques.tsx";

const rubriques = COMPRENDRE_ORDER.map((article) => ({
  titre: article.shortTitle,
  resume: article.summary,
  href: `/comprendre/${article.slug}`,
  icon: <article.icon />,
}));

/** Accueil de la rubrique « Comprendre » : une carte par fiche, lien vers le guide pratique. */
export const ComprendreScreen = () => (
  <Container className={editorial.page}>
    <header className={editorial.accroche} data-taille="grande">
      <h1>Comprendre la politique française</h1>
      <p>
        Comment fonctionne le Parlement ? Qu'est-ce qu'un scrutin public ? Cette section vous aide à
        comprendre les institutions démocratiques françaises, simplement et sans jargon.
      </p>
    </header>
    <Rubriques rubriques={rubriques} />
    <p className={editorial.renvoi}>
      Vous cherchez un parcours guidé pour utiliser CLAIR ?{" "}
      <Link href="/guide">Découvrir le guide pratique</Link>
    </p>
  </Container>
);
