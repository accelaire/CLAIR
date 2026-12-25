import type { ActeurCite, DeclarationConcordante, RelationSource, SourceCitee } from "@clair/data";

/**
 * Mise en mots de « D'où vient ce texte ? » : ce qu'un amendement, un jumeau
 * ou une déclaration HATVP permet d'écrire, et rien de plus.
 */

/** Ce qui se lit sous toute concordance. */
export const RESERVE_CONCORDANCE =
  "Un texte commun ne dit pas qui l’a écrit en premier, ni que l’organisation a influencé l’auteur.";

/** Les mots qui encadrent le nom des acteurs, selon ce que l'auteur a écrit. */
export function autourDesActeurs(
  relation: RelationSource,
  nombre = 1,
): { avant: string; apres: string } {
  switch (relation) {
    case "soutenu":
      return { avant: "indique le soutien de ", apres: "" };
    case "demande":
      return { avant: "dit répondre à une demande de ", apres: "" };
    default:
      return { avant: "cite ", apres: nombre > 1 ? " comme sources" : " comme source" };
  }
}

/** Une même phrase nomme souvent plusieurs acteurs : elle ne se lit qu'une fois. */
export function parPhrase(
  sources: readonly SourceCitee[],
): Array<{ relation: RelationSource; phrase: string; acteurs: ActeurCite[] }> {
  const groupes: Array<{ relation: RelationSource; phrase: string; acteurs: ActeurCite[] }> = [];
  for (const { relation, phrase, acteur } of sources) {
    const groupe = groupes.find((g) => g.relation === relation && g.phrase === phrase);
    if (groupe) groupe.acteurs.push(acteur);
    else groupes.push({ relation, phrase, acteurs: [acteur] });
  }
  return groupes;
}

/** Le premier signataire d'une liste (« Mme A, M. B et M. C »). */
export const premierSignataire = (libelle: string | null): string | null =>
  libelle?.split(/,\s*|\s+et\s+/u)[0]?.trim() || null;

/** Séparateur d'une énumération : « A, B et C ». */
export const separateur = (i: number, total: number): string =>
  i === 0 ? "" : i === total - 1 ? " et " : ", ";

/** Le nom d'usage quand il existe : celui du registre est souvent abrégé. */
export const nomLisible = (o: { nom: string; nomUsage: string | null }): string =>
  o.nomUsage || o.nom;

/** Les autres organisations qui déclarent le passage d'un bloc, une fois chacune, sans celle qui le mène. */
export function autresDeclarants(
  declarations: readonly DeclarationConcordante[],
): DeclarationConcordante[] {
  const vues = new Set(declarations.slice(0, 1).map((d) => d.organisation.id));
  return declarations.filter((d) => !vues.has(d.organisation.id) && vues.add(d.organisation.id));
}

/** Un amendement dans l'onglet Amendements de son dossier, mis en évidence. */
export const amendementHref = (dossierUid: string, uid: string) =>
  `/dossiers/${encodeURIComponent(dossierUid)}?tab=amendements&amendement=${encodeURIComponent(uid)}`;
