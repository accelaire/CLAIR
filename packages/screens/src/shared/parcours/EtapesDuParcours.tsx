"use client";

import type { SujetEtapeParcours } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { Landmark, Users } from "lucide-react";
import { PastilleChambre } from "../pastille/Pastille.tsx";
import { libelleDeSeance } from "../reunions/reunions.ts";
import classes from "./EtapesDuParcours.module.css";
import { VotesDeLEtape } from "./VotesDeLEtape.tsx";

/** Une séance ou réunion sur deux lignes fixes : date, chambre et volume ; puis son objet. */
const Etape = ({ etape }: { etape: SujetEtapeParcours }) => {
  const { Link } = useNavigation();
  const Icone = etape.type === "commission" ? Users : Landmark;
  const textes = etape.textes ?? [];
  const contenu = (
    <>
      <span className={classes.reperes}>
        <span className={classes.date}>
          <Icone aria-hidden="true" />
          {libelleDeSeance(etape.date)}
        </span>
        {etape.chambre ? <PastilleChambre chambre={etape.chambre} /> : null}
        {etape.nbPrises ? (
          <span className="clair-chiffres">
            {etape.nbPrises} prise{etape.nbPrises > 1 ? "s" : ""}
            <span className="clair-visually-hidden"> de parole</span>
          </span>
        ) : null}
        {etape.nbAvis ? <span className="clair-chiffres">{etape.nbAvis} avis</span> : null}
      </span>
      <span className={classes.nom}>
        {etape.commission?.nom ??
          (etape.type === "commission" ? "Réunion de commission" : "Séance publique")}
      </span>
      {textes.length > 0 ? (
        <span className={classes.textes}>{textes.map((t) => t.titre).join(" · ")}</span>
      ) : null}
    </>
  );
  return (
    <li className={classes.etape}>
      <VotesDeLEtape scrutins={etape.scrutins} date={libelleDeSeance(etape.date)}>
        {/* Sans séance ni réunion à ouvrir, l'étape reste affichée, sans lien. */}
        {etape.consultable === true ? (
          <Link href={`/reunions/${encodeURIComponent(etape.uid)}`} className={classes.contenu}>
            {contenu}
          </Link>
        ) : (
          <div className={classes.contenu}>{contenu}</div>
        )}
      </VotesDeLEtape>
    </li>
  );
};

/**
 * Séances et réunions où un texte a été examiné, dans l'ordre : lignes denses, votes dépliés
 * dessous (`ParcoursParlementaire` de apps/web).
 */
export const EtapesDuParcours = ({ etapes }: { etapes: SujetEtapeParcours[] }) => (
  <ol className={classes.etapes}>
    {etapes.map((etape) => (
      <Etape key={etape.uid} etape={etape} />
    ))}
  </ol>
);
