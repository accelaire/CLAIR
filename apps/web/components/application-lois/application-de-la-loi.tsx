import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { dateLongue } from '@/lib/gouvernements';
import { METHODOLOGIE_APPLICATION, enJours, libelleSansMesure, type ApplicationDuDossier } from '@/lib/application-lois';

// L'application d'une loi : où en sont ses mesures réglementaires. Rendue dans
// la carte « Loi promulguée » (dossier et sujet), sous la loi elle-même.

const fr = (n: number) => n.toLocaleString('fr-FR');

export function ApplicationDeLaLoi({
  application,
  voirMesures,
  mesuresHref,
}: {
  application: ApplicationDuDossier;
  /** Ouvre l'onglet des mesures sur la même page (page d'un dossier) */
  voirMesures?: () => void;
  /** Sinon, la page qui les liste (page d'un sujet : celle de son dossier) */
  mesuresHref?: string;
}) {
  const a = application;
  const sans = libelleSansMesure(a.statut);
  // Les mesures en attente sont toutes dans le délai ou toutes en retard : le
  // délai court depuis la loi, le même pour toutes.
  const enRetard = a.enAttenteHorsDelai;
  const dansLeDelai = a.mesuresEnAttente - enRetard;
  const largeur = (n: number) => `${(100 * n) / Math.max(a.mesuresAttendues, 1)}%`;
  const lien =
    voirMesures ? (
      <button type="button" onClick={voirMesures} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
        Voir les mesures
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    ) : mesuresHref ? (
      <Link href={mesuresHref} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
        Voir les mesures
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    ) : null;

  return (
    <div className="mt-4 border-t border-green-500/20 pt-3">
      <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">Application de la loi</span>
      {sans ? (
        <p className="text-sm text-muted-foreground">{sans}.</p>
      ) : (
        <>
          <p className="text-sm">
            <span className="font-semibold">
              {fr(a.mesuresAppliquees)} mesure{a.mesuresAppliquees > 1 ? 's' : ''} appliquée{a.mesuresAppliquees > 1 ? 's' : ''}
            </span>{' '}
            sur {fr(a.mesuresAttendues)} attendue{a.mesuresAttendues > 1 ? 's' : ''}
          </p>
          <div
            className="mt-2 flex h-2 overflow-hidden rounded-full bg-muted"
            role="img"
            aria-label={`${fr(a.mesuresAppliquees)} appliquées, ${fr(enRetard)} en retard, ${fr(dansLeDelai)} dans le délai, sur ${fr(a.mesuresAttendues)}`}
          >
            <div className="bg-green-500" style={{ width: largeur(a.mesuresAppliquees) }} />
            <div className="bg-red-500" style={{ width: largeur(enRetard) }} />
            <div className="bg-amber-400" style={{ width: largeur(dansLeDelai) }} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {enRetard > 0 && (
              <span className="font-medium text-red-700 dark:text-red-400">
                {fr(enRetard)} en retard : le délai de six mois a expiré le {dateLongue(a.dateLimite)}
              </span>
            )}
            {dansLeDelai > 0 && (
              <span className="font-medium text-amber-700 dark:text-amber-400">
                {fr(dansLeDelai)} en attente, dans le délai de six mois (jusqu’au {dateLongue(a.dateLimite)})
              </span>
            )}
            {a.mesuresEnAttente === 0 && 'Aucune mesure en attente'}
            {a.delaiEcoule && a.sixMois && a.sixMois.mesures > 0 && (
              <>
                {' · '}
                {fr(a.sixMois.appliquees)} sur {fr(a.sixMois.mesures)} appliquée{a.sixMois.appliquees > 1 ? 's' : ''} dans les six mois
              </>
            )}
            {a.delaiMedianJours !== null && <> · délai médian {enJours(a.delaiMedianJours)}</>}
          </p>
        </>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        {!sans && lien}
        <span className="text-muted-foreground">
          D’après l’échéancier de Légifrance, repris par le{' '}
          <a href={a.source.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
            baromètre de l’application des lois
          </a>
          {a.source.miseAJour && <> (fichier du {dateLongue(a.source.miseAJour)})</>}.{' '}
          <Link href={METHODOLOGIE_APPLICATION} className="underline hover:text-foreground">
            Méthodologie
          </Link>
        </span>
      </div>
    </div>
  );
}
