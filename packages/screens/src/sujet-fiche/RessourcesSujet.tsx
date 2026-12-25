"use client";

import { useApiQuery } from "@clair/api-client";
import type { SujetArticlePresse, SujetDetail, SujetLien } from "@clair/data";
import { LoadingState } from "@clair/ui";
import {
  BookOpen,
  ChevronDown,
  ExternalLink,
  FileText,
  type LucideIcon,
  Newspaper,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { jourCourt } from "../shared/reunions/reunions.ts";
import classes from "./SujetFicheScreen.module.css";

const LIENS_VISIBLES = 5;
const ARTICLES_VISIBLES = 4;

const NouvelleFenetre = () => <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>;

/** Liste repliable de liens sortants (« Voir les n autres »). */
const ListeRepliable = <T,>({
  items,
  visibles,
  rendu,
  className,
}: {
  items: T[];
  visibles: number;
  rendu: (item: T) => ReactNode;
  className?: string;
}) => {
  const [deplie, setDeplie] = useState(false);
  const caches = items.length - visibles;
  return (
    <>
      <ul className={className}>{(deplie ? items : items.slice(0, visibles)).map(rendu)}</ul>
      {caches > 0 ? (
        <button
          type="button"
          className={classes.plus}
          aria-expanded={deplie}
          onClick={() => setDeplie((v) => !v)}
        >
          {deplie ? "Voir moins" : caches > 1 ? `Voir les ${caches} autres` : "Voir l'autre"}
          <ChevronDown data-ouvert={deplie} aria-hidden="true" />
        </button>
      ) : null}
    </>
  );
};

const LienSortant = (lien: SujetLien) => (
  <li key={lien.id}>
    <a href={lien.url} target="_blank" rel="noopener noreferrer" className={classes.ressource}>
      <ExternalLink aria-hidden="true" />
      <span className={classes.ressourceTitre}>{lien.titre}</span>
      {lien.sourceLabel ? <span className={classes.source}>· {lien.sourceLabel}</span> : null}
      <NouvelleFenetre />
    </a>
  </li>
);

const Article = (article: SujetArticlePresse) => (
  <li key={article.url}>
    <a href={article.url} target="_blank" rel="noopener noreferrer" className={classes.article}>
      <span className={classes.articleTitre}>
        <ExternalLink aria-hidden="true" />
        <span>{article.titre}</span>
      </span>
      {article.media || article.date ? (
        <span className={classes.articleSource}>
          {[article.media, article.date ? jourCourt(article.date) : null]
            .filter(Boolean)
            .join(" · ")}
        </span>
      ) : null}
      <NouvelleFenetre />
    </a>
  </li>
);

/** Articles de presse récupérés à la demande (Google Actualités, liens seulement). */
const Presse = ({ slug }: { slug: string }) => {
  const { data, isPending, isError } = useApiQuery<{ data: SujetArticlePresse[] }>(
    `/sujets/${encodeURIComponent(slug)}/presse`,
  );
  if (isPending) return <LoadingState label="Chargement des articles…" variant="skeleton" />;
  const articles = data?.data ?? [];
  if (isError || articles.length === 0) {
    return <p className={classes.aucun}>Aucun article récent.</p>;
  }
  return (
    <>
      <ListeRepliable
        items={articles}
        visibles={ARTICLES_VISIBLES}
        rendu={Article}
        className={classes.articles}
      />
      <p className={classes.origine}>Source : Google Actualités</p>
    </>
  );
};

type Famille = {
  cle: "construction" | "contexte" | "presse";
  titre: string;
  icone: LucideIcon;
  mention: string;
  compte?: number;
  contenu: ReactNode;
};

/**
 * Ressources externes du sujet : documents officiels, ressources de contexte et articles de
 * presse. Côte à côte dès 768 px ; en dessous, un bouton par famille n'en montre qu'une à la fois.
 */
export const RessourcesSujet = ({ slug, liens }: { slug: string; liens: SujetDetail["liens"] }) => {
  const construction = liens?.construction ?? [];
  const contexte = liens?.contexte ?? [];
  const familles: Famille[] = [
    {
      cle: "construction",
      titre: "Documents officiels",
      icone: FileText,
      mention: "Les textes, études d'impact et rapports déposés au Parlement.",
      compte: construction.length,
      contenu: (
        <ListeRepliable
          items={construction}
          visibles={LIENS_VISIBLES}
          rendu={LienSortant}
          className={classes.liens}
        />
      ),
    },
    {
      cle: "contexte",
      titre: "Pour aller plus loin",
      icone: BookOpen,
      mention: "Ressources de référence neutres pour situer le texte.",
      compte: contexte.length,
      contenu: (
        <ListeRepliable
          items={contexte}
          visibles={LIENS_VISIBLES}
          rendu={LienSortant}
          className={classes.liens}
        />
      ),
    },
    {
      cle: "presse",
      titre: "Dans les médias",
      icone: Newspaper,
      mention: "Articles de presse sur le sujet.",
      contenu: <Presse slug={slug} />,
    },
  ];
  const presentes = familles.filter(({ compte }) => compte !== 0);
  const [choisie, setChoisie] = useState<Famille["cle"]>("construction");
  const active = presentes.find(({ cle }) => cle === choisie) ?? presentes[0];

  return (
    <section aria-labelledby="ressources-sujet" className={classes.bloc}>
      <h2 id="ressources-sujet" className="clair-visually-hidden">
        Ressources
      </h2>
      <fieldset className={classes.familles}>
        <legend className="clair-visually-hidden">Ressources à afficher</legend>
        {presentes.map(({ cle, titre, icone: Icone, compte }) => (
          <button
            key={cle}
            type="button"
            className={classes.famille}
            aria-pressed={cle === active?.cle}
            onClick={() => setChoisie(cle)}
          >
            <Icone aria-hidden="true" />
            {titre}
            {compte !== undefined ? <span className={classes.source}>{compte}</span> : null}
          </button>
        ))}
      </fieldset>
      <div className={classes.colonnes} data-colonnes={presentes.length}>
        {presentes.map(({ cle, titre, icone: Icone, mention, compte, contenu }) => (
          <div key={cle} className={classes.colonne} data-active={cle === active?.cle}>
            <h3 className={classes.titreCarte} data-marge="mince">
              <Icone aria-hidden="true" />
              {titre}
              {compte !== undefined ? <span className={classes.compte}> ({compte})</span> : null}
            </h3>
            <p className={classes.mentionCarte}>{mention}</p>
            {contenu}
          </div>
        ))}
      </div>
    </section>
  );
};
