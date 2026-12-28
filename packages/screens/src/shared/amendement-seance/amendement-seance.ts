import type { SeanceAmendement } from "@clair/data";

/** Mise en mots d'un amendement en séance (reprise de `lib/amendements.ts`, apps/web). */

/** Premier nom d'une liste de signataires (« Mme A, M. B et M. C » donne « Mme A »). */
export const premierAuteur = (libelle: string | null | undefined): string | null =>
  libelle?.split(/,\s*|\s+et\s+/u)[0]?.trim() || null;

/** « de M. X », mais « du Gouvernement ». */
export const deLAuteur = (auteur: string): string =>
  /^le gouvernement$/iu.test(auteur) ? "du Gouvernement" : `de ${auteur}`;

const POSITIONS: Record<string, string> = {
  Premier: "appelé en premier",
  Dernier: "appelé en dernier",
  Milieu: "appelé au milieu de la série",
};

/** La liste que déplie une pastille. */
export type ListeLiee = "sous" | "commune" | "identique" | "jumeaux";

export type PastilleSeance = { cle: ListeLiee; libelle: string; titre?: string };

/** Pastilles d'un amendement : ses sous-amendements, ceux discutés avec lui ou de même texte. */
export const pastillesDeSeance = (a: SeanceAmendement): PastilleSeance[] => {
  const sous = a.sousAmendementsCount ?? 0;
  const jumeaux = a.jumeauxCitantsCount ?? 0;
  const pastilles: PastilleSeance[] = [];
  if (sous > 0) {
    pastilles.push({ cle: "sous", libelle: `${sous} sous-amendement${sous > 1 ? "s" : ""}` });
  }
  if (a.idDiscussionCommune) {
    const position = POSITIONS[a.positionDiscussionCommune ?? ""];
    pastilles.push({
      cle: "commune",
      libelle: "Discussion commune",
      titre: `Discuté en séance avec d'autres amendements portant sur le même passage${position ? `, ${position}` : ""}.`,
    });
  }
  if (a.idDiscussionIdentique) {
    pastilles.push({
      cle: "identique",
      libelle: jumeaux > 0 ? "Amendements identiques, source citée" : "Amendements identiques",
      titre: "D'autres amendements proposent la même rédaction : ils sont mis aux voix ensemble.",
    });
  } else if (jumeaux > 0) {
    pastilles.push({
      cle: "jumeaux",
      libelle: `Même texte : ${jumeaux} ${jumeaux > 1 ? "citent" : "cite"} une source`,
      titre:
        "D'autres amendements du dossier ont le même texte, et leur auteur dit de qui il vient.",
    });
  }
  return pastilles;
};
