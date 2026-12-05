import type { ReactNode } from 'react';
import Link from 'next/link';
import { DidacticielTooltip } from '@/components/ui/didacticiel-tooltip';
import { dateLongue } from '@/lib/gouvernements';
import {
  METHODOLOGIE_APPLICATION,
  enJours,
  part,
  type SourceApplication,
  type StatsApplication,
} from '@/lib/application-lois';

// L'application des lois d'un gouvernement ou d'un membre du Gouvernement :
// chiffres, puis note de méthode. Sans état ni hook, rendu côté serveur.

const fr = (n: number) => n.toLocaleString('fr-FR');

/** Ce que veut dire chaque chiffre, dans son infobulle. */
const AIDE = {
  sixMois:
    'Part des mesures attendues par les lois promulguées depuis plus de six mois dont le texte d’application a paru au Journal officiel au plus tard six mois après la loi : le délai que le Gouvernement s’est fixé (circulaire du Premier ministre du 29 février 2008).',
  taux:
    'Mesures appliquées à ce jour sur mesures attendues (hors mesures devenues sans objet). Il favorise les lois anciennes, dont les textes ont eu des années pour paraître : à lire avec la part appliquée dans les six mois.',
  retard: 'Mesures toujours en attente alors que la loi a été promulguée il y a plus de six mois.',
  delai: 'Médiane du nombre de jours entre la loi et la parution au Journal officiel du texte qui applique la mesure, sur les mesures appliquées.',
  depart: 'Mesures appliquées au plus tard le dernier jour du gouvernement, sur les mesures attendues par ses lois.',
} as const;

function Chiffre({ libelle, valeur, detail, aide }: { libelle: string; valeur: ReactNode; detail?: ReactNode; aide: string }) {
  return (
    <div className="py-1.5">
      <dt className="flex items-center gap-1 text-xs text-muted-foreground">
        {libelle}
        <DidacticielTooltip content={aide} learnMoreHref={METHODOLOGIE_APPLICATION} />
      </dt>
      <dd className="text-lg font-semibold leading-tight">{valeur}</dd>
      {detail && <dd className="text-xs text-muted-foreground">{detail}</dd>}
    </div>
  );
}

/** Les lois du groupe, rangées par ce qu'elles attendent. */
export function phraseLois(s: StatsApplication): string {
  const morceaux = [
    s.loisAvecMesures > 0 && `${fr(s.loisAvecMesures)} attend${s.loisAvecMesures > 1 ? 'ent' : ''} des mesures réglementaires`,
    s.loisApplicationDirecte > 0 && `${fr(s.loisApplicationDirecte)} d’application directe`,
    s.loisSansEcheancier > 0 && `${fr(s.loisSansEcheancier)} sans échéancier publié`,
  ].filter((m): m is string => !!m);
  return `${fr(s.lois)} loi${s.lois > 1 ? 's' : ''} promulguée${s.lois > 1 ? 's' : ''}${morceaux.length ? ` : ${morceaux.join(', ')}` : ''}.`;
}

/**
 * Les chiffres d'application d'un groupe de lois. `enCours` : un gouvernement
 * ou un poste en cours, dont les lois récentes sont encore dans le délai.
 */
export function ResumeApplication({ stats, enCours }: { stats: StatsApplication; enCours: boolean }) {
  if (stats.lois === 0) return <p className="text-sm text-muted-foreground">Aucune loi promulguée.</p>;
  return (
    <div>
      <p className="text-sm text-muted-foreground">{phraseLois(stats)}</p>
      {stats.mesuresAttendues > 0 && (
        <dl className={`mt-2 grid grid-cols-2 gap-x-6 rounded-xl border bg-card p-4 ${stats.auDepart ? 'md:grid-cols-3' : 'md:grid-cols-4'}`}>
          <Chiffre
            libelle="Appliquées dans les six mois"
            aide={AIDE.sixMois}
            valeur={part(stats.sixMois.appliquees, stats.sixMois.mesures, stats.sixMois.part)}
            detail={
              stats.sixMois.mesures > 0
                ? `${fr(stats.sixMois.appliquees)} sur ${fr(stats.sixMois.mesures)} mesures des lois de plus de six mois`
                : 'aucune loi de plus de six mois'
            }
          />
          <Chiffre
            libelle="Appliquées à ce jour"
            aide={AIDE.taux}
            valeur={part(stats.mesuresAppliquees, stats.mesuresAttendues, stats.taux)}
            detail={`${fr(stats.mesuresAppliquees)} sur ${fr(stats.mesuresAttendues)} mesures attendues`}
          />
          {stats.auDepart && (
            <Chiffre
              libelle="Appliquées à son départ"
              aide={AIDE.depart}
              valeur={part(stats.auDepart.appliquees, stats.mesuresAttendues, stats.auDepart.taux)}
              detail={`${fr(stats.auDepart.appliquees)} sur ${fr(stats.mesuresAttendues)}`}
            />
          )}
          <Chiffre
            libelle="En retard"
            aide={AIDE.retard}
            valeur={fr(stats.enAttenteHorsDelai)}
            detail={
              stats.mesuresEnAttente > stats.enAttenteHorsDelai
                ? `${fr(stats.mesuresEnAttente - stats.enAttenteHorsDelai)} autres en attente, dans le délai`
                : stats.mesuresEnAttente === 0
                  ? 'aucune mesure en attente'
                  : undefined
            }
          />
          <Chiffre libelle="Délai médian" aide={AIDE.delai} valeur={enJours(stats.delaiMedianJours) ?? '—'} />
        </dl>
      )}
      {enCours && stats.mesuresAttendues > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          En fonction : les lois les plus récentes sont encore dans le délai de six mois, et ces chiffres ne se
          comparent pas à ceux d’une fonction terminée.
        </p>
      )}
    </div>
  );
}

export function NoteApplication({
  dateCalcul,
  source,
  portee = 'gouvernement',
}: {
  dateCalcul: string;
  source: SourceApplication;
  portee?: 'gouvernement' | 'membre';
}) {
  return (
    <p className="mt-4 text-xs text-muted-foreground">
      {portee === 'gouvernement'
        ? 'Une loi compte pour le gouvernement en fonction à sa date. '
        : 'Une loi compte pour le ministre chef de file du projet dont elle est issue, sinon pour ses cosignataires ; une proposition de loi n’est à aucun ministre. Depuis juin 2017, faute de signataires connus avant. '}
      Une mesure est une disposition de la loi qui attend un
      texte réglementaire (décret, arrêté) ; celles devenues sans objet sont hors des comptes. Six mois : le délai que le
      Gouvernement s’est fixé pour prendre ces textes. Pas de pourcentage sous cinq mesures attendues : les nombres seuls.
      L’état de chaque mesure est déduit par LexImpact de l’échéancier de Légifrance. Calculé le {dateLongue(dateCalcul)}
      {source.miseAJour && <>, sur le fichier du {dateLongue(source.miseAJour)}</>}.{' '}
      <Link href={METHODOLOGIE_APPLICATION} className="underline hover:text-foreground">
        Méthodologie
      </Link>
      . Source :{' '}
      <a href={source.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
        {source.nom}
      </a>{' '}
      ({source.licence}).
    </p>
  );
}
