import type { PosteAvecQuestions, QuestionsDuGouvernement, StatsQuestions } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { ArrowRight } from "lucide-react";
import {
  dateLongue,
  libellePoste,
  lienPersonne,
  nombre,
  nomPersonne,
} from "../gouvernements/gouvernements.ts";
import { LienQuestionsRecues } from "./LienQuestionsRecues.tsx";
import classes from "./QuestionsPostes.module.css";
import {
  LigneQuestionsPoste,
  MarqueQuestionsPartielles,
  ResumePoste,
  ResumeQuestions,
} from "./QuestionsPostes.tsx";
import { QuestionsRecuesListe } from "./QuestionsRecuesListe.tsx";
import { totalRecues } from "./questions.ts";

const TOLERANCE_JOURS = 7;

type Gouvernement = QuestionsDuGouvernement["data"]["gouvernement"];

type Domaine = {
  cle: string;
  libelle: string;
  questions: StatsQuestions | null;
  postes: PosteAvecQuestions[];
};

/** Jours de `debut` à `fin`, deux dates civiles `YYYY-MM-DD`. */
const ecartJours = (debut: string, fin: string): number =>
  (Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${debut}T00:00:00Z`)) / 86_400_000;

/** Les postes rangés par domaine ; une réponse sans `domaines` donne une seule section. */
const domainesDe = ({ postes, domaines }: QuestionsDuGouvernement["data"]): Domaine[] => {
  if (!domaines) return [{ cle: "tous", libelle: "Postes", questions: null, postes }];
  const parUid = new Map(postes.map((poste) => [poste.uid, poste]));
  return domaines.map((domaine) => ({
    ...domaine,
    postes: domaine.postes.flatMap((uid) => parUid.get(uid) ?? []),
  }));
};

/**
 * Le poste n'a pas couvert tout le gouvernement : on dit alors ses dates. Les ministres sont nommés
 * quelques jours après le Premier ministre : à une semaine près, le poste le couvre.
 */
const estPartiel = (poste: PosteAvecQuestions, gouvernement: Gouvernement) =>
  ecartJours(gouvernement.dateDebut, poste.dateDebut) > TOLERANCE_JOURS ||
  (poste.dateFin !== null &&
    (gouvernement.dateFin === null ||
      ecartJours(poste.dateFin, gouvernement.dateFin) > TOLERANCE_JOURS));

const NomDuMembre = ({ membre }: { membre: NonNullable<PosteAvecQuestions["membre"]> }) => {
  const { Link } = useNavigation();
  const fiche = lienPersonne(membre);
  return fiche ? (
    <Link href={fiche} className={classes.nom}>
      {nomPersonne(membre)}
    </Link>
  ) : (
    nomPersonne(membre)
  );
};

/** Un portefeuille : son titulaire, ses dates s'il n'a pas couvert le gouvernement, ses questions. */
const LignePoste = ({
  poste,
  gouvernement,
  seul,
}: {
  poste: PosteAvecQuestions;
  gouvernement: Gouvernement;
  /** Seul poste de son domaine : ses chiffres sont ceux du domaine, dits une fois. */
  seul: boolean;
}) => {
  const fonction = libellePoste(poste.qualite, poste.intituleCourt, poste.intitule);
  const libelle = poste.membre ? `${nomPersonne(poste.membre)} · ${fonction}` : fonction;
  const termine = !gouvernement.enCours || poste.dateFin !== null;
  return (
    <li>
      <div className={classes.entetePoste}>
        <span>
          {poste.membre ? <NomDuMembre membre={poste.membre} /> : null}
          {poste.membre ? " · " : null}
          {fonction}
          {estPartiel(poste, gouvernement) ? (
            <span className={classes.dates}>
              {" "}
              · {dateLongue(poste.dateDebut)} →{" "}
              {poste.dateFin ? dateLongue(poste.dateFin) : "en cours"}
            </span>
          ) : null}
        </span>
        {seul ? null : (
          <span className={classes.liensDomaine}>
            <LienQuestionsRecues
              apparence="lien"
              demande={{ partie: { poste: poste.uid, libelle } }}
            >
              <span>
                Ses questions<span className="clair-visually-hidden"> : {libelle}</span>
              </span>
            </LienQuestionsRecues>
          </span>
        )}
      </div>
      {seul ? (
        <ResumePoste stats={poste.questions} termine={termine} />
      ) : (
        <div className={classes.poste}>
          <LigneQuestionsPoste stats={poste.questions} termine={termine} />
        </div>
      )}
    </li>
  );
};

const SectionDomaine = ({
  domaine,
  gouvernement,
}: {
  domaine: Domaine;
  gouvernement: Gouvernement;
}) => {
  const { Link } = useNavigation();
  const { cle, libelle, postes, questions } = domaine;
  const avec = postes.filter((poste) => totalRecues(poste.questions) > 0);
  if (avec.length === 0) return null;
  const sans = postes.length - avec.length;
  const seul = avec.length === 1 && sans === 0;
  return (
    <section>
      <div className={classes.enteteDomaine}>
        <h3 className={classes.titreDomaine}>
          {libelle} <span>({nombre(postes.length, "poste")})</span>
        </h3>
        {cle !== "tous" && cle !== "autres" ? (
          <span className={classes.liensDomaine}>
            <Link
              href={`/gouvernements/membres?portefeuille=${encodeURIComponent(cle)}`}
              className={classes.lien}
            >
              <span>
                Tous ses titulaires<span className="clair-visually-hidden"> : {libelle}</span>
              </span>
            </Link>
            <LienQuestionsRecues apparence="lien" demande={{ partie: { domaine: cle, libelle } }}>
              <span>
                Ses questions<span className="clair-visually-hidden"> : {libelle}</span>
              </span>
            </LienQuestionsRecues>
          </span>
        ) : null}
      </div>
      {!seul && questions ? (
        <ResumePoste stats={questions} termine={!gouvernement.enCours} />
      ) : null}
      <ul className={classes.postes}>
        {avec.map((poste) => (
          <LignePoste key={poste.uid} poste={poste} gouvernement={gouvernement} seul={seul} />
        ))}
      </ul>
      {sans > 0 ? (
        <p className={classes.poste}>
          {nombre(sans, "autre poste", "autres postes")} sans question reçue.
        </p>
      ) : null}
    </section>
  );
};

/**
 * L'onglet « Questions reçues » d'un gouvernement : le total, puis les portefeuilles rangés par
 * domaine avec leurs chiffres et ceux de leurs postes, enfin la liste des questions. Les postes sans
 * question reçue sont seulement comptés.
 */
export const QuestionsGouvernement = ({ reponse }: { reponse: QuestionsDuGouvernement }) => {
  const { gouvernement, total, couvertureQuestions } = reponse.data;
  return (
    <div>
      {total ? (
        <>
          <div className={classes.enteteGouvernement}>
            <MarqueQuestionsPartielles couverture={couvertureQuestions} />
            <span className={classes.voir}>
              <LienQuestionsRecues apparence="lien">
                Voir les {totalRecues(total).toLocaleString("fr-FR")} questions
                <ArrowRight aria-hidden="true" />
              </LienQuestionsRecues>
            </span>
          </div>
          <ResumeQuestions stats={total} termine={!gouvernement.enCours} />
        </>
      ) : null}
      <div className={classes.domaines}>
        {domainesDe(reponse.data).map((domaine) => (
          <SectionDomaine key={domaine.cle} domaine={domaine} gouvernement={gouvernement} />
        ))}
      </div>
      {/* La liste, au bout de l'onglet : une liste sans fin ne laisse rien après elle. */}
      <h3 className={classes.titreListe}>Les questions reçues</h3>
      <QuestionsRecuesListe
        portee={{ gouvernement: gouvernement.slug }}
        parNature={
          total
            ? {
                ecrite: total.ecrites.recues,
                orale: total.orales.recues,
                gouvernement: total.gouvernement.recues,
              }
            : undefined
        }
      />
    </div>
  );
};
