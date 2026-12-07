'use client';

import type { ReactNode } from 'react';

import { useOngletAncre } from '@/lib/use-onglet-ancre';
import { BarreOngletsFiche, ONGLETS_FICHE, type OngletFiche } from '@/components/parlementaire/onglets-fiche';

/**
 * Les listes de la page d'un membre du Gouvernement sans fiche, en onglets
 * comme sur une fiche : la liste des questions reçues défile à l'infini, ce
 * qui venait après elle (lois, déclarations HATVP) restait hors d'atteinte.
 * L'ancre ouvre l'onglet (`#declarations`), comme sur une fiche ; les liens du
 * bloc « Questions reçues » y mènent. Une liste vide n'a pas d'onglet.
 */
export function OngletsMembre({
  panneaux,
}: {
  /** Le contenu de chaque onglet ; `null` : pas d'onglet. */
  panneaux: Partial<Record<OngletFiche, ReactNode | null>>;
}) {
  const onglets = ONGLETS_FICHE.filter((o) => panneaux[o] != null);
  const { actif, choisir, barre } = useOngletAncre(onglets, onglets[0] ?? 'questions-recues');
  if (onglets.length === 0) return null;
  return (
    <div className="mt-10">
      <BarreOngletsFiche onglets={onglets} actif={actif} choisir={choisir} barre={barre} />
      <div className="mt-8">{panneaux[actif]}</div>
    </div>
  );
}
