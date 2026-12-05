import Link from 'next/link';
import { dateLongue } from '@/lib/gouvernements';
import { libelleSansMesure, type LoiApplication } from '@/lib/application-lois';

// La liste des lois d'un gouvernement ou d'un membre, chacune avec ses
// mesures : celles qui ont le plus de mesures en retard d'abord (ordre de
// l'API). Les lois sans mesure sont seulement comptées, dépliables.

const fr = (n: number) => n.toLocaleString('fr-FR');

/** La page de la loi chez nous (son dossier), sinon Légifrance. */
function lienLoi(l: LoiApplication): { href: string; externe: boolean } {
  const uid = l.dossiers.assemblee ?? l.dossiers.senat;
  return uid ? { href: `/dossiers/${uid}`, externe: false } : { href: l.urlLegifrance, externe: true };
}

function TitreLoi({ loi }: { loi: LoiApplication }) {
  const { href, externe } = lienLoi(loi);
  return externe ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-primary hover:underline">
      {loi.titre}
    </a>
  ) : (
    <Link href={`${href}#application`} className="font-medium hover:text-primary hover:underline">
      {loi.titre}
    </Link>
  );
}

function LigneMesures({ loi }: { loi: LoiApplication }) {
  const sans = libelleSansMesure(loi.statut);
  if (sans) return <>{sans}</>;
  const morceaux = [`${fr(loi.mesuresAppliquees)} appliquée${loi.mesuresAppliquees > 1 ? 's' : ''} sur ${fr(loi.mesuresAttendues)}`];
  if (loi.enAttenteHorsDelai > 0) morceaux.push(`${fr(loi.enAttenteHorsDelai)} en retard`);
  else if (loi.mesuresEnAttente > 0) morceaux.push(`${fr(loi.mesuresEnAttente)} en attente, dans le délai`);
  return <>{morceaux.join(' · ')}</>;
}

export function ListeLoisApplication({
  lois,
  role,
}: {
  lois: Array<LoiApplication & { role?: 'chef_de_file' | 'cosignataire' }>;
  /** Sur la page d'un membre : dire son rôle sur chaque loi */
  role?: boolean;
}) {
  const avecMesures = lois.filter((l) => l.statut === 'mesures');
  const sansMesure = lois.filter((l) => l.statut !== 'mesures');
  const ligne = (l: LoiApplication & { role?: 'chef_de_file' | 'cosignataire' }) => (
    <li key={l.jorftext} className="flex flex-col gap-0.5 border-b py-2 last:border-b-0">
      <span className="text-sm">
        <TitreLoi loi={l} />
      </span>
      <span className="text-xs text-muted-foreground">
        {dateLongue(l.dateLoi)}
        {role && l.role && <> · {l.role === 'chef_de_file' ? 'chef de file' : 'cosignataire'}</>} · <LigneMesures loi={l} />
      </span>
    </li>
  );
  return (
    <div>
      {avecMesures.length > 0 && <ul>{avecMesures.map(ligne)}</ul>}
      {sansMesure.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
            {fr(sansMesure.length)} loi{sansMesure.length > 1 ? 's' : ''} sans mesure attendue ou sans échéancier publié
          </summary>
          <ul className="mt-1">{sansMesure.map(ligne)}</ul>
        </details>
      )}
    </div>
  );
}
