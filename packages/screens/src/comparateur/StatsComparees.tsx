"use client";

import {
  type Chambre,
  type ParlementaireCompare,
  PRESENCE_SENAT_EXPLICATION,
  type StatsParlementaireDetail,
} from "@clair/data";
import {
  Activity,
  Award,
  FileText,
  type LucideIcon,
  MessageSquare,
  UserCheck,
  Users,
  Vote,
} from "lucide-react";
import type { CSSProperties } from "react";
import { formatNombre } from "../shared/parlementaires/chambre.ts";
import classes from "./ComparateurScreen.module.css";

type Ligne = {
  libelle: string;
  Icone: LucideIcon;
  /** Valeur comparée ; `null` : non mesurable, affichée « — » et hors comparaison (pas 0 %). */
  valeur: (stats: StatsParlementaireDetail) => number | null;
  /** Pourcentage, dessiné aussi en barre. */
  taux?: boolean;
  /** Texte affiché, quand il dit plus que la valeur comparée. */
  texte?: (stats: StatsParlementaireDetail) => string;
};

/**
 * Au Sénat, les scrutins ordinaires se votent par groupe : le taux tous scrutins y est une
 * participation, et la présence, celle des votes solennels, est toujours affichée (#108). À
 * l'Assemblée, elle ne l'est que si un élu en a une.
 */
const lignesDe = (chambre: Chambre, elus: ParlementaireCompare[]): Ligne[] => {
  const senat = chambre === "senat";
  const solennels = senat || elus.some((elu) => elu.stats?.presenceSolennel != null);
  return [
    {
      libelle: senat ? "Participation" : "Présence",
      Icone: UserCheck,
      valeur: (stats) => stats.presence,
      taux: true,
    },
    ...(solennels
      ? [
          {
            libelle: "Présence solennelle",
            Icone: Award,
            valeur: (stats: StatsParlementaireDetail) => stats.presenceSolennel,
            taux: true,
          },
        ]
      : []),
    { libelle: "Loyauté groupe", Icone: Users, valeur: (stats) => stats.loyaute, taux: true },
    { libelle: "Participations", Icone: Vote, valeur: (stats) => stats.participation },
    { libelle: "Interventions", Icone: MessageSquare, valeur: (stats) => stats.interventions },
    {
      libelle: "Amendements",
      Icone: FileText,
      valeur: (stats) => stats.amendements.adoptes,
      texte: ({ amendements }) => `${amendements.adoptes}/${amendements.proposes}`,
    },
  ];
};

/** Rang d'une valeur parmi celles des élus comparés ; aucun quand elles sont toutes égales. */
export const rangDe = (valeur: number | null, valeurs: Array<number | null>) => {
  const mesurees = valeurs.filter((candidate) => candidate !== null);
  const haut = Math.max(...mesurees);
  const bas = Math.min(...mesurees);
  if (valeur === null || haut === bas) return undefined;
  return valeur === haut ? "haut" : valeur === bas ? "bas" : undefined;
};

const Cellule = ({
  ligne,
  stats,
  valeurs,
}: {
  ligne: Ligne;
  stats: StatsParlementaireDetail | null;
  valeurs: Array<number | null>;
}) => {
  const valeur = stats ? ligne.valeur(stats) : null;
  if (!stats || valeur === null) {
    return (
      <td className={classes.valeur}>
        <strong aria-hidden="true">—</strong>
        <span className="clair-visually-hidden">{stats ? "Non mesurable" : "Non disponible"}</span>
      </td>
    );
  }
  const rang = rangDe(valeur, valeurs);
  return (
    <td className={classes.valeur} data-rang={rang}>
      <strong>
        {ligne.texte?.(stats) ?? (ligne.taux ? `${Math.round(valeur)}%` : formatNombre(valeur))}
      </strong>
      {rang ? (
        <span className="clair-visually-hidden">
          {rang === "haut" ? " (valeur la plus haute)" : " (valeur la plus basse)"}
        </span>
      ) : null}
      {ligne.taux ? (
        <span className={classes.jauge} aria-hidden="true">
          <span style={{ inlineSize: `${valeur}%` }} />
        </span>
      ) : null}
    </td>
  );
};

/** Statistiques côte à côte, une colonne par élu, avec la plus haute et la plus basse de chaque ligne. */
export const StatsComparees = ({
  elus,
  chambre,
}: {
  elus: ParlementaireCompare[];
  chambre: Chambre;
}) => {
  const colonnes: CSSProperties & Record<`--${string}`, number> = { "--elus": elus.length };
  return (
    <section className={classes.section} aria-labelledby="statistiques-comparees">
      <h2 id="statistiques-comparees" className={classes.titre}>
        <Activity aria-hidden="true" />
        Statistiques
      </h2>
      <p className="clair-visually-hidden">
        Données calculées par CLAIR, sur le mandat en cours. Amendements : adoptés sur proposés.
        {chambre === "senat" ? ` ${PRESENCE_SENAT_EXPLICATION}` : null}
      </p>
      <section
        className={classes.stats}
        aria-label="Tableau des statistiques"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: zone défilante, atteignable au clavier (RGAA 7.3, règle axe scrollable-region-focusable)
        tabIndex={0}
      >
        <table style={colonnes}>
          <caption className="clair-visually-hidden">Statistiques comparées</caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="clair-visually-hidden">Indicateur</span>
              </th>
              {elus.map((elu) => (
                <th key={elu.slug} scope="col">
                  {elu.prenom} {elu.nom}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lignesDe(chambre, elus).map((ligne) => {
              const valeurs = elus.map((elu) => (elu.stats ? ligne.valeur(elu.stats) : null));
              return (
                <tr key={ligne.libelle}>
                  <th scope="row">
                    <ligne.Icone aria-hidden="true" />
                    <span>{ligne.libelle}</span>
                  </th>
                  {elus.map((elu) => (
                    <Cellule key={elu.slug} ligne={ligne} stats={elu.stats} valeurs={valeurs} />
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </section>
  );
};
