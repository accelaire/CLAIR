import { ListeLoisApplication } from './lois-application';
import { NoteApplication, ResumeApplication } from './resume-application';
import type { ApplicationDuGouvernement } from '@/lib/application-lois';

/**
 * L'onglet « Application des lois » de la page d'un gouvernement : les
 * chiffres, la note, puis la liste des lois au bout de l'onglet.
 */
export function ApplicationGouvernement({ reponse }: { reponse: ApplicationDuGouvernement }) {
  const { gouvernement, application, lois } = reponse.data;
  return (
    <div>
      <ResumeApplication stats={application} enCours={gouvernement.enCours} />
      <NoteApplication dateCalcul={reponse.dateCalcul} source={reponse.source} />
      {lois.length > 0 && (
        <>
          <h3 className="mb-1 mt-8 text-sm font-semibold">Les lois promulguées sous ce gouvernement</h3>
          <p className="mb-2 text-xs text-muted-foreground">Celles qui ont le plus de mesures en retard d’abord.</p>
          <ListeLoisApplication lois={lois} />
        </>
      )}
    </div>
  );
}
