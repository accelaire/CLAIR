"use client";

import type { RenvoiTitre } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { ArrowRight, ExternalLink, X } from "lucide-react";
import { type KeyboardEvent, useId, useRef, useState } from "react";
import { ancreConstitution } from "../../comprendre-article/articles/constitution.ts";
import { ficheDuRenvoi, segmenterTitre } from "./renvois-titre.ts";
import classes from "./TitreScrutin.module.css";

const Fiche = ({ renvoi }: { renvoi: RenvoiTitre }) => {
  const { titre, constitution } = ficheDuRenvoi(renvoi);
  return (
    <div>
      <p className={classes.reference}>{titre}</p>
      {constitution ? (
        <>
          <p className={classes.objet}>{constitution.objet}</p>
          <p className={classes.explication}>{constitution.explication}</p>
        </>
      ) : null}
      <a href={renvoi.url} target="_blank" rel="noopener noreferrer" className={classes.legifrance}>
        {renvoi.type === "article"
          ? "Lire l’article sur Légifrance"
          : "Lire le texte sur Légifrance"}
        <ExternalLink aria-hidden="true" />
        <span className="clair-visually-hidden">
          (nouvel onglet, version en vigueur le jour du vote)
        </span>
      </a>
    </div>
  );
};

/**
 * Titre d'un scrutin dont les articles et textes de loi cités s'ouvrent sur une fiche, juste
 * dessous : ce que dit l'article en français courant, et le lien Légifrance à la date du vote. La
 * référence s'ouvre au clic ou au clavier, jamais au survol ; Échap ferme la fiche et rend la main
 * à la référence. Reprend `TitreScrutin` de apps/web.
 *
 * Les références sont des `span role="button"` : un `<button>` est rendu en bloc et ne passerait pas
 * à la ligne au milieu de « l'article 47-1, alinéa 2, de la Constitution ».
 */
export const TitreScrutin = ({
  titre,
  renvois,
  className,
}: {
  titre: string;
  renvois?: readonly RenvoiTitre[];
  className?: string;
}) => {
  const { Link } = useNavigation();
  const [ouverte, setOuverte] = useState<string | null>(null);
  const references = useRef(new Map<string, HTMLSpanElement>());
  const id = useId();
  const segments = segmenterTitre(titre, renvois);
  const cites = segments.find((s) => s.renvois && s.cle === ouverte)?.renvois;
  // Le premier article expliqué de la fiche : le lien vers /comprendre y mène.
  const explique = cites?.map((r) => ficheDuRenvoi(r).constitution).find((c) => c !== null);

  const fermer = () => {
    if (ouverte) references.current.get(ouverte)?.focus();
    setOuverte(null);
  };
  const basculer = (cle: string) => setOuverte((o) => (o === cle ? null : cle));
  const surEchap = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !ouverte) return;
    event.preventDefault();
    fermer();
  };

  return (
    <>
      <h1 className={className}>
        {segments.map((s) =>
          s.renvois ? (
            // biome-ignore lint/a11y/useSemanticElements: un bouton ne passerait pas à la ligne dans le titre
            <span
              key={s.cle}
              ref={(element) => {
                if (element) references.current.set(s.cle, element);
                else references.current.delete(s.cle);
              }}
              role="button"
              tabIndex={0}
              aria-expanded={ouverte === s.cle}
              aria-controls={ouverte === s.cle ? id : undefined}
              className={classes.renvoi}
              onClick={() => basculer(s.cle)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  basculer(s.cle);
                } else surEchap(event);
              }}
            >
              {s.texte}
            </span>
          ) : (
            s.texte
          ),
        )}
      </h1>
      {cites ? (
        // biome-ignore lint/a11y/noNoninteractiveElementInteractions: Échap ferme la fiche depuis ses liens
        <section
          id={id}
          className={classes.fiche}
          aria-label="Référence citée dans le titre"
          onKeyDown={surEchap}
        >
          <div className={classes.contenu}>
            {cites.map((r) => (
              <Fiche key={`${r.debut}-${r.fin}`} renvoi={r} />
            ))}
            {explique ? (
              <Link
                href={`/comprendre/scrutin#${ancreConstitution(explique)}`}
                className={classes.tous}
              >
                Tous les articles de la Constitution expliqués
                <ArrowRight aria-hidden="true" />
              </Link>
            ) : null}
          </div>
          <button type="button" className={classes.fermer} aria-label="Fermer" onClick={fermer}>
            <X aria-hidden="true" />
          </button>
        </section>
      ) : null}
    </>
  );
};
