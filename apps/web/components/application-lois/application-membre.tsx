import { Scale } from 'lucide-react';
import { NoteApplication, ResumeApplication, phraseLois } from './resume-application';
import type { ApplicationDuMembre } from '@/lib/application-lois';

/**
 * L'application des lois issues des projets d'un membre du Gouvernement (D3) :
 * ceux dont il a été chef de file, puis, en une ligne, ceux qu'il a cosignés.
 * Rien sans loi. La liste des lois est dans l'onglet « Ses lois », sur une
 * fiche comme sur la page d'un membre.
 */
export function ApplicationMembre({ reponse, enFonction }: { reponse: ApplicationDuMembre; enFonction: boolean }) {
  const { chefDeFile, cosignataire } = reponse.data;
  if (!chefDeFile && !cosignataire) return null;
  return (
    <section aria-labelledby="titre-application-lois" className="mb-8">
      <div className="mb-4 flex items-center gap-2">
        <Scale className="h-5 w-5 text-emerald-600" />
        <h2 id="titre-application-lois" className="text-xl font-semibold">
          Application de ses lois
        </h2>
      </div>
      {chefDeFile && (
        <>
          <h3 className="mb-1 text-sm font-semibold">Comme chef de file</h3>
          <ResumeApplication stats={chefDeFile} enCours={enFonction} />
        </>
      )}
      {cosignataire && (
        <p className="mt-3 text-sm text-muted-foreground">
          Comme cosignataire, {phraseLois(cosignataire)}
        </p>
      )}
      <NoteApplication dateCalcul={reponse.dateCalcul} source={reponse.source} portee="membre" />
    </section>
  );
}
