// =============================================================================
// La commission (ou délégation, groupe d'études…) d'un mandat d'organe
//
// L'identifiant d'organe d'abord, le nom à défaut, et alors le nom EXACT d'une
// seule commission. L'ancien repli cherchait un nom contenu dans l'autre : le
// Bureau du Sénat devenait membre d'un groupe d'amitié (« bur », nom court de
// France-Burundi), et « Commission permanente » rejoignait un autre groupe.
// =============================================================================

export interface CommissionLiable {
  id: string;
  uid: string;
  nom: string;
}

export interface MandatALier {
  sourceUid: string | null;
  institution: string | null;
  organeRef: string | null;
  commissionId: string | null;
}

export interface LienDeMandat {
  organeRef: string | null;
  commissionId: string | null;
}

const normaliser = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export function indexerCommissions(commissions: readonly CommissionLiable[]) {
  const parUid = new Map(commissions.map((c) => [c.uid, c.id]));
  // `null` : nom porté par plusieurs commissions (un même groupe d'amitié à
  // chaque législature), qui ne désigne donc personne.
  const parNom = new Map<string, string | null>();
  for (const c of commissions) {
    const nom = normaliser(c.nom);
    parNom.set(nom, parNom.has(nom) ? null : c.id);
  }
  return { parUid, parNom };
}

/**
 * Le lien à écrire, ou `null` s'il est déjà en base.
 *
 * Un mandat sans identifiant d'organe n'a pu être lié que par son nom : si son
 * nom ne désigne aucune commission, le lien en base est faux et on le retire.
 */
export function lienDuMandat(
  mandat: MandatALier,
  index: ReturnType<typeof indexerCommissions>,
  organeParMandat: ReadonlyMap<string, string>,
): LienDeMandat | null {
  const organeRef = mandat.organeRef ?? (mandat.sourceUid ? organeParMandat.get(mandat.sourceUid) ?? null : null);
  const commissionId =
    (organeRef ? index.parUid.get(organeRef) : undefined) ??
    (mandat.institution ? index.parNom.get(normaliser(mandat.institution)) : undefined) ??
    null;

  if (organeRef === mandat.organeRef && commissionId === mandat.commissionId) return null;
  return { organeRef, commissionId };
}
