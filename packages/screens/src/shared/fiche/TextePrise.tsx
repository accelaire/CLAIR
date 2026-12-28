"use client";

import { useApiQuery } from "@clair/api-client";
import type { ApiData } from "@clair/data";
import { ExternalLink } from "lucide-react";
import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import classes from "./TextePrise.module.css";

/** Texte d'un extrait de compte rendu : balises retirées, espaces normalisés. */
const texteDe = (contenu: string) =>
  contenu
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();

export type TextePriseProps = {
  prise: { id: string; contenu: string; hasMore?: boolean; sourceUrl?: string | null };
  /** Lignes visibles avant « Voir plus ». */
  lignes?: number;
};

/**
 * Texte d'une prise de parole, coupé à cinq lignes (`lignes`). « Voir plus » charge la fin du texte quand la
 * liste n'en a servi que le début (`hasMore`), puis montre le lien vers le compte rendu.
 */
export const TextePrise = ({ prise, lignes = 5 }: TextePriseProps) => {
  const [ouvert, setOuvert] = useState(false);
  const [coupe, setCoupe] = useState(false);
  const texte = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const suite = useApiQuery<ApiData<{ contenu: string }>>(
    `/scrutins/interventions/${encodeURIComponent(prise.id)}`,
    {},
    { enabled: ouvert && prise.hasMore === true },
  );
  const complet = suite.data?.data.contenu;
  const contenu = texteDe(ouvert && complet ? complet : prise.contenu);
  const style: CSSProperties & { "--lignes": number } = { "--lignes": lignes };

  // Seule la mise en page dit si ces lignes suffisent.
  useEffect(() => {
    const mesurer = () => {
      const element = texte.current;
      if (element && !ouvert) setCoupe(element.scrollHeight > element.clientHeight + 1);
    };
    mesurer();
    window.addEventListener("resize", mesurer);
    return () => window.removeEventListener("resize", mesurer);
  }, [ouvert]);

  return (
    <div>
      <p
        id={id}
        ref={texte}
        className={classes.texte}
        data-replie={ouvert ? undefined : true}
        style={style}
      >
        {contenu}
        {prise.hasMore && !(ouvert && complet) ? "…" : null}
      </p>
      {prise.hasMore || coupe || ouvert ? (
        <button
          type="button"
          className={classes.bascule}
          aria-expanded={ouvert}
          aria-controls={id}
          onClick={() => setOuvert((valeur) => !valeur)}
        >
          {ouvert ? (suite.isFetching ? "Chargement…" : "Voir moins") : "Voir plus"}
        </button>
      ) : null}
      {ouvert && prise.sourceUrl ? (
        <a
          href={prise.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={classes.source}
        >
          Voir sur {prise.sourceUrl.includes("senat.fr") ? "senat.fr" : "assemblee-nationale.fr"}
          <ExternalLink aria-hidden="true" />
          <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
        </a>
      ) : null}
    </div>
  );
};
