"use client";

import { CHAMBRES, type Chambre, type GroupePolitique } from "@clair/data";
import { ChambreBadge, couleurGroupe, Hemicycle, type HemicycleGroup, Link } from "@clair/ui";
import { NativeSelect } from "@mantine/core";
import { ArrowRight, Building2, Users } from "lucide-react";
import type { CSSProperties } from "react";
import carte from "../shared/CarteLien.module.css";
import { formatNombre, libellePosition, nomDuGroupe, parPosition } from "./format.ts";
import classes from "./GroupesListeScreen.module.css";

/** Choix de période d'une chambre (législature ou session), affiché s'il y en a plusieurs. */
export type ChoixPeriode = {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
};

type SectionChambreProps = {
  chambre: Chambre;
  /** Tous les groupes de la chambre (hémicycle). */
  groupes: GroupePolitique[];
  /** Groupes retenus par la recherche (cartes). */
  visibles: GroupePolitique[];
  recherche: boolean;
  periode: ChoixPeriode | null;
  /** Lien « Voir tous les élus » de la période choisie. */
  listeHref: string;
  /** Paramètre de période ajouté au lien de chaque fiche. */
  periodeQuery: string;
};

const ELU: Record<Chambre, string> = { assemblee: "député", senat: "sénateur" };

const total = (groupes: GroupePolitique[]) =>
  groupes.reduce((somme, groupe) => somme + groupe.membresCount, 0);

const pluriel = (nombre: number, mot: string) =>
  `${formatNombre(nombre)} ${mot}${nombre > 1 ? "s" : ""}`;

/** Carte d'un groupe : bande de sa couleur, logo ou initiales, effectif et place dans l'hémicycle. */
const GroupeCarte = ({ groupe, href }: { groupe: GroupePolitique; href: string }) => {
  const couleur: CSSProperties & Record<`--${string}`, string> = {
    "--groupe": couleurGroupe(groupe.nom, groupe.couleur),
  };
  return (
    <li className={`${carte.carte} ${classes.carte}`} style={couleur}>
      <div className={classes.carteTete}>
        {groupe.logoUrl ? (
          // Logo décoratif : le nom du groupe suit.
          <img src={groupe.logoUrl} alt="" className={classes.logo} loading="lazy" />
        ) : (
          <span className={classes.initiales} aria-hidden="true">
            {groupe.nom.slice(0, 2).toUpperCase()}
          </span>
        )}
        <div className={classes.noms}>
          <h3>
            <Link href={href} className={carte.lien}>
              {groupe.nom}
            </Link>
          </h3>
          {groupe.nomComplet && groupe.nomComplet !== groupe.nom ? (
            <p>{groupe.nomComplet}</p>
          ) : null}
        </div>
      </div>
      <div className={classes.infos}>
        <span className={classes.effectif}>
          <Users aria-hidden="true" />
          <strong>{formatNombre(groupe.membresCount)}</strong>
          <span className="clair-visually-hidden">membre{groupe.membresCount > 1 ? "s" : ""}</span>
        </span>
        {groupe.position ? (
          <span className={classes.position}>{libellePosition(groupe.position)}</span>
        ) : null}
        <ArrowRight className={classes.fleche} aria-hidden="true" />
      </div>
      <span className={classes.chambre}>
        <ChambreBadge chambre={groupe.chambre} short size="sm" />
      </span>
    </li>
  );
};

/**
 * Une chambre dans la liste des groupes : titre, effectifs, choix de période, hémicycle et
 * cartes des groupes, avec leur logo quand l'API en donne un (chaque carte mène à la fiche, période
 * comprise).
 */
export const SectionChambre = ({
  chambre,
  groupes,
  visibles,
  recherche,
  periode,
  listeHref,
  periodeQuery,
}: SectionChambreProps) => {
  const { nom, membres } = CHAMBRES[chambre];
  const titreId = `groupes-${chambre}`;
  const ordonnes = parPosition(groupes);
  const hemicycle: HemicycleGroup[] = ordonnes.map((groupe) => ({
    id: groupe.slug,
    sigle: groupe.nom,
    nom: nomDuGroupe(groupe),
    sieges: groupe.membresCount,
    couleur: groupe.couleur,
    href: `/groupes/${chambre}/${groupe.slug}${periodeQuery}`,
  }));
  const compte = `${
    recherche
      ? `${visibles.length}/${groupes.length} groupes`
      : `${groupes.length} groupe${groupes.length > 1 ? "s" : ""}`
  }, ${pluriel(total(recherche ? visibles : groupes), ELU[chambre])}`;

  return (
    <section aria-labelledby={titreId} className={classes.section}>
      <div className={classes.sectionHeader}>
        <div className={classes.sectionTitre} data-chambre={chambre}>
          <Building2 aria-hidden="true" />
          <h2 id={titreId}>{nom}</h2>
          <p>{compte}</p>
        </div>
        <div className={classes.sectionActions}>
          {periode ? (
            <NativeSelect
              aria-label={periode.label}
              className={classes.periode}
              value={periode.value}
              onChange={(event) => periode.onChange(event.currentTarget.value)}
              data={periode.options}
            />
          ) : null}
          <Link href={listeHref} className={classes.tous}>
            Voir tous les {membres}
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className={classes.hemicycle}>
        <Hemicycle groupes={hemicycle} title="Répartition des sièges" headingLevel={3} />
      </div>

      {visibles.length > 0 ? (
        <ul className={classes.grid} aria-label={`Groupes, ${nom}`}>
          {parPosition(visibles).map((groupe) => (
            <GroupeCarte
              key={groupe.id}
              groupe={groupe}
              href={`/groupes/${chambre}/${groupe.slug}${periodeQuery}`}
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
};
