"use client";

import { useApiQuery } from "@clair/api-client";
import type { MembreGouvernementReponse } from "@clair/data";
import { useId, useState } from "react";
import {
  DetailBilan,
  LigneResumeBilan,
  resumeBilanPoste,
} from "../shared/gouvernements/BilanEntree.tsx";
import {
  cumulerBilans,
  type EntreeGouvernementale,
} from "../shared/gouvernements/gouvernements.ts";
import { LigneQuestionsPoste } from "../shared/questions/QuestionsPostes.tsx";
import { cumulerStatsQuestions, totalRecues } from "../shared/questions/questions.ts";
import classes from "./BilanPoste.module.css";

/** Le détail d'une entrée, chargé à l'ouverture (`/gouvernements/membres/:slug`). */
const DetailEntree = ({
  entree,
  membreSlug,
  id,
}: {
  entree: EntreeGouvernementale;
  membreSlug: string;
  id: string;
}) => {
  const membre = useApiQuery<MembreGouvernementReponse>(
    `/gouvernements/membres/${encodeURIComponent(membreSlug)}`,
  );
  const uids = new Set(entree.postes.map(({ uid }) => uid));
  const bilan = cumulerBilans(
    (membre.data?.data.postes ?? []).filter(({ uid }) => uids.has(uid)).map((p) => p.bilan),
  );
  return (
    <div id={id} className={classes.detail}>
      {membre.isPending ? (
        <p className={classes.mention} role="status">
          Chargement…
        </p>
      ) : null}
      {membre.isError ? <p className={classes.mention}>Le détail n'a pas pu être chargé.</p> : null}
      {bilan ? <DetailBilan bilan={bilan} /> : null}
    </div>
  );
};

/** L'entrée a un bilan ou des questions à résumer (sinon rien n'est ajouté sous elle). */
const resumeDe = (entree: EntreeGouvernementale) => ({
  avecBilan: entree.bilan !== null && resumeBilanPoste(entree.bilan).length > 0,
  // Comptes et taux sommés sur les postes reconduits, sans médiane : elle ne s'additionne pas.
  questions: cumulerStatsQuestions(entree.postes.map((poste) => poste.questions)),
});

export const aUnBilan = (entree: EntreeGouvernementale): boolean => {
  const { avecBilan, questions } = resumeDe(entree);
  return avecBilan || totalRecues(questions) > 0;
};

/**
 * Bilan d'une entrée de la frise (un poste, ou des postes reconduits), reprise de
 * `BilanPosteLigne`, apps/web : le résumé vient avec la fiche, la liste des textes et des 49.3 se
 * charge à l'ouverture.
 */
export const BilanPosteLigne = ({ entree }: { entree: EntreeGouvernementale }) => {
  const [ouvert, setOuvert] = useState(false);
  const id = useId();
  const { membreSlug } = entree.postes[0];
  const { avecBilan, questions } = resumeDe(entree);
  return (
    <div>
      {entree.bilan ? <LigneResumeBilan bilan={entree.bilan} /> : null}
      <LigneQuestionsPoste stats={questions} termine={entree.dateFin !== null} />
      {membreSlug && avecBilan ? (
        <>
          <button
            type="button"
            className={classes.voir}
            onClick={() => setOuvert((o) => !o)}
            aria-expanded={ouvert}
            aria-controls={ouvert ? id : undefined}
          >
            {ouvert ? "Masquer le détail" : "Voir le détail"}
          </button>
          {ouvert ? <DetailEntree entree={entree} membreSlug={membreSlug} id={id} /> : null}
        </>
      ) : null}
    </div>
  );
};
