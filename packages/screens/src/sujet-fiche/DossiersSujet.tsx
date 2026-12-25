"use client";

import { useApiQuery } from "@clair/api-client";
import type { SujetDocumentLie, SujetDossier } from "@clair/data";
import { formatDossierTitre, useNavigation } from "@clair/ui";
import { ArrowRight, BookOpen, Layers } from "lucide-react";
import type { ReactNode } from "react";
import { Panneau } from "../shared/panneau/Panneau.tsx";
import { PastilleChambre, PastilleEtat } from "../shared/pastille/Pastille.tsx";
import classes from "./SujetFicheScreen.module.css";

/** Une ligne vers la fiche d'un dossier : étiquettes, titre sur deux lignes, flèche. */
const LigneDossier = ({
  uid,
  titre,
  etiquettes,
}: {
  uid: string;
  titre: string;
  etiquettes: ReactNode;
}) => {
  const { Link } = useNavigation();
  return (
    <li>
      <Link href={`/dossiers/${uid}`} className={classes.dossier}>
        <span className={classes.dossierCorps}>
          <span className={classes.etiquettes}>{etiquettes}</span>
          <span className={classes.titreLigne}>{titre}</span>
        </span>
        <ArrowRight aria-hidden="true" />
      </Link>
    </li>
  );
};

/** Dossiers législatifs du sujet, chacun lié à sa fiche. */
export const DossiersSujet = ({ dossiers }: { dossiers: SujetDossier[] }) =>
  dossiers.length === 0 ? null : (
    <Panneau titre="Dossiers législatifs" icone={Layers} compte={dossiers.length}>
      <ul className={classes.lignes}>
        {dossiers.map((dossier) => (
          <LigneDossier
            key={dossier.id}
            uid={dossier.uid}
            titre={formatDossierTitre(dossier.titre, dossier.procedureLibelle)}
            etiquettes={
              <>
                <PastilleChambre chambre={dossier.chambre} />
                <PastilleEtat etat={dossier.etat} />
                {dossier.loiNumero ? (
                  <span className={classes.numeroLoi}>Loi n°{dossier.loiNumero}</span>
                ) : null}
              </>
            }
          />
        ))}
      </ul>
    </Panneau>
  );

/**
 * Rapports d'application et textes sans vote qui citent la loi du sujet : absents de la liste
 * des dossiers (elle exige un scrutin). Rien n'est affiché s'il n'y en a pas.
 */
export const DocumentsLies = ({ slug }: { slug: string }) => {
  const { data } = useApiQuery<{ data: SujetDocumentLie[] }>(
    `/sujets/${encodeURIComponent(slug)}/documents-lies`,
  );
  const documents = data?.data ?? [];
  if (documents.length === 0) return null;
  return (
    <Panneau
      titre="Documents liés"
      icone={BookOpen}
      compte={documents.length}
      mention="Travaux parlementaires sur cette loi, sans vote propre"
    >
      <ul className={classes.lignes}>
        {documents.map((doc) => (
          <LigneDossier
            key={doc.uid}
            uid={doc.uid}
            titre={doc.titre}
            etiquettes={
              <>
                <PastilleChambre chambre={doc.chambre} />
                {doc.procedureLibelle ? (
                  <span className={classes.procedure}>{doc.procedureLibelle}</span>
                ) : null}
              </>
            }
          />
        ))}
      </ul>
    </Panneau>
  );
};
