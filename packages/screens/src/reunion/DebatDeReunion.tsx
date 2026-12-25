"use client";

import type { DebatDeReunionPage, PriseDeParoleReunion, ScrutinDeSeance } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { LoaderCircle } from "lucide-react";
import { useEffect, useRef } from "react";
import { SuiteDeListe } from "../shared/liste-continue/SuiteDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import { pluriel } from "../shared/reunions/reunions.ts";
import classes from "./DebatDeReunion.module.css";
import { grouperParSujet, votesApres } from "./debat.ts";
import { PriseDeParole } from "./PriseDeParole.tsx";
import { ancreDuRang, PRISES_PAR_PAGE, rangDeLAncre } from "./params.ts";
import { ResultatDuVote } from "./ResultatDuVote.tsx";
import commun from "./ReunionScreen.module.css";

/** Prises de la présidence qui nomment la personne au fauteuil : la première, puis chaque relève. */
const presidencesNommees = (prises: PriseDeParoleReunion[]) => {
  const nommees = new Set<string>();
  let precedente: string | null = null;
  for (const prise of prises) {
    if (!prise.estPresidence) continue;
    const qui = prise.parlementaire?.id ?? `${prise.orateurPrenom ?? ""} ${prise.orateurNom ?? ""}`;
    if (qui !== precedente) nommees.add(prise.id);
    precedente = qui;
  }
  return nommees;
};

/**
 * Débat d'une réunion à défilement continu, à partir de la page de l'URL (cinquante prises de
 * parole), découpé en passages de même sujet ; chaque vote apparaît à l'endroit où il est tombé.
 * Une ancre (`#prise-12`) ou `rangCible` amène à la prise de ce rang une fois chargée.
 */
export const DebatDeReunion = ({
  uid,
  total,
  scrutins,
  page,
  hrefFor,
  voteSuivi,
  rangCible,
  eluSuivi = null,
}: {
  uid: string;
  total: number;
  scrutins: ScrutinDeSeance[];
  page: number;
  hrefFor: (page: number) => string;
  voteSuivi: string | null;
  rangCible: number | null;
  /** Slug de l'élu choisi dans le sommaire : ses prises sont surlignées. */
  eluSuivi?: string | null;
}) => {
  const { Link } = useNavigation();
  const liste = useListeContinue<PriseDeParoleReunion, DebatDeReunionPage>(
    `/agenda/${encodeURIComponent(uid)}/debat`,
    { page, limit: PRISES_PAR_PAGE },
  );
  const prises = liste.elements;

  // Une seule fois par passage demandé : la suite du débat ne ramène pas le lecteur en arrière.
  const atteint = useRef<number | null>(null);
  useEffect(() => {
    const rang = rangDeLAncre(window.location.hash) ?? rangCible;
    if (rang === null || rang === atteint.current || prises.length === 0) return;
    const index = prises.findIndex((prise) => prise.ordre !== null && prise.ordre >= rang);
    const cible = prises[index];
    if (!cible) return;
    atteint.current = rang;
    // La présidence annonce l'orateur juste avant qu'il parle : la meilleure entrée du passage.
    const annonce = prises[index - 1];
    const arrivee = annonce?.estPresidence ? annonce : cible;
    if (arrivee.ordre !== null) {
      document.getElementById(ancreDuRang(arrivee.ordre))?.scrollIntoView({ block: "start" });
    }
  }, [rangCible, prises]);

  const nommees = presidencesNommees(prises);
  const apres = votesApres(prises, scrutins);

  return (
    <section className={commun.section} aria-labelledby="debat-titre">
      <h2 id="debat-titre" className={commun.titreSection}>
        Débat — {pluriel(total, "prise", "prises")} de parole
      </h2>
      {liste.enAttente ? (
        <p className={classes.attente} role="status">
          <LoaderCircle aria-hidden="true" />
          <span className="clair-visually-hidden">Chargement du débat…</span>
        </p>
      ) : liste.enErreur ? (
        <p className={classes.erreur} role="alert">
          Le débat n'a pas pu être chargé.{" "}
          <button type="button" className={classes.reessayer} onClick={() => liste.recharger()}>
            Réessayer
          </button>
        </p>
      ) : (
        <>
          {page > 1 ? (
            <p className={classes.debut}>
              <Link href={hrefFor(1)}>Reprendre le débat depuis le début</Link>
            </p>
          ) : null}
          <div className={classes.passages}>
            {grouperParSujet(prises).map((passage) => (
              <div key={passage.cle}>
                {passage.texte || passage.sousTitre ? (
                  <h3 className={classes.intertitre}>
                    {passage.texte?.uid ? (
                      <Link
                        href={`/dossiers/${encodeURIComponent(passage.texte.uid)}`}
                        title={passage.texte.titre}
                      >
                        {passage.texte.titre}
                      </Link>
                    ) : (
                      passage.texte?.titre
                    )}
                    {passage.texte && passage.sousTitre ? " · " : null}
                    {passage.sousTitre}
                  </h3>
                ) : null}
                <div className={classes.prises}>
                  {passage.prises.map((prise) => (
                    <div
                      key={prise.id}
                      className={classes.cadre}
                      data-suivi={
                        voteSuivi && prise.scrutinIds.includes(voteSuivi)
                          ? "vote"
                          : eluSuivi &&
                              !prise.estPresidence &&
                              prise.parlementaire?.slug === eluSuivi
                            ? "elu"
                            : undefined
                      }
                    >
                      <PriseDeParole prise={prise} nommer={nommees.has(prise.id)} />
                      {(apres.get(prise.id) ?? []).map((scrutin) => (
                        <ResultatDuVote
                          key={scrutin.id}
                          scrutin={scrutin}
                          suivi={scrutin.id === voteSuivi}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {liste.totalPages > 1 && liste.suite.prochaine !== null ? (
            <div className={classes.suite}>
              <SuiteDeListe
                suite={liste.suite}
                hrefFor={hrefFor}
                fin=""
                avancement={`${pluriel(prises.length, "prise de parole affichée", "prises de parole affichées")} sur ${total.toLocaleString("fr-FR")}`}
              />
            </div>
          ) : null}
        </>
      )}
    </section>
  );
};
