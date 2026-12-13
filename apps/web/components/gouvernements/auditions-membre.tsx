import Link from 'next/link';
import { DidacticielTooltip } from '@/components/ui/didacticiel-tooltip';
import { LigneSources, SOURCE_AN, SOURCE_SENAT } from '@/components/ui/ligne-sources';
import { pointsDeLOrdreDuJour, titreDeReunion } from '@/lib/agenda';
import { normaliserRecherche } from '@/lib/agenda-filtres';
import { dateLongue, type PersonneGouvernement } from '@/lib/gouvernements';
import { jourAParis } from '@/lib/live-url';

/** `GET /gouvernements/membres/:slug/auditions`. */
export interface AuditionsDuMembre {
  data: {
    membre: PersonneGouvernement & { slug: string };
    total: number;
    auditions: Array<{
      reunion: {
        uid: string;
        type: string;
        dateDebut: string;
        dateFin: string | null;
        etat: string;
        odjResume: string | null;
        chambre: 'assemblee' | 'senat';
        organe: { slug: string; nom: string; nomCourt: string | null; chambre: string; type: string } | null;
      };
      poste: { qualite: string; intitule: string; intituleCourt: string | null };
    }>;
  };
  /** La plus ancienne réunion en base : avant, aucune audition n'est connue. */
  depuis: string | null;
}

const CHAMBRE = { assemblee: 'Assemblée nationale', senat: 'Sénat' } as const;

function aide(depuis: string | null): string {
  return (
    "Réunions de commission, de mission ou de délégation où ce membre du Gouvernement a été entendu, repérées par CLAIR "
    + "dans l'ordre du jour : son prénom et son nom y figurent pendant qu'il occupait un poste."
    + (depuis ? ` L'agenda ne remonte qu'au ${dateLongue(depuis)} : rien n'est connu avant.` : '')
  );
}

/**
 * Le point de l'ordre du jour qui nomme le membre : une réunion en entend
 * souvent plusieurs, et son premier point peut concerner quelqu'un d'autre.
 */
function pointQuiLeNomme(odj: string | null, membre: { prenom: string; nom: string }): string | undefined {
  const points = pointsDeLOrdreDuJour(odj);
  const nom = ` ${normaliserRecherche(`${membre.prenom} ${membre.nom}`)} `;
  return points.find((p) => ` ${normaliserRecherche(p)} `.includes(nom)) ?? points[0];
}

/** L'onglet « Auditions » d'une fiche ou de la page d'un membre, des plus récentes aux plus anciennes. */
export function ListeAuditions({ reponse }: { reponse: AuditionsDuMembre }) {
  const { auditions, total, membre } = reponse.data;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          {total} audition{total > 1 ? 's' : ''} au Parlement
          <DidacticielTooltip content={aide(reponse.depuis)} learnMoreHref="/methodologie#agenda" />
        </p>
        <LigneSources sources={[SOURCE_AN, SOURCE_SENAT]} methodologie="/methodologie#agenda" />
      </div>
      <ul>
        {auditions.map(({ reunion, poste }) => {
          const annulee = reunion.etat === 'annule';
          const point = pointQuiLeNomme(reunion.odjResume, membre);
          return (
            <li key={reunion.uid} className="flex flex-col gap-0.5 border-b py-2 last:border-b-0">
              <Link
                href={`/reunions/${encodeURIComponent(reunion.uid)}`}
                className={`text-sm font-medium hover:text-primary hover:underline ${annulee ? 'text-muted-foreground line-through' : ''}`}
              >
                {titreDeReunion({ type: reunion.type, commission: reunion.organe })}
              </Link>
              {point && <span className="line-clamp-2 text-sm text-muted-foreground">{point}</span>}
              <span className="text-xs text-muted-foreground">
                {dateLongue(jourAParis(reunion.dateDebut))} · {CHAMBRE[reunion.chambre]} · {poste.intituleCourt ?? poste.qualite}
                {annulee && ' · annulée'}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
