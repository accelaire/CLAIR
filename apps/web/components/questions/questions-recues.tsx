'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { ListeQuestions } from './questions-fiche';
import type { NatureQuestion } from '@/lib/questions';
import {
  ID_LISTE_QUESTIONS_RECUES,
  ecouterDemandes,
  prendreDemande,
  type DemandeQuestionsRecues,
} from '@/lib/questions-recues-demande';

/**
 * La liste des questions reçues par un membre du Gouvernement ou par un
 * gouvernement : onglet en bas d'une fiche, fin de l'onglet d'un
 * gouvernement, bas de la page d'un membre. Les liens du bloc « Questions
 * reçues » y mènent avec un filtre (`LienQuestionsRecues`).
 */
export function QuestionsRecuesListe({
  portee,
  parNature,
}: {
  /** `{ membre: slug }` ou `{ gouvernement: slug }`. */
  portee: { membre: string } | { gouvernement: string };
  parNature?: Record<NatureQuestion, number>;
}) {
  // La demande d'un lien cliqué avant le montage (onglet fermé), puis celles
  // qui arrivent ensuite. Chaque demande repart de ses propres filtres.
  const [demande, setDemande] = useState<DemandeQuestionsRecues>(() => prendreDemande() ?? {});
  const [version, setVersion] = useState(0);
  useEffect(
    () =>
      ecouterDemandes((d) => {
        setDemande(d);
        setVersion((v) => v + 1);
      }),
    [],
  );

  const partie = demande.partie;
  const params: Record<string, string> = !partie
    ? { ...portee }
    : 'poste' in partie
      ? { poste: partie.poste }
      : { ...portee, domaine: partie.domaine };
  return (
    <div id={ID_LISTE_QUESTIONS_RECUES} className="scroll-mt-24 space-y-3">
      {partie && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{'poste' in partie ? 'Questions reçues par le poste :' : 'Questions reçues par le domaine :'}</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary/10 px-3 py-1 text-primary">
            {partie.libelle}
            <button
              type="button"
              onClick={() => {
                setDemande({});
                setVersion((v) => v + 1);
              }}
              aria-label="Revenir à toutes les questions reçues"
              className="hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        </p>
      )}
      <ListeQuestions
        key={version}
        chemin="/questions"
        params={params}
        cle={['questions-recues', params]}
        parNatureInitial={partie ? undefined : parNature}
        natureInitiale={demande.nature}
        sortInitial={demande.sort ?? ''}
        avecHorsDelai
        filtreChambre
      />
    </div>
  );
}
