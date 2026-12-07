import { Scale } from 'lucide-react';
import { ResumeApplication, phraseLois } from './resume-application';
import type { ApplicationDuMembre } from '@/lib/application-lois';

/**
 * L'application des lois issues des projets d'un membre du Gouvernement (D3) :
 * en une phrase, celles dont il a été chef de file et celles qu'il a cosignées,
 * puis les chiffres des premières. Rien sans loi. Comme les blocs d'une fiche,
 * sans note : les définitions sont dans les bulles et sur la page de
 * méthodologie. La liste des lois est dans l'onglet « Ses lois ».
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
      {chefDeFile ? (
        <ResumeApplication
          stats={chefDeFile}
          enCours={enFonction}
          phrase={
            phraseLois(chefDeFile, 'comme chef de file').replace(/\.$/, '') +
            (cosignataire ? ` ; ${cosignataire.lois.toLocaleString('fr-FR')} autre${cosignataire.lois > 1 ? 's' : ''} comme cosignataire.` : '.')
          }
        />
      ) : (
        cosignataire && <p className="text-sm text-muted-foreground">{phraseLois(cosignataire, 'comme cosignataire')}</p>
      )}
    </section>
  );
}
