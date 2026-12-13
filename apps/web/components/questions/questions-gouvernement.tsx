import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Nom } from '@/components/gouvernements/bilan-gouvernement';
import { dateLongue, libellePoste, nombre, nomComplet } from '@/lib/gouvernements';
import { totalRecues, type PosteAvecQuestions, type QuestionsDuGouvernement, type StatsQuestions } from '@/lib/questions';
import { LigneQuestionsPoste, MarqueQuestionsPartielles, ResumePoste, ResumeQuestions } from './questions-postes';
import { LienQuestionsRecues } from './lien-questions-recues';
import { QuestionsRecuesListe } from './questions-recues';

const TOLERANCE_JOURS = 7;

/** Jours de `debut` à `fin`, deux dates civiles `YYYY-MM-DD`. */
function ecartJours(debut: string, fin: string): number {
  return (Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${debut}T00:00:00Z`)) / 86_400_000;
}

interface Section {
  cle: string;
  libelle: string;
  questions: StatsQuestions | null;
  postes: PosteAvecQuestions[];
}

/**
 * Les postes rangés par domaine. Une réponse sans `domaines` (mise en cache
 * avant leur ajout) donne une seule section, sans statistiques propres.
 */
function sections(data: QuestionsDuGouvernement['data']): Section[] {
  const parUid = new Map(data.postes.map((p) => [p.uid, p]));
  if (!data.domaines) return [{ cle: 'tous', libelle: 'Postes', questions: null, postes: data.postes }];
  return data.domaines.map((d) => ({
    cle: d.cle,
    libelle: d.libelle,
    questions: d.questions,
    postes: d.postes.map((uid) => parUid.get(uid)).filter((p): p is PosteAvecQuestions => !!p),
  }));
}

/**
 * L'onglet « Questions reçues » de la page d'un gouvernement : le total, puis
 * les portefeuilles rangés par domaine, comme les textes portés (Économie,
 * Justice…), chaque domaine avec ses chiffres et ceux de ses postes, enfin la
 * liste des questions. Les postes sans question reçue sont seulement comptés.
 */
export function QuestionsGouvernement({ reponse }: { reponse: QuestionsDuGouvernement }) {
  const { gouvernement, total } = reponse.data;
  const termine = !gouvernement.enCours;
  // Les dates d'un poste qui n'a pas couvert tout le gouvernement. Les
  // ministres sont nommés quelques jours après le Premier ministre (Lecornu II :
  // le 11 puis le 13 octobre 2025), et un membre sortant reste en fonction
  // jusqu'au lendemain de la fin du gouvernement : à une semaine près, le poste
  // couvre le gouvernement.
  const partiel = (p: PosteAvecQuestions) =>
    ecartJours(gouvernement.dateDebut, p.dateDebut) > TOLERANCE_JOURS ||
    (p.dateFin !== null && (gouvernement.dateFin === null || ecartJours(p.dateFin, gouvernement.dateFin) > TOLERANCE_JOURS));
  const titulaire = (p: PosteAvecQuestions) =>
    `${p.membre ? `${nomComplet(p.membre)} · ` : ''}${libellePoste(p.qualite, p.intituleCourt, p.intitule)}`;

  return (
    <div>
      {total && (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
            <MarqueQuestionsPartielles couverture={reponse.data.couvertureQuestions} />
            <LienQuestionsRecues className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
              Voir les {totalRecues(total).toLocaleString('fr-FR')} questions
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </LienQuestionsRecues>
          </div>
          <ResumeQuestions stats={total} termine={termine} />
        </>
      )}

      <div className="mt-8 space-y-6">
        {sections(reponse.data).map((sec) => {
          const avec = sec.postes.filter((p) => totalRecues(p.questions) > 0);
          if (avec.length === 0) return null;
          const sans = sec.postes.length - avec.length;
          // Un seul poste : ses chiffres sont ceux du domaine, dits une fois.
          const seul = avec.length === 1 && sans === 0;
          return (
            <section key={sec.cle}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="text-sm font-semibold">
                  {sec.libelle}{' '}
                  <span className="font-normal text-muted-foreground">({nombre(sec.postes.length, 'poste')})</span>
                </h3>
                {sec.cle !== 'tous' && sec.cle !== 'autres' && (
                  <span className="flex gap-3">
                    {/* Les titulaires de ce portefeuille dans tous les gouvernements, à comparer depuis la liste des ministres. */}
                    <Link href={`/gouvernements/membres?portefeuille=${sec.cle}`} className="text-xs text-primary hover:underline">
                      Tous ses titulaires
                    </Link>
                    <LienQuestionsRecues
                      demande={{ partie: { domaine: sec.cle, libelle: sec.libelle } }}
                      className="text-xs text-primary hover:underline"
                    >
                      Ses questions
                    </LienQuestionsRecues>
                  </span>
                )}
              </div>
              {!seul && sec.questions && (
                <div className="mt-1">
                  <ResumePoste stats={sec.questions} termine={termine} />
                </div>
              )}
              <ul className="mt-1">
                {avec.map((p) => (
                  <li key={p.uid} className="flex flex-col gap-0.5 border-b py-2 last:border-b-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
                      <span>
                        {p.membre && <Nom p={p.membre} />} · {libellePoste(p.qualite, p.intituleCourt, p.intitule)}
                        {partiel(p) && (
                          <span className="text-xs text-muted-foreground">
                            {' '}
                            · {dateLongue(p.dateDebut)} → {p.dateFin ? dateLongue(p.dateFin) : 'en cours'}
                          </span>
                        )}
                      </span>
                      {!seul && (
                        <LienQuestionsRecues
                          demande={{ partie: { poste: p.uid, libelle: titulaire(p) } }}
                          className="text-xs text-primary hover:underline"
                        >
                          Ses questions
                        </LienQuestionsRecues>
                      )}
                    </div>
                    {seul ? (
                      <ResumePoste stats={p.questions} termine={termine || p.dateFin !== null} />
                    ) : (
                      <div className="text-xs text-muted-foreground">
                        <LigneQuestionsPoste stats={p.questions} termine={termine || p.dateFin !== null} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {sans > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">{nombre(sans, 'autre poste', 'autres postes')} sans question reçue.</p>
              )}
            </section>
          );
        })}
      </div>

      {/* La liste, au bout de l'onglet : une liste sans fin ne laisse rien après elle. */}
      <h3 className="mb-3 mt-8 text-sm font-semibold">Les questions reçues</h3>
      <QuestionsRecuesListe
        portee={{ gouvernement: gouvernement.slug }}
        parNature={
          total
            ? { ecrite: total.ecrites.recues, orale: total.orales.recues, gouvernement: total.gouvernement.recues }
            : undefined
        }
      />
    </div>
  );
}
