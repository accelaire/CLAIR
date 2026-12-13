'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Check, Gavel, GitCompareArrows, Users, X } from 'lucide-react';
import { ComparisonSelectionBar, useComparisonSelection, type SelectedParlementaire } from '@/components/comparison';
import { Portrait } from '@/components/gouvernements/portrait';
import { dateLongue, duree, joursDuGouvernement, lienPersonne, nombre, nomComplet, photoDe, type GouvernementResume } from '@/lib/gouvernements';

// La liste des gouvernements et son mode comparaison, sur le modèle de la liste
// des députés : un bouton ouvre le mode, les cartes se cochent (2 à 4), une
// barre en bas de page mène au comparateur. `?compare=a,b` ouvre la liste dans
// ce mode, ces gouvernements cochés (retour du comparateur, page d'un
// gouvernement) ; `?compare=true` l'ouvre sans rien cocher (menu « Outils »).
// La page reste statique : le paramètre est lu dans le navigateur, sans
// `useSearchParams`, qui viderait le HTML servi aux moteurs.

export interface GroupePresidence {
  cle: string;
  titre: string;
  presidence: GouvernementResume['presidence'];
  gouvernements: GouvernementResume[];
  /** Durée du plus long gouvernement de la présidence, en jours : l'échelle des barres */
  plusLong: number;
  /** La légende des barres ; null pour une présidence d'un seul gouvernement */
  legende: string | null;
}

const pourSelection = (g: GouvernementResume): SelectedParlementaire => ({
  slug: g.slug,
  prenom: '',
  nom: g.nom,
  photoUrl: g.premierMinistre ? photoDe(g.premierMinistre) : null,
  groupe: null,
});

/**
 * « Présidence d’Emmanuel Macron », le nom lié à la page du président quand il
 * en a une (sa fiche, sinon sa page de membre du Gouvernement).
 */
function TitrePresidence({ titre, presidence }: { titre: string; presidence: GouvernementResume['presidence'] }) {
  const lien = presidence ? lienPersonne(presidence) : null;
  if (!presidence || !lien) return <>{titre}</>;
  const nom = nomComplet(presidence);
  return (
    <>
      {titre.slice(0, titre.length - nom.length)}
      <Link href={lien} className="hover:text-primary hover:underline">
        {nom}
      </Link>
    </>
  );
}

/**
 * Hors mode comparaison, toute la carte mène au gouvernement : le lien du titre
 * la recouvre (`after:absolute after:inset-0`) et le lien vers le Premier
 * ministre passe au-dessus (`relative z-10`). En mode comparaison, la carte est
 * un bouton qui la coche, sans lien à l'intérieur.
 */
function CarteGouvernement({
  g,
  plusLong,
  jour,
  comparaison,
  coche,
  basculer,
}: {
  g: GouvernementResume;
  plusLong: number;
  jour: string;
  comparaison: boolean;
  coche: boolean;
  basculer: () => void;
}) {
  const pm = g.premierMinistre;
  // Absent d'une réponse mise en cache avant le déploiement qui l'ajoute.
  const femmes = typeof g.nbFemmes === 'number' ? g.nbFemmes : null;
  const lienPm = pm ? lienPersonne(pm) : null;
  const contenu = (
    <>
      {comparaison && (
        <span
          className={`absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full border-2 transition-all ${
            coche ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/30 bg-background'
          }`}
          aria-hidden
        >
          {coche && <Check className="h-3.5 w-3.5" />}
        </span>
      )}
      <div className="flex items-start gap-3">
        {pm && <Portrait personne={pm} taille="md" />}
        <div className="min-w-0 flex-1">
          <div className={`flex flex-wrap items-baseline justify-between gap-2 ${comparaison ? 'pr-8' : ''}`}>
            <h3 className="text-lg font-semibold">
              {comparaison ? (
                <>Gouvernement {g.nom}</>
              ) : (
                <Link href={`/gouvernements/${g.slug}`} className="after:absolute after:inset-0 hover:text-primary">
                  Gouvernement {g.nom}
                </Link>
              )}
            </h3>
            {g.enCours && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">En fonction</span>}
          </div>
          {pm && (
            <p className="text-sm">
              {pm.civilite === 'Mme' ? 'Première ministre' : 'Premier ministre'} :{' '}
              {lienPm && !comparaison ? (
                <Link href={lienPm} className="relative z-10 font-medium hover:text-primary hover:underline">
                  {nomComplet(pm)}
                </Link>
              ) : (
                <span className="font-medium">{nomComplet(pm)}</span>
              )}
            </p>
          )}
          <p className="mt-1 text-sm text-muted-foreground">
            {dateLongue(g.dateDebut)} → {g.dateFin ? dateLongue(g.dateFin) : 'en cours'}
          </p>
          {/* Durée, à l'échelle du plus long gouvernement (légende en tête de section). */}
          <div className="mt-2 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full rounded-full bg-primary/60" style={{ width: `${(100 * joursDuGouvernement(g, jour)) / plusLong}%` }} />
            </div>
            <span className="shrink-0 text-xs font-medium">{duree(g.dateDebut, g.dateFin ?? jour)}</span>
          </div>
          <p className="mt-2 inline-flex items-center gap-1 text-sm text-muted-foreground">
            <Users className="h-3.5 w-3.5" />
            {g.nbMembres} membres
            {/* Avant 1967, aucune femme dans certains gouvernements : « dont aucune femme », pas « 0 femmes ». */}
            {femmes !== null &&
              (femmes === 0
                ? ', dont aucune femme'
                : `, dont ${femmes} ${femmes > 1 ? 'femmes' : 'femme'} (${Math.round((100 * femmes) / Math.max(g.nbMembres, 1))} %)`)}
          </p>
          {/* Absent d'une réponse antérieure au bilan, null hors couverture (pas de données, et non zéro). */}
          {g.bilan && (
            <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
              <Gavel className="h-3.5 w-3.5" />
              {nombre(g.bilan.engagements, 'recours au 49.3', 'recours au 49.3')}, {nombre(g.bilan.motions, 'motion de censure', 'motions de censure')}
            </p>
          )}
        </div>
      </div>
    </>
  );
  const classe = `relative block w-full rounded-lg border p-4 text-left transition-all hover:shadow-md ${
    coche
      ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
      : g.enCours
        ? 'border-primary/40 bg-primary/5 hover:border-primary'
        : 'bg-card hover:border-primary'
  }`;
  return (
    <li>
      {comparaison ? (
        <button type="button" onClick={basculer} aria-pressed={coche} className={classe}>
          {contenu}
        </button>
      ) : (
        <div className={classe}>{contenu}</div>
      )}
    </li>
  );
}

export function GouvernementsParPresidence({ entete, groupes, jour }: { entete: ReactNode; groupes: readonly GroupePresidence[]; jour: string }) {
  const { selected, isSelected, toggle, remove, clear, replace, canCompare, compareUrl } = useComparisonSelection({ liste: 'gouvernements' });
  const [modeComparaison, setModeComparaison] = useState(false);
  const comparaison = modeComparaison || selected.length > 0;

  // `?compare=` : ouvrir le mode, et cocher les gouvernements nommés à la place
  // de la sélection gardée de la visite : on arrive d'une page qui les nomme.
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('compare');
    if (param === null) return;
    setModeComparaison(true);
    const tous = groupes.flatMap((x) => x.gouvernements);
    const nommes = param
      .split(',')
      .map((s) => tous.find((g) => g.slug === s.trim()))
      .filter((g): g is GouvernementResume => g !== undefined);
    if (nommes.length > 0) replace(nommes.map(pourSelection));
    // Une seule fois, à l'arrivée sur la page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const quitter = () => {
    setModeComparaison(false);
    clear();
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
  };

  return (
    <>
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>{entete}</div>
        {!comparaison ? (
          <button
            type="button"
            onClick={() => setModeComparaison(true)}
            className="inline-flex items-center gap-2 self-start rounded-lg border-2 border-primary/20 bg-primary/5 px-4 py-2 text-sm font-medium text-primary transition-colors hover:border-primary/40 hover:bg-primary/10"
          >
            <GitCompareArrows className="h-4 w-4" />
            <span>Comparer des gouvernements</span>
          </button>
        ) : (
          <button type="button" onClick={quitter} className="inline-flex items-center gap-2 self-start rounded-lg border px-4 py-2 text-sm transition-colors hover:bg-muted">
            <X className="h-4 w-4" />
            <span>Quitter la comparaison</span>
          </button>
        )}
      </div>

      {comparaison && (
        <div className="mb-6 rounded-lg border-2 border-primary/30 bg-primary/5 p-4">
          <p className="text-sm font-medium text-primary">
            <GitCompareArrows className="mr-2 inline h-4 w-4" />
            Mode comparaison actif — Cliquez sur les cartes pour sélectionner 2 à 4 gouvernements
          </p>
        </div>
      )}

      <div className="space-y-10">
        {groupes.map((groupe) => (
          // Ancre de la présidence : le fil d'Ariane de la page d'un président y mène.
          <section key={groupe.cle} id={groupe.cle} className="scroll-mt-24">
            <h2 className="text-xl font-semibold">
              <TitrePresidence titre={groupe.titre} presidence={groupe.presidence} />
            </h2>
            {groupe.legende && (
              <p className="mb-3 mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                <span className="inline-block h-1.5 w-10 shrink-0 rounded-full bg-primary/60" aria-hidden />
                {groupe.legende}
              </p>
            )}
            <ul className="mt-3 grid gap-3 md:grid-cols-2">
              {groupe.gouvernements.map((g) => (
                <CarteGouvernement
                  key={g.uid}
                  g={g}
                  plusLong={groupe.plusLong}
                  jour={jour}
                  comparaison={comparaison}
                  coche={isSelected(g.slug)}
                  basculer={() => toggle(pourSelection(g))}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>

      {/* Espace pour la barre de sélection */}
      {selected.length > 0 && <div className="h-24" />}
      <ComparisonSelectionBar
        selected={selected}
        liste="gouvernements"
        onRemove={remove}
        onClear={clear}
        compareUrl={compareUrl}
        canCompare={canCompare}
      />
    </>
  );
}
