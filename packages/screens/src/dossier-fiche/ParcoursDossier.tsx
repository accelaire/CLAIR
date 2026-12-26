"use client";

import type { EtapeParcoursDossier } from "@clair/data";
import { EmptyState } from "@clair/ui";
import { EtapesDuParcours } from "../shared/parcours/EtapesDuParcours.tsx";
import classes from "./DossierFicheScreen.module.css";

/**
 * Parcours du texte : les réunions de commission et les séances publiques où il a été examiné,
 * dans l'ordre, une ligne dense par étape, ses votes repliés (`ParcoursParlementaire` d'apps/web).
 */
export const ParcoursDossier = ({ etapes }: { etapes: EtapeParcoursDossier[] }) => {
  if (etapes.length === 0) {
    return (
      <EmptyState
        title="Aucune étape connue"
        description="Aucune réunion ni séance n'est rattachée à ce texte pour l'instant."
      />
    );
  }
  return (
    <section className={classes.onglet} aria-label="Parcours du texte">
      <p className={classes.mention}>
        Les réunions de commission et les séances publiques où ce texte a été examiné, dans l'ordre.
        Chaque étape mène à son débat complet.
      </p>
      <EtapesDuParcours etapes={etapes} />
    </section>
  );
};
