import type { BilanPoste, Engagement, ProjetLoi, StatsQuestions } from "@clair/data";
import type { PosteGouvernemental } from "@clair/ui";
import { useNavigation } from "@clair/ui";
import type { ReactNode } from "react";
import { ChiffresPartiels, LigneMotion } from "../../gouvernement-fiche/Elements.tsx";
import { LigneQuestionsPoste } from "../questions/QuestionsPostes.tsx";
import { totalRecues } from "../questions/questions.ts";
import classes from "./BilanEntree.module.css";
import {
  dateLongue,
  type EntreeGouvernementale,
  LIBELLES_STADE,
  libellePoste,
  nombre,
} from "./gouvernements.ts";

/** Résumé d'un poste : textes portés et réponses en séance ; 49.3 et motions pour un PM. */
export const resumeBilanPoste = (b: BilanPoste): string[] => {
  const morceaux: string[] = [];
  if (b.textes) {
    const c = b.textes.chefDeFile;
    if (c.portes > 0) {
      const promulgues = c.parStadePortes.promulgue;
      morceaux.push(
        `${nombre(c.portes, "texte porté", "textes portés")}, ${
          promulgues > 0 ? `dont ${nombre(promulgues, "promulgué")}` : "aucun promulgué"
        }`,
      );
    }
    const aPart = c.parNature.ratification_ordonnance + c.parNature.convention;
    if (aPart > 0) {
      morceaux.push(nombre(aPart, "ratification ou convention", "ratifications ou conventions"));
    }
    if (b.textes.cosignataire > 0) {
      morceaux.push(nombre(b.textes.cosignataire, "texte cosigné", "textes cosignés"));
    }
  }
  const reponses = b.reponses ? b.reponses.assemblee + b.reponses.senat : 0;
  if (reponses > 0) morceaux.push(nombre(reponses, "réponse en séance", "réponses en séance"));
  if (b.premierMinistre) {
    morceaux.push(nombre(b.premierMinistre.engagements, "recours au 49.3", "recours au 49.3"));
    morceaux.push(nombre(b.premierMinistre.motions, "motion de censure", "motions de censure"));
  }
  return morceaux;
};

/** Le résumé en une ligne, et « Chiffres partiels » quand les textes ne sont connus qu'en partie. */
export const LigneResumeBilan = ({ bilan }: { bilan: BilanPoste }) => {
  const morceaux = resumeBilanPoste(bilan);
  if (morceaux.length === 0) return null;
  // Un <div> : la bulle d'aide rend un bloc, interdit dans un <p>.
  return (
    <div>
      {morceaux.join(" · ")} <ChiffresPartiels couverture={bilan.textes?.couverture} />
    </div>
  );
};

const LigneEngagement = ({ engagement }: { engagement: Engagement }) => {
  const { Link } = useNavigation();
  const texte = engagement.texte ?? engagement.dossier;
  return (
    <li>
      {dateLongue(engagement.date)} · <Link href={`/dossiers/${texte.uid}`}>{texte.titre}</Link>
    </li>
  );
};

const LigneSignature = ({ projet }: { projet: ProjetLoi & { role: string } }) => {
  const { Link } = useNavigation();
  return (
    <li className={classes.projet}>
      <Link href={`/dossiers/${projet.dossier.uid}`}>{projet.dossier.titre}</Link>
      <span className={classes.precisions}>
        {" "}
        · {projet.role === "chef_de_file" ? "chef de file" : "cosignataire"} · déposé le{" "}
        {dateLongue(projet.dateDepot)} · {LIBELLES_STADE[projet.stade]}
      </span>
    </li>
  );
};

/** Les listes d'un bilan de poste : recours au 49.3, motions de censure, projets de loi signés. */
export const DetailBilan = ({ bilan }: { bilan: BilanPoste }) => {
  const textes = bilan.textes?.liste ?? [];
  const engagements = bilan.premierMinistre?.listeEngagements ?? [];
  const motions = bilan.premierMinistre?.listeMotions ?? [];
  return (
    <>
      {engagements.length > 0 ? (
        <div className={classes.bloc}>
          <p className={classes.surtitre}>Recours au 49.3</p>
          <ul className={classes.liste}>
            {engagements.map((e) => (
              <LigneEngagement key={`${e.date}-${e.dossier.uid}`} engagement={e} />
            ))}
          </ul>
        </div>
      ) : null}
      {motions.length > 0 ? (
        <div className={classes.bloc}>
          <p className={classes.surtitre}>Motions de censure contre son gouvernement</p>
          <ul className={classes.liste}>
            {motions.map((m) => (
              <LigneMotion key={`${m.date}-${m.scrutin.session}-${m.scrutin.numero}`} motion={m} />
            ))}
          </ul>
        </div>
      ) : null}
      {textes.length > 0 ? (
        <>
          <p className={classes.surtitre}>Projets de loi signés</p>
          <ul className={classes.liste}>
            {textes.map((t) => (
              <LigneSignature key={`${t.dossier.uid}-${t.role}`} projet={t} />
            ))}
          </ul>
        </>
      ) : engagements.length === 0 && motions.length === 0 ? (
        <p className={classes.precisions}>Aucun projet de loi signé.</p>
      ) : null}
    </>
  );
};

/** Le bilan d'une entrée du parcours, son détail déjà dans la page ; `null` s'il n'y a rien. */
const bilanDeplie = (
  entree: EntreeGouvernementale,
  questions: StatsQuestions | null,
): ReactNode | null => {
  const { bilan } = entree;
  if (!bilan) {
    return entree.postes[0].type === "poste_ministeriel"
      ? "Pas de données de bilan avant octobre 1977."
      : null;
  }
  const listes =
    (bilan.textes?.liste?.length ?? 0) +
    (bilan.premierMinistre?.listeEngagements?.length ?? 0) +
    (bilan.premierMinistre?.listeMotions?.length ?? 0);
  if (resumeBilanPoste(bilan).length === 0 && listes === 0 && totalRecues(questions) === 0) {
    return null;
  }
  return (
    <>
      <LigneResumeBilan bilan={bilan} />
      <LigneQuestionsPoste stats={questions} termine={entree.dateFin !== null} />
      {listes > 0 ? (
        <details className={classes.details}>
          <summary>
            <span className={classes.voir}>Voir le détail</span>
            <span className={classes.masquer}>Masquer le détail</span>
          </summary>
          <div className={classes.detail}>
            <DetailBilan bilan={bilan} />
          </div>
        </details>
      ) : null}
    </>
  );
};

/** Le libellé d'une entrée : celui du poste le plus récent. */
export const libelleEntree = ({ postes: [f] }: EntreeGouvernementale): string =>
  f.type === "presidence" ? f.qualite : libellePoste(f.qualite, f.intituleCourt, f.intitule);

/** Entrées du parcours pour la frise `MandatsTimeline` ; `details` : ce qui vient sous chacune. */
export const versFrise = (
  entrees: readonly EntreeGouvernementale[],
  details: (entree: EntreeGouvernementale) => ReactNode | null,
): PosteGouvernemental[] =>
  entrees.map((entree) => ({
    id: entree.postes[0].uid,
    nature: entree.postes[0].type === "presidence" ? "presidence" : "gouvernement",
    libelle: libelleEntree(entree),
    dateDebut: entree.dateDebut,
    dateFin: entree.dateFin,
    gouvernements: entree.gouvernements.map(({ nom, slug }) => ({
      nom,
      href: `/gouvernements/${slug}`,
    })),
    details: details(entree),
  }));

/** Le parcours d'un membre sans fiche d'élu, chaque bilan déjà chargé (`BilanEntreeDeplie`). */
export const parcoursDuMembre = (
  entrees: readonly EntreeGouvernementale[],
  questionsDe: (entree: EntreeGouvernementale) => StatsQuestions | null,
): PosteGouvernemental[] =>
  versFrise(entrees, (entree) => bilanDeplie(entree, questionsDe(entree)));
