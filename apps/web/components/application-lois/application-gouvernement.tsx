import { ListeLoisApplication } from './lois-application';
import { ResumeApplication } from './resume-application';
import { DidacticielTooltip } from '@/components/ui/didacticiel-tooltip';
import { METHODOLOGIE_APPLICATION, type ApplicationDuGouvernement } from '@/lib/application-lois';

/**
 * L'onglet « Application des lois » de la page d'un gouvernement : les
 * chiffres, puis la liste des lois au bout de l'onglet. Pas de note : la
 * source est dans l'en-tête de la page, les définitions dans les bulles.
 */
export function ApplicationGouvernement({ reponse }: { reponse: ApplicationDuGouvernement }) {
  const { gouvernement, application, lois } = reponse.data;
  return (
    <div>
      <ResumeApplication stats={application} enCours={gouvernement.enCours} />
      {lois.length > 0 && (
        <>
          <h3 className="mb-2 mt-8 flex items-center gap-1 text-sm font-semibold">
            Les lois promulguées sous ce gouvernement
            <DidacticielTooltip
              content="Celles qui ont le plus de mesures en retard d’abord."
              learnMoreHref={METHODOLOGIE_APPLICATION}
            />
          </h3>
          <ListeLoisApplication lois={lois} />
        </>
      )}
    </div>
  );
}
