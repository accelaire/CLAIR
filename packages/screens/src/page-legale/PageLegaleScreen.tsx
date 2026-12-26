import { Container } from "@clair/ui";
import editorial from "../shared/editorial/Editorial.module.css";
import { Blocks } from "../shared/rich-text/RichText.tsx";
import { cgu } from "./cgu.ts";
import { confidentialite } from "./confidentialite.ts";
import { mentionsLegales } from "./mentions-legales.ts";
import classes from "./PageLegaleScreen.module.css";
import type { LegalPage } from "./types.ts";

export const LEGAL_PAGES = {
  cgu,
  confidentialite,
  "mentions-legales": mentionsLegales,
} as const satisfies Record<string, LegalPage>;

export type LegalPageSlug = keyof typeof LEGAL_PAGES;

export type PageLegaleScreenProps = {
  /** Page à afficher : son contenu vit dans `<slug>.ts`. */
  page: LegalPageSlug;
};

/** Page légale (CGU, confidentialité, mentions légales) : titre, date de mise à jour et sections. */
export const PageLegaleScreen = ({ page }: PageLegaleScreenProps) => {
  const content = LEGAL_PAGES[page];
  return (
    <Container size="etroit" className={editorial.page}>
      <h1 className={editorial.titreTexte}>{content.title}</h1>
      <p className={editorial.chapeau}>Dernière mise à jour : {content.updatedAt}</p>

      {content.sections.map((section) => (
        <section
          key={section.id}
          id={section.id}
          className={classes.section}
          aria-labelledby={`${section.id}-titre`}
        >
          <h2 id={`${section.id}-titre`} className={editorial.titreSection}>
            {section.title}
          </h2>
          <div className={classes.body} data-ecart={section.ecart}>
            <Blocks blocks={section.blocks} />
          </div>
        </section>
      ))}
    </Container>
  );
};
