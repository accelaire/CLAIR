/**
 * Organisations absentes du répertoire HATVP du jour. Elles restent en base,
 * datées (`sorti_du_registre_le`) et masquées : l'absence se constate, elle ne
 * dit pas quand ni pourquoi l'organisation est partie.
 */
export interface OrganisationEnBase {
  id: string;
  identifiantNational: string | null;
  sortiDuRegistreLe: Date | null;
}

/** Part de pertes au-delà de laquelle un fichier est tenu pour incomplet (§8.2 de la spec). */
export const PERTE_MAX = 0.05;

export function mouvementsDuRegistre(
  enBase: readonly OrganisationEnBase[],
  auRegistre: ReadonlySet<string>,
): { sorties: string[]; retours: string[]; inscrites: number } {
  const sorties: string[] = [];
  const retours: string[] = [];
  let inscrites = 0;
  for (const o of enBase) {
    const presente = o.identifiantNational !== null && auRegistre.has(o.identifiantNational);
    if (o.sortiDuRegistreLe === null) {
      inscrites++;
      // Sans identifiant, rien ne permet de constater une absence.
      if (!presente && o.identifiantNational !== null) sorties.push(o.id);
    } else if (presente) {
      retours.push(o.id);
    }
  }
  return { sorties, retours, inscrites };
}

/** Motif de refus d'un fichier manifestement incomplet, ou `null` s'il est recevable. */
export function refusDuRegistre(m: {
  inscrites: number;
  sorties: number;
  activitesEnBase: number;
  activitesDuFichier: number;
  activitesSansDate: number;
}): string | null {
  const pc = (n: number) => `${(n * 100).toFixed(1)} %`;
  if (m.inscrites > 0 && m.sorties / m.inscrites > PERTE_MAX) {
    return `${m.sorties} organisations sur ${m.inscrites} absentes du fichier (${pc(m.sorties / m.inscrites)})`;
  }
  if (m.activitesDuFichier < m.activitesEnBase * (1 - PERTE_MAX)) {
    return `${m.activitesDuFichier} activités dans le fichier contre ${m.activitesEnBase} en base`;
  }
  if (m.activitesSansDate > m.activitesDuFichier * PERTE_MAX) {
    return `${m.activitesSansDate} activités sur ${m.activitesDuFichier} sans date de publication`;
  }
  return null;
}
