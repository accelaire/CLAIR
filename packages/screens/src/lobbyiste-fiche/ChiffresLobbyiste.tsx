import type { LobbyisteDetail } from "@clair/data";
import { Briefcase, Building2, type LucideIcon, TrendingUp, Users } from "lucide-react";
import { exerciceEnLettres, trancheEnLettres } from "../shared/lobbying/lobbying.ts";
import classes from "./LobbyisteFicheScreen.module.css";

type Chiffre = { icone: LucideIcon; libelle: string; valeur: string; precision?: string | null };

/** Ce que l'organisation a déclaré pour son dernier exercice : dépenses, effectif, activités, ville. */
export const ChiffresLobbyiste = ({ lobbyiste: o }: { lobbyiste: LobbyisteDetail }) => {
  const tranche = trancheEnLettres(o.budgetLibelle);
  const exercice = exerciceEnLettres(o.exerciceDebut, o.exerciceFin);
  const effectif = o.effectifDeclare ?? null;
  const chiffres: Chiffre[] = [];
  if (tranche || o.defautDeclaration) {
    chiffres.push({
      icone: TrendingUp,
      libelle: "Dépenses de lobbying",
      valeur: tranche ?? "non déclaré",
      precision: tranche && exercice,
    });
  }
  if (effectif !== null) {
    chiffres.push({
      icone: Users,
      libelle: "Effectif déclaré",
      valeur: `${effectif.toLocaleString("fr-FR")} ${effectif >= 2 ? "personnes" : "personne"}`,
      precision: exercice && `en équivalent temps plein, ${exercice}`,
    });
  }
  if (!o.sortiDuRegistreLe && o.actionsCount !== undefined) {
    chiffres.push({
      icone: Briefcase,
      libelle: "Activités déclarées",
      valeur: o.actionsCount.toLocaleString("fr-FR"),
    });
  }
  if (o.ville) chiffres.push({ icone: Building2, libelle: "Ville", valeur: o.ville });
  if (chiffres.length === 0) return null;
  return (
    <section aria-labelledby="lobbyiste-chiffres">
      <h2 id="lobbyiste-chiffres" className="clair-visually-hidden">
        Chiffres déclarés
      </h2>
      <dl className={classes.chiffres}>
        {chiffres.map(({ icone: Icone, libelle, valeur, precision }) => (
          <div key={libelle} className={classes.chiffre}>
            <dt>
              <Icone aria-hidden="true" />
              {libelle}
            </dt>
            <dd>{valeur}</dd>
            {precision ? <dd className={classes.precision}>{precision}</dd> : null}
          </div>
        ))}
      </dl>
    </section>
  );
};
