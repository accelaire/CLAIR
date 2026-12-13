import { ArrowRight, HelpCircle } from 'lucide-react';
import { totalRecues, type QuestionsDuMembre } from '@/lib/questions';
import { MarqueQuestionsPartielles, ResumeQuestions } from './questions-postes';
import { LienQuestionsRecues } from './lien-questions-recues';

/**
 * Les questions reçues par un membre du Gouvernement sur l'ensemble de ses
 * postes (le Sénat seul avant juin 2017, depuis 1978). Celles au ministre
 * déduit (Sénat, avant 2017) sont à part, hors de ses chiffres. Le détail par poste est sur la frise du parcours,
 * sous chaque poste (`LigneQuestionsPoste`) ; la liste des questions, en bas
 * de page avec les autres listes (`QuestionsRecuesListe`), où mènent ses liens.
 * Rien sans question reçue. Sur sa page de membre, et sur sa fiche quand il
 * est ou a été parlementaire. Sans état ni hook.
 */
export function QuestionsMembre({
  reponse,
  titre = 'Questions reçues',
}: {
  reponse: QuestionsDuMembre;
  /** Sur une fiche de parlementaire : « Questions reçues au Gouvernement », à distinguer des questions qu'il a posées. */
  titre?: string;
}) {
  const { total, postes } = reponse.data;
  const aPart = total?.deduites && !total.deduites.comptees ? total.deduites.nombre : 0;
  if (!total || totalRecues(total) + aPart === 0) return null;
  // Le total d'un parcours qui compte un poste terminé (Darmanin : Intérieur,
  // puis Justice en cours) se lit caduques comprises, comme un poste terminé :
  // hors caduques, il afficherait 98 % avec 2 502 questions restées sans réponse.
  const unPosteTermine = postes.some((p) => p.questions && p.dateFin !== null);

  return (
    <section aria-labelledby="titre-questions-recues" className="mb-8">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-5 w-5 text-blue-500" />
          <h2 id="titre-questions-recues" className="text-xl font-semibold">
            {titre}
          </h2>
        </div>
        {/* La liste est en bas de page, avec les autres listes. */}
        <LienQuestionsRecues className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
          Voir les {(totalRecues(total) + aPart).toLocaleString('fr-FR')} questions
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </LienQuestionsRecues>
        <MarqueQuestionsPartielles couverture={reponse.data.couvertureQuestions} />
      </div>
      {/* Comme les blocs d'une fiche, sans note : définitions dans les bulles et sur la page de méthodologie. */}
      <ResumeQuestions stats={total} termine={unPosteTermine} />
    </section>
  );
}
