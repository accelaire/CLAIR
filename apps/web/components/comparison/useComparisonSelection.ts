'use client';

import { useState, useCallback, useEffect } from 'react';

export interface SelectedParlementaire {
  slug: string;
  nom: string;
  prenom: string;
  photoUrl: string | null;
  groupe: {
    nom: string;
    couleur: string | null;
  } | null;
}

/**
 * Les listes qui ouvrent un comparateur : la page de comparaison et le nom de
 * ce qu'on compare. Les comparateurs du Gouvernement (G5) suivent le même
 * parcours que ceux des parlementaires : cocher des cartes, puis comparer.
 */
export const LISTES_COMPARABLES = {
  deputes: { chemin: '/deputes/comparer', pluriel: 'députés' },
  senateurs: { chemin: '/senateurs/comparer', pluriel: 'sénateurs' },
  gouvernements: { chemin: '/gouvernements/comparer', pluriel: 'gouvernements' },
  ministres: { chemin: '/gouvernements/membres/comparer', pluriel: 'ministres' },
} as const;

export type ListeComparable = keyof typeof LISTES_COMPARABLES;

export interface UseComparisonSelectionOptions {
  liste: ListeComparable;
  maxSelection?: number;
  storageKey?: string;
}

export interface UseComparisonSelectionReturn {
  selected: SelectedParlementaire[];
  isSelected: (slug: string) => boolean;
  toggle: (parlementaire: SelectedParlementaire) => void;
  remove: (slug: string) => void;
  clear: () => void;
  replace: (items: SelectedParlementaire[]) => void;
  canCompare: boolean;
  compareUrl: string;
  count: number;
}

const MAX_SELECTION = 4;
const MIN_SELECTION = 2;

export function useComparisonSelection({
  liste,
  maxSelection = MAX_SELECTION,
  storageKey,
}: UseComparisonSelectionOptions): UseComparisonSelectionReturn {
  const [selected, setSelected] = useState<SelectedParlementaire[]>([]);

  // Clé de stockage unique par liste
  const sessionKey = storageKey || `comparison-${liste}`;

  // Charger depuis sessionStorage au montage
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(sessionKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setSelected(parsed);
        }
      }
    } catch {
      // Ignorer les erreurs de parsing
    }
  }, [sessionKey]);

  // Sauvegarder dans sessionStorage à chaque changement
  useEffect(() => {
    try {
      if (selected.length > 0) {
        sessionStorage.setItem(sessionKey, JSON.stringify(selected));
      } else {
        sessionStorage.removeItem(sessionKey);
      }
    } catch {
      // Ignorer les erreurs de stockage
    }
  }, [selected, sessionKey]);

  const isSelected = useCallback(
    (slug: string) => selected.some((p) => p.slug === slug),
    [selected]
  );

  const toggle = useCallback(
    (parlementaire: SelectedParlementaire) => {
      setSelected((prev) => {
        const exists = prev.some((p) => p.slug === parlementaire.slug);
        if (exists) {
          return prev.filter((p) => p.slug !== parlementaire.slug);
        }
        if (prev.length >= maxSelection) {
          // Retirer le premier et ajouter le nouveau
          return [...prev.slice(1), parlementaire];
        }
        return [...prev, parlementaire];
      });
    },
    [maxSelection]
  );

  const remove = useCallback((slug: string) => {
    setSelected((prev) => prev.filter((p) => p.slug !== slug));
  }, []);

  const clear = useCallback(() => {
    setSelected([]);
  }, []);

  // Remplacer la sélection (retour d'une page de comparaison : « Ajouter »).
  const replace = useCallback(
    (items: SelectedParlementaire[]) => {
      setSelected(items.slice(0, maxSelection));
    },
    [maxSelection]
  );

  const canCompare = selected.length >= MIN_SELECTION;
  const compareUrl = `${LISTES_COMPARABLES[liste].chemin}?slugs=${selected.map((p) => p.slug).join(',')}`;

  return {
    selected,
    isSelected,
    toggle,
    remove,
    clear,
    replace,
    canCompare,
    compareUrl,
    count: selected.length,
  };
}
