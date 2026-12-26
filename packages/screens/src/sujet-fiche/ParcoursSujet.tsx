"use client";

import { useApiQuery } from "@clair/api-client";
import type { SujetDetail, SujetDossier, SujetEtapeParcours } from "@clair/data";
import { LegislativeTimeline } from "@clair/ui";
import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { EtapesDuParcours } from "../shared/parcours/EtapesDuParcours.tsx";
import { compte } from "../sujets-liste/format.ts";
import { etapesDuSujet } from "./parcours.ts";
import classes from "./SujetFicheScreen.module.css";

/**
 * Séances et réunions où les textes du sujet ont été examinés, repliées par défaut et bornées en
 * hauteur (un sujet en compte jusqu'à soixante). Chargées à part : la page se lit sans elles.
 */
const SeancesDuSujet = ({ slug }: { slug: string }) => {
  const [ouvert, setOuvert] = useState(false);
  const id = useId();
  const { data } = useApiQuery<{ data: SujetEtapeParcours[] }>(
    `/sujets/${encodeURIComponent(slug)}/chronologie`,
  );
  const etapes = data?.data ?? [];
  if (etapes.length === 0) return null;
  const seances = etapes.filter((e) => e.type === "seance").length;
  const commissions = etapes.length - seances;
  const resume = [
    seances > 0
      ? `${seances} séance${seances > 1 ? "s" : ""} publique${seances > 1 ? "s" : ""}`
      : null,
    commissions > 0 ? `${compte(commissions, "réunion")} de commission` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={classes.seances}>
      <button
        type="button"
        className={classes.toggle}
        aria-expanded={ouvert}
        aria-controls={id}
        onClick={() => setOuvert((v) => !v)}
      >
        <ChevronDown data-ouvert={ouvert} aria-hidden="true" />
        <span>
          Séances et réunions <span className={classes.toggleResume}>{resume}</span>
        </span>
      </button>
      <div id={id} hidden={!ouvert}>
        <p className={classes.seancesTexte}>
          Où les textes de ce sujet ont été examinés, dans l'ordre : ce qui s'y est dit, ce qui s'y
          est voté. Chaque étape mène à son débat complet.
        </p>
        <div className={classes.seancesListe}>
          <EtapesDuParcours etapes={etapes} />
        </div>
      </div>
    </div>
  );
};

/** Parcours parlementaire : frise des étapes, puis, dans la même carte, les séances tenues. */
export const ParcoursSujet = ({
  slug,
  sujet,
  dossiers,
}: {
  slug: string;
  sujet: SujetDetail;
  dossiers: SujetDossier[];
}) =>
  dossiers.length === 0 ? null : (
    <div className={classes.bloc}>
      <LegislativeTimeline steps={etapesDuSujet(dossiers, sujet)}>
        <SeancesDuSujet slug={slug} />
      </LegislativeTimeline>
    </div>
  );
