import Link from 'next/link';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { DidacticielTooltip } from '@/components/ui/didacticiel-tooltip';
import { format, type Couverture } from '@/lib/comparer';

// =============================================================================
// Les statistiques des comparateurs du Gouvernement (G5, #157), au format de
// celles des parlementaires (ComparisonStatsGrid) : une carte par section, une
// tuile par valeur, une jauge sous les taux. La colonne des libellés reste
// visible quand la carte défile en largeur (mobile). Une case dit ce qu'elle
// couvre : « pas de données » (jamais 0), ou un chiffre partiel marqué comme
// tel. La plus grande valeur d'une ligne est mise en avant, sans le vert et
// l'orange des parlementaires : plus de textes ou plus de 49.3 n'est ni mieux
// ni pire (D8 de la spec).
// =============================================================================

export interface Cellule {
  /** La valeur comparée ; null : rien à comparer (taux sous le seuil, gouvernement trop court) */
  valeur: number | null;
  /** L'affichage, quand il n'est pas le nombre seul (« 9 sur 19 », « 15,5 % ») */
  texte?: string;
  /** Le détail qui justifie la case */
  lien?: string;
  couverture: Couverture;
}

export interface Ligne {
  libelle: string;
  /** Définition, dans la bulle « ? » */
  aide?: string;
  /** Ligne secondaire (« dont… », « par mois ») : en retrait, tuile plus discrète */
  detail?: boolean;
  /** Pas de mise en avant (une ligne descriptive) */
  sansGras?: boolean;
  /** Valeur en pour cent : une jauge sous le chiffre */
  jauge?: boolean;
  cellules: Cellule[];
}

export interface Section {
  titre: string;
  icone: LucideIcon;
  aide?: string;
  lignes: Ligne[];
}

/** Une case de chiffre partiel : le mot, et ce qu'il couvre dans la bulle. */
function MarqueCouverture({ couverture }: { couverture: Couverture }) {
  if (couverture.etat !== 'partielle') return null;
  return (
    <span className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-normal text-amber-700 dark:text-amber-400">
      partiel
      <DidacticielTooltip flottante content={`Chiffre partiel : ${couverture.perimetre ?? 'une partie de la période seulement'}.`} />
    </span>
  );
}

/** La colonne des libellés en mobile (`w-[100px]`), et la largeur sous laquelle une colonne de valeurs ne descend pas. */
const LIBELLE_PX = 100;
const COLONNE_MIN_PX = 92;

function plusGrande(l: Ligne): number | null {
  if (l.sansGras) return null;
  const comparables = l.cellules.filter((c) => c.couverture.etat === 'complete' && c.valeur !== null).map((c) => c.valeur!);
  if (comparables.length < 2) return null;
  const max = Math.max(...comparables);
  return comparables.every((v) => v === max) ? null : max;
}

function Tuile({ c, enAvant, ligne }: { c: Cellule; enAvant: boolean; ligne: Ligne }) {
  const espace = ligne.detail ? 'px-2 py-1.5' : 'p-2 sm:p-3';
  if (c.couverture.etat === 'aucune') {
    return <div className={`flex items-center justify-center rounded-lg bg-muted/30 text-center text-xs text-muted-foreground ${espace}`}>pas de données</div>;
  }
  const fond = enAvant ? 'bg-primary/10 text-primary' : 'bg-muted/50';
  const taille = ligne.detail ? 'text-sm font-semibold' : 'text-base font-bold sm:text-xl';
  const texte = c.texte ?? (c.valeur === null ? '—' : format.nombre(c.valeur));
  return (
    <div className={`flex flex-col items-center justify-center rounded-lg text-center tabular-nums ${espace} ${fond} ${taille}`}>
      {c.lien && c.valeur !== null ? (
        <Link href={c.lien} className="hover:underline">
          {texte}
        </Link>
      ) : (
        <span>{texte}</span>
      )}
      {ligne.jauge && c.valeur !== null && (
        <div className="mt-1 h-1.5 w-full max-w-20 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className={`h-full rounded-full ${enAvant ? 'bg-primary' : 'bg-primary/60'}`} style={{ width: `${Math.min(100, Math.max(0, c.valeur))}%` }} />
        </div>
      )}
      <MarqueCouverture couverture={c.couverture} />
    </div>
  );
}

export function TableauComparatif({
  colonnes,
  sections,
  etiquette,
}: {
  /** `nom` : l'en-tête court, répété dans chaque carte */
  colonnes: ReadonlyArray<{ cle: string; nom: ReactNode }>;
  sections: readonly Section[];
  /** Le titre des tableaux, pour les lecteurs d'écran */
  etiquette: string;
}) {
  return (
    <div className="space-y-8">
      {sections.map((s) => {
        const Icone = s.icone;
        return (
          <section key={s.titre} className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Icone className="h-5 w-5" aria-hidden />
              {s.titre}
              {s.aide && <DidacticielTooltip flottante content={s.aide} />}
            </h2>
            <div className="overflow-x-auto rounded-lg border bg-card p-3 sm:p-4">
              {/* Largeurs fixes : les colonnes s'alignent d'une carte à l'autre, quel que soit leur contenu ; en dessous
                  de la largeur minimale, la carte défile, la colonne des libellés restant visible. */}
              <table
                className="w-full table-fixed border-separate border-spacing-x-2 border-spacing-y-2 text-sm sm:border-spacing-x-4"
                style={{ minWidth: `${LIBELLE_PX + colonnes.length * COLONNE_MIN_PX}px` }}
              >
                <caption className="sr-only">
                  {etiquette} : {s.titre}
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="sticky left-0 z-10 w-[100px] bg-card sm:w-48">
                      <span className="sr-only">Indicateur</span>
                    </th>
                    {colonnes.map((c) => (
                      <th key={c.cle} scope="col" className="border-b pb-3 text-center text-xs font-semibold leading-tight sm:text-sm">
                        {c.nom}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.lignes.map((l, n) => {
                    const max = plusGrande(l);
                    return (
                      // Le rang en clé : « Par mois » ou « dont… » reviennent dans une même section.
                      <tr key={`${n}-${l.libelle}`}>
                        <th
                          scope="row"
                          className={`sticky left-0 z-10 bg-card text-left text-xs text-muted-foreground sm:text-sm ${l.detail ? 'pl-3 font-normal sm:pl-5' : 'font-medium'}`}
                        >
                          <span className="inline-flex items-center gap-1">
                            {l.libelle}
                            {l.aide && <DidacticielTooltip flottante content={l.aide} />}
                          </span>
                        </th>
                        {l.cellules.map((c, i) => (
                          <td key={colonnes[i]?.cle ?? i} className="align-middle">
                            <Tuile c={c} ligne={l} enAvant={max !== null && c.couverture.etat === 'complete' && c.valeur === max} />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
