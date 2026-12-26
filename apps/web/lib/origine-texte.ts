/**
 * Mise en mots de « D'où vient ce texte ? » : ce qu'un amendement, un jumeau
 * ou une déclaration HATVP permet d'écrire, et rien de plus.
 */

export type RelationSource = 'source' | 'soutenu' | 'demande';

export interface ActeurCite {
  /** Nul pour une antenne locale : son nom est donné tel qu'écrit, sans lien. */
  slug: string | null;
  nom: string;
  lobbyisteId: string | null;
  antenneLocale: boolean;
}

export interface SourceCitee {
  relation: RelationSource;
  /** La phrase de l'exposé, telle quelle. */
  phrase: string;
  acteur: ActeurCite;
}

export interface PassageEnContexte {
  avant: string;
  passage: string;
  apres: string;
}

export interface Declaration {
  fiche: string;
  organisation: { id: string; nom: string; nomUsage: string | null };
  champHatvp: 'objet' | 'observation';
  passageHatvp: PassageEnContexte;
  exerciceDebut: string;
  exerciceFin: string;
  enPropre: boolean;
  tiers: string[];
  tiersCount: number;
  retireeLe: string | null;
  dernierePresenceLe: string | null;
}

export interface BlocDeConcordance {
  champAmendement: 'expose' | 'dispositif';
  passageAmendement: PassageEnContexte;
  declarations: Declaration[];
}

export interface AmendementCite {
  id: string;
  uid: string;
  numero: string;
  chambre: string;
  auteurLibelle: string | null;
  articleVise: string | null;
  sort: string | null;
  dateDepot: string | null;
  dossier: { uid: string; titre: string | null; titreCourt: string | null } | null;
}

export interface Jumeau extends AmendementCite {
  niveau: 'copie' | 'mesure' | 'officiel';
  memeAuteur: boolean;
  sources: SourceCitee[];
}

export interface OrigineDuTexte {
  uid: string;
  sources: SourceCitee[];
  jumeauxCitants: Jumeau[];
  concordances: BlocDeConcordance[];
}

/** La page d'une organisation citée : sa fiche si elle est au répertoire, sinon ses amendements. Nul pour une antenne locale. */
export const lienDeLActeur = (a: { slug: string | null; lobbyisteId: string | null }): string | null =>
  a.lobbyisteId ? `/lobbying/${a.lobbyisteId}` : a.slug && `/lobbying/acteurs/${encodeURIComponent(a.slug)}`;

/** Ce qui se lit sous toute concordance. */
export const RESERVE_CONCORDANCE =
  'Un texte commun ne dit pas qui l’a écrit en premier, ni que l’organisation a influencé l’auteur.';

/** Les mots qui encadrent le nom des acteurs, selon ce que l'auteur a écrit. */
export function autourDesActeurs(relation: RelationSource, nombre = 1): { avant: string; apres: string } {
  switch (relation) {
    case 'soutenu':
      return { avant: 'indique le soutien de ', apres: '' };
    case 'demande':
      return { avant: 'dit répondre à une demande de ', apres: '' };
    default:
      return { avant: 'cite ', apres: nombre > 1 ? ' comme sources' : ' comme source' };
  }
}

/** Une même phrase nomme souvent plusieurs acteurs : elle ne se lit qu'une fois. */
export function parPhrase(sources: readonly SourceCitee[]): Array<{ relation: RelationSource; phrase: string; acteurs: ActeurCite[] }> {
  const groupes: Array<{ relation: RelationSource; phrase: string; acteurs: ActeurCite[] }> = [];
  for (const { relation, phrase, acteur } of sources) {
    const groupe = groupes.find((g) => g.relation === relation && g.phrase === phrase);
    if (groupe) groupe.acteurs.push(acteur);
    else groupes.push({ relation, phrase, acteurs: [acteur] });
  }
  return groupes;
}

/** Le premier signataire d'une liste (« Mme A, M. B et M. C »). */
export const premierSignataire = (libelle: string | null): string | null => libelle?.split(/,\s*|\s+et\s+/u)[0]?.trim() || null;

/** Séparateur d'une énumération : « A, B et C ». */
export const separateur = (i: number, total: number): string => (i === 0 ? '' : i === total - 1 ? ' et ' : ', ');

/** Le nom d'usage quand il existe : celui du registre est souvent abrégé. */
export const nomLisible = (o: { nom: string; nomUsage: string | null }): string => o.nomUsage || o.nom;

/** Les autres organisations qui déclarent le passage d'un bloc, une fois chacune, sans celle qui le mène. */
export function autresDeclarants(declarations: readonly Declaration[]): Declaration[] {
  const vues = new Set(declarations.slice(0, 1).map((d) => d.organisation.id));
  return declarations.filter((d) => !vues.has(d.organisation.id) && vues.add(d.organisation.id));
}
