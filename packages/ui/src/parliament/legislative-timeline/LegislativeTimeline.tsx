"use client";

import { RotateCw } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Aide } from "../../core/aide/Aide.tsx";
import type { BadgeTone } from "../../core/badge/Badge.tsx";
import { CHAMBRES } from "../../core/chambre-badge/ChambreBadge.tsx";
import { EmptyState } from "../../core/query-states/QueryStates.tsx";
import { formatSur, jourParis, Quand } from "../../lib/dates.tsx";
import classes from "./LegislativeTimeline.module.css";

/** État d'une étape : franchie, en cours, à venir (valeurs de l'API). */
export type LegislativeStepStatus = "done" | "active" | "pending";

/** Issue officielle d'une étape (valeurs de l'API, apps/web lib/legislative-steps.ts). */
export type LegislativeStepOutcome =
  | "adopted"
  | "adopted_modified"
  | "adopted_conforme"
  | "rejected"
  | "adopted_49_3"
  | "adopted_definitive"
  | "cmp_accord"
  | "cmp_desaccord"
  | "cc_conforme"
  | "cc_partiel"
  | "cc_reserve";

export type LegislativeStep = {
  /** Code stable de l'étape (`AN1`, `SN1`, `CMP`…). */
  code: string;
  /** Libellé de l'étape (« 1re lecture »). */
  label: string;
  /** Chambre de l'étape ; `both` pour une étape commune (commission mixte paritaire). */
  chambre: "assemblee" | "senat" | "both" | null;
  status: LegislativeStepStatus;
  outcome?: LegislativeStepOutcome | null;
  /** Date ISO de l'étape. */
  date?: string | null;
  /** Précision officielle (« Texte adopté n° 42 »). */
  detail?: string | null;
};

export type LegislativeTimelineProps = {
  steps: LegislativeStep[];
  /** Titre du bloc. */
  title?: string;
  /** Niveau du titre dans la page. */
  headingLevel?: 2 | 3 | 4;
  /** Contenu ajouté sous la frise (détail des séances de chaque étape). */
  children?: ReactNode;
};

export const LEGISLATIVE_OUTCOMES: Record<
  LegislativeStepOutcome,
  { label: string; tone: BadgeTone }
> = {
  adopted: { label: "Adopté", tone: "succes" },
  adopted_modified: { label: "Modifié", tone: "succes" },
  adopted_conforme: { label: "Conforme", tone: "succes" },
  adopted_49_3: { label: "49.3", tone: "succes" },
  adopted_definitive: { label: "Définitif", tone: "succes" },
  rejected: { label: "Rejeté", tone: "erreur" },
  cmp_accord: { label: "Accord", tone: "succes" },
  cmp_desaccord: { label: "Désaccord", tone: "avertissement" },
  cc_conforme: { label: "Conforme", tone: "succes" },
  cc_partiel: { label: "Partiellement conforme", tone: "avertissement" },
  cc_reserve: { label: "Conforme avec réserve", tone: "avertissement" },
};

const STATUS_LABELS: Record<LegislativeStepStatus, string> = {
  done: "Étape franchie",
  active: "Étape en cours",
  pending: "Étape à venir",
};

/** « 12 mars 2025 », mois abrégé : la frise est étroite. */
const jourAbrege = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/Paris",
});

const chambreDe = (chambre: LegislativeStep["chambre"]) =>
  chambre === "assemblee" || chambre === "senat" ? CHAMBRES[chambre].short : "AN + Sénat";

/** Ton du point et du trait d'une étape : son issue quand elle est franchie, sinon son statut. */
const tonDe = ({ status, outcome }: LegislativeStep) =>
  status === "done" ? (outcome ? LEGISLATIVE_OUTCOMES[outcome].tone : "succes") : status;

/** Phrase qui annonce où en est la procédure, lue avant la frise. */
const summaryOf = (steps: LegislativeStep[]) => {
  const current = steps.find((step) => step.status === "active");
  if (current) {
    const depuis = formatSur(jourParis, current.date);
    return `Étape en cours : ${current.label}${depuis ? `, depuis le ${depuis}` : ""}.`;
  }
  const done = steps.filter((step) => step.status === "done").length;
  if (done === steps.length) return "Toutes les étapes sont franchies.";
  if (done === 0) return "Aucune étape n'est encore franchie.";
  return `${done} étape${done > 1 ? "s" : ""} franchie${done > 1 ? "s" : ""} sur ${steps.length}.`;
};

/** Ce que montre une étape : point, libellé, date, chambre et issue officielle. */
const StepBody = ({ step }: { step: LegislativeStep }) => {
  const outcome = step.outcome ? LEGISLATIVE_OUTCOMES[step.outcome] : null;
  return (
    <>
      <span className={classes.point} data-ton={tonDe(step)} aria-hidden="true" />
      <span className={classes.libelle}>
        <span className="clair-visually-hidden">{STATUS_LABELS[step.status]} : </span>
        {step.label}
      </span>
      {step.date ? <Quand className={classes.date} iso={step.date} format={jourAbrege} /> : null}
      <span className={classes.chambre} data-chambre={step.chambre ?? "both"}>
        {chambreDe(step.chambre)}
      </span>
      {outcome ? (
        <span className={classes.issue} data-tone={outcome.tone}>
          {outcome.label}
        </span>
      ) : null}
    </>
  );
};

/**
 * Frise du parcours d'un texte, horizontale à toutes les tailles comme dans apps/web (elle défile
 * si la place manque) : étapes franchies, en cours et à venir, avec leur chambre, leur date et leur
 * issue. L'état de chaque étape et la phrase de résumé sont lus par les lecteurs d'écran, la
 * couleur ne porte rien seule. La précision d'une étape s'ouvre au survol, au clic ou au clavier.
 */
export const LegislativeTimeline = ({
  steps,
  title = "Parcours parlementaire",
  headingLevel = 2,
  children,
}: LegislativeTimelineProps) => {
  const titleId = useId();
  const detailId = useId();
  const [ouverte, setOuverte] = useState<string | null>(null);
  const Heading = `h${headingLevel}` as const;
  const detaillee = steps.find((step) => step.code === ouverte && step.detail);

  return (
    <section className={classes.root} aria-labelledby={titleId}>
      <div className={classes.entete}>
        <RotateCw aria-hidden="true" />
        <Heading id={titleId} className={classes.title}>
          {title}
        </Heading>
        <Aide
          label="le parcours d'un texte"
          learnMoreHref="/comprendre/dossier-legislatif"
          learnMoreLabel="Comprendre le parcours législatif"
        >
          Le parcours d'un texte de loi entre l'Assemblée nationale et le Sénat, jusqu'à sa
          promulgation. Un texte peut faire plusieurs allers-retours (navette) avant d'être adopté
          ou rejeté.
        </Aide>
      </div>
      {steps.length === 0 ? (
        <EmptyState title="Aucune étape connue pour ce dossier" />
      ) : (
        <>
          <p className="clair-visually-hidden">{summaryOf(steps)}</p>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: zone à défilement horizontal, atteignable au clavier. */}
          <section className={classes.defilement} tabIndex={0} aria-label="Étapes du parcours">
            <ol
              className={classes.frise}
              aria-labelledby={titleId}
              style={{ minWidth: `${steps.length * 120}px` }}
            >
              {steps.map((step, index) => {
                const suivante = steps[index + 1];
                return (
                  <li
                    key={step.code}
                    className={classes.palier}
                    data-status={step.status}
                    aria-current={step.status === "active" ? "step" : undefined}
                  >
                    {step.detail ? (
                      <button
                        type="button"
                        className={classes.etape}
                        aria-expanded={ouverte === step.code}
                        aria-controls={detailId}
                        onClick={() => setOuverte(ouverte === step.code ? null : step.code)}
                        onMouseEnter={() => setOuverte(step.code)}
                        onMouseLeave={() => setOuverte(null)}
                      >
                        <StepBody step={step} />
                      </button>
                    ) : (
                      <div className={classes.etape}>
                        <StepBody step={step} />
                      </div>
                    )}
                    {suivante ? (
                      <span
                        className={classes.trait}
                        data-ton={tonDe(suivante)}
                        aria-hidden="true"
                      />
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </section>
          <div id={detailId}>
            {detaillee ? (
              <p className={classes.detail}>
                <strong>{detaillee.label}</strong> — {detaillee.detail}
              </p>
            ) : null}
          </div>
        </>
      )}
      {children}
    </section>
  );
};
