import type { Chambre } from "@clair/data";

/**
 * Rattachement des fonctions (commissions, groupes d'études, missions…) aux mandats de la fiche
 * (reprise de `apps/web/lib/fonctions-par-mandat.ts`). Un député élu sénateur ne doit pas voir ses
 * commissions de l'Assemblée sous son mandat de sénateur : chaque fonction va sous le mandat de sa
 * chambre dont la période recouvre la sienne.
 */

export type FonctionRattachable = {
  dateDebut: string;
  dateFin: string | null;
  sourceUid?: string | null;
  organeRef?: string | null;
};

export type MandatRattachable = { chambre: Chambre; dateDebut: string; dateFin: string | null };

/** Chambre d'une fonction : l'Assemblée publie ses organes en PO… et ses mandats en PM…. */
export const chambreDeLaFonction = (f: FonctionRattachable, chambreFiche: Chambre): Chambre => {
  if (f.sourceUid?.startsWith("PM") || f.organeRef?.startsWith("PO")) return "assemblee";
  return f.organeRef ? "senat" : chambreFiche;
};

const temps = (date: string | null) => (date ? new Date(date).getTime() : Number.POSITIVE_INFINITY);

/** Écart entre les deux périodes ; nul si elles se recouvrent. */
const ecartEntre = (f: FonctionRattachable, m: MandatRattachable) => {
  const debut = temps(f.dateDebut);
  const mDebut = temps(m.dateDebut);
  const mFin = temps(m.dateFin);
  return debut <= mFin && temps(f.dateFin) >= mDebut
    ? 0
    : Math.min(Math.abs(debut - mDebut), Math.abs(debut - mFin));
};

/**
 * Le mandat d'une fonction : dans sa chambre, le plus récent dont la période recouvre la sienne. Le
 * recouvrement, et non « le mandat commencé avant », parce qu'un organe de l'Assemblée commence le
 * jour de l'élection et le mandat le lendemain. Sans recouvrement, le plus proche de la même
 * chambre, puis à défaut le plus récent : aucune fonction ne disparaît. `null` sans aucun mandat.
 */
export const mandatDeLaFonction = <M extends MandatRattachable>(
  mandats: readonly M[],
  fonction: FonctionRattachable,
  chambreFiche: Chambre,
): M | null => {
  const recents = [...mandats].sort((a, b) => temps(b.dateDebut) - temps(a.dateDebut));
  const chambre = chambreDeLaFonction(fonction, chambreFiche);
  // Tri stable : à écart égal, le mandat le plus récent reste devant.
  const [proche] = recents
    .filter((mandat) => mandat.chambre === chambre)
    .sort((a, b) => ecartEntre(fonction, a) - ecartEntre(fonction, b));
  return proche ?? recents[0] ?? null;
};
