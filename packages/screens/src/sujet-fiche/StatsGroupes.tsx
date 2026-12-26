"use client";

import { useApiQuery } from "@clair/api-client";
import type { SujetDossier, SujetStatsGroupe, SujetStatsResponse } from "@clair/data";
import { type ChambreSwitchValue, ErrorState, LoadingState, useNavigation } from "@clair/ui";
import { Info } from "lucide-react";
import { MenuPanneau, Panneau } from "../shared/panneau/Panneau.tsx";
import { PastilleChambre } from "../shared/pastille/Pastille.tsx";
import type { TriGroupes } from "./params.ts";
import { CHAMBRES_PANNEAU } from "./ScrutinsSujet.tsx";
import classes from "./SujetFicheScreen.module.css";

const TRIS: { value: TriGroupes; label: string }[] = [
  { value: "votes", label: "Par votes" },
  { value: "chambre", label: "Par chambre" },
  { value: "amendements", label: "Par amendements" },
];

const totalVotes = ({ votes }: SujetStatsGroupe) =>
  votes.pour + votes.contre + votes.abstention + votes.absent;

const trier = (groupes: SujetStatsGroupe[], tri: TriGroupes) =>
  [...groupes].sort((a, b) => {
    if (tri === "votes") return totalVotes(b) - totalVotes(a);
    if (tri === "chambre") return a.chambre.localeCompare(b.chambre) || a.nom.localeCompare(b.nom);
    return b.amendements - a.amendements;
  });

type StatsGroupesProps = {
  slug: string;
  dossiers: SujetDossier[];
  chambre: ChambreSwitchValue;
  tri: TriGroupes;
  onChange: (choix: { groupes: ChambreSwitchValue; tri: TriGroupes }) => void;
};

/** Un groupe : pastille de couleur, chambre, amendements déposés et position rédigée par IA. */
const LigneGroupe = ({
  groupe,
  dossier,
  description,
}: {
  groupe: SujetStatsGroupe;
  dossier: SujetDossier | undefined;
  description: string | undefined;
}) => {
  const { Link } = useNavigation();
  const contenu = (
    <>
      <span className={classes.groupeReperes}>
        <span
          className={classes.groupePoint}
          style={{ backgroundColor: groupe.couleur ?? "var(--clair-texte-mention)" }}
          aria-hidden="true"
        />
        <span className={classes.groupeNom}>{groupe.nom}</span>
        <PastilleChambre chambre={groupe.chambre} entier />
        {groupe.amendements > 0 ? (
          <span className={classes.groupeCompte}>
            {groupe.amendements} amendement{groupe.amendements > 1 ? "s" : ""}
            <span aria-hidden="true"> →</span>
          </span>
        ) : null}
      </span>
      {description ? <span className={classes.groupeTexte}>{description}</span> : null}
    </>
  );
  return (
    <li>
      {dossier ? (
        <Link
          href={`/dossiers/${dossier.uid}?groupe=${encodeURIComponent(groupe.slug)}&tab=amendements`}
          className={classes.groupe}
        >
          {contenu}
        </Link>
      ) : (
        <div className={classes.groupe}>{contenu}</div>
      )}
    </li>
  );
};

/**
 * Groupes politiques du sujet : amendements déposés et, quand elle existe, la position du groupe
 * rédigée par IA. Chaque groupe mène à ses amendements dans le dossier de sa chambre.
 */
export const StatsGroupes = ({ slug, dossiers, chambre, tri, onChange }: StatsGroupesProps) => {
  const { Link } = useNavigation();
  const { data, isPending, isError, refetch } = useApiQuery<SujetStatsResponse>(
    `/sujets/${encodeURIComponent(slug)}/stats`,
  );
  const descriptions = data?.groupeAmendementDescriptions ?? {};
  const groupes = trier(
    (data?.data ?? []).filter((g) => chambre === "" || g.chambre === chambre),
    tri,
  );

  return (
    <Panneau
      titre="Stats par groupe politique"
      filtres={
        <>
          <MenuPanneau
            label="Chambre des groupes"
            value={chambre}
            options={CHAMBRES_PANNEAU}
            onChange={(valeur) => onChange({ groupes: valeur, tri })}
          />
          <MenuPanneau
            label="Trier les groupes"
            value={tri}
            options={TRIS}
            onChange={(valeur) => onChange({ groupes: chambre, tri: valeur })}
          />
        </>
      }
    >
      {isPending ? (
        <div className={classes.etat}>
          <LoadingState label="Chargement des groupes…" variant="skeleton" />
        </div>
      ) : null}
      {isError ? (
        <div className={classes.etat}>
          <ErrorState
            message="Les statistiques par groupe n'ont pas pu être chargées."
            onRetry={() => void refetch()}
          />
        </div>
      ) : null}
      {data && groupes.length === 0 ? (
        <p className={classes.vide}>Aucune statistique disponible.</p>
      ) : null}
      {groupes.length > 0 ? (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: cadre défilant, atteignable au clavier.
        <section className={classes.cadre} tabIndex={0} aria-label="Liste des groupes">
          <ul className={classes.lignes}>
            {groupes.map((groupe) => {
              const cle = `${groupe.slug}-${groupe.chambre}`;
              return (
                <LigneGroupe
                  key={cle}
                  groupe={groupe}
                  dossier={
                    groupe.amendements > 0
                      ? (dossiers.find((d) => d.chambre === groupe.chambre) ?? dossiers[0])
                      : undefined
                  }
                  description={descriptions[cle]}
                />
              );
            })}
          </ul>
        </section>
      ) : null}
      {Object.keys(descriptions).length > 0 ? (
        <Link href="/methodologie#enrichissement-ia" className={classes.iaPied}>
          <Info aria-hidden="true" />
          Descriptions des positions générées par IA
        </Link>
      ) : null}
    </Panneau>
  );
};
