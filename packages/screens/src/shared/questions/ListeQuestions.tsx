"use client";

import type {
  AuteurQuestion,
  Chambre,
  NatureQuestion,
  PageQuestions,
  QuestionListee,
  StatutQuestion,
} from "@clair/data";
import { FilterBar } from "@clair/ui";
import { NativeSelect } from "@mantine/core";
import { LoaderCircle } from "lucide-react";
import { type ReactNode, useState } from "react";
import { ChambreSelect } from "../filtres/ChambreSelect.tsx";
import { useListeContinue } from "../liste-continue/useListeContinue.ts";
import { LigneQuestion } from "./LigneQuestion.tsx";
import classes from "./ListeQuestions.module.css";
import {
  LIBELLES_NATURE_QUESTION,
  LIBELLES_STATUT_QUESTION,
  NATURES_QUESTION,
  STATUTS_FILTRE,
} from "./questions.ts";

const TAILLE_PAGE = 20;

/** Le filtre de sort : un statut, ou « en attente depuis plus de deux mois » (questions reçues). */
export type FiltreSort = StatutQuestion | "" | "hors_delai";

type OptionSort = { value: FiltreSort; label: string };

type Question = QuestionListee & { auteur?: AuteurQuestion };

export type ListeQuestionsProps = {
  /** La route de l'API (`/deputes/:slug/questions`, `/questions`). */
  chemin: string;
  /** Les paramètres fixes de la route (`{ membre }`). */
  params?: Record<string, string>;
  /** Les comptes connus d'avance, pour les pastilles avant la première page. */
  parNatureInitial?: Record<NatureQuestion, number>;
  natureInitiale?: NatureQuestion;
  sortInitial?: FiltreSort;
  /** Filtre de chambre : pour une personne passée par les deux. */
  filtreChambre?: boolean;
  /** Proposer « En attente depuis plus de deux mois » (questions reçues). */
  avecHorsDelai?: boolean;
  note?: ReactNode;
};

const HORS_DELAI: OptionSort = {
  value: "hors_delai",
  label: "En attente depuis plus de deux mois",
};

const optionsDeSort = (avecHorsDelai: boolean): OptionSort[] => [
  { value: "", label: "Tous les sorts" },
  ...STATUTS_FILTRE.flatMap((statut): OptionSort[] => [
    { value: statut, label: LIBELLES_STATUT_QUESTION[statut] },
    ...(statut === "en_attente" && avecHorsDelai ? [HORS_DELAI] : []),
  ]),
];

/**
 * Une liste paginée de questions, de la plus récente à la plus ancienne, chacune dépliable sur son
 * texte et sa réponse. Commune aux questions posées (onglet d'une fiche) et reçues (ministre). Les
 * filtres restent dans la page, comme dans apps/web : une fiche peut porter deux de ces listes.
 */
export const ListeQuestions = ({
  chemin,
  params = {},
  parNatureInitial,
  natureInitiale,
  sortInitial = "",
  filtreChambre = false,
  avecHorsDelai = false,
  note,
}: ListeQuestionsProps) => {
  const [nature, setNature] = useState<NatureQuestion | "">(natureInitiale ?? "");
  const [sort, setSort] = useState<FiltreSort>(sortInitial);
  const [chambre, setChambre] = useState<Chambre | "">("");
  const liste = useListeContinue<Question, PageQuestions<Question>>(
    chemin,
    {
      ...params,
      limit: TAILLE_PAGE,
      nature,
      ...(sort === "hors_delai" ? { horsDelai: "true" } : { statut: sort }),
      chambre,
      page: 1,
    },
    { cle: (question) => question.uid },
  );

  const parNature = liste.premiereReponse?.parNature ?? parNatureInitial;
  const total = parNature ? NATURES_QUESTION.reduce((n, cle) => n + parNature[cle], 0) : null;
  const natures = NATURES_QUESTION.filter((cle) => !parNature || parNature[cle] > 0);
  const options = optionsDeSort(avecHorsDelai);

  return (
    <div className={classes.liste}>
      <FilterBar
        search={
          natures.length > 1 ? (
            <fieldset className={classes.natures}>
              <legend className="clair-visually-hidden">Nature des questions</legend>
              {(["", ...natures] as const).map((cle) => {
                const compte = cle === "" ? total : parNature?.[cle];
                return (
                  <button
                    key={cle || "toutes"}
                    type="button"
                    className={classes.pastille}
                    aria-pressed={nature === cle}
                    onClick={() => setNature(cle)}
                  >
                    {cle === "" ? "Toutes" : LIBELLES_NATURE_QUESTION[cle].onglet}
                    {typeof compte === "number" ? (
                      <span className={classes.compte}> {compte.toLocaleString("fr-FR")}</span>
                    ) : null}
                  </button>
                );
              })}
            </fieldset>
          ) : undefined
        }
        activeCount={(sort ? 1 : 0) + (chambre ? 1 : 0)}
        onReset={() => {
          setSort("");
          setChambre("");
        }}
      >
        <NativeSelect
          label="Sort de la question"
          className={classes.sort}
          value={sort}
          data={options}
          onChange={(event) => {
            const choix = event.currentTarget.value;
            setSort(options.find(({ value }) => value === choix)?.value ?? "");
          }}
        />
        {filtreChambre ? (
          <ChambreSelect toutes="Les deux chambres" value={chambre} onChange={setChambre} />
        ) : null}
      </FilterBar>

      {liste.enAttente ? (
        <div role="status">
          <span className="clair-visually-hidden">Chargement des questions…</span>
          <ul className={classes.questions} aria-hidden="true">
            {["a", "b", "c"].map((cle) => (
              <li key={cle} className={classes.attente}>
                <span />
                <span />
                <span />
              </li>
            ))}
          </ul>
        </div>
      ) : liste.enErreur ? (
        <div className={classes.message} role="alert">
          <p>Les questions n’ont pas pu être chargées.</p>
          <button type="button" className={classes.reessayer} onClick={liste.recharger}>
            Réessayer
          </button>
        </div>
      ) : liste.elements.length === 0 ? (
        <p className={classes.message}>Aucune question avec ces filtres.</p>
      ) : (
        <>
          {sort || chambre ? (
            <p className={classes.total}>
              {liste.total.toLocaleString("fr-FR")} question{liste.total > 1 ? "s" : ""}
            </p>
          ) : null}
          <ul className={classes.questions}>
            {liste.elements.map((question) => (
              <LigneQuestion key={question.uid} question={question} />
            ))}
          </ul>
          <div ref={liste.suite.repere} className={classes.suite}>
            <p className="clair-visually-hidden" role="status">
              {liste.elements.length} questions affichées sur {liste.total}
            </p>
            {liste.suite.enCours ? (
              <LoaderCircle className={classes.rotation} aria-hidden="true" />
            ) : null}
            {liste.suite.enEchec ? (
              <p role="alert">
                La suite n'a pas pu être chargée.{" "}
                <button type="button" className={classes.reessayer} onClick={liste.suite.charger}>
                  Réessayer
                </button>
              </p>
            ) : null}
          </div>
        </>
      )}

      {note}
    </div>
  );
};
