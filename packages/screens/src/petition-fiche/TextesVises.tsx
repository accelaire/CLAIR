import type { TexteVise } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { FileText } from "lucide-react";
import classes from "./PetitionFicheScreen.module.css";

const titreDe = (textes: TexteVise[], rapproche: boolean) => {
  const plusieurs = textes.length > 1;
  if (rapproche) return plusieurs ? "Les textes visés au Parlement" : "Le texte visé au Parlement";
  return plusieurs ? "Les textes cités" : "Le texte cité";
};

/**
 * Les textes au Parlement que la pétition cite (un fait) ou désigne (un rapprochement automatique,
 * dit comme tel, phrase à l'appui).
 */
export const TextesVises = ({ textes }: { textes: TexteVise[] }) => {
  const { Link } = useNavigation();
  const rapproche = textes.some((texte) => texte.designe);
  return (
    <section className={classes.section} aria-labelledby="textes-vises">
      <h2 id="textes-vises" className={classes.sectionTitre}>
        {titreDe(textes, rapproche)}
      </h2>
      <ul className={classes.textes}>
        {textes.map(({ dossier, sujet, designe, cite }) => (
          <li key={dossier.uid} className={classes.texteVise}>
            <Link
              href={sujet ? `/sujets/${sujet.slug}` : `/dossiers/${dossier.uid}`}
              className={classes.texteLien}
            >
              <FileText aria-hidden="true" />
              <span>{sujet?.label ?? dossier.titre}</span>
            </Link>
            {sujet && sujet.label !== dossier.titre ? (
              <p className={classes.texteDossier}>{dossier.titre}</p>
            ) : null}
            <div className={classes.preuves}>
              {designe ? (
                <p>
                  <span className={classes.automatique}>Rapprochement automatique</span>
                  <em>«&nbsp;{designe.extrait}&nbsp;»</em>
                </p>
              ) : null}
              {cite ? (
                <p className={classes.cite}>La pétition cite ce texte : «&nbsp;{cite}&nbsp;»</p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {rapproche ? (
        <p className={classes.note}>
          Aucune source officielle ne dit quel texte une pétition vise. Un rapprochement automatique
          est proposé par un modèle de langue (Mistral), parmi les dossiers législatifs : il n'est
          retenu qu'avec une phrase de la pétition qui désigne le texte, recopiée mot pour mot et
          vérifiée. Une erreur reste possible.
        </p>
      ) : null}
    </section>
  );
};
