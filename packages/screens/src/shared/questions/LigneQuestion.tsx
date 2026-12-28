"use client";

import { useApiQuery } from "@clair/api-client";
import type { AuteurQuestion, QuestionDetail, QuestionListee } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { ArrowRight, BellRing, ExternalLink } from "lucide-react";
import { useId, useState } from "react";
import { Bascule, ChevronBascule } from "../bascule/Bascule.tsx";
import { dateLongue, nomPersonne } from "../gouvernements/gouvernements.ts";
import { parlementaireHref } from "../scrutins.ts";
import classes from "./ListeQuestions.module.css";
import { PastilleStatut } from "./PastilleStatut.tsx";
import { delaiEnJours, LIBELLES_NATURE_QUESTION, referenceQuestion } from "./questions.ts";

/** Avant ce jour, les questions sont chargées sans leur texte : il se lit sur le site de la chambre. */
const DEBUT_TEXTES = "2017-06-21";

const NouvelleFenetre = () => <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>;

/** Le sort de la question : la réponse et son délai, ou sa clôture. */
const Sort = ({ question }: { question: QuestionListee }) => {
  // Une question au Gouvernement est posée et répondue en séance le même jour.
  if (question.nature === "gouvernement") {
    return question.dateReponse ? <span>Réponse en séance</span> : null;
  }
  if (question.statut === "repondue" && question.dateReponse) {
    return (
      <span>
        Réponse publiée le {dateLongue(question.dateReponse)}
        {question.delaiJours ? `, après ${delaiEnJours(question.delaiJours)}` : null}
        {question.dansLesDelais === false ? (
          <span className={classes.horsDelai}> (hors du délai de deux mois)</span>
        ) : null}
      </span>
    );
  }
  return question.statut !== "en_attente" && question.dateCloture ? (
    <span>Close le {dateLongue(question.dateCloture)}</span>
  ) : null;
};

/** Un texte de la source, en clair : ses paragraphes gardés. */
const Texte = ({ titre, texte }: { titre: string; texte: string }) => (
  <div>
    <p className={classes.titreTexte}>{titre}</p>
    <div className={classes.texte}>{texte}</div>
  </div>
);

const TexteAbsent = ({ question }: { question: QuestionDetail }) => {
  if (question.dateDepot >= DEBUT_TEXTES) {
    return <p className={classes.mention}>La source ne publie pas de texte pour cette question.</p>;
  }
  const senat = question.chambre === "senat";
  return (
    <p className={classes.mention}>
      Le texte de cette question et de sa réponse se lit sur le site{" "}
      {senat ? "du Sénat" : "de l’Assemblée nationale"}
      {question.urlSource ? (
        <>
          {" : "}
          <a
            href={question.urlSource}
            target="_blank"
            rel="noopener noreferrer"
            className={classes.lien}
          >
            {senat ? "senat.fr" : "assemblee-nationale.fr"}
            <NouvelleFenetre />
          </a>
        </>
      ) : null}
      .
    </p>
  );
};

/** Le parcours de la question : attributions, signalement, rappels, transformation. */
const Parcours = ({ question }: { question: QuestionDetail }) => {
  const attributions = question.attributions.filter(
    (attribution, rang, toutes) => attribution.libelle !== toutes[rang - 1]?.libelle,
  );
  const { questionRappelee, transformeeEn, issueDe, renouvellements, rappels } = question;
  const faits = [
    attributions.length > 1 &&
      `Attribuée successivement à : ${attributions
        .map((a) => `${a.libelleCourt ?? a.libelle}${a.dateJo ? ` (${dateLongue(a.dateJo)})` : ""}`)
        .join(", ")}`,
    question.liaison === "theme_date" &&
      "Le Sénat ne nomme pas le ministre qui a répondu (jamais avant juin 2002, pas toujours jusqu’en 2017) : CLAIR le déduit du thème de la réponse et du gouvernement en fonction à sa date.",
    question.dateSignalement &&
      `Signalée le ${dateLongue(question.dateSignalement)} par un président de groupe : réponse attendue sous dix jours.`,
    renouvellements.length > 0 && `Renouvelée le ${renouvellements.map(dateLongue).join(", le ")}.`,
    rappels.length > 0 &&
      `Rappelée ${rappels.length === 1 ? "une fois" : `${rappels.length} fois`} par son auteur.`,
    questionRappelee &&
      `Rappel d’une question ${questionRappelee.dateDepot ? `publiée le ${dateLongue(questionRappelee.dateDepot)}` : "antérieure à 1978"}.`,
    transformeeEn &&
      `Transformée en question orale${transformeeEn.dateDepot ? ` le ${dateLongue(transformeeEn.dateDepot)}` : ""}.`,
    issueDe && `Issue d’une question écrite publiée le ${dateLongue(issueDe.dateDepot)}.`,
  ].filter((fait): fait is string => Boolean(fait));
  return faits.length > 0 ? (
    <ul className={classes.faits}>
      {faits.map((fait) => (
        <li key={fait}>{fait}</li>
      ))}
    </ul>
  ) : null;
};

/** La séance d'une question au Gouvernement : à l'agenda (Assemblée) ou au compte rendu (Sénat). */
const Seance = ({ seance }: { seance: NonNullable<QuestionDetail["seance"]> }) => {
  const { Link } = useNavigation();
  if (seance.reunionUid) {
    return (
      <Link href={`/reunions/${encodeURIComponent(seance.reunionUid)}`} className={classes.seance}>
        Voir la séance du {dateLongue(seance.date)}
        <ArrowRight aria-hidden="true" />
      </Link>
    );
  }
  return seance.url ? (
    <a href={seance.url} target="_blank" rel="noopener noreferrer" className={classes.seance}>
      L’échange au compte rendu de la séance du {dateLongue(seance.date)}
      <NouvelleFenetre />
      <ExternalLink aria-hidden="true" />
    </a>
  ) : null;
};

/** Le texte de la question et sa réponse, chargés à l'ouverture (`/questions/:uid`). */
const DetailQuestion = ({ uid }: { uid: string }) => {
  const { data, isPending } = useApiQuery<{ data: QuestionDetail }>(
    `/questions/${encodeURIComponent(uid)}`,
  );
  if (isPending) {
    return (
      <p className={classes.mention} role="status">
        Chargement…
      </p>
    );
  }
  if (!data) {
    return (
      <p className={classes.mention} role="alert">
        La question n’a pas pu être chargée.
      </p>
    );
  }
  const question = data.data;
  const { reponse } = question;
  return (
    <div className={classes.detail}>
      {question.texte ? <Texte titre="Question" texte={question.texte} /> : null}
      {reponse?.texte ? (
        <Texte
          titre={
            question.nature === "gouvernement"
              ? "Échange en séance"
              : `Réponse${reponse.ministere ? ` : ${reponse.ministere}` : ""}${reponse.date ? `, publiée le ${dateLongue(reponse.date)}` : ""}`
          }
          texte={reponse.texte}
        />
      ) : null}
      {question.texte || reponse?.texte ? null : <TexteAbsent question={question} />}
      <Parcours question={question} />
      {question.seance ? <Seance seance={question.seance} /> : null}
    </div>
  );
};

/** L'auteur, lié à sa fiche, et son groupe tel que publié avec la question. */
const Auteur = ({ auteur }: { auteur: AuteurQuestion }) => {
  const { Link } = useNavigation();
  const { parlementaire, groupeSource } = auteur;
  return (
    <span>
      {parlementaire ? (
        <Link
          href={parlementaireHref(
            parlementaire.chambre === "senat" ? "senat" : "assemblee",
            parlementaire.slug,
          )}
          className={classes.auteur}
        >
          {nomPersonne(parlementaire)}
        </Link>
      ) : (
        "Auteur non rattaché"
      )}
      {groupeSource ? ` (${groupeSource})` : null}
    </span>
  );
};

/** Une question, dépliable sur son texte et sa réponse ; son auteur pour une question reçue. */
export const LigneQuestion = ({
  question,
}: {
  question: QuestionListee & { auteur?: AuteurQuestion };
}) => {
  const [ouverte, setOuverte] = useState(false);
  const id = useId();
  const { titre, rubrique } = question;
  return (
    <li className={classes.question}>
      <div className={classes.entete}>
        <div className={classes.corps}>
          <p className={classes.reference}>
            <span className={classes.nature}>
              {LIBELLES_NATURE_QUESTION[question.nature].singulier}
            </span>
            <span>{referenceQuestion(question)}</span>
            <span>· {question.chambre === "senat" ? "Sénat" : "Assemblée"}</span>
            <span>· publiée le {dateLongue(question.dateDepot)}</span>
          </p>
          <h3 className={classes.titre}>
            <Bascule
              ouvert={ouverte}
              controle={ouverte ? id : undefined}
              onBascule={() => setOuverte((valeur) => !valeur)}
            >
              {titre ?? rubrique ?? referenceQuestion(question)}
            </Bascule>
          </h3>
          {rubrique && titre ? <p className={classes.rubrique}>{rubrique}</p> : null}
        </div>
        <ChevronBascule ouvert={ouverte} />
      </div>
      <div className={classes.pied}>
        <PastilleStatut statut={question.statut} />
        {question.auteur ? <Auteur auteur={question.auteur} /> : null}
        {question.ministere ? <span>{question.ministere}</span> : null}
        {question.ministreDeduit ? (
          <span title="Le Sénat ne nomme pas ce ministre : CLAIR le déduit du thème de la réponse et de la date">
            Ministre déduit
          </span>
        ) : null}
        <Sort question={question} />
        {question.signalee ? (
          <span
            className={classes.signalee}
            title="Signalée par un président de groupe : réponse attendue sous dix jours"
          >
            <BellRing aria-hidden="true" />
            Signalée
          </span>
        ) : null}
        {question.urlSource ? (
          <a
            href={question.urlSource}
            target="_blank"
            rel="noopener noreferrer"
            className={classes.source}
          >
            Source
            <NouvelleFenetre />
            <ExternalLink aria-hidden="true" />
          </a>
        ) : null}
      </div>
      {ouverte ? (
        <div id={id} className={classes.deplie}>
          <DetailQuestion uid={question.uid} />
        </div>
      ) : null}
    </li>
  );
};
