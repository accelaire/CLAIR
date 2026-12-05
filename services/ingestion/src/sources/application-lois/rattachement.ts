// =============================================================================
// Application des lois (G3, #126) : rattachement d'une loi à nos dossiers et
// au gouvernement en fonction à sa date
// =============================================================================
//
// Une loi a au plus un dossier à l'Assemblée et un au Sénat : aucun numéro de
// loi n'est porté par deux dossiers de la même chambre (vérifié sur la prod le
// 05/12/2026), et 593 le sont par deux dossiers, un par chambre.
//
// Trois clés, et aucune ne suffit seule (mesuré sur les 650 lois des 15e à 17e
// législatures) :
//  - l'uid AN publié (`DLR5L15N35829`) ; 8 dossiers AN de la 15e promulgués en
//    2022-2023 n'ont pas de `loi_numero` chez nous, seul l'uid les retrouve ;
//  - le signet Sénat publié (`pjl16-585`), uid `SENAT-<signet>` chez nous ;
//  - le numéro de la loi, lu dans son titre, contre `loi_numero` : seul à
//    retrouver un dossier publié sous l'uid d'une autre législature
//    (`DLR5L14N35824` à la source, `DLR5L15N35824` chez nous).
//
// Pour chaque chambre : le dossier désigné par l'uid (AN) ou le signet
// (Sénat), sinon celui désigné par le numéro. Si les deux désignent deux
// dossiers différents, la loi n'est rattachée à aucun dossier de cette
// chambre et le conflit est signalé : mieux vaut pas de lien qu'un faux lien.
// =============================================================================

export type Chambre = 'assemblee' | 'senat';

export interface IndexDossiers {
  /** uid AN (DLR…) → id */
  anParUid: ReadonlyMap<string, string>;
  /** signet Sénat (uid sans `SENAT-`) → id */
  senatParSignet: ReadonlyMap<string, string>;
  /** loi_numero → ids des dossiers AN qui le portent */
  anParNumero: ReadonlyMap<string, readonly string[]>;
  /** loi_numero → ids des dossiers Sénat qui le portent */
  senatParNumero: ReadonlyMap<string, readonly string[]>;
}

export interface ClesLoi {
  anDossierUid: string | null;
  senatSignet: string | null;
  numero: string | null;
}

export interface Rattachement {
  dossierAnId: string | null;
  dossierSenatId: string | null;
  /** Chambres où deux clés désignent deux dossiers différents */
  conflits: Chambre[];
}

function choisir(direct: string | null, parNumero: readonly string[]): { id: string | null; conflit: boolean } {
  // Deux dossiers d'une chambre pour un numéro : jamais vu, mais alors le
  // numéro ne désigne rien de sûr.
  const numero = parNumero.length === 1 ? parNumero[0]! : null;
  const ambigu = parNumero.length > 1;
  if (direct) {
    if ((numero && numero !== direct) || (ambigu && !parNumero.includes(direct))) return { id: null, conflit: true };
    return { id: direct, conflit: false };
  }
  if (ambigu) return { id: null, conflit: true };
  return { id: numero, conflit: false };
}

export function rattacher(loi: ClesLoi, index: IndexDossiers): Rattachement {
  const an = choisir(
    loi.anDossierUid ? index.anParUid.get(loi.anDossierUid) ?? null : null,
    loi.numero ? index.anParNumero.get(loi.numero) ?? [] : [],
  );
  const senat = choisir(
    loi.senatSignet ? index.senatParSignet.get(loi.senatSignet) ?? null : null,
    loi.numero ? index.senatParNumero.get(loi.numero) ?? [] : [],
  );
  const conflits: Chambre[] = [];
  if (an.conflit) conflits.push('assemblee');
  if (senat.conflit) conflits.push('senat');
  return { dossierAnId: an.id, dossierSenatId: senat.id, conflits };
}

export interface PeriodeGouvernement {
  id: string;
  dateDebut: Date;
}

/**
 * Le gouvernement en fonction à une date : le dernier nommé ce jour-là ou
 * avant. Un gouvernement démissionnaire reste en fonction jusqu'à la
 * nomination du suivant, et le jour d'une nomination appartient au nouveau
 * (Fillon I finit le 18/06/2007, jour où Fillon II commence). null avant le
 * premier gouvernement connu (17/05/2007).
 */
export function gouvernementALaDate(date: Date, gouvernements: readonly PeriodeGouvernement[]): string | null {
  let choisi: PeriodeGouvernement | null = null;
  for (const g of gouvernements) {
    if (g.dateDebut.getTime() <= date.getTime() && (!choisi || g.dateDebut.getTime() > choisi.dateDebut.getTime())) {
      choisi = g;
    }
  }
  return choisi?.id ?? null;
}
