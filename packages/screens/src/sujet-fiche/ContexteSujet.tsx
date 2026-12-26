import type { SujetDetail, SujetDossier } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { BookOpen, ExternalLink, Info, Target } from "lucide-react";
import { LoiPromulguee } from "../shared/loi-promulguee/LoiPromulguee.tsx";
import { compte, formatDate } from "../sujets-liste/format.ts";
import classes from "./SujetFicheScreen.module.css";

/** Premier dossier qui porte une valeur : les infos de la loi sont éclatées entre AN et Sénat. */
const premier = <K extends keyof SujetDossier>(dossiers: SujetDossier[], cle: K) =>
  dossiers.find((d) => d[cle] !== null && d[cle] !== "")?.[cle] ?? null;

type LienOfficiel = { url: string; label: string; ton: "loi" | "assemblee" | "senat" };

/** Liens officiels sans doublon : Légifrance, puis dossiers de l'Assemblée et du Sénat. */
const liensOfficiels = (dossiers: SujetDossier[]) => {
  const vus = new Set<string>();
  const liens: LienOfficiel[] = [];
  const ajoute = (url: string | null, label: string, ton: LienOfficiel["ton"]) => {
    if (url && !vus.has(url)) {
      vus.add(url);
      liens.push({ url, label, ton });
    }
  };
  for (const d of dossiers) ajoute(d.urlLegifrance, "Consulter sur Légifrance", "loi");
  for (const d of dossiers.filter((d) => d.chambre === "assemblee")) {
    ajoute(d.urlAN, "Dossier Assemblée nationale", "assemblee");
  }
  for (const d of dossiers.filter((d) => d.chambre === "senat")) {
    ajoute(d.urlSenat, "Dossier Sénat", "senat");
  }
  return liens;
};

/**
 * Contexte du sujet : résumé et enjeux générés par IA (signalés comme tels), loi promulguée
 * et application de ses mesures,
 * ou texte en cours d'examen avec ses liens officiels.
 */
export const ContexteSujet = ({
  sujet,
  dossiers,
}: {
  sujet: SujetDetail;
  dossiers: SujetDossier[];
}) => {
  const { Link } = useNavigation();
  const loiNumero = premier(dossiers, "loiNumero");
  const liens = liensOfficiels(dossiers);
  const procedure = premier(dossiers, "procedureLibelle");
  const genere = Boolean(sujet.resume || sujet.enjeux);
  // Le baromètre de l'application peut connaître la loi avant les dossiers.
  const application = sujet.application ?? null;
  const promulguee = (sujet.status === "promulgue" && loiNumero !== null) || application !== null;
  const dossierDesMesures = application?.dossiers.assemblee ?? application?.dossiers.senat ?? null;
  if (!genere && !promulguee && sujet.status !== "en_cours") return null;

  return (
    <div className={classes.contexte}>
      {genere ? (
        <div className={classes.genere}>
          {sujet.resume ? (
            <section aria-labelledby="resume-sujet">
              <h2 id="resume-sujet" className={classes.titreCarte}>
                <BookOpen aria-hidden="true" />
                Résumé
              </h2>
              <p className={classes.prose}>{sujet.resume}</p>
            </section>
          ) : null}
          {sujet.enjeux ? (
            <section aria-labelledby="enjeux-sujet">
              <h2 id="enjeux-sujet" className={classes.titreCarte}>
                <Target aria-hidden="true" />
                Enjeux
              </h2>
              <p className={classes.prose}>{sujet.enjeux}</p>
            </section>
          ) : null}
          <Link href="/methodologie#enrichissement-ia" className={classes.ia}>
            <Info aria-hidden="true" />
            Résumé généré par IA
          </Link>
        </div>
      ) : null}

      {promulguee ? (
        <LoiPromulguee
          loiNumero={loiNumero}
          loiTitre={premier(dossiers, "loiTitre")}
          loiDateJO={premier(dossiers, "loiDateJO")}
          urlLegifrance={premier(dossiers, "urlLegifrance")}
          urlJournalOfficiel={premier(dossiers, "urlJournalOfficiel")}
          application={application}
          mesuresHref={dossierDesMesures ? `/dossiers/${dossierDesMesures}#application` : undefined}
        />
      ) : null}

      {sujet.status === "en_cours" ? (
        <section className={classes.carte} aria-labelledby="examen-sujet">
          <h2 id="examen-sujet" className={classes.titreCarte} data-marge="large">
            <BookOpen aria-hidden="true" />
            Texte en cours d'examen
          </h2>
          <div className={classes.examen}>
            {procedure ? (
              <p>
                Procédure : <strong>{procedure}</strong>
              </p>
            ) : null}
            <p>
              {compte(sujet.scrutinCount, "scrutin")} enregistré{sujet.scrutinCount > 1 ? "s" : ""}
              {sujet.dateDernierVote
                ? `, dernier vote le ${formatDate(sujet.dateDernierVote)}`
                : ""}
            </p>
            {liens.length > 0 ? (
              <ul className={classes.officiels}>
                {liens.map((lien) => (
                  <li key={lien.url}>
                    <a
                      href={lien.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={classes.officiel}
                      data-ton={lien.ton}
                    >
                      <ExternalLink aria-hidden="true" />
                      {lien.label}
                      <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
};
