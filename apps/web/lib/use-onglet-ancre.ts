'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * L'onglet ouvert d'une page, porté par l'ancre de l'URL (`/scrutins/42#vote`).
 *
 * Toute page à onglets s'en sert, pour qu'un lien mène à un onglet précis. Une
 * ancre plutôt qu'un paramètre de recherche : `useSearchParams` sous Suspense
 * annule le prérendu des pages servies en statique, et l'ancre ne part pas au
 * serveur (pas de nouvelle page à mettre en cache par onglet).
 *
 * - Au premier rendu, l'onglet par défaut (le HTML servi est le même pour
 *   tous) ; l'ancre est lue au montage, puis à chaque changement.
 * - `cles` peut changer (onglets qui n'apparaissent qu'avec les données) :
 *   une ancre lue avant l'arrivée des données s'applique dès que son onglet
 *   existe.
 * - Choisir un onglet réécrit l'ancre sans ajouter d'entrée à l'historique,
 *   en gardant l'état que le routeur de Next y range (le remplacer par `null`
 *   fige la page).
 * - Une ancre valide, à l'arrivée ou pendant la visite (lien de la page vers
 *   un de ses onglets), amène la barre d'onglets à l'écran : `barre` est la
 *   référence à poser sur elle. Une page qui montre d'abord un squelette n'a
 *   pas encore de barre : elle défile dès que la barre est affichée.
 * - `choisir(cle, { defiler: true })` : un lien ou un bouton de la page qui
 *   ouvre un onglet (« Voir les mesures ») y amène aussi le lecteur ; un clic
 *   dans la barre, déjà à l'écran, ne fait pas défiler.
 */
export function useOngletAncre<T extends string>(
  cles: readonly T[],
  defaut: T,
): {
  actif: T;
  /** L'onglet demandé par l'ancre ou par un clic, `null` sinon : pour une page dont le défaut dépend des données. */
  explicite: T | null;
  choisir: (cle: T, options?: { defiler?: boolean }) => void;
  barre: React.RefObject<HTMLDivElement>;
} {
  const [choisi, setChoisi] = useState<T | null>(null);
  const barre = useRef<HTMLDivElement>(null);
  // Un défilement demandé, fait au premier rendu où la barre existe.
  const aDefiler = useRef(false);
  const signature = cles.join('|');

  // Tout de suite si la barre est à l'écran (l'onglet demandé peut être déjà
  // ouvert : aucun rendu ne suivrait), sinon au premier rendu qui l'affiche.
  const defilerVersLaBarre = useCallback(() => {
    if (barre.current) barre.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else aDefiler.current = true;
  }, []);

  useEffect(() => {
    const valides = signature.split('|');
    const lire = (defiler: boolean) => {
      const ancre = decodeURIComponent(window.location.hash.slice(1));
      if (!valides.includes(ancre)) return;
      setChoisi(ancre as T);
      if (defiler) defilerVersLaBarre();
    };
    // Arriver par un lien vers un onglet amène aussi la barre à l'écran.
    lire(true);
    const surChangement = () => lire(true);
    window.addEventListener('hashchange', surChangement);
    return () => window.removeEventListener('hashchange', surChangement);
  }, [signature, defilerVersLaBarre]);

  const choisir = useCallback((cle: T, options?: { defiler?: boolean }) => {
    setChoisi(cle);
    if (options?.defiler) defilerVersLaBarre();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#${cle}`);
  }, [defilerVersLaBarre]);

  // Après chaque rendu : la barre est-elle enfin là pour un défilement en attente ?
  useEffect(() => {
    if (!aDefiler.current || !barre.current) return;
    aDefiler.current = false;
    const el = barre.current;
    requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  });

  // Un onglet choisi qui disparaît (données rechargées) rend la main au défaut.
  const explicite = choisi !== null && cles.includes(choisi) ? choisi : null;
  return { actif: explicite ?? defaut, explicite, choisir, barre };
}
