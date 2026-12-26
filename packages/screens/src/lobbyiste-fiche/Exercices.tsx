import type { ExerciceLobbying } from "@clair/data";
import { depensesDeLExercice, exerciceEnLettres } from "../shared/lobbying/lobbying.ts";
import { useMaintenant } from "../shared/maintenant.ts";
import classes from "./Exercices.module.css";

/** « 2025 », ou « Du 1er avril 2025 au 31 mars 2026 ». */
const intitule = ({ debut, fin }: ExerciceLobbying) =>
  exerciceEnLettres(debut, fin)?.replace(/^exercice (du )?/, (_, du) => (du ? "Du " : ""));

/** Tout ce que l'organisation a déclaré, exercice par exercice, replié. */
export const Exercices = ({ exercices }: { exercices: ExerciceLobbying[] }) => {
  const aujourdhui = new Date(useMaintenant()).toISOString().slice(0, 10);
  return (
    <details className={classes.exercices}>
      <summary>Tous les exercices ({exercices.length})</summary>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: le tableau défile au clavier sur un écran étroit. */}
      <section className={classes.cadre} aria-label="Tous les exercices" tabIndex={0}>
        <table>
          <caption className="clair-visually-hidden">
            Dépenses, effectif et activités déclarés par exercice
          </caption>
          <thead>
            <tr>
              <th scope="col">Exercice</th>
              <th scope="col">Dépenses de lobbying</th>
              <th scope="col" className={classes.nombre}>
                Effectif
              </th>
              <th scope="col" className={classes.nombre}>
                Activités
              </th>
            </tr>
          </thead>
          <tbody>
            {exercices.map((e) => (
              <tr key={e.id}>
                <th scope="row">{intitule(e)}</th>
                <td className={e.montantLibelle ? undefined : classes.absent}>
                  {depensesDeLExercice(e, aujourdhui)}
                </td>
                <td className={classes.nombre}>
                  {e.effectif === null ? "–" : e.effectif.toLocaleString("fr-FR")}
                </td>
                <td className={classes.nombre}>{e.activitesCount.toLocaleString("fr-FR")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </details>
  );
};
