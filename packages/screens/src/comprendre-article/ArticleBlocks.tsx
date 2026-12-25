import editorial from "../shared/editorial/Editorial.module.css";
import { Steps } from "../shared/editorial/Steps.tsx";
import { Blocks } from "../shared/rich-text/RichText.tsx";
import { CollapsibleList } from "./CollapsibleList.tsx";
import classes from "./ComprendreArticleScreen.module.css";
import type { ArticleBlock, ArticleCard } from "./types.ts";

const CardView = ({ card }: { card: ArticleCard }) => {
  const Icon = card.icon;
  return (
    <li id={card.id} className={`${editorial.carte} ${classes.carte}`}>
      {card.surtitre ? <p className={classes.surtitre}>{card.surtitre}</p> : null}
      {card.title !== undefined ? (
        <h3 className={`${editorial.carteTitre} ${card.titreDiscret ? classes.titreDiscret : ""}`}>
          {Icon ? <Icon aria-hidden="true" /> : null}
          {card.title}
        </h3>
      ) : null}
      {card.badge ? (
        <div className={classes.badge} data-serre={card.badge.serre}>
          <span className={classes.etiquette} data-tone={card.badge.tone} data-fin={card.badge.fin}>
            {card.badge.label}
          </span>
        </div>
      ) : null}
      <div className={editorial.carteTexte}>
        <Blocks blocks={card.blocks} />
      </div>
    </li>
  );
};

/** Bloc d'une section de fiche : texte, grille de cartes (repliable) ou étapes. */
const ArticleBlockView = ({ block }: { block: ArticleBlock }) => {
  if (block.type === "steps") return <Steps steps={block.steps} />;
  if (block.type !== "cards") return <Blocks blocks={[block]} />;
  const cards = block.cards.map((card, index) => (
    <CardView key={card.id ?? card.title ?? `carte-${index}`} card={card} />
  ));
  const className = `${editorial.grille} ${classes.cartes}`;
  return block.collapsible ? (
    <CollapsibleList
      className={className}
      columns={block.columns}
      ecart={block.ecart}
      visible={block.collapsible.visible}
      moreLabel={block.collapsible.moreLabel}
    >
      {cards}
    </CollapsibleList>
  ) : (
    <ul
      className={className}
      data-columns={block.columns}
      data-ecart={block.ecart}
      data-puces={block.puces}
    >
      {cards}
    </ul>
  );
};

/** Blocs d'une section de fiche, dans l'ordre. */
export const ArticleBlocks = ({
  blocks,
  rythme = "large",
  tete,
}: {
  blocks: readonly ArticleBlock[];
  rythme?: "large" | "moyen" | "suivi";
  tete?: "large";
}) => (
  <div className={classes.blocs} data-rythme={rythme} data-tete={tete}>
    {blocks.map((block, index) => (
      <div
        key={`${block.type}-${index}`}
        data-bloc={block.type === "steps" || block.type === "cards" ? "cartes" : "texte"}
      >
        <ArticleBlockView block={block} />
      </div>
    ))}
  </div>
);
