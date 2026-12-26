import type {
  CouvertureChiffres,
  NatureQuestion,
  StatsNatureQuestions,
  StatsQuestions,
} from "@clair/data";
import { Aide } from "@clair/ui";
import type { ReactNode } from "react";
import { LienQuestionsRecues } from "./LienQuestionsRecues.tsx";
import classes from "./QuestionsPostes.module.css";
import { delaiEnJours, pourcentage, tauxAffiche, totalRecues } from "./questions.ts";

/**
 * Les questions reçues par un gouvernement, un membre ou un poste. Un taux de réponse ne s'affiche
 * jamais sans le nombre de caduques sans réponse à côté ; pour un poste ou un gouvernement terminé,
 * c'est le taux caduques comprises.
 */

const fr = (n: number) => n.toLocaleString("fr-FR");
const s = (n: number) => (n > 1 ? "s" : "");

const METHODOLOGIE = "/methodologie#questions";

/** Ce que veut dire chaque chiffre : le lecteur ne descend pas forcément jusqu'à la note. */
const AIDE = {
  recues:
    "Questions publiées au Journal officiel. Une question compte pour le poste qui y a répondu ; en attente, pour celui de son dernier attributaire ; close sans réponse, pour celui en fonction à sa clôture.",
  taux: "Répondues sur répondues et en attente depuis plus de deux mois, le délai que donne le règlement des deux chambres (un mois, renouvelable une fois). Les questions caduques, closes sans réponse par la fin de la législature ou un changement de gouvernement, en sont exclues et comptées à côté.",
  tauxTermine:
    "Répondues sur répondues, en attente depuis plus de deux mois et caduques (closes sans réponse par la fin de la législature ou un changement de gouvernement). Hors caduques, le taux d’un poste terminé vaudrait presque toujours 100 % : ce qui n’a pas eu de réponse est devenu caduc ou a suivi le ministère au gouvernement suivant.",
  delai:
    "Médiane du nombre de jours entre la publication de la question au Journal officiel et celle de sa réponse, sur les questions répondues.",
  attente:
    "Questions sans réponse à ce jour. Au-delà de deux mois, le délai réglementaire est dépassé.",
  seance: "Posées et répondues le même jour, en séance : ni taux de réponse ni délai.",
  deduitesComptees:
    "Le Sénat ne nomme pas le ministre qui répond avant juin 2002, et pas toujours jusqu’en 2017 : CLAIR le déduit alors du thème de la réponse et du gouvernement en fonction à sa date. Vérifiée sur 2007-2017, où le Sénat le nomme, la déduction désigne le bon domaine 93 fois sur 100 : ces questions comptent pour le gouvernement et le domaine.",
  deduitesAPart:
    "Le Sénat ne nomme pas le ministre qui répond avant juin 2002, et pas toujours jusqu’en 2017 : CLAIR le déduit alors du thème de la réponse et du gouvernement en fonction à sa date. Vérifiée sur 2007-2017, la déduction désigne le bon ministre 91 fois sur 100 seulement : ces questions sont comptées à part, hors des chiffres de la personne.",
} as const;

/** Des chiffres partiels (le Sénat seul avant juin 2017) : le mot, et ce qu'ils couvrent. */
export const MarqueQuestionsPartielles = ({
  couverture,
  methodologie = METHODOLOGIE,
}: {
  couverture: CouvertureChiffres | null | undefined;
  /** Section de la méthodologie qui l'explique ; celle des questions par défaut. */
  methodologie?: string;
}) =>
  couverture?.etat === "partielle" ? (
    <span className={classes.partiels}>
      Chiffres partiels
      <Aide label="chiffres partiels" learnMoreHref={methodologie}>
        Chiffres partiels : {couverture.perimetre ?? "une partie de la période seulement"}.
      </Aide>
    </span>
  ) : null;

/** Les questions au ministre déduit : dont (gouvernement, domaine), ou à part (une personne). */
const BlocDeduites = ({ deduites }: { deduites: NonNullable<StatsQuestions["deduites"]> }) => (
  <section className={classes.bloc} data-large>
    <h3 className={classes.titreBloc}>
      {deduites.comptees
        ? "Dont au ministre déduit (Sénat, avant 2017)"
        : "Attribuées par déduction (Sénat, avant 2017)"}
      <Aide label="questions au ministre déduit" learnMoreHref={METHODOLOGIE}>
        {deduites.comptees ? AIDE.deduitesComptees : AIDE.deduitesAPart}
      </Aide>
    </h3>
    <p className={classes.seance}>
      <strong>{fr(deduites.nombre)}</strong>{" "}
      {deduites.comptees ? "comptées ci-dessus" : "hors de ces chiffres"}
    </p>
  </section>
);

/** Les questions signalées par un président de groupe, ajoutées à la bulle « En attente ». */
const aideSignalement = ({ signalement }: StatsNatureQuestions): string => {
  const { signalees, reponduesDansLesDixJours, delaiMedianJours } = signalement;
  if (signalees === 0) return "";
  const delai = delaiEnJours(delaiMedianJours);
  return ` Signalement (Assemblée) : ${fr(signalees)} signalée${s(signalees)} par un président de groupe, ${fr(reponduesDansLesDixJours)} répondue${s(reponduesDansLesDixJours)} dans les dix jours${delai ? `, délai médian ${delai}` : ""}.`;
};

const Chiffre = ({
  libelle,
  sujet,
  valeur,
  detail,
  aide,
}: {
  libelle: string;
  /** Nature des questions, pour distinguer les aides au lecteur d'écran. */
  sujet: string;
  valeur: ReactNode;
  detail?: ReactNode;
  aide: string;
}) => (
  <div className={classes.chiffre}>
    <dt>
      {libelle}
      <Aide label={`${libelle.toLowerCase()} (${sujet})`} learnMoreHref={METHODOLOGIE}>
        {aide}
      </Aide>
    </dt>
    <dd className={classes.valeur}>{valeur}</dd>
    {detail ? <dd className={classes.detail}>{detail}</dd> : null}
  </div>
);

/** Le bloc d'une nature : reçues, taux, délai, attente. Un compte qui a une liste y mène. */
const BlocNature = ({
  titre,
  nature,
  stats,
  termine,
}: {
  titre: string;
  nature: NatureQuestion;
  stats: StatsNatureQuestions;
  termine: boolean;
}) => {
  const taux = tauxAffiche(stats, termine);
  const sujet = titre.toLowerCase();
  return (
    <section className={classes.bloc}>
      <h3 className={classes.titreBloc}>{titre}</h3>
      {stats.recues === 0 ? (
        <p className={classes.aucune}>Aucune question reçue.</p>
      ) : (
        <dl className={classes.chiffres}>
          <Chiffre
            libelle="Reçues"
            sujet={sujet}
            aide={AIDE.recues}
            valeur={
              <LienQuestionsRecues demande={{ nature }}>{fr(stats.recues)}</LienQuestionsRecues>
            }
            detail={`${fr(stats.parChambre.assemblee)} Assemblée · ${fr(stats.parChambre.senat)} Sénat`}
          />
          <Chiffre
            libelle={taux.libelle}
            sujet={sujet}
            aide={termine ? AIDE.tauxTermine : AIDE.taux}
            valeur={pourcentage(taux.valeur)}
            detail={
              <>
                {fr(stats.repondues)} répondues ·{" "}
                {stats.caduques > 0 ? (
                  <LienQuestionsRecues demande={{ nature, sort: "caduque" }}>
                    {taux.caduques}
                  </LienQuestionsRecues>
                ) : (
                  taux.caduques
                )}
              </>
            }
          />
          <Chiffre
            libelle="Délai médian de réponse"
            sujet={sujet}
            aide={AIDE.delai}
            valeur={delaiEnJours(stats.delaiMedianJours) ?? "—"}
            detail={
              stats.partDansLesDelais !== null
                ? `${pourcentage(stats.partDansLesDelais)} dans le délai de deux mois`
                : undefined
            }
          />
          <Chiffre
            libelle="En attente"
            sujet={sujet}
            aide={AIDE.attente + aideSignalement(stats)}
            valeur={fr(stats.enAttente)}
            detail={
              stats.enAttenteHorsDelai > 0 ? (
                <>
                  dont{" "}
                  <LienQuestionsRecues demande={{ nature, sort: "hors_delai" }}>
                    {fr(stats.enAttenteHorsDelai)} depuis plus de deux mois
                  </LienQuestionsRecues>
                </>
              ) : stats.enAttente > 0 ? (
                "aucune depuis plus de deux mois"
              ) : undefined
            }
          />
        </dl>
      )}
    </section>
  );
};

/**
 * Les trois natures d'un ensemble de questions (un gouvernement, un membre). Toujours rendu avec la
 * liste des questions reçues sur la page, où ses liens mènent.
 */
export const ResumeQuestions = ({
  stats,
  termine,
}: {
  stats: StatsQuestions;
  termine: boolean;
}) => {
  const { recues, parChambre } = stats.gouvernement;
  return (
    <div className={classes.resume}>
      <BlocNature
        titre="Questions écrites"
        nature="ecrite"
        stats={stats.ecrites}
        termine={termine}
      />
      <BlocNature
        titre="Questions orales sans débat"
        nature="orale"
        stats={stats.orales}
        termine={termine}
      />
      <section className={classes.bloc} data-large>
        <h3 className={classes.titreBloc}>
          Questions au Gouvernement en séance
          <Aide label="questions au Gouvernement en séance" learnMoreHref={METHODOLOGIE}>
            {AIDE.seance}
          </Aide>
        </h3>
        <p className={classes.seance}>
          <strong>
            {recues > 0 ? (
              <LienQuestionsRecues demande={{ nature: "gouvernement" }}>
                {fr(recues)}
              </LienQuestionsRecues>
            ) : (
              0
            )}
          </strong>{" "}
          ({fr(parChambre.assemblee)} à l’Assemblée, {fr(parChambre.senat)} au Sénat)
        </p>
      </section>
      {stats.deduites && stats.deduites.nombre > 0 ? (
        <BlocDeduites deduites={stats.deduites} />
      ) : null}
    </div>
  );
};

/** Le nombre de questions au ministre déduit, quand elles sont à part. */
const deduitesAPart = ({ deduites }: StatsQuestions) =>
  deduites && !deduites.comptees ? deduites.nombre : 0;

/** La ligne d'un poste : ses questions écrites en clair, les autres en comptes. */
export const ResumePoste = ({
  stats,
  termine,
}: {
  stats: StatsQuestions | null;
  termine: boolean;
}) => {
  if (!stats) return <p className={classes.poste}>Pas de données avant 1978.</p>;
  const aPart = deduitesAPart(stats);
  if (totalRecues(stats) === 0) {
    return (
      <p className={classes.poste}>
        {aPart > 0
          ? `Aucune question au ministre publié ; ${fr(aPart)} attribuée${s(aPart)} par déduction du thème et de la date (Sénat, avant 2017).`
          : "Aucune question reçue."}
      </p>
    );
  }
  const { ecrites, orales, gouvernement } = stats;
  const taux = tauxAffiche(ecrites, termine);
  const autres = [
    orales.recues > 0
      ? `${fr(orales.recues)} question${s(orales.recues)} orale${s(orales.recues)} sans débat`
      : null,
    gouvernement.recues > 0 ? `${fr(gouvernement.recues)} en séance` : null,
    aPart > 0 ? `${fr(aPart)} attribuée${s(aPart)} par déduction, hors de ces chiffres` : null,
  ].filter(Boolean);
  const { recues, delaiMedianJours, enAttenteHorsDelai } = ecrites;
  return (
    <div className={classes.poste}>
      {recues > 0 ? (
        <p>
          <strong>{fr(recues)}</strong> question{s(recues)} écrite{s(recues)} reçue{s(recues)} ·{" "}
          {termine ? "réponse, caduques comprises" : "réponse"}{" "}
          <strong>{pourcentage(taux.valeur)}</strong> · {taux.caduques}
          {delaiMedianJours !== null ? ` · médiane ${delaiEnJours(delaiMedianJours)}` : null}
          {enAttenteHorsDelai > 0
            ? ` · ${fr(enAttenteHorsDelai)} en attente depuis plus de deux mois`
            : null}
        </p>
      ) : null}
      {autres.length > 0 ? <p>{autres.join(" · ")}</p> : null}
    </div>
  );
};

/**
 * Les questions reçues par une entrée du parcours, en une ligne sous le poste : sur la frise d'une
 * fiche et sur celle d'une page de membre. Le taux ne va jamais sans les caduques.
 */
export const LigneQuestionsPoste = ({
  stats,
  termine,
}: {
  stats: StatsQuestions | null | undefined;
  termine: boolean;
}) => {
  if (!stats) return null;
  const aPart = deduitesAPart(stats);
  const { ecrites, orales, gouvernement } = stats;
  const { recues } = ecrites;
  const taux = tauxAffiche(ecrites, termine);
  const reponse =
    taux.valeur !== null
      ? `, ${pourcentage(taux.valeur)} de réponse${termine ? " caduques comprises" : ""} (${taux.caduques})`
      : "";
  const morceaux = [
    recues > 0
      ? `${fr(recues)} question${s(recues)} écrite${s(recues)} reçue${s(recues)}${reponse}`
      : null,
    orales.recues > 0 ? `${fr(orales.recues)} orale${s(orales.recues)} sans débat` : null,
    gouvernement.recues > 0 ? `${fr(gouvernement.recues)} en séance` : null,
    aPart > 0 ? `${fr(aPart)} attribuée${s(aPart)} par déduction (Sénat, avant 2017)` : null,
  ].filter(Boolean);
  return morceaux.length > 0 ? <p className={classes.ligne}>{morceaux.join(" · ")}</p> : null;
};
