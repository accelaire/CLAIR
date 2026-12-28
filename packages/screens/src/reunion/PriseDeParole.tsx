"use client";

import type { PriseDeParoleReunion } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { Gavel, Users } from "lucide-react";
import { fondDeGroupe } from "../scrutin-fiche/pastille-groupe.ts";
import { TextePrise } from "../shared/fiche/TextePrise.tsx";
import { lienSur } from "../shared/reunions/reunions.ts";
import { parlementaireHref } from "../shared/scrutins.ts";
import classes from "./PriseDeParole.module.css";
import { ancreDuRang } from "./params.ts";

/** Natures nommées dans le fil : une « intervention », le cas courant, ne se signale pas. */
const NATURE_SIGNALEE: Record<string, string> = {
  question: "Question",
  reponse_gouvernement: "Réponse du Gouvernement",
  explication_vote: "Explication de vote",
};

const nomDe = (prise: PriseDeParoleReunion) =>
  prise.parlementaire
    ? `${prise.parlementaire.prenom} ${prise.parlementaire.nom}`
    : [prise.orateurPrenom, prise.orateurNom].filter(Boolean).join(" ") || "Orateur non identifié";

const Nom = ({ prise }: { prise: PriseDeParoleReunion }) => {
  const { Link } = useNavigation();
  const p = prise.parlementaire;
  return p ? (
    <Link href={parlementaireHref(p.chambre, p.slug)} className={classes.nom}>
      {nomDe(prise)}
    </Link>
  ) : (
    <span className={classes.nom}>{nomDe(prise)}</span>
  );
};

const Portrait = ({ prise }: { prise: PriseDeParoleReunion }) => (
  <span className={classes.portrait} aria-hidden="true">
    {prise.parlementaire?.photoUrl ? (
      <img src={prise.parlementaire.photoUrl} alt="" loading="lazy" />
    ) : (
      <Users />
    )}
  </span>
);

/** Groupe de la fiche, dans sa couleur ; à défaut, le sigle que donne le compte rendu. */
const Groupe = ({ prise }: { prise: PriseDeParoleReunion }) => {
  const groupe = prise.parlementaire?.groupe;
  if (groupe) {
    return (
      <span className={classes.pastille} style={fondDeGroupe(groupe.couleur)}>
        {groupe.nom}
      </span>
    );
  }
  return prise.orateurGroupe ? (
    <span className={classes.pastille}>{prise.orateurGroupe}</span>
  ) : null;
};

/**
 * Une prise de parole, à son poids dans le fil (`PriseDeParole` de apps/web) : le fond a portrait,
 * groupe et bulle ; une interruption est une réplique en retrait ; la présidence, une ligne sans
 * bulle, qui ne nomme la personne au fauteuil qu'à son arrivée (`nommer`).
 */
export const PriseDeParole = ({
  prise,
  nommer = true,
}: {
  prise: PriseDeParoleReunion;
  nommer?: boolean;
}) => {
  const texte = { ...prise, sourceUrl: lienSur(prise.sourceUrl) };
  const commun = {
    id: prise.ordre !== null ? ancreDuRang(prise.ordre) : undefined,
    "aria-label": `Prise de parole de ${nomDe(prise)}`,
  };

  if (prise.estPresidence) {
    return (
      <article {...commun} className={classes.presidence}>
        <span className={classes.marteau} aria-hidden="true">
          <Gavel />
        </span>
        <div className={classes.corps}>
          {nommer ? (
            <p className={classes.fauteuil}>
              <span className={classes.mot}>Présidence</span>
              <span aria-hidden="true"> · </span>
              <Nom prise={prise} />
            </p>
          ) : (
            <span className="clair-visually-hidden">Présidence :</span>
          )}
          <TextePrise prise={texte} lignes={3} />
        </div>
      </article>
    );
  }

  if (prise.type === "interruption") {
    return (
      <article {...commun} className={classes.interruption}>
        <Portrait prise={prise} />
        <div className={classes.corps}>
          <p className={classes.orateur}>
            <Nom prise={prise} />
            <Groupe prise={prise} />
          </p>
          <TextePrise prise={texte} lignes={3} />
        </div>
      </article>
    );
  }

  const nature = NATURE_SIGNALEE[prise.type];
  return (
    <article {...commun} className={classes.fond}>
      <Portrait prise={prise} />
      <div className={classes.corps}>
        <p className={classes.orateur}>
          <Nom prise={prise} />
          <Groupe prise={prise} />
          {nature ? <span className={classes.pastille}>{nature}</span> : null}
          {prise.orateurQualite ? (
            <span className={classes.qualite}>{prise.orateurQualite}</span>
          ) : null}
        </p>
        <div className={classes.bulle}>
          <TextePrise prise={texte} lignes={6} />
        </div>
      </div>
    </article>
  );
};
