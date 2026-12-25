"use client";

import { Aide, useNavigation } from "@clair/ui";
import type { LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";
import { type Cellule, format, plusGrande } from "./comparer.ts";
import classes from "./TableauComparatif.module.css";

export type LigneComparee = {
  libelle: string;
  /** Définition, dans la bulle d'aide. */
  aide?: string;
  /** Ligne secondaire (« dont… », « par mois ») : en retrait, case plus discrète. */
  detail?: boolean;
  /** Valeur en pour cent : une jauge sous le chiffre. */
  jauge?: boolean;
  /** Une case par colonne, dans leur ordre. */
  cellules: Cellule[];
};

export type SectionComparee = {
  titre: string;
  icone: LucideIcon;
  aide?: string;
  lignes: LigneComparee[];
};

type Colonne = { cle: string; nom: string };

const Case = ({
  cellule: { couverture, valeur, texte, lien },
  enAvant,
  ligne,
}: {
  cellule: Cellule;
  enAvant: boolean;
  ligne: LigneComparee;
}) => {
  const { Link } = useNavigation();
  if (couverture.etat === "aucune") {
    return (
      <div className={classes.case} data-detail={ligne.detail} data-vide>
        pas de données
      </div>
    );
  }
  const affiche = texte ?? (valeur === null ? "—" : format.nombre(valeur));
  return (
    <div className={classes.case} data-detail={ligne.detail} data-en-avant={enAvant || undefined}>
      {lien && valeur !== null ? <Link href={lien}>{affiche}</Link> : <span>{affiche}</span>}
      {enAvant ? <span className="clair-visually-hidden"> (valeur la plus haute)</span> : null}
      {ligne.jauge && valeur !== null ? (
        <span className={classes.jauge} aria-hidden="true">
          <span style={{ inlineSize: `${Math.min(100, Math.max(0, valeur))}%` }} />
        </span>
      ) : null}
      {couverture.etat === "partielle" ? (
        <span className={classes.partiel}>
          partiel
          <Aide label={`chiffre partiel, ${ligne.libelle}`}>
            Chiffre partiel : {couverture.perimetre ?? "une partie de la période seulement"}.
          </Aide>
        </span>
      ) : null}
    </div>
  );
};

/**
 * Chiffres de gouvernements ou de ministres côte à côte : une carte par section, une case par
 * valeur. La colonne des libellés reste visible quand la carte défile en largeur. Une case dit ce
 * qu'elle couvre : « pas de données » (jamais 0) ou « partiel ». La plus grande valeur d'une ligne
 * est mise en avant, sans vert ni orange : plus de textes ou de 49.3 n'est ni mieux ni pire.
 * Reprise de `tableau-comparatif.tsx`, apps/web.
 */
export const TableauComparatif = ({
  colonnes,
  sections,
  etiquette,
}: {
  colonnes: readonly Colonne[];
  sections: readonly SectionComparee[];
  /** Titre des tableaux, pour les lecteurs d'écran. */
  etiquette: string;
}) => (
  <div className={classes.sections}>
    {sections.map(({ titre, icone: Icone, aide, lignes }) => (
      <section key={titre} className={classes.section} aria-label={titre}>
        <h2 className={classes.titre}>
          <Icone aria-hidden="true" />
          {titre}
          {aide ? <Aide label={titre}>{aide}</Aide> : null}
        </h2>
        <div className={classes.carte}>
          <table style={{ "--colonnes": colonnes.length } as CSSProperties}>
            <caption className="clair-visually-hidden">
              {etiquette} : {titre}
            </caption>
            <thead>
              <tr>
                <th scope="col" className={classes.libelle}>
                  <span className="clair-visually-hidden">Indicateur</span>
                </th>
                {colonnes.map(({ cle, nom }) => (
                  <th key={cle} scope="col" className={classes.colonne}>
                    {nom}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignes.map((ligne, rang) => {
                const max = plusGrande(ligne.cellules);
                return (
                  // Le rang en clé : « Par mois » ou « dont… » reviennent dans une même section.
                  <tr key={`${rang}-${ligne.libelle}`}>
                    <th scope="row" className={classes.libelle} data-detail={ligne.detail}>
                      <span>
                        {ligne.libelle}
                        {ligne.aide ? <Aide label={ligne.libelle}>{ligne.aide}</Aide> : null}
                      </span>
                    </th>
                    {ligne.cellules.map((cellule, i) => (
                      <td key={colonnes[i]?.cle}>
                        <Case
                          cellule={cellule}
                          ligne={ligne}
                          enAvant={
                            max !== null &&
                            cellule.couverture.etat === "complete" &&
                            cellule.valeur === max
                          }
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    ))}
  </div>
);
