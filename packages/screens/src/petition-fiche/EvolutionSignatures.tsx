import type { PetitionDetail } from "@clair/data";
import { StepChart } from "@clair/ui";
import { TrendingUp } from "lucide-react";
import {
  type CourbeSignatures,
  dateLongue,
  graduationsSignatures,
  graduationsTemps,
  type PointCourbe,
} from "../shared/petitions/petitions.ts";
import classes from "./PetitionFicheScreen.module.css";

const fr = (n: number) => n.toLocaleString("fr-FR");
/** « +120 », « -20 ». */
const ecartSigne = (n: number) => `${n > 0 ? "+" : ""}${fr(n)}`;
const signatures = (n: number) => `signature${Math.abs(n) > 1 ? "s" : ""}`;

/** En dessous de 75 jours, l'axe du temps porte des jours ; au-delà, des mois. */
const PERIODE_LONGUE = 75 * 86_400_000;

const Bulle = ({ point }: { point: PointCourbe }) => (
  <>
    <strong className={classes.bulleValeur}>{fr(point.signatures)} signatures</strong>
    <span className={classes.bulleLigne}>
      {point.type === "fin_collecte"
        ? `Fin de la collecte, le ${dateLongue(point.date)}`
        : `Fichier du ${dateLongue(point.date)}`}
    </span>
    {point.type !== "releve" ? (
      <span className={classes.bulleLigne}>Inchangé depuis le relevé précédent</span>
    ) : point.ecart !== null ? (
      <span className={classes.bulleLigne}>
        {ecartSigne(point.ecart)} depuis le relevé précédent
      </span>
    ) : null}
  </>
);

/** Une collecte ouverte jusqu'à la fin de la législature finit en plateau : son rythme récent, en chiffres. */
const Rythme = ({ rythme }: { rythme: NonNullable<CourbeSignatures["rythme"]> }) => (
  <p className={classes.rythme}>
    {rythme.type === "inchange" ? (
      <>
        <strong>Compteur inchangé</strong> depuis le fichier du {dateLongue(rythme.depuis)}.
      </>
    ) : rythme.gain === 0 ? (
      "Aucun gain net sur les trois derniers mois."
    ) : (
      <>
        <strong>
          {rythme.gain > 0 ? "+" : "−"}
          {fr(Math.abs(rythme.gain))} {signatures(rythme.gain)}
        </strong>{" "}
        sur les trois derniers mois.
      </>
    )}
  </p>
);

/** Ce que la courbe ne montre pas, ou montre avec une réserve. */
const reserves = ({ points, debut, corrections, baisses, compteurAbsent }: CourbeSignatures) => {
  const [premier] = points;
  const lignes: string[] = [];
  if (debut.archives)
    lignes.push(
      `La pétition est plus ancienne que les archives de data.gouv.fr, qui commencent le ${dateLongue(debut.archives)} : la courbe part du compteur relevé ce jour-là.`,
    );
  if (debut.sansCompteur) {
    const { fichiers, du, au } = debut.sansCompteur;
    lignes.push(
      `${
        fichiers > 1
          ? `Les ${fichiers} fichiers publiés du ${dateLongue(du)} au ${dateLongue(au)} ne donnaient`
          : `Le fichier du ${dateLongue(du)} ne donnait`
      } aucun compteur pour cette pétition, déjà en ligne : la courbe part de son premier relevé, le ${dateLongue(premier.date)}.`,
    );
  }
  if (corrections) {
    const plusieurs = corrections.nombre > 1;
    lignes.push(
      `Après la fin de la collecte, la plateforme a encore corrigé le compteur${plusieurs ? ` ${corrections.nombre} fois` : ""} (${ecartSigne(corrections.ecart)} ${signatures(corrections.ecart)}${plusieurs ? " au total, la dernière fois" : ""} au fichier du ${dateLongue(corrections.derniere)}) : la correction figure dans le tableau des relevés, pas sur la courbe.`,
    );
  }
  if (compteurAbsent)
    lignes.push(
      `Le dernier fichier lu ne donne plus de compteur pour cette pétition : la courbe s'arrête à son dernier relevé, le ${dateLongue((points.at(-1) ?? premier).date)}.`,
    );
  if (baisses > 0)
    lignes.push(
      `Le compteur publié a baissé d'un fichier à l'autre ${baisses > 1 ? `${baisses} fois` : "une fois"} : la courbe reprend les chiffres de la source, sans les corriger.`,
    );
  return lignes;
};

/** Tous les relevés, du plus récent au plus ancien : la courbe, lisible sans graphique. */
const TableauReleves = ({ releves }: { releves: PetitionDetail["releves"] }) => {
  let precedent: number | null = null;
  const lignes = releves.map(({ date, signatures: total }) => {
    const ecart = precedent === null ? null : total - precedent;
    precedent = total;
    return { date, total, ecart };
  });
  return (
    <details className={classes.releves}>
      <summary>Voir les {releves.length} relevés</summary>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: zone défilante, à faire défiler au clavier */}
      <section className={classes.tableau} aria-label="Relevés du compteur" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Fichier du</th>
              <th scope="col">Signatures</th>
              <th scope="col">Écart</th>
            </tr>
          </thead>
          <tbody>
            {lignes.reverse().map(({ date, total, ecart }) => (
              <tr key={date}>
                <td>{dateLongue(date)}</td>
                <td>{fr(total)}</td>
                <td>{ecart === null ? "premier relevé" : ecartSigne(ecart)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </details>
  );
};

export type EvolutionSignaturesProps = {
  courbe: CourbeSignatures;
  /** Tous les relevés, corrections tardives comprises. */
  releves: PetitionDetail["releves"];
  /** Date du dernier fichier lu ; null si elle est inconnue. */
  dernierFichier: string | null;
};

/** Bloc « L'évolution des signatures » : la courbe, ses réserves et le tableau des relevés. */
export const EvolutionSignatures = ({
  courbe,
  releves,
  dernierFichier,
}: EvolutionSignaturesProps) => {
  const { points, finCollecte, rythme } = courbe;
  const [premier] = points;
  const dernier = points.at(-1) ?? premier;
  const temps = finCollecte ? Date.parse(`${finCollecte}T00:00:00Z`) : null;
  const longue = Math.max(dernier.t, temps ?? 0) - premier.t >= PERIODE_LONGUE;
  const lignes = reserves(courbe);
  return (
    <section className={classes.bloc} aria-labelledby="evolution">
      <h2 id="evolution" className={classes.blocTitre} data-serre>
        <TrendingUp aria-hidden="true" />
        L'évolution des signatures
      </h2>
      <p className={classes.legende}>
        Le compteur tel que le publient les fichiers de data.gouv.fr, en général une fois par
        semaine : un point à chaque fichier où il a changé.
        {finCollecte
          ? ` La collecte a pris fin le ${dateLongue(finCollecte)} : la courbe s'arrête là, ou au premier fichier qui a suivi.`
          : dernierFichier
            ? ` Dernier fichier lu : ${dateLongue(dernierFichier)}.`
            : null}
      </p>
      {rythme ? <Rythme rythme={rythme} /> : null}
      <StepChart
        label={`Courbe des signatures : ${fr(premier.signatures)} au fichier du ${dateLongue(premier.date)}, ${fr(dernier.signatures)} ${dernier.type === "fin_collecte" ? "à la fin de la collecte, le" : "au fichier du"} ${dateLongue(dernier.date)}.`}
        points={points.map((point) => ({
          ...point,
          time: point.t,
          value: point.signatures,
          marked: point.type === "releve",
        }))}
        timeTicks={graduationsTemps(points)}
        formatTime={(t) =>
          new Date(t).toLocaleDateString(
            "fr-FR",
            longue
              ? { month: "short", year: "numeric", timeZone: "UTC" }
              : { day: "numeric", month: "short", timeZone: "UTC" },
          )
        }
        valueTicks={graduationsSignatures(Math.max(...points.map((point) => point.signatures)))}
        renderTooltip={(point) => <Bulle point={point} />}
        reference={temps === null ? undefined : { time: temps, label: "Fin de la collecte" }}
      />
      {lignes.length > 0 ? (
        <ul className={classes.reserves}>
          {lignes.map((ligne) => (
            <li key={ligne}>{ligne}</li>
          ))}
        </ul>
      ) : null}
      <TableauReleves releves={releves} />
    </section>
  );
};
