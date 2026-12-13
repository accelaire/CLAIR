import type { ReactNode } from 'react';
import { DidacticielTooltip } from '@/components/ui/didacticiel-tooltip';
import { LienQuestionsRecues } from './lien-questions-recues';
import {
  delaiEnJours,
  pourcentage,
  tauxAffiche,
  totalRecues,
  type CouvertureQuestions,
  type NatureQuestion,
  type StatsNatureQuestions,
  type StatsQuestions,
} from '@/lib/questions';

// Les questions reçues par un gouvernement, un membre ou un poste. Sans état ni
// hook : rendu côté serveur sur les pages des gouvernements et des membres,
// dans un composant client sur une fiche.
//
// Règle d'affichage (spec G2, D3 et D3 bis) : un taux de réponse ne s'affiche
// jamais sans le nombre de caduques sans réponse à côté ; pour un poste ou un
// gouvernement terminé, c'est le taux caduques comprises.

const fr = (n: number) => n.toLocaleString('fr-FR');

const METHODOLOGIE = '/methodologie#questions';

/** Ce que veut dire chaque chiffre, dans son infobulle : le lecteur ne descend pas forcément jusqu'à la note. */
const AIDE = {
  recues:
    'Questions publiées au Journal officiel. Une question compte pour le poste qui y a répondu ; en attente, pour celui de son dernier attributaire ; close sans réponse, pour celui en fonction à sa clôture.',
  taux:
    'Répondues sur répondues et en attente depuis plus de deux mois, le délai que donne le règlement des deux chambres (un mois, renouvelable une fois). Les questions caduques, closes sans réponse par la fin de la législature ou un changement de gouvernement, en sont exclues et comptées à côté.',
  tauxTermine:
    'Répondues sur répondues, en attente depuis plus de deux mois et caduques (closes sans réponse par la fin de la législature ou un changement de gouvernement). Hors caduques, le taux d’un poste terminé vaudrait presque toujours 100 % : ce qui n’a pas eu de réponse est devenu caduc ou a suivi le ministère au gouvernement suivant.',
  delai:
    'Médiane du nombre de jours entre la publication de la question au Journal officiel et celle de sa réponse, sur les questions répondues.',
  attente: 'Questions sans réponse à ce jour. Au-delà de deux mois, le délai réglementaire est dépassé.',
  seance: 'Posées et répondues le même jour, en séance : ni taux de réponse ni délai.',
  deduitesComptees:
    'Le Sénat ne nomme pas le ministre qui répond avant juin 2002, et pas toujours jusqu’en 2017 : CLAIR le déduit alors du thème de la réponse et du gouvernement en fonction à sa date. Vérifiée sur 2007-2017, où le Sénat le nomme, la déduction désigne le bon domaine 93 fois sur 100 : ces questions comptent pour le gouvernement et le domaine.',
  deduitesAPart:
    'Le Sénat ne nomme pas le ministre qui répond avant juin 2002, et pas toujours jusqu’en 2017 : CLAIR le déduit alors du thème de la réponse et du gouvernement en fonction à sa date. Vérifiée sur 2007-2017, la déduction désigne le bon ministre 91 fois sur 100 seulement : ces questions sont comptées à part, hors des chiffres de la personne.',
} as const;

/**
 * Des chiffres partiels (questions du Sénat seul avant juin 2017) : le mot, et
 * ce qu'ils couvrent dans la bulle, comme dans les comparateurs.
 */
export function MarqueQuestionsPartielles({ couverture }: { couverture: CouvertureQuestions | null | undefined }) {
  if (couverture?.etat !== 'partielle') return null;
  return (
    <span className="inline-flex items-center gap-0.5 text-xs text-amber-700 dark:text-amber-400">
      Chiffres partiels
      <DidacticielTooltip
        content={`Chiffres partiels : ${couverture.perimetre ?? 'une partie de la période seulement'}.`}
        learnMoreHref={METHODOLOGIE}
      />
    </span>
  );
}

/** Les questions au ministre déduit : dont (gouvernement, domaine), ou à part (une personne). */
function BlocDeduites({ deduites }: { deduites: NonNullable<StatsQuestions['deduites']> }) {
  return (
    <section className="rounded-xl border bg-card p-4 md:col-span-2">
      <h3 className="flex items-center gap-1 text-sm font-semibold">
        {deduites.comptees ? 'Dont au ministre déduit (Sénat, avant 2017)' : 'Attribuées par déduction (Sénat, avant 2017)'}
        <DidacticielTooltip content={deduites.comptees ? AIDE.deduitesComptees : AIDE.deduitesAPart} learnMoreHref={METHODOLOGIE} />
      </h3>
      <p className="mt-1 text-sm">
        <span className="text-lg font-semibold">{fr(deduites.nombre)}</span>{' '}
        <span className="text-muted-foreground">{deduites.comptees ? 'comptées ci-dessus' : 'hors de ces chiffres'}</span>
      </p>
    </section>
  );
}

/** Les questions signalées par un président de groupe (Assemblée), ajoutées à la bulle « En attente ». */
function aideSignalement(s: StatsNatureQuestions): string {
  const { signalees, reponduesDansLesDixJours, delaiMedianJours } = s.signalement;
  if (signalees === 0) return '';
  return (
    ` Signalement (Assemblée) : ${fr(signalees)} signalée${signalees > 1 ? 's' : ''} par un président de groupe, ` +
    `${fr(reponduesDansLesDixJours)} répondue${reponduesDansLesDixJours > 1 ? 's' : ''} dans les dix jours` +
    (delaiMedianJours !== null ? `, délai médian ${delaiEnJours(delaiMedianJours)}.` : '.')
  );
}

function Chiffre({ libelle, valeur, detail, aide }: { libelle: string; valeur: ReactNode; detail?: ReactNode; aide?: string }) {
  return (
    <div className="py-1.5">
      <dt className="flex items-center gap-1 text-xs text-muted-foreground">
        {libelle}
        {aide && <DidacticielTooltip content={aide} learnMoreHref={METHODOLOGIE} />}
      </dt>
      <dd className="text-lg font-semibold leading-tight">{valeur}</dd>
      {detail && <dd className="text-xs text-muted-foreground">{detail}</dd>}
    </div>
  );
}

/**
 * Le bloc d'une nature (écrites, orales sans débat) : reçues, taux, délai. Les
 * comptes qui ont une liste y mènent (reçues, caduques, en attente hors délai).
 */
function BlocNature({
  titre,
  nature,
  s,
  termine,
}: {
  titre: string;
  nature: NatureQuestion;
  s: StatsNatureQuestions;
  termine: boolean;
}) {
  const taux = tauxAffiche(s, termine);
  return (
    <section className="rounded-xl border bg-card p-4">
      <h3 className="text-sm font-semibold">{titre}</h3>
      {s.recues === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Aucune question reçue.</p>
      ) : (
        <dl className="mt-1 grid grid-cols-2 gap-x-4">
          <Chiffre
            libelle="Reçues"
            aide={AIDE.recues}
            valeur={<LienQuestionsRecues demande={{ nature }}>{fr(s.recues)}</LienQuestionsRecues>}
            detail={`${fr(s.parChambre.assemblee)} Assemblée · ${fr(s.parChambre.senat)} Sénat`}
          />
          <Chiffre
            libelle={taux.libelle}
            aide={termine ? AIDE.tauxTermine : AIDE.taux}
            valeur={pourcentage(taux.valeur)}
            detail={
              <>
                {fr(s.repondues)} répondues ·{' '}
                {s.caduques > 0 ? (
                  <LienQuestionsRecues demande={{ nature, sort: 'caduque' }}>{taux.caduques}</LienQuestionsRecues>
                ) : (
                  taux.caduques
                )}
              </>
            }
          />
          <Chiffre
            libelle="Délai médian de réponse"
            aide={AIDE.delai}
            valeur={delaiEnJours(s.delaiMedianJours) ?? '—'}
            detail={s.partDansLesDelais !== null ? `${pourcentage(s.partDansLesDelais)} dans le délai de deux mois` : undefined}
          />
          <Chiffre
            libelle="En attente"
            aide={AIDE.attente + aideSignalement(s)}
            valeur={fr(s.enAttente)}
            detail={
              s.enAttenteHorsDelai > 0 ? (
                <>
                  dont{' '}
                  <LienQuestionsRecues demande={{ nature, sort: 'hors_delai' }}>
                    {fr(s.enAttenteHorsDelai)} depuis plus de deux mois
                  </LienQuestionsRecues>
                </>
              ) : s.enAttente > 0 ? (
                'aucune depuis plus de deux mois'
              ) : undefined
            }
          />
        </dl>
      )}
    </section>
  );
}

/**
 * Les trois natures d'un ensemble de questions (un gouvernement, un membre).
 * Toujours rendu avec la liste des questions reçues sur la page, où ses liens mènent.
 */
export function ResumeQuestions({ stats, termine }: { stats: StatsQuestions; termine: boolean }) {
  const qg = stats.gouvernement;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <BlocNature titre="Questions écrites" nature="ecrite" s={stats.ecrites} termine={termine} />
      <BlocNature titre="Questions orales sans débat" nature="orale" s={stats.orales} termine={termine} />
      <section className="rounded-xl border bg-card p-4 md:col-span-2">
        <h3 className="flex items-center gap-1 text-sm font-semibold">
          Questions au Gouvernement en séance
          <DidacticielTooltip content={AIDE.seance} learnMoreHref={METHODOLOGIE} />
        </h3>
        <p className="mt-1 text-sm">
          <span className="text-lg font-semibold">
            {qg.recues > 0 ? <LienQuestionsRecues demande={{ nature: 'gouvernement' }}>{fr(qg.recues)}</LienQuestionsRecues> : 0}
          </span>{' '}
          <span className="text-muted-foreground">
            ({fr(qg.parChambre.assemblee)} à l’Assemblée, {fr(qg.parChambre.senat)} au Sénat)
          </span>
        </p>
      </section>
      {stats.deduites && stats.deduites.nombre > 0 && <BlocDeduites deduites={stats.deduites} />}
    </div>
  );
}

/** La ligne d'un poste : ses questions écrites en clair, les autres en comptes. */
export function ResumePoste({ stats, termine }: { stats: StatsQuestions | null; termine: boolean }) {
  if (!stats) return <p className="text-xs text-muted-foreground">Pas de données avant 1978.</p>;
  const aPart = stats.deduites && !stats.deduites.comptees ? stats.deduites.nombre : 0;
  if (totalRecues(stats) === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        {aPart > 0
          ? `Aucune question au ministre publié ; ${fr(aPart)} attribuée${aPart > 1 ? 's' : ''} par déduction du thème et de la date (Sénat, avant 2017).`
          : 'Aucune question reçue.'}
      </p>
    );
  }
  const e = stats.ecrites;
  const taux = tauxAffiche(e, termine);
  const autres = [
    stats.orales.recues > 0 && `${fr(stats.orales.recues)} question${stats.orales.recues > 1 ? 's' : ''} orale${stats.orales.recues > 1 ? 's' : ''} sans débat`,
    stats.gouvernement.recues > 0 && `${fr(stats.gouvernement.recues)} en séance`,
    aPart > 0 && `${fr(aPart)} attribuée${aPart > 1 ? 's' : ''} par déduction, hors de ces chiffres`,
  ].filter((m): m is string => !!m);
  return (
    <div className="text-xs text-muted-foreground">
      {e.recues > 0 && (
        <p>
          <span className="font-medium text-foreground">{fr(e.recues)}</span> question{e.recues > 1 ? 's' : ''} écrite
          {e.recues > 1 ? 's' : ''} reçue{e.recues > 1 ? 's' : ''} ·{' '}
          {termine ? 'réponse, caduques comprises' : 'réponse'} <span className="font-medium text-foreground">{pourcentage(taux.valeur)}</span> ·{' '}
          {taux.caduques}
          {e.delaiMedianJours !== null && <> · médiane {delaiEnJours(e.delaiMedianJours)}</>}
          {e.enAttenteHorsDelai > 0 && <> · {fr(e.enAttenteHorsDelai)} en attente depuis plus de deux mois</>}
        </p>
      )}
      {autres.length > 0 && <p>{autres.join(' · ')}</p>}
    </div>
  );
}

/**
 * Les questions reçues par une entrée du parcours (un poste, ou des postes
 * reconduits), en une ligne sous le poste : sur la frise d'une fiche et sur
 * celle d'une page de membre. Le taux ne va jamais sans les caduques (D3).
 */
export function LigneQuestionsPoste({ stats, termine }: { stats: StatsQuestions | null; termine: boolean }) {
  if (!stats) return null;
  const aPart = stats.deduites && !stats.deduites.comptees ? stats.deduites.nombre : 0;
  if (totalRecues(stats) === 0 && aPart === 0) return null;
  const pluriel = (n: number, mot: string) => `${fr(n)} ${mot}${n > 1 ? 's' : ''}`;
  const e = stats.ecrites;
  const taux = tauxAffiche(e, termine);
  const morceaux: string[] = [];
  if (e.recues > 0) {
    morceaux.push(
      `${fr(e.recues)} question${e.recues > 1 ? 's' : ''} écrite${e.recues > 1 ? 's' : ''} reçue${e.recues > 1 ? 's' : ''}` +
        (taux.valeur !== null
          ? `, ${pourcentage(taux.valeur)} de réponse${termine ? ' caduques comprises' : ''} (${taux.caduques})`
          : ''),
    );
  }
  if (stats.orales.recues > 0) morceaux.push(`${pluriel(stats.orales.recues, 'orale')} sans débat`);
  if (stats.gouvernement.recues > 0) morceaux.push(`${fr(stats.gouvernement.recues)} en séance`);
  // Une personne : les questions au ministre déduit, à part (Sénat avant 2017).
  if (aPart > 0) morceaux.push(`${fr(aPart)} attribuée${aPart > 1 ? 's' : ''} par déduction (Sénat, avant 2017)`);
  return <p>{morceaux.join(' · ')}</p>;
}
